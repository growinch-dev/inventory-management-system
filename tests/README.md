# GrowInch Inventory – automatic tests

These tests check the whole application. They run in two ways:

- through the API;
- in a real browser (Chrome or Edge), clicking and typing like a user.

Each suite gets its own fresh setup:

1. A new PostgreSQL database, `growinch_test_<suite>`.
2. Start data loaded into it: the super admin, plus a demo company where the suite needs one.
3. The real server started on port 8090 (backend plus the built frontend).
4. The suite runs.
5. The server is stopped and the test database is deleted.

The tests never touch your own databases or running servers.

## Run

**Windows:** double-click `RUN-ALL-TESTS.bat`.

- The first time, it installs what the tests need.
- It asks for your PostgreSQL password if `test.env` doesn't exist yet.
- At the end it opens the report.

**Command line** (from this folder):

```
npm install                    # once
copy test.env.example test.env # once, then put your PostgreSQL password in it
node run-tests.js              # all suites (about 15-20 minutes)
node run-tests.js pos modules  # only some suites
node run-tests.js --list       # list the suites
node run-tests.js --build      # build the frontend first (done automatically if there is no build)
node run-tests.js --keep-db    # keep the test databases to look into a failure
node run-tests.js forms --merge  # rerun some suites and update the last report
node lib/make-test-cases.js    # rewrite TEST-CASES.md from the last results
```

**You need:**

- Node.js 18 or newer;
- PostgreSQL 13 or newer (the user needs permission to create databases);
- Chrome or Edge;
- port 8090 free (or set `TEST_PORT`).

## Results

The run writes these to `output/`:

| File | What |
|---|---|
| `output/report.html` | Every suite and every check, with PASS or FAIL |
| `output/results.json` | The same results, for scripts or CI |
| `output/logs/` | Each suite's output, server log and start-data log |
| `output/shots/` | Screenshots taken during the tests |

The exit code is 0 when everything passed and 1 when a check failed. It is 2 when the run couldn't start, for example when PostgreSQL isn't reachable or the port is busy.

## Suites

| Suite | What it checks |
|---|---|
| `api` | Every module through the API: warehouses, categories, products, stock, suppliers, customers, purchase orders, production, invoices, payments, challans, transfers, batches, demo issues, tenders, expenses, investments, salaries, imports, all lists and reports |
| `pages` | All 44 screens and 7 report tabs open without a crash, a failing API call or a console error (India company) |
| `pages-uae` | The same screens for a UAE company (VAT, AED) |
| `dashboard-products` | The Dashboard and Products bugs of the December 2026 QA report: header and product search, price limits, filters in the address, product form, dialogs, not-found page, 8 screen sizes, Arabic, switching organization |
| `stock-pages` | The Movements, Transfers and Labels bugs of the QA report of 28 December 2026: scripts in names, date and drop-down filters, export, transfer form and stock, label sizes, print page and PDF, 4 screen widths |
| `warehouses-vendors` | Stock per warehouse: part transfers, all-or-nothing shipping, two people shipping at once, receiving in parts, selling after a transfer. Warehouse details and checks, vendors with UAE and Indian numbers, duplicates, vendors kept out of Customers, 4 screen widths |
| `sales-purchases` | Goods received go to the chosen warehouse, discount before tax, rounded totals, discount limits, whole quantities, dates, invoice cancel / dispatch / payment with the stock, challan edit, return and conversion, POS reset and single scan, UAE without UPI and E-Way Bill, 4 screen widths |
| `forms` | Every input box and every Add/New popup on 33 pages takes a click and typed text |
| `ui-layout` | 31 pages at desktop and phone width: no sideways scrolling, nothing sticking out, no cut-off text, row action menus fully visible |
| `modules` | The super admin switches modules off and on, and it applies at once to admin, manager and staff (API, menu, direct links) without signing in again. The super admin still sees all data and other organizations are not affected |
| `organizations` | Create organizations and logins, reset passwords, switch logins off and on, sub-organizations with separate inventory, switch an organization off (users are signed out), super admin "Viewing", phone layout |
| `login-limits` | Maximum logins per organization (set by the super admin) |
| `product-limits` | Products allowed per organization: no limit, a maximum, or not allowed |
| `activity-log` | Sign-in and sign-out log per organization, visible to the super admin |
| `licence` | Organization licence keys with licence required: activate, wrong organization, edited key, expiry, user count, sub-organizations |
| `licence-period` | The super admin switches a licence on or off and sets start/end dates or 3/6 months |
| `logo` | Optional organization logo on the invoice page and PDF |
| `workflows` | Every module step by step through the API, checking what changes: stock after purchases, production, invoices, payments, POS, challans, transfers and samples; statuses; refusals (not enough stock, overpayment); profit & loss; users and access; import; delete |
| `forms-save` | Every main form filled and **saved** in the browser (categories, customers, vendors, warehouses, products, purchase + receive, production, challan, expenses, investments, salaries, payments, receipts, users, settings), then checked in the database |
| `sales-ui` | The invoice form and invoice page in the browser: Save & Send, drafts, Confirm, Mark as Paid, stock, sales report, Profit & Loss and Export |
| `pos` | POS and quick sale: cart, discount, tax, payment, change, stock, invoice and payment records |
| `invoice-picker` | Product search shows the price in the invoice, POS and delivery challan screens, and picking a product fills the price |
| `languages` | Language menu per country (India: English, Hindi, Tamil; UAE: Arabic; Sri Lanka: Sinhala, Tamil; Malaysia/Singapore: Malay, Chinese, Tamil), the whole app switches, names and numbers are never translated, the app keeps working, English comes back |
| `countries` | India, UAE, Sri Lanka, Malaysia and Singapore: tax, currency, labels, invoices, PDFs, POS, filters |
| `any-country` | The new Add Organization form with any country and the organization's own tax rates, the Country & tax dialog, products without barcode or QR, and invoices in euros and Fiji dollars |

The written list of test cases is in [TEST-CASES.md](TEST-CASES.md).

## Test logins (created by the tests)

| Login | Password | Role |
|---|---|---|
| owner@growinch.test | Super@12345 | GrowInch super admin |
| owner@click.test | Test@12345 | Admin of the demo company "Click_Test_Co" |

## Licence tests

The licence suite signs licence keys with a **throwaway key pair** made for each run. The server accepts that test key only when `NODE_ENV=test`, which is never set on real servers. The real GrowInch private key is never needed or used.

## Adding a test

Add a file `suites/<name>.test.js` and list it in `SUITES` in `run-tests.js`.

- Use `require('../lib/env')` for the server address (`B`), the browser (`CHROME`) and the output folder (`OUT`).
- Print one line per check: `  PASS  what was checked` or `  FAIL  what went wrong`.
- Set `process.exitCode = 1` when a check fails.
- A line starting with `== ` starts a section in the report.
