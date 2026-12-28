import { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { useOrgSlug } from '../hooks/useOrgSlug';
import {
  ArrowLeft,
  Download,
  Mail,
  Printer,
  Edit,
  Loader2,
  CheckCircle,
  Clock,
  AlertCircle,
  XCircle,
  Truck,
} from 'lucide-react';
import { invoicesAPI } from '../services/api';
import useAuthStore from '../store/authStore';
import toast from 'react-hot-toast';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { logoForPdf } from '../utils/logo';

import { country, curPdf, itemCodeLabel, loc, price, splitTax, taxIdLabel, taxName } from '../utils/country';
import { paymentMethods } from '../constants';
import { ConfirmDialog, ScrollX } from '../components/ui';
const STATUS_CONFIG = {
  draft: { icon: Clock, color: 'text-gray-500', bg: 'bg-gray-100', label: 'Draft' },
  sent: { icon: Clock, color: 'text-blue-500', bg: 'bg-blue-100', label: 'Sent' },
  confirmed: { icon: CheckCircle, color: 'text-blue-500', bg: 'bg-blue-100', label: 'Confirmed' },
  dispatched: { icon: Truck, color: 'text-indigo-500', bg: 'bg-indigo-100', label: 'Dispatched' },
  delivered: { icon: CheckCircle, color: 'text-teal-600', bg: 'bg-teal-100', label: 'Delivered' },
  paid: { icon: CheckCircle, color: 'text-green-500', bg: 'bg-green-100', label: 'Paid' },
  overdue: { icon: AlertCircle, color: 'text-red-500', bg: 'bg-red-100', label: 'Overdue' },
  cancelled: { icon: XCircle, color: 'text-gray-500', bg: 'bg-gray-100', label: 'Cancelled' },
};

// amounts in the PDF, where only basic characters can be printed
const pdfPrice = (amount) => {
  const decimals = country().decimals ?? 2;
  return `${curPdf()}${Number(amount || 0).toLocaleString(loc(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
};

/** The lines above the grand total, the same on screen and in the PDF: [label, amount] */
const totalLines = (invoice) => {
  const { cgst, sgst, igst } = invoice.taxBreakdown || {};
  return [
    ['Subtotal', invoice.subtotal],
    ...(invoice.discountAmount > 0 ? [['Discount', -invoice.discountAmount]] : []),
    ...(!splitTax() || igst?.amount > 0
      ? [[splitTax() ? 'IGST' : taxName(), igst?.amount || invoice.totalTax]]
      : [['CGST', cgst?.amount], ['SGST', sgst?.amount]]),
    ...(invoice.shippingCharges > 0 ? [['Shipping', invoice.shippingCharges]] : []),
  ];
};

const InvoiceDetail = () => {
  const { tenant } = useAuthStore();

  // Bank lines for the invoice, from Settings → Company → Bank details.
  const getBankLines = () => {
    const b = tenant?.bankDetails || {};
    return [
      b.accountName && `A/C Name: ${b.accountName}`,
      b.bankName && `Bank: ${b.bankName}`,
      b.accountNumber && `A/C No: ${b.accountNumber}`,
      b.ifscCode && `IFSC: ${b.ifscCode}`,
      b.branch && `Branch: ${b.branch}`,
      b.upiId && `UPI: ${b.upiId}`,
    ].filter(Boolean);
  };
  const { id } = useParams();
  const { navigate, orgUrl } = useOrgSlug();
  const invoiceRef = useRef(null);

  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [amountPaid, setAmountPaid] = useState(0);
  const [asking, setAsking] = useState(null); // the open question: 'dispatch' | 'pay' | 'cancel'
  const [payment, setPayment] = useState({ method: 'cash', reference: '' });

  useEffect(() => {
    fetchInvoice();
  }, [id]);

  const fetchInvoice = async () => {
    try {
      setLoading(true);
      const response = await invoicesAPI.getOne(id);
      setInvoice(response.data.data);
      setAmountPaid(response.data.amountPaid || 0);
    } catch (error) {
      toast.error('Failed to load invoice');
      navigate('invoices');
    } finally {
      setLoading(false);
    }
  };

  const runAction = async (fn, done) => {
    try {
      setUpdating(true);
      await fn();
      toast.success(done);
      fetchInvoice();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not update the invoice');
    } finally {
      setUpdating(false);
      setAsking(null);
    }
  };

  const questions = {
    dispatch: {
      title: 'Dispatch this invoice?',
      text: 'The goods are taken out of stock.',
      confirmText: 'Dispatch',
      run: () => runAction(() => invoicesAPI.dispatch(id, {}), 'Invoice dispatched - stock taken out'),
    },
    pay: {
      title: 'Mark as Paid',
      text: invoice && ['confirmed', 'overdue'].includes(invoice.status) && !invoice.stockDeducted
        ? 'The payment is recorded and the goods are taken out of stock.'
        : 'The payment is recorded.',
      confirmText: 'Mark as Paid',
      run: () => runAction(
        () => invoicesAPI.updateStatus(id, { status: 'paid', paymentMethod: payment.method, paymentReference: payment.reference.trim() }),
        'Invoice marked as paid'
      ),
    },
    cancel: {
      title: 'Cancel this invoice?',
      text: invoice && ['dispatched', 'delivered'].includes(invoice.status)
        ? 'The goods go back into stock. A cancelled invoice cannot be opened again.'
        : 'A cancelled invoice cannot be opened again.',
      confirmText: 'Cancel Invoice',
      confirmVariant: 'danger',
      run: () => runAction(() => invoicesAPI.cancel(id), 'Invoice cancelled'),
    },
  };
  const question = questions[asking];

  const generatePDF = async () => {
    const doc = new jsPDF();

    // Header: the organization's logo (optional) left of its name
    let left = 20;
    const logo = await logoForPdf(tenant?.settings?.logo);
    if (logo) {
      const h = 22;
      const w = Math.min(40, (logo.width / logo.height) * h);
      doc.addImage(logo.dataUrl, 'PNG', 20, 13, w, w === 40 ? (logo.height / logo.width) * 40 : h);
      left = 20 + w + 5;
    }
    doc.setFontSize(20);
    doc.setTextColor(30, 41, 59);
    doc.text((tenant?.name || 'GrowInch').toUpperCase(), left, 25, { maxWidth: 125 - left });

    doc.setFontSize(10);
    doc.setTextColor(100);
    const _a = tenant?.address || {};
    const _compAddr = [_a.street, _a.city, _a.state, _a.pincode].filter(Boolean).join(', ');
    if (_compAddr) doc.text(_compAddr, left, 32, { maxWidth: 125 - left });
    if (tenant?.gstNumber) doc.text(`${taxIdLabel()}: ${tenant.gstNumber}`, left, 37);
    if (tenant?.phone) doc.text(`Phone: ${tenant.phone}`, left, 42);

    // Invoice Title
    doc.setFontSize(24);
    doc.setTextColor(5, 150, 105);
    doc.text('TAX INVOICE', 140, 25);

    doc.setFontSize(11);
    doc.setTextColor(30, 41, 59);
    doc.text(`Invoice #: ${invoice.invoiceNumber}`, 140, 35);
    doc.text(`Date: ${new Date(invoice.invoiceDate).toLocaleDateString(loc())}`, 140, 41);
    if (invoice.dueDate) {
      doc.text(`Due Date: ${new Date(invoice.dueDate).toLocaleDateString(loc())}`, 140, 47);
    }

    // Bill To
    doc.setFontSize(11);
    doc.setTextColor(100);
    doc.text('BILL TO:', 20, 60);
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(12);
    doc.text(invoice.customer.name, 20, 67);
    doc.setFontSize(10);
    doc.text(invoice.customer.address || '', 20, 73);
    doc.text(`${invoice.customer.city || ''}, ${invoice.customer.state || ''} ${invoice.customer.pincode || ''}`, 20, 79);
    if (invoice.customer.gstNumber) {
      doc.text(`${taxIdLabel()}: ${invoice.customer.gstNumber}`, 20, 85);
    }

    // Items Table
    const tableData = invoice.items.map((item, index) => [
      index + 1,
      item.productName || item.name || '',
      item.hsnCode || item.hsn || '-',
      item.quantity,
      pdfPrice(item.rate || item.unitPrice),
      `${item.taxRate || 0}%`,
      pdfPrice(item.totalAmount || item.total),
    ]);

    autoTable(doc, {
      startY: 95,
      head: [['#', 'Description', `${itemCodeLabel()}`, 'Qty', 'Unit Price', 'Tax', 'Total']],
      body: tableData,
      theme: 'striped',
      headStyles: {
        fillColor: [5, 150, 105],
        textColor: 255,
        fontSize: 10,
      },
      styles: {
        fontSize: 9,
        cellPadding: 4,
      },
      columnStyles: {
        0: { cellWidth: 10 },
        1: { cellWidth: 60 },
        2: { cellWidth: 20 },
        3: { cellWidth: 15, halign: 'center' },
        4: { cellWidth: 25, halign: 'right' },
        5: { cellWidth: 15, halign: 'center' },
        6: { cellWidth: 30, halign: 'right' },
      },
    });

    const finalY = doc.lastAutoTable.finalY + 10;

    // Totals
    const totalsX = 130;
    const lines = totalLines(invoice);
    doc.setFontSize(10);
    lines.forEach(([label, amount], i) => {
      doc.text(`${label}:`, totalsX, finalY + i * 6);
      doc.text(`${amount < 0 ? '-' : ''}${pdfPrice(Math.abs(amount || 0))}`, 190, finalY + i * 6, { align: 'right' });
    });

    const grandTotalY = finalY + lines.length * 6 + 2;
    doc.setDrawColor(200);
    doc.line(totalsX, grandTotalY, 190, grandTotalY);

    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');
    doc.text('Grand Total:', totalsX, grandTotalY + 7);
    doc.setTextColor(5, 150, 105);
    doc.text(`${pdfPrice(invoice.grandTotal)}`, 190, grandTotalY + 7, { align: 'right' });

    // Amount in words
    if (invoice.amountInWords) {
      doc.setFont(undefined, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100);
      doc.text(`Amount in words: ${invoice.amountInWords}`, 20, grandTotalY + 20);
    }

    // Bank Details (from Settings → Company; skipped when not filled in)
    const bankY = grandTotalY + 35;
    const bankLines = getBankLines();
    if (bankLines.length) {
      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text('Bank Details:', 20, bankY);
      doc.setTextColor(30, 41, 59);
      doc.setFontSize(9);
      bankLines.forEach((line, i) => doc.text(line, 20, bankY + 6 + i * 5));
    }

    // Terms
    if (invoice.termsAndConditions || invoice.terms) {
      doc.setFontSize(9);
      doc.setTextColor(100);
      doc.text('Terms & Conditions:', 20, bankY + 35);
      doc.setFontSize(8);
      doc.text(doc.splitTextToSize(invoice.termsAndConditions || invoice.terms, 170), 20, bankY + 41);
    }

    // Footer
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text('This is a computer generated invoice.', 105, 280, { align: 'center' });
    doc.text(`For ${tenant?.name || 'GrowInch'}`, 160, 260);
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text('Authorized Signatory', 160, 275);

    // Save PDF
    doc.save(`Invoice-${invoice.invoiceNumber}.pdf`);
    toast.success('PDF downloaded successfully');
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!invoice) return null;

  const StatusIcon = STATUS_CONFIG[invoice.status]?.icon || Clock;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate('invoices')} className="btn-secondary !p-2">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-heading font-bold text-secondary">
              Invoice #{invoice.invoiceNumber}
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-sm ${STATUS_CONFIG[invoice.status]?.bg} ${STATUS_CONFIG[invoice.status]?.color}`}>
                <StatusIcon size={14} />
                {STATUS_CONFIG[invoice.status]?.label}
              </span>
              <span className="text-gray-500">
                {new Date(invoice.invoiceDate).toLocaleDateString(loc(), {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                })}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(invoice.status === 'draft' || (invoice.status === 'confirmed' && !invoice.stockDeducted)) && (
            <button
              onClick={() => navigate(`invoices/${id}/edit`)}
              className="btn-secondary"
            >
              <Edit size={18} className="mr-2" />
              Edit
            </button>
          )}
          <button onClick={handlePrint} className="btn-secondary">
            <Printer size={18} className="mr-2" />
            Print
          </button>
          <button onClick={generatePDF} className="btn-secondary">
            <Download size={18} className="mr-2" />
            Download PDF
          </button>
          {/* Draft -> Confirmed -> Dispatched (stock leaves) -> Delivered; Paid at any point after the draft */}
          {invoice.status === 'draft' && (
            <button onClick={() => runAction(() => invoicesAPI.confirm(id), 'Invoice confirmed')} disabled={updating} className="btn-primary">
              {updating ? <Loader2 className="animate-spin mr-2" size={18} /> : <Mail size={18} className="mr-2" />}
              Confirm
            </button>
          )}
          {invoice.status === 'confirmed' && (
            <button onClick={() => setAsking('dispatch')} disabled={updating} className="btn-secondary">
              <Truck size={18} className="mr-2" />
              Dispatch
            </button>
          )}
          {invoice.status === 'dispatched' && (
            <button onClick={() => runAction(() => invoicesAPI.deliver(id), 'Marked as delivered')} disabled={updating} className="btn-secondary">
              <CheckCircle size={18} className="mr-2" />
              Mark Delivered
            </button>
          )}
          {['confirmed', 'dispatched', 'delivered', 'overdue'].includes(invoice.status) && (
            <button onClick={() => setAsking('pay')} disabled={updating} className="btn-primary">
              {updating ? <Loader2 className="animate-spin mr-2" size={18} /> : <CheckCircle size={18} className="mr-2" />}
              Mark as Paid
            </button>
          )}
          {!['paid', 'cancelled'].includes(invoice.status) && (
            <button onClick={() => setAsking('cancel')} disabled={updating} className="btn-secondary text-danger">
              <XCircle size={18} className="mr-2" />
              Cancel Invoice
            </button>
          )}
        </div>
      </div>

      {/* Invoice Preview */}
      <div className="card p-8 print:shadow-none" ref={invoiceRef}>
        {/* Company Header */}
        <div className="flex flex-col sm:flex-row sm:justify-between items-start gap-4 mb-8 pb-6 border-b border-gray-200">
          <div className="flex items-start gap-4">
            {tenant?.settings?.logo && (
              <img
                src={tenant.settings.logo}
                alt={tenant.name || 'Company logo'}
                className="w-12 h-12 sm:w-16 sm:h-16 object-contain flex-shrink-0"
              />
            )}
            <div className="min-w-0">
              <h2 className="text-lg sm:text-2xl font-bold text-secondary uppercase break-words">{tenant?.name || 'Your Company'}</h2>
              {(() => {
                const a = tenant?.address || {};
                const line = [a.street, a.city, a.state, a.pincode].filter(Boolean).join(', ');
                return line ? <p className="text-sm sm:text-base text-gray-600 mt-1 break-words">{line}</p> : null;
              })()}
              {tenant?.gstNumber && <p className="text-sm sm:text-base text-gray-600">{taxIdLabel()}: {tenant.gstNumber}</p>}
              {tenant?.phone && <p className="text-sm sm:text-base text-gray-600">Phone: {tenant.phone}</p>}
            </div>
          </div>
          <div className="sm:text-right w-full sm:w-auto sm:flex-shrink-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-primary">TAX INVOICE</h1>
            <p className="mt-2 text-sm sm:text-base text-gray-600">Invoice #: <span className="font-semibold text-secondary">{invoice.invoiceNumber}</span></p>
            <p className="text-sm sm:text-base text-gray-600">Date: {new Date(invoice.invoiceDate).toLocaleDateString(loc())}</p>
            {invoice.dueDate && (
              <p className="text-sm sm:text-base text-gray-600">Due Date: {new Date(invoice.dueDate).toLocaleDateString(loc())}</p>
            )}
          </div>
        </div>

        {/* Bill To */}
        <div className="mb-8">
          <h3 className="text-sm font-semibold text-gray-500 mb-2">BILL TO</h3>
          <h4 className="text-lg font-semibold text-secondary">{invoice.customer.name}</h4>
          {invoice.customer.address && <p className="text-gray-600">{invoice.customer.address}</p>}
          <p className="text-gray-600">
            {invoice.customer.city && `${invoice.customer.city}, `}
            {invoice.customer.state && `${invoice.customer.state} `}
            {invoice.customer.pincode}
          </p>
          {invoice.customer.gstNumber && (
            <p className="text-gray-600">{taxIdLabel()}: {invoice.customer.gstNumber}</p>
          )}
          <p className="text-gray-600">{invoice.customer.email} | {invoice.customer.phone}</p>
        </div>

        {/* Items Table */}
        <ScrollX className="mb-8">
          <table className="w-full">
            <thead>
              <tr className="bg-primary text-white">
                <th className="px-4 py-3 text-left text-sm font-semibold">#</th>
                <th className="px-4 py-3 text-left text-sm font-semibold">Description</th>
                <th className="px-4 py-3 text-left text-sm font-semibold">{itemCodeLabel()}</th>
                <th className="px-4 py-3 text-center text-sm font-semibold">Qty</th>
                <th className="px-4 py-3 text-right text-sm font-semibold">Unit Price</th>
                <th className="px-4 py-3 text-center text-sm font-semibold">Tax %</th>
                <th className="px-4 py-3 text-right text-sm font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item, index) => (
                <tr key={index} className="border-b border-gray-100">
                  <td className="px-4 py-3 text-gray-600">{index + 1}</td>
                  <td className="px-4 py-3 font-medium text-secondary">{item.productName || item.name || ''}</td>
                  <td className="px-4 py-3 text-gray-600">{item.hsnCode || item.hsn || '-'}</td>
                  <td className="px-4 py-3 text-center text-gray-600">{item.quantity}</td>
                  <td className="px-4 py-3 text-right text-gray-600">{price(item.rate || item.unitPrice)}</td>
                  <td className="px-4 py-3 text-center text-gray-600">{item.taxRate || 0}%</td>
                  <td className="px-4 py-3 text-right font-semibold">{price(item.totalAmount || item.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollX>

        {/* Totals */}
        <div className="flex justify-end mb-8">
          <div className="w-full sm:w-80">
            {totalLines(invoice).map(([label, amount]) => (
              <div key={label} className="flex justify-between py-2">
                <span className="text-gray-600">{label}</span>
                <span className="font-medium">{amount < 0 ? '-' : ''}{price(Math.abs(amount || 0))}</span>
              </div>
            ))}
            <div className="flex justify-between py-3 border-t-2 border-gray-200 mt-2">
              <span className="text-lg font-bold text-secondary">Grand Total</span>
              <span className="text-xl font-bold text-primary">{price(invoice.grandTotal)}</span>
            </div>
            {invoice.amountInWords && (
              <p className="text-sm text-gray-500 mt-2">
                Amount in words: <span className="italic">{invoice.amountInWords}</span>
              </p>
            )}
          </div>
        </div>

        {/* Bank Details & Terms */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-6 border-t border-gray-200">
          <div>
            {getBankLines().length > 0 && (
              <>
                <h3 className="font-semibold text-secondary mb-2">Bank Details</h3>
                {getBankLines().map((line) => (
                  <p key={line} className="text-gray-600 text-sm">{line}</p>
                ))}
              </>
            )}
          </div>
          <div>
            {(invoice.termsAndConditions || invoice.terms) && (
              <>
                <h3 className="font-semibold text-secondary mb-2">Terms & Conditions</h3>
                <p className="text-gray-600 text-sm whitespace-pre-line">{invoice.termsAndConditions || invoice.terms}</p>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="mt-12 pt-6 border-t border-gray-200 flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4">
          <p className="text-sm text-gray-400 order-2 sm:order-1">This is a computer generated invoice.</p>
          <div className="text-right order-1 sm:order-2">
            <p className="text-gray-600 mb-8">For {tenant?.name || 'GrowInch'}</p>
            <p className="font-semibold text-secondary">Authorized Signatory</p>
          </div>
        </div>
      </div>

      {/* Notes */}
      {invoice.notes && (
        <div className="card p-6">
          <h3 className="font-semibold text-secondary mb-2">Notes</h3>
          <p className="text-gray-600">{invoice.notes}</p>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(question)}
        onClose={() => setAsking(null)}
        onConfirm={() => question.run()}
        title={question?.title}
        confirmText={question?.confirmText}
        confirmVariant={question?.confirmVariant || 'primary'}
      >
        {asking === 'pay' && (
          <div className="space-y-4 mb-4">
            <p className="text-2xl font-bold text-primary">{price(invoice.grandTotal - amountPaid)}</p>
            <div>
              <label htmlFor="payment-method" className="label">Payment Method</label>
              <select id="payment-method" className="select w-full" value={payment.method} onChange={(e) => setPayment({ ...payment, method: e.target.value })}>
                {paymentMethods().filter((m) => m.value !== 'credit').map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="payment-reference" className="label">Reference</label>
              <input id="payment-reference" className="input w-full" value={payment.reference} onChange={(e) => setPayment({ ...payment, reference: e.target.value })} />
            </div>
          </div>
        )}
        <p className="text-secondary-600">{question?.text}</p>
      </ConfirmDialog>
    </div>
  );
};

export default InvoiceDetail;
