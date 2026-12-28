/** Stock and payment of an invoice, shared by the Invoices and Payments controllers. */
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const { countryForTenant, formatMoney } = require('./countryService');
const { moveLines } = require('./stockService');
const { round } = require('../utils/amounts');
const httpError = require('../utils/httpError');

/** Reads the invoice and keeps others from changing it until the transaction ends. */
const lockInvoice = async (req, id) => {
  const invoice = await Invoice.findOne({ _id: id, tenant: req.user.tenant }).forUpdate();
  if (!invoice) throw httpError(404, 'Invoice not found');
  return invoice;
};

/** Has the stock of this invoice left? (copies of old invoices can carry the mark while still a draft) */
const stockIsOut = (invoice) => Boolean(invoice.stockDeducted) && !['draft', 'confirmed'].includes(invoice.status);

const movementOf = (invoice) => ({
  reference: invoice.invoiceNumber, referenceType: 'invoice', referenceId: invoice._id, referenceModel: 'Invoice',
});

async function takeStock(req, invoice, notes) {
  await moveLines(req, invoice.items, -1, { ...movementOf(invoice), reason: 'sale', notes });
  invoice.stockDeducted = true;
  invoice.stockDeductedAt = new Date();
}

const returnStock = (req, invoice) => moveLines(req, invoice.items, 1, {
  ...movementOf(invoice), reason: 'return', notes: `Invoice ${invoice.invoiceNumber} cancelled`,
});

/** Payments received so far */
const paidSoFar = async (invoice) => (await Payment.find({
  tenant: invoice.tenant, referenceType: 'invoice', referenceId: invoice._id, status: 'completed',
})).reduce((sum, payment) => sum + payment.amount, 0);

/**
 * Records a payment on a locked invoice, inside a transaction. Without an amount: everything still owed.
 * Once fully paid, the invoice is "paid", and its stock leaves if it was not dispatched before.
 */
async function payInvoice(req, invoice, { amount, paymentMethod, paymentDate, ...details }) {
  if (invoice.status === 'paid') throw httpError(400, 'This invoice is already paid');
  if (invoice.status === 'cancelled') throw httpError(400, 'A cancelled invoice cannot be paid');
  if (invoice.status === 'draft') throw httpError(400, 'Confirm the invoice before recording a payment');

  const country = await countryForTenant(req.user.tenant);
  const r = (value) => round(value, country.decimals ?? 2);
  const previouslyPaid = r(await paidSoFar(invoice));
  const balance = r(invoice.grandTotal - previouslyPaid);
  const paying = amount === undefined ? balance : Number(amount);
  if (amount !== undefined && !(paying > 0)) throw httpError(400, 'Enter an amount above 0');
  if (r(paying) > balance) throw httpError(400, `Amount exceeds outstanding balance of ${formatMoney(country, balance)}`);
  const left = r(balance - paying);

  let payment = null;
  if (paying > 0) {
    payment = await Payment.create({
      party: {
        type: 'customer',
        ...(invoice.customerRef ? { id: invoice.customerRef, model: 'Customer' } : {}),
        name: invoice.customer.name, email: invoice.customer.email, phone: invoice.customer.phone,
      },
      paymentType: 'received',
      ...details,
      tenant: req.user.tenant,
      createdBy: req.user.id,
      referenceType: 'invoice',
      referenceId: invoice._id,
      referenceModel: 'Invoice',
      referenceNumber: invoice.invoiceNumber,
      paymentDate: paymentDate || new Date(),
      amount: paying,
      paymentMethod,
      invoiceAmount: invoice.grandTotal,
      previouslyPaid,
      balanceAfterPayment: left,
    });
  }
  if (left <= 0) {
    if (!stockIsOut(invoice)) await takeStock(req, invoice, `Paid by ${invoice.customer.name}`);
    invoice.status = 'paid';
    invoice.paymentDate = paymentDate || new Date();
    invoice.paymentMethod = paymentMethod;
    if (details.transactionReference) invoice.paymentReference = details.transactionReference;
    await invoice.save();
  }
  return payment;
}

module.exports = { lockInvoice, stockIsOut, takeStock, returnStock, paidSoFar, payInvoice };
