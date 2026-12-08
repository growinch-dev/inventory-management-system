# GrowInch Inventory – test cases

Every test case the automatic tests check: 93 cases in 4 suites.
Last run: 8/12/2026, 10:55:37 pm - 93/93 passed.
This file is made from the test results with `node lib/make-test-cases.js`; see README.md for how to run the tests.

| Suite | Area | Cases | Last result |
|---|---|---|---|
| [pos](#pos) | POS / quick sale | 26 | Passed |
| [forms-save](#forms-save) | Every main form filled and saved in the browser, checked in the database | 29 | Passed |
| [sales-ui](#sales-ui) | Sales in the browser: invoice form, statuses, stock, reports | 21 | Passed |
| [invoice-picker](#invoice-picker) | Product search shows prices (invoice, POS, challan) | 17 | Passed |

## pos

**POS / quick sale** - suite file `suites/pos.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| POS-001 | test products (18% GST, 0% GST, low stock, raw material) and a customer created | Pass |
| POS-002 | POS page opens | Pass |
| POS-003 | raw materials are not offered at POS (listed: POS Rare Item, POS Can 20L, POS Bottle 1L) | Pass |
| | **Sale 1: walk-in, cash, 18% + 0% GST items** | |
| POS-004 | screen total ₹197.2 (expected ₹197.2: 0% GST item must not be taxed) | Pass |
| POS-005 | change shown for ₹500 received: ₹302.80 | Pass |
| POS-006 | sale completed, cart cleared | Pass |
| POS-007 | invoice INV/2026-12/0003 saved as paid (cash) | Pass |
| POS-008 | invoice total ₹197.2 matches the screen | Pass |
| POS-009 | 0% GST item saved with 0% GST | Pass |
| POS-010 | stock deducted ONCE: A 98 (100-2), B 37 (40-3) | Pass |
| POS-011 | one stock movement for the sale (found 1) | Pass |
| | **Sale 2: saved customer, UPI, 10% discount, barcode** | |
| POS-012 | barcode scan adds the product | Pass |
| POS-013 | saved customer selected | Pass |
| POS-014 | screen total ₹21.24 (₹20 - 10% = ₹18, + 18% GST on ₹18 = ₹21.24) | Pass |
| POS-015 | UPI sale saved for Murugan Stores with reference | Pass |
| POS-016 | invoice total ₹21.24 matches the screen ₹21.24 | Pass |
| POS-017 | both sales appear in Payments (received) | Pass |
| | **Cash received less than the total** | |
| POS-018 | Complete Sale is blocked when cash received is less than the total | Pass |
| POS-019 | stock after 3rd sale: 96 (98 - 1 barcode sale - 1) | Pass |
| | **Two counters sell the last item at the same moment** | |
| POS-020 | exactly one sale wins, the other is refused; stock 0 (never negative) | Pass |
| POS-021 | server refuses selling a raw material | Pass |
| POS-022 | server refuses an empty cart | Pass |
| | **Stock limits** | |
| POS-023 | cannot sell more than the stock (2): quantity box shows 2 | Pass |
| POS-024 | item removed from cart | Pass |
| POS-025 | not enough stock -> no invoice left behind (invoices 6 -> 6) | Pass |
| POS-026 | clear "not enough stock" message shown | Pass |

## forms-save

**Every main form filled and saved in the browser, checked in the database** - suite file `suites/forms-save.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| | **Categories** | |
| FORMS-001 | category saved (HTTP 201 Category created successfully) | Pass |
| FORMS-002 | category is in the list | Pass |
| | **Customers** | |
| FORMS-003 | customer saved (HTTP 201 ) | Pass |
| FORMS-004 | phone and city stored (9876500001, Madurai) | Pass |
| | **Vendors** | |
| FORMS-005 | vendor saved (HTTP 201 ) | Pass |
| | **Warehouses** | |
| FORMS-006 | warehouse saved (HTTP 201 Warehouse created successfully) | Pass |
| | **Products (edit)** | |
| FORMS-007 | product updated (HTTP 200 ) | Pass |
| FORMS-008 | new price stored: 38 | Pass |
| | **Purchases** | |
| FORMS-009 | purchase order saved (HTTP 201 ) | Pass |
| FORMS-010 | PO PO/2026-12/0003: 500 preforms, total 1534 | Pass |
| FORMS-011 | confirmed from the row menu | Pass |
| FORMS-012 | received on the Receive page (HTTP 200 Received 500 of 500 items) | Pass |
| FORMS-013 | preform stock 11260 -> 11760 | Pass |
| | **Production** | |
| FORMS-014 | production saved (HTTP 201 ) | Pass |
| FORMS-015 | stock: cases 565 -> 584 (+19 good), preforms 11760 -> 11741 (-19) | Pass |
| | **Delivery challans** | |
| FORMS-016 | challan saved (HTTP 201 ) | Pass |
| FORMS-017 | challan DC/RT/2026-12/0003: 1 item to Meenakshi Agencies | Pass |
| | **Expenses** | |
| FORMS-018 | expense saved (HTTP 201 ) | Pass |
| FORMS-019 | amount stored: 1500 | Pass |
| | **Investments** | |
| FORMS-020 | investment saved (HTTP 201 ) | Pass |
| | **Salary payments** | |
| FORMS-021 | salary saved (HTTP 201 ) | Pass |
| | **Payments** | |
| FORMS-022 | payment saved (HTTP 201 ) | Pass |
| FORMS-023 | payment of 50 linked to INV/2026-12/0003 | Pass |
| | **Receipts** | |
| FORMS-024 | receipt saved (HTTP 201 ) | Pass |
| | **Users** | |
| FORMS-025 | user saved (HTTP 201 User created successfully) | Pass |
| FORMS-026 | the new user signs in as staff | Pass |
| | **Settings - profile** | |
| FORMS-027 | profile saved (HTTP 200 ) | Pass |
| FORMS-028 | phone still there after reload | Pass |
| | **Settings - company** | |
| FORMS-029 | company saved (HTTP 200 ) | Pass |

## sales-ui

**Sales in the browser: invoice form, statuses, stock, reports** - suite file `suites/sales-ui.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| SALES-001 | sample product "Click_Test_Co 20 Litre Water Can" and customer "Meenakshi Agencies" found | Pass |
| | **Save & Send from the invoice form** | |
| SALES-002 | invoice saved (HTTP 201) | Pass |
| SALES-003 | customer saved: Meenakshi Agencies | Pass |
| SALES-004 | line saved: qty 3 x 35 | Pass |
| SALES-005 | grand total 123.9 = 3 x 35 + 18% tax = 123.89999999999999 | Pass |
| SALES-006 | form showed the totals in the company currency | Pass |
| SALES-007 | Save & Send does not leave a draft (status: confirmed) | Pass |
| | **Invoice page: statuses, stock, payment** | |
| SALES-008 | invoice page shows INV/2026-12/0003 | Pass |
| SALES-009 | invoice page offers "Mark as Paid" (buttons: Edit / Print / Download PDF / Dispatch / Mark as Paid) | Pass |
| SALES-010 | marked paid (status: paid) | Pass |
| SALES-011 | stock of the can went from 341 to 338 (3 sold) | Pass |
| SALES-012 | sales report includes it (total 21363.9) | Pass |
| | **Save as Draft, then edit and send** | |
| SALES-013 | draft saved (status: draft) | Pass |
| SALES-014 | a draft does not take stock | Pass |
| SALES-015 | draft can be edited | Pass |
| SALES-016 | draft offers to send/confirm it (buttons: Edit / Print / Download PDF / Confirm) | Pass |
| SALES-017 | draft sent/confirmed from its page (status: confirmed) | Pass |
| | **Reports: Profit & Loss and Export** | |
| SALES-018 | Profit & Loss shows tax, expenses, salaries and net profit | Pass |
| SALES-019 | Export of Profit & Loss: 21 lines, has "Net Profit" | Pass |
| SALES-020 | Export of Purchase Report: 22 lines, has "Total Purchases" | Pass |
| SALES-021 | Export of Sales Report: 36 lines, has "Total Sales" | Pass |

## invoice-picker

**Product search shows prices (invoice, POS, challan)** - suite file `suites/invoice-picker.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| INVOI-001 | search shows price: "SKU: DEMO-FG-20L • ₹35" | Pass |
| INVOI-002 | added item price filled: inputs 1, 35 | Pass |
| INVOI-003 | subtotal ₹35 | Pass |
| INVOI-004 | POS search shows ₹35 | Pass |
| INVOI-005 | Delivery challan search shows ₹35 | Pass |
| | **Adding products with a normal (slow) click - company admin** | |
| INVOI-006 | POS: product added to the cart (Pay ₹41.3) | Pass |
| INVOI-007 | POS: second click makes quantity 2 (Pay ₹82.6) | Pass |
| INVOI-008 | POS: Pay completes the sale (HTTP 201) | Pass |
| INVOI-009 | Sales: product added to the invoice (subtotal ₹35) | Pass |
| INVOI-010 | Sales: customer picked with a normal click | Pass |
| INVOI-011 | Delivery challan: product added | Pass |
| | **Adding products with a normal (slow) click - super admin viewing the company** | |
| INVOI-012 | POS: product added to the cart (Pay ₹41.3) | Pass |
| INVOI-013 | POS: second click makes quantity 2 (Pay ₹82.6) | Pass |
| INVOI-014 | POS: Pay completes the sale (HTTP 201) | Pass |
| INVOI-015 | Sales: product added to the invoice (subtotal ₹35) | Pass |
| INVOI-016 | Sales: customer picked with a normal click | Pass |
| INVOI-017 | Delivery challan: product added | Pass |
