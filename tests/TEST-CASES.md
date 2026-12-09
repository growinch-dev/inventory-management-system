# GrowInch Inventory – test cases

Every test case the automatic tests check: 679 cases in 21 suites.
Last run: 9/12/2026, 7:25:25 am - 679/679 passed.
This file is made from the test results with `node lib/make-test-cases.js`; see README.md for how to run the tests.

| Suite | Area | Cases | Last result |
|---|---|---|---|
| [api](#api) | API: every module (create, workflow, lists, reports) | 67 | Passed |
| [pages](#pages) | Every screen opens without errors (India) | 51 | Passed |
| [pages-uae](#pages-uae) | Every screen opens without errors (UAE company) | 51 | Passed |
| [forms](#forms) | Every input box and Add popup takes clicks and typing | 33 | Passed |
| [ui-layout](#ui-layout) | Screen layout on desktop and phone (nothing cut off) | 62 | Passed |
| [modules](#modules) | Modules on/off per organization (admin, manager, staff) | 28 | Passed |
| [organizations](#organizations) | Organizations, logins, sub-organizations, switching off | 34 | Passed |
| [login-limits](#login-limits) | Login (user) limit per organization | 20 | Passed |
| [product-limits](#product-limits) | Product limit / not allowed per organization | 14 | Passed |
| [activity-log](#activity-log) | Activity log: sign-in and sign-out per organization | 11 | Passed |
| [licence](#licence) | Organization licence keys (licence required) | 22 | Passed |
| [licence-period](#licence-period) | Licence on/off and start/end dates by the super admin | 20 | Passed |
| [logo](#logo) | Organization logo on invoices (optional) | 9 | Passed |
| [pos](#pos) | POS / quick sale | 26 | Passed |
| [workflows](#workflows) | Every module step by step: stock, statuses, money, reports, users | 88 | Passed |
| [forms-save](#forms-save) | Every main form filled and saved in the browser, checked in the database | 29 | Passed |
| [sales-ui](#sales-ui) | Sales in the browser: invoice form, statuses, stock, reports | 21 | Passed |
| [invoice-picker](#invoice-picker) | Product search shows prices (invoice, POS, challan) | 17 | Passed |
| [languages](#languages) | Language per country: menu, whole app, data untouched, back to English | 31 | Passed |
| [countries](#countries) | Country per organization: India, UAE, Sri Lanka, Malaysia, Singapore | 26 | Passed |
| [any-country](#any-country) | Any country, own tax rates, products without barcode | 19 | Passed |

## api

**API: every module (create, workflow, lists, reports)** - suite file `suites/api.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| API-001 | login (POST /auth/login) | Pass |
| API-002 | licence status (GET /license/status) | Pass |
| API-003 | warehouses (GET /warehouses) | Pass |
| API-004 | warehouse create (POST /warehouses) | Pass |
| API-005 | category (POST /categories) | Pass |
| API-006 | product FG (POST /products) | Pass |
| API-007 | product RM (POST /products) | Pass |
| API-008 | products list (GET /products) | Pass |
| API-009 | product get (GET /products/6b18b182bcb7ee37815dc9dd) | Pass |
| API-010 | stock in (POST /products/6b18b182bcb7ee37815dc9dd/stock) | Pass |
| API-011 | supplier (POST /suppliers) | Pass |
| API-012 | customer (POST /customers) | Pass |
| API-013 | customers list (GET /customers) | Pass |
| API-014 | PO create (POST /purchase-orders) | Pass |
| API-015 | PO confirm (PATCH /purchase-orders/6b18b182bcb7ee37815dc9e4/confirm) | Pass |
| API-016 | PO receive (PATCH /purchase-orders/6b18b182bcb7ee37815dc9e4/receive) | Pass |
| API-017 | invoice (POST /invoices) | Pass |
| API-018 | invoice confirm (PATCH /invoices/6b18b182bcb7ee37815dc9e7/confirm) | Pass |
| API-019 | invoice dispatch (PATCH /invoices/6b18b182bcb7ee37815dc9e7/dispatch) | Pass |
| API-020 | invoice deliver (PATCH /invoices/6b18b182bcb7ee37815dc9e7/deliver) | Pass |
| API-021 | payment (POST /payments) | Pass |
| API-022 | challan from invoice (POST /delivery-challans/from-invoice/6b18b182bcb7ee37815dc9e7) | Pass |
| API-023 | challan (POST /delivery-challans) | Pass |
| API-024 | challan dispatch (PATCH /delivery-challans/6b18b182bcb7ee37815dc9ed/dispatch) | Pass |
| API-025 | transfer (POST /transfers) | Pass |
| API-026 | transfer ship (PUT /transfers/6b18b182bcb7ee37815dc9f0/ship) | Pass |
| API-027 | transfer receive (PUT /transfers/6b18b182bcb7ee37815dc9f0/receive) | Pass |
| API-028 | production (POST /production) | Pass |
| API-029 | batch (POST /batches) | Pass |
| API-030 | samples & trials (POST /demo-issues) | Pass |
| API-031 | samples issue (PATCH /demo-issues/6b18b182bcb7ee37815dc9f9/issue) | Pass |
| API-032 | tender (POST /tenders) | Pass |
| API-033 | expense (POST /expenses) | Pass |
| API-034 | investment (POST /investments) | Pass |
| API-035 | salary (POST /salaries) | Pass |
| API-036 | import customers (POST /import/customers) | Pass |
| API-037 | import products (POST /import/products) | Pass |
| API-038 | GET /invoices (GET /invoices) | Pass |
| API-039 | GET /payments (GET /payments) | Pass |
| API-040 | GET /purchase-orders (GET /purchase-orders) | Pass |
| API-041 | GET /delivery-challans (GET /delivery-challans) | Pass |
| API-042 | GET /transfers (GET /transfers) | Pass |
| API-043 | GET /production (GET /production) | Pass |
| API-044 | GET /batches (GET /batches) | Pass |
| API-045 | GET /batches/expiry/alerts (GET /batches/expiry/alerts) | Pass |
| API-046 | GET /demo-issues (GET /demo-issues) | Pass |
| API-047 | GET /tenders (GET /tenders) | Pass |
| API-048 | GET /expenses (GET /expenses) | Pass |
| API-049 | GET /investments (GET /investments) | Pass |
| API-050 | GET /salaries (GET /salaries) | Pass |
| API-051 | GET /movements (GET /movements) | Pass |
| API-052 | GET /notifications (GET /notifications) | Pass |
| API-053 | GET /dashboard/stats (GET /dashboard/stats) | Pass |
| API-054 | GET /dashboard/inventory-value (GET /dashboard/inventory-value) | Pass |
| API-055 | GET /roles (GET /roles) | Pass |
| API-056 | GET /users (GET /users) | Pass |
| API-057 | GET /tenant (GET /tenant) | Pass |
| API-058 | GET /subscriptions/current (GET /subscriptions/current) | Pass |
| API-059 | GET /reports/sales (GET /reports/sales) | Pass |
| API-060 | GET /reports/purchases (GET /reports/purchases) | Pass |
| API-061 | GET /reports/payments (GET /reports/payments) | Pass |
| API-062 | GET /reports/tenders (GET /reports/tenders) | Pass |
| API-063 | GET /reports/inventory (GET /reports/inventory) | Pass |
| API-064 | GET /reports/movements (GET /reports/movements) | Pass |
| API-065 | GET /reports/expiry (GET /reports/expiry) | Pass |
| API-066 | GET /reports/profit-loss (GET /reports/profit-loss) | Pass |
| API-067 | GET /payments/outstanding (GET /payments/outstanding) | Pass |

## pages

**Every screen opens without errors (India)** - suite file `suites/pages.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| PAGES-001 | / opens without errors | Pass |
| PAGES-002 | /products opens without errors | Pass |
| PAGES-003 | /products/new opens without errors | Pass |
| PAGES-004 | /products/:id/edit opens without errors | Pass |
| PAGES-005 | /raw-materials opens without errors | Pass |
| PAGES-006 | /categories opens without errors | Pass |
| PAGES-007 | /customers opens without errors | Pass |
| PAGES-008 | /vendors opens without errors | Pass |
| PAGES-009 | /suppliers opens without errors | Pass |
| PAGES-010 | /warehouses opens without errors | Pass |
| PAGES-011 | /purchase-orders opens without errors | Pass |
| PAGES-012 | /purchase-orders/new opens without errors | Pass |
| PAGES-013 | /purchase-orders/:id opens without errors | Pass |
| PAGES-014 | /purchase-orders/:id/edit opens without errors | Pass |
| PAGES-015 | /production opens without errors | Pass |
| PAGES-016 | /production/new opens without errors | Pass |
| PAGES-017 | /production/:id opens without errors | Pass |
| PAGES-018 | /invoices opens without errors | Pass |
| PAGES-019 | /invoices/new opens without errors | Pass |
| PAGES-020 | /invoices/:id opens without errors | Pass |
| PAGES-021 | /invoices/:id/edit opens without errors | Pass |
| PAGES-022 | /delivery-challans opens without errors | Pass |
| PAGES-023 | /delivery-challans/new opens without errors | Pass |
| PAGES-024 | /delivery-challans/:id opens without errors | Pass |
| PAGES-025 | /pos opens without errors | Pass |
| PAGES-026 | /movements opens without errors | Pass |
| PAGES-027 | /transfers opens without errors | Pass |
| PAGES-028 | /labels opens without errors | Pass |
| PAGES-029 | /expenses opens without errors | Pass |
| PAGES-030 | /payments opens without errors | Pass |
| PAGES-031 | /receipts opens without errors | Pass |
| PAGES-032 | /investments opens without errors | Pass |
| PAGES-033 | /salaries opens without errors | Pass |
| PAGES-034 | /reports opens without errors | Pass |
| PAGES-035 | /users opens without errors | Pass |
| PAGES-036 | /settings opens without errors | Pass |
| PAGES-037 | /notifications opens without errors | Pass |
| PAGES-038 | /tenders opens without errors | Pass |
| PAGES-039 | /tenders/new opens without errors | Pass |
| PAGES-040 | /tenders/:id opens without errors | Pass |
| PAGES-041 | /demo-issues opens without errors | Pass |
| PAGES-042 | /demo-issues/new opens without errors | Pass |
| PAGES-043 | /demo-issues/:id opens without errors | Pass |
| PAGES-044 | /billing opens without errors | Pass |
| PAGES-045 | /reports - Purchase Report opens without errors | Pass |
| PAGES-046 | /reports - Inventory Report opens without errors | Pass |
| PAGES-047 | /reports - Payment Report opens without errors | Pass |
| PAGES-048 | /reports - Stock Movements opens without errors | Pass |
| PAGES-049 | /reports - Expiry Report opens without errors | Pass |
| PAGES-050 | /reports - Tender Report opens without errors | Pass |
| PAGES-051 | /reports - Profit & Loss opens without errors | Pass |

## pages-uae

**Every screen opens without errors (UAE company)** - suite file `suites/pages.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| PAGES-001 | / opens without errors | Pass |
| PAGES-002 | /products opens without errors | Pass |
| PAGES-003 | /products/new opens without errors | Pass |
| PAGES-004 | /products/:id/edit opens without errors | Pass |
| PAGES-005 | /raw-materials opens without errors | Pass |
| PAGES-006 | /categories opens without errors | Pass |
| PAGES-007 | /customers opens without errors | Pass |
| PAGES-008 | /vendors opens without errors | Pass |
| PAGES-009 | /suppliers opens without errors | Pass |
| PAGES-010 | /warehouses opens without errors | Pass |
| PAGES-011 | /purchase-orders opens without errors | Pass |
| PAGES-012 | /purchase-orders/new opens without errors | Pass |
| PAGES-013 | /purchase-orders/:id opens without errors | Pass |
| PAGES-014 | /purchase-orders/:id/edit opens without errors | Pass |
| PAGES-015 | /production opens without errors | Pass |
| PAGES-016 | /production/new opens without errors | Pass |
| PAGES-017 | /production/:id opens without errors | Pass |
| PAGES-018 | /invoices opens without errors | Pass |
| PAGES-019 | /invoices/new opens without errors | Pass |
| PAGES-020 | /invoices/:id opens without errors | Pass |
| PAGES-021 | /invoices/:id/edit opens without errors | Pass |
| PAGES-022 | /delivery-challans opens without errors | Pass |
| PAGES-023 | /delivery-challans/new opens without errors | Pass |
| PAGES-024 | /delivery-challans/:id opens without errors | Pass |
| PAGES-025 | /pos opens without errors | Pass |
| PAGES-026 | /movements opens without errors | Pass |
| PAGES-027 | /transfers opens without errors | Pass |
| PAGES-028 | /labels opens without errors | Pass |
| PAGES-029 | /expenses opens without errors | Pass |
| PAGES-030 | /payments opens without errors | Pass |
| PAGES-031 | /receipts opens without errors | Pass |
| PAGES-032 | /investments opens without errors | Pass |
| PAGES-033 | /salaries opens without errors | Pass |
| PAGES-034 | /reports opens without errors | Pass |
| PAGES-035 | /users opens without errors | Pass |
| PAGES-036 | /settings opens without errors | Pass |
| PAGES-037 | /notifications opens without errors | Pass |
| PAGES-038 | /tenders opens without errors | Pass |
| PAGES-039 | /tenders/new opens without errors | Pass |
| PAGES-040 | /tenders/:id opens without errors | Pass |
| PAGES-041 | /demo-issues opens without errors | Pass |
| PAGES-042 | /demo-issues/new opens without errors | Pass |
| PAGES-043 | /demo-issues/:id opens without errors | Pass |
| PAGES-044 | /billing opens without errors | Pass |
| PAGES-045 | /reports - Purchase Report opens without errors | Pass |
| PAGES-046 | /reports - Inventory Report opens without errors | Pass |
| PAGES-047 | /reports - Payment Report opens without errors | Pass |
| PAGES-048 | /reports - Stock Movements opens without errors | Pass |
| PAGES-049 | /reports - Expiry Report opens without errors | Pass |
| PAGES-050 | /reports - Tender Report opens without errors | Pass |
| PAGES-051 | /reports - Profit & Loss opens without errors | Pass |

## forms

**Every input box and Add popup takes clicks and typing** - suite file `suites/forms.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| FORMS-001 | /products/new: 11 boxes and popups take clicks and typing | Pass |
| FORMS-002 | /invoices/new: 4 boxes and popups take clicks and typing | Pass |
| FORMS-003 | /purchase-orders/new: 3 boxes and popups take clicks and typing | Pass |
| FORMS-004 | /production/new: 5 boxes and popups take clicks and typing | Pass |
| FORMS-005 | /delivery-challans/new: 17 boxes and popups take clicks and typing | Pass |
| FORMS-006 | /demo-issues/new: 16 boxes and popups take clicks and typing | Pass |
| FORMS-007 | /tenders/new: 13 boxes and popups take clicks and typing | Pass |
| FORMS-008 | /pos: 5 boxes and popups take clicks and typing | Pass |
| FORMS-009 | /settings: 3 boxes and popups take clicks and typing | Pass |
| FORMS-010 | /products: 1 boxes and popups take clicks and typing | Pass |
| FORMS-011 | /invoices: 1 boxes and popups take clicks and typing | Pass |
| FORMS-012 | /customers: 13 boxes and popups take clicks and typing | Pass |
| FORMS-013 | /vendors: 10 boxes and popups take clicks and typing | Pass |
| FORMS-014 | /suppliers: 19 boxes and popups take clicks and typing | Pass |
| FORMS-015 | /warehouses: 13 boxes and popups take clicks and typing | Pass |
| FORMS-016 | /raw-materials: 5 boxes and popups take clicks and typing | Pass |
| FORMS-017 | /categories: 4 boxes and popups take clicks and typing | Pass |
| FORMS-018 | /expenses: 6 boxes and popups take clicks and typing | Pass |
| FORMS-019 | /investments: 4 boxes and popups take clicks and typing | Pass |
| FORMS-020 | /salaries: 5 boxes and popups take clicks and typing | Pass |
| FORMS-021 | /payments: 5 boxes and popups take clicks and typing | Pass |
| FORMS-022 | /receipts: 6 boxes and popups take clicks and typing | Pass |
| FORMS-023 | /transfers: 2 boxes and popups take clicks and typing | Pass |
| FORMS-024 | /movements: 0 boxes and popups take clicks and typing | Pass |
| FORMS-025 | /users: 4 boxes and popups take clicks and typing | Pass |
| FORMS-026 | /labels: 1 boxes and popups take clicks and typing | Pass |
| FORMS-027 | /reports: 0 boxes and popups take clicks and typing | Pass |
| FORMS-028 | /production: 1 boxes and popups take clicks and typing | Pass |
| FORMS-029 | /purchase-orders: 1 boxes and popups take clicks and typing | Pass |
| FORMS-030 | /delivery-challans: 1 boxes and popups take clicks and typing | Pass |
| FORMS-031 | /tenders: 1 boxes and popups take clicks and typing | Pass |
| FORMS-032 | /demo-issues: 1 boxes and popups take clicks and typing | Pass |
| FORMS-033 | /notifications: 0 boxes and popups take clicks and typing | Pass |

## ui-layout

**Screen layout on desktop and phone (nothing cut off)** - suite file `suites/ui-layout.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| UILAY-001 | [desktop] /: fits the screen, nothing cut off | Pass |
| UILAY-002 | [desktop] /products: fits the screen, nothing cut off | Pass |
| UILAY-003 | [desktop] /products/new: fits the screen, nothing cut off | Pass |
| UILAY-004 | [desktop] /raw-materials: fits the screen, nothing cut off | Pass |
| UILAY-005 | [desktop] /categories: fits the screen, nothing cut off | Pass |
| UILAY-006 | [desktop] /customers: fits the screen, nothing cut off | Pass |
| UILAY-007 | [desktop] /vendors: fits the screen, nothing cut off | Pass |
| UILAY-008 | [desktop] /warehouses: fits the screen, nothing cut off | Pass |
| UILAY-009 | [desktop] /purchase-orders: fits the screen, nothing cut off | Pass |
| UILAY-010 | [desktop] /purchase-orders/new: fits the screen, nothing cut off | Pass |
| UILAY-011 | [desktop] /production: fits the screen, nothing cut off | Pass |
| UILAY-012 | [desktop] /invoices: fits the screen, nothing cut off | Pass |
| UILAY-013 | [desktop] /invoices/new: fits the screen, nothing cut off | Pass |
| UILAY-014 | [desktop] /delivery-challans: fits the screen, nothing cut off | Pass |
| UILAY-015 | [desktop] /delivery-challans/new: fits the screen, nothing cut off | Pass |
| UILAY-016 | [desktop] /pos: fits the screen, nothing cut off | Pass |
| UILAY-017 | [desktop] /movements: fits the screen, nothing cut off | Pass |
| UILAY-018 | [desktop] /transfers: fits the screen, nothing cut off | Pass |
| UILAY-019 | [desktop] /labels: fits the screen, nothing cut off | Pass |
| UILAY-020 | [desktop] /expenses: fits the screen, nothing cut off | Pass |
| UILAY-021 | [desktop] /payments: fits the screen, nothing cut off | Pass |
| UILAY-022 | [desktop] /receipts: fits the screen, nothing cut off | Pass |
| UILAY-023 | [desktop] /investments: fits the screen, nothing cut off | Pass |
| UILAY-024 | [desktop] /salaries: fits the screen, nothing cut off | Pass |
| UILAY-025 | [desktop] /reports: fits the screen, nothing cut off | Pass |
| UILAY-026 | [desktop] /users: fits the screen, nothing cut off | Pass |
| UILAY-027 | [desktop] /settings: fits the screen, nothing cut off | Pass |
| UILAY-028 | [desktop] /sub-organizations: fits the screen, nothing cut off | Pass |
| UILAY-029 | [desktop] /notifications: fits the screen, nothing cut off | Pass |
| UILAY-030 | [desktop] /admin/organizations: fits the screen, nothing cut off | Pass |
| UILAY-031 | [desktop] /admin/activity: fits the screen, nothing cut off | Pass |
| UILAY-032 | [phone] /: fits the screen, nothing cut off | Pass |
| UILAY-033 | [phone] /products: fits the screen, nothing cut off | Pass |
| UILAY-034 | [phone] /products/new: fits the screen, nothing cut off | Pass |
| UILAY-035 | [phone] /raw-materials: fits the screen, nothing cut off | Pass |
| UILAY-036 | [phone] /categories: fits the screen, nothing cut off | Pass |
| UILAY-037 | [phone] /customers: fits the screen, nothing cut off | Pass |
| UILAY-038 | [phone] /vendors: fits the screen, nothing cut off | Pass |
| UILAY-039 | [phone] /warehouses: fits the screen, nothing cut off | Pass |
| UILAY-040 | [phone] /purchase-orders: fits the screen, nothing cut off | Pass |
| UILAY-041 | [phone] /purchase-orders/new: fits the screen, nothing cut off | Pass |
| UILAY-042 | [phone] /production: fits the screen, nothing cut off | Pass |
| UILAY-043 | [phone] /invoices: fits the screen, nothing cut off | Pass |
| UILAY-044 | [phone] /invoices/new: fits the screen, nothing cut off | Pass |
| UILAY-045 | [phone] /delivery-challans: fits the screen, nothing cut off | Pass |
| UILAY-046 | [phone] /delivery-challans/new: fits the screen, nothing cut off | Pass |
| UILAY-047 | [phone] /pos: fits the screen, nothing cut off | Pass |
| UILAY-048 | [phone] /movements: fits the screen, nothing cut off | Pass |
| UILAY-049 | [phone] /transfers: fits the screen, nothing cut off | Pass |
| UILAY-050 | [phone] /labels: fits the screen, nothing cut off | Pass |
| UILAY-051 | [phone] /expenses: fits the screen, nothing cut off | Pass |
| UILAY-052 | [phone] /payments: fits the screen, nothing cut off | Pass |
| UILAY-053 | [phone] /receipts: fits the screen, nothing cut off | Pass |
| UILAY-054 | [phone] /investments: fits the screen, nothing cut off | Pass |
| UILAY-055 | [phone] /salaries: fits the screen, nothing cut off | Pass |
| UILAY-056 | [phone] /reports: fits the screen, nothing cut off | Pass |
| UILAY-057 | [phone] /users: fits the screen, nothing cut off | Pass |
| UILAY-058 | [phone] /settings: fits the screen, nothing cut off | Pass |
| UILAY-059 | [phone] /sub-organizations: fits the screen, nothing cut off | Pass |
| UILAY-060 | [phone] /notifications: fits the screen, nothing cut off | Pass |
| UILAY-061 | [phone] /admin/organizations: fits the screen, nothing cut off | Pass |
| UILAY-062 | [phone] /admin/activity: fits the screen, nothing cut off | Pass |

## modules

**Modules on/off per organization (admin, manager, staff)** - suite file `suites/modules.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| MODUL-001 | second organization created | Pass |
| MODUL-002 | admin, manager and staff of Click_Test_Co sign in | Pass |
| | **Module on (default)** | |
| MODUL-003 | admin may create purchase orders | Pass |
| MODUL-004 | admin opens the sales report | Pass |
| MODUL-005 | admin menu before: Dashboard, Products, Raw Materials, Categories, Customers, Vendors, Warehouses, Purchases, Production, Sales, Delivery Challans, POS / Quick Sale, Stock Movements, Transfers, Labels & QR, Expenses, Payments, Receipts, Investments, Salary Payments, Reports, Users, Settings | Pass |
| | **Super admin switches Purchases, Reports, Expenses and Warehouses off** | |
| MODUL-006 | modules saved | Pass |
| MODUL-007 | admin: cannot create a purchase order (MODULE_DISABLED) | Pass |
| MODUL-008 | admin: cannot open reports | Pass |
| MODUL-009 | admin: cannot add an expense | Pass |
| MODUL-010 | admin: cannot add a warehouse | Pass |
| MODUL-011 | manager: cannot create a purchase order (MODULE_DISABLED) | Pass |
| MODUL-012 | manager: cannot open reports | Pass |
| MODUL-013 | manager: cannot add an expense | Pass |
| MODUL-014 | manager: cannot add a warehouse | Pass |
| MODUL-015 | staff: cannot create a purchase order (MODULE_DISABLED) | Pass |
| MODUL-016 | staff: cannot open reports | Pass |
| MODUL-017 | staff: cannot add an expense | Pass |
| MODUL-018 | staff: cannot add a warehouse | Pass |
| MODUL-019 | the company profile shows the modules off | Pass |
| MODUL-020 | super admin (viewing Click_Test_Co) still opens its reports - all data visible to the super admin | Pass |
| MODUL-021 | other organization is not affected | Pass |
| MODUL-022 | admin: menu hides Purchases, Reports, Expenses, Warehouses without signing in again | Pass |
| MODUL-023 | manager: menu hides Purchases, Reports, Expenses, Warehouses without signing in again | Pass |
| MODUL-024 | staff: menu hides (none were shown) without signing in again | Pass |
| MODUL-025 | opening /warehouses directly goes back to the dashboard | Pass |
| | **Switched on again** | |
| MODUL-026 | API works again | Pass |
| MODUL-027 | admin menu shows them again | Pass |
| MODUL-028 | a company admin cannot change modules (only the super admin) | Pass |

## organizations

**Organizations, logins, sub-organizations, switching off** - suite file `suites/organizations.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| | **Super admin: organizations** | |
| ORGAN-001 | create a second organization (Beta Traders) | Pass |
| | **Super admin: users of an organization** | |
| ORGAN-002 | create manager login for Alpha | Pass |
| ORGAN-003 | same email twice is refused | Pass |
| ORGAN-004 | Alpha users listed: admin@alpha.test/admin, manager@alpha.test/manager | Pass |
| ORGAN-005 | reset password, user signs in with the new one | Pass |
| ORGAN-006 | login switched off -> cannot sign in | Pass |
| ORGAN-007 | login switched on again -> signs in | Pass |
| ORGAN-008 | owner cannot be switched off (switch the organization off instead) | Pass |
| | **Sub-organizations** | |
| ORGAN-009 | not allowed by default | Pass |
| ORGAN-010 | admin cannot create one yet | Pass |
| ORGAN-011 | super admin allows 1 | Pass |
| ORGAN-012 | admin creates "Alpha Unit 2" | Pass |
| ORGAN-013 | second one refused (limit 1) | Pass |
| ORGAN-014 | manager cannot create one | Pass |
| ORGAN-015 | admin sees: Alpha Water Co + Alpha Unit 2 | Pass |
| ORGAN-016 | sub-org inventory is separate (main has 4 products, sub has 0) | Pass |
| ORGAN-017 | sub-org starts with no categories (each organization adds its own) | Pass |
| ORGAN-018 | add a product inside the sub-org | Pass |
| ORGAN-019 | product is only in the sub-org | Pass |
| ORGAN-020 | another company's admin cannot open Alpha's sub-org | Pass |
| ORGAN-021 | Alpha manager cannot switch into the sub-org | Pass |
| ORGAN-022 | super admin can open the sub-org | Pass |
| | **Super admin: organization login on / off** | |
| ORGAN-023 | Alpha admin already signed in is signed out | Pass |
| ORGAN-024 | Alpha cannot sign in | Pass |
| ORGAN-025 | its sub-organization is switched off too | Pass |
| ORGAN-026 | other organizations are not affected | Pass |
| ORGAN-027 | switched on again -> Alpha signs in | Pass |
| | **UI: super admin (web)** | |
| ORGAN-028 | sub-org card is shown right after its main company | Pass |
| ORGAN-029 | Users window lists Alpha logins | Pass |
| | **UI: Alpha admin (web)** | |
| ORGAN-030 | Viewing box shown: Alpha Water Co / ↳ Alpha Unit 2 | Pass |
| ORGAN-031 | Sub-organizations in the menu | Pass |
| ORGAN-032 | in Alpha Unit 2 the Products page shows only its own product | Pass |
| ORGAN-033 | sidebar shows Alpha Unit 2 | Pass |
| ORGAN-034 | phone width: no sideways scrolling | Pass |

## login-limits

**Login (user) limit per organization** - suite file `suites/login-limits.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| | **New organization** | |
| LOGIN-001 | super admin creates "Material Company" with max 3 logins | Pass |
| LOGIN-002 | card shows logins 1 of 3 | Pass |
| LOGIN-003 | starts with NO categories | Pass |
| LOGIN-004 | product saved WITHOUT a category | Pass |
| LOGIN-005 | admin adds own category "Steel" | Pass |
| LOGIN-006 | product saved WITH own category | Pass |
| LOGIN-007 | own category can be edited | Pass |
| | **Login limit (3 incl. admin)** | |
| LOGIN-008 | admin creates login 2 and 3 | Pass |
| LOGIN-009 | 4th login refused: Material Company can have 3 logins (set by GrowInch) and all are in use. Switch off an unused login or ask GrowInch for more. | Pass |
| LOGIN-010 | super admin also gets "full" until the limit is raised | Pass |
| LOGIN-011 | same email as another login refused | Pass |
| LOGIN-012 | switch one login off frees a place | Pass |
| LOGIN-013 | now a new login can be created | Pass |
| LOGIN-014 | switching the old login back on is refused while full | Pass |
| LOGIN-015 | super admin raises limit to 5 | Pass |
| LOGIN-016 | old login can be switched on again | Pass |
| | **Sub-organization** | |
| LOGIN-017 | sub-organization also starts with no categories | Pass |
| LOGIN-018 | product form categories: No category / Steel items | Pass |
| LOGIN-019 | Users page shows: Logins used: 4 of 5 | Pass |
| LOGIN-020 | product list filter has no mineral water: Material Company / ↳ Material Unit 2 | Pass |

## product-limits

**Product limit / not allowed per organization** - suite file `suites/product-limits.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| PRODU-001 | super admin creates "Gamma Stores" with max 2 products | Pass |
| | **Max 2 products** | |
| PRODU-002 | products 1 and 2 added | Pass |
| PRODU-003 | 3rd refused: Gamma Stores can have 2 products (set by GrowInch) and all are used. Remove an unused product or ask GrowInch for more. | Pass |
| PRODU-004 | raw material still allowed (not counted) | Pass |
| PRODU-005 | card shows 2 added of 2 | Pass |
| | **Not allowed** | |
| PRODU-006 | super admin sets "Not allowed" | Pass |
| PRODU-007 | adding refused: Adding products is not enabled for Gamma Stores. Contact GrowInch. | Pass |
| PRODU-008 | existing products still visible | Pass |
| PRODU-009 | existing products can still be edited | Pass |
| | **No limit** | |
| PRODU-010 | "No limit" -> adding works again | Pass |
| PRODU-011 | Products page: Add Product disabled | Pass |
| PRODU-012 | Products page explains: "Adding products: not enabled" | Pass |
| PRODU-013 | Organizations card shows Products: Not allowed | Pass |
| PRODU-014 | changing it on the card saves Max 50 | Pass |

## activity-log

**Activity log: sign-in and sign-out per organization** - suite file `suites/activity-log.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| ACTIV-001 | browser sign-in recorded with device + IP: Chrome on Windows, ::1 | Pass |
| ACTIV-002 | sign-out from the user menu recorded | Pass |
| ACTIV-003 | wrong password recorded | Pass |
| ACTIV-004 | switched-off login attempt recorded | Pass |
| ACTIV-005 | filter shows only Delta (Echo kept separate) | Pass |
| ACTIV-006 | filter by activity: 2 failed sign-ins | Pass |
| ACTIV-007 | search by user | Pass |
| ACTIV-008 | GrowInch staff sign-ins listed separately | Pass |
| ACTIV-009 | company admins cannot read the log | Pass |
| ACTIV-010 | Activity log page lists 4 Delta entries | Pass |
| ACTIV-011 | "Activity log" in the super admin menu | Pass |

## licence

**Organization licence keys (licence required)** - suite file `suites/licence.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| | **Without a licence** | |
| LICEN-001 | each organization has its own Organization ID (Alpha 481F-28BC-2457-A1A5, Beta 49B9-4D2B-3A57-9D32) | Pass |
| LICEN-002 | admin can still sign in | Pass |
| LICEN-003 | app data blocked: LICENSE_REQUIRED with the Organization ID | Pass |
| LICEN-004 | licence page data: Organization ID, admin may activate | Pass |
| LICEN-005 | GrowInch super admin is never blocked | Pass |
| | **Wrong keys are refused** | |
| LICEN-006 | Beta's key in Alpha -> This licence is for another organization (49B9-4D2B-3A57-9D32). This organization's ID is 481F-28BC-2457-A1A5. | Pass |
| LICEN-007 | old machine key (GI1) -> This is an old computer licence (GI1). Ask GrowInch for an organization licence key (starts with GI2.). | Pass |
| LICEN-008 | expired key -> This licence expired on 8/12/2026. | Pass |
| LICEN-009 | forged signature refused | Pass |
| | **Activate for Alpha (2 users)** | |
| LICEN-010 | admin activates: Licence activated for Alpha Traders | Pass |
| LICEN-011 | Alpha now works | Pass |
| LICEN-012 | Beta still blocked (independent) | Pass |
| LICEN-013 | licence for 2 users: 2nd login ok, 3rd refused -> Your GrowInch licence allows 2 users and all are in use. Switch off an unused login or ask GrowInch for a bigger licence. | Pass |
| LICEN-014 | staff cannot activate a licence | Pass |
| | **Sub-organization uses the main licence** | |
| LICEN-015 | Alpha admin works inside "Alpha Unit 2" with Alpha's licence | Pass |
| LICEN-016 | sub-organization shows the main company's Organization ID | Pass |
| | **Super admin activates Beta from Organizations** | |
| LICEN-017 | super admin activates Beta: Licence activated for Beta Foods | Pass |
| LICEN-018 | Beta now works | Pass |
| LICEN-019 | licence removed -> Beta blocked again | Pass |
| LICEN-020 | unlicensed admin is sent to the Licence page | Pass |
| LICEN-021 | Licence page shows Organization ID 49B9-4D2B-3A57-9D32 | Pass |
| LICEN-022 | after activating, Continue opens the app | Pass |

## licence-period

**Licence on/off and start/end dates by the super admin** - suite file `suites/licence-period.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| | **Without a licence period (LICENSE_REQUIRED=false)** | |
| LICEN-001 | organization works, licence "not required" | Pass |
| | **Super admin sets a period** | |
| LICEN-002 | today -> +90 days: Licence active for Kappa Water | Pass |
| LICEN-003 | organization works inside the period | Pass |
| LICEN-004 | users allowed 2: 3rd login refused -> Your GrowInch licence allows 2 users and all are in use. Switch off an unused login or ask GrowInch for a bigger licence. | Pass |
| LICEN-005 | company admin cannot override with a key while GrowInch manages the period | Pass |
| | **Switch off / on** | |
| LICEN-006 | switched off -> blocked: The licence of this organization has been switched off by GrowInch. Contact GrowInch. | Pass |
| LICEN-007 | super admin still opens the organization | Pass |
| LICEN-008 | switched on again -> works | Pass |
| | **Dates** | |
| LICEN-009 | start date in the future -> The licence of this organization starts on 14 Dec 2026. | Pass |
| LICEN-010 | end date passed -> The licence of this organization expired on 8 Dec 2026. Contact GrowInch to renew. | Pass |
| LICEN-011 | end date today -> still works until midnight | Pass |
| LICEN-012 | end before start refused | Pass |
| LICEN-013 | no end date -> works | Pass |
| | **Sub-organization follows the main company** | |
| LICEN-014 | main switched off -> sub-organization blocked too | Pass |
| | **Remove the period** | |
| LICEN-015 | period removed -> back to "not required" (works) | Pass |
| LICEN-016 | dialog: "6 months" -> end 2027-06-08, 5 users, saved and active | Pass |
| LICEN-017 | card shows "until <date> · 5 users" | Pass |
| LICEN-018 | card shows "switched off" | Pass |
| LICEN-019 | admin sees the Licence page: "switched off by GrowInch", no key box | Pass |
| LICEN-020 | admin sees "licence ends on ... (N days left)" warning | Pass |

## logo

**Organization logo on invoices (optional)** - suite file `suites/logo.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| LOGO-001 | two organizations created in the browser (one with logo, one without) | Pass |
| LOGO-002 | Logo Foods: logo stored (13 KB) | Pass |
| LOGO-003 | Logo Foods: invoice created INV/2026-12/0001 | Pass |
| LOGO-004 | Logo Foods: invoice page shows logo | Pass |
| LOGO-005 | Logo Foods: downloaded PDF contains the logo image (141 KB) | Pass |
| LOGO-006 | Plain Traders: logo not set | Pass |
| LOGO-007 | Plain Traders: invoice created INV/2026-12/0001 | Pass |
| LOGO-008 | Plain Traders: invoice page has no logo | Pass |
| LOGO-009 | Plain Traders: downloaded PDF has no image (9 KB) | Pass |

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

## workflows

**Every module step by step: stock, statuses, money, reports, users** - suite file `suites/workflows.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| WORKF-001 | company admin signs in | Pass |
| | **Categories** | |
| WORKF-002 | add a category | Pass |
| WORKF-003 | it is listed | Pass |
| WORKF-004 | the same category twice is refused | Pass |
| | **Products** | |
| WORKF-005 | add a product with only name and price: SKU LIM-00005, no barcode, no QR | Pass |
| WORKF-006 | usual tax rate filled in: 18% | Pass |
| WORKF-007 | add a raw material | Pass |
| WORKF-008 | a SKU used already is refused | Pass |
| WORKF-009 | a product without a price is refused | Pass |
| WORKF-010 | edit the price | Pass |
| WORKF-011 | search finds it by name | Pass |
| | **Stock adjustments and movements** | |
| WORKF-012 | stock in 20: 100 -> 120 | Pass |
| WORKF-013 | stock out 5 (damage): 120 -> 115 | Pass |
| WORKF-014 | taking out more than in stock is refused | Pass |
| WORKF-015 | product history shows the changes (3 movements) | Pass |
| | **Customers and vendors** | |
| WORKF-016 | add a customer | Pass |
| WORKF-017 | add a vendor (the Vendors screen saves to the same list as customers) | Pass |
| WORKF-018 | edit a customer | Pass |
| | **Warehouses** | |
| WORKF-019 | warehouses listed: Main Plant, City Depot, Main Warehouse | Pass |
| | **Purchases** | |
| WORKF-020 | create a purchase order (PO/2026-12/0003, draft) | Pass |
| WORKF-021 | PO total 200 x 5 + 18% = 1180 | Pass |
| WORKF-022 | a draft PO does not change stock | Pass |
| WORKF-023 | receive 80 of 200: status partial, stock 1000 -> 1080 | Pass |
| WORKF-024 | receive the other 120: status received, stock 1200 | Pass |
| | **Production** | |
| WORKF-025 | record production: 50 made, 2 rejected, 48 good | Pass |
| WORKF-026 | finished stock 115 + 48 = 163 | Pass |
| WORKF-027 | raw material used 50: 1200 -> 1150 | Pass |
| WORKF-028 | not enough raw material is refused and nothing changes (Not enough Glass Bottle 01803. In stock: 1150, needed: 99999) | Pass |
| WORKF-029 | production shows in the stock movements | Pass |
| | **Sales invoices** | |
| WORKF-030 | invoice from a saved customer, sent: INV/2026-12/0003 (confirmed) | Pass |
| WORKF-031 | total 10 x 45 + 18% = 531, "Five Hundred Thirty One Rupees Only" | Pass |
| WORKF-032 | India: CGST 9% + SGST 9% | Pass |
| WORKF-033 | other state: IGST 18% | Pass |
| WORKF-034 | confirming does not take stock yet | Pass |
| WORKF-035 | edit a draft: 2 x 50 + 18% = 118 (recalculated) | Pass |
| WORKF-036 | sending an invoice for more than the stock is refused | Pass |
| WORKF-037 | dispatch: stock 163 -> 153 | Pass |
| WORKF-038 | a dispatched invoice cannot be edited | Pass |
| WORKF-039 | deliver | Pass |
| | **Payments** | |
| WORKF-040 | record part payment 300 | Pass |
| WORKF-041 | outstanding dues show balance 231 | Pass |
| WORKF-042 | paying more than the balance is refused | Pass |
| WORKF-043 | paying the rest marks the invoice paid | Pass |
| WORKF-044 | payment does not take stock again | Pass |
| WORKF-045 | marking a confirmed invoice paid takes its stock (153 -> 150) | Pass |
| | **POS / quick sale** | |
| WORKF-046 | POS sale: invoice INV/2026-12/0006 paid at once | Pass |
| WORKF-047 | POS takes the stock: 150 -> 146 | Pass |
| WORKF-048 | POS total: 4 x 45, 10% off, then 18% tax = 191.16 | Pass |
| WORKF-049 | POS for more than the stock is refused, nothing changes | Pass |
| | **Delivery challans** | |
| WORKF-050 | create a returnable challan DC/RT/2026-12/0003 | Pass |
| WORKF-051 | a saved challan does not take stock yet | Pass |
| WORKF-052 | dispatch takes 6 out: 146 -> 140 | Pass |
| WORKF-053 | 4 come back in good condition: 140 -> 144 | Pass |
| WORKF-054 | returning more than sent is refused | Pass |
| | **Transfers** | |
| WORKF-055 | create a transfer TRF/2026-12/0003 Main Plant -> City Depot | Pass |
| WORKF-056 | ship and receive: status completed | Pass |
| WORKF-057 | total stock unchanged by a transfer (144 -> 144) | Pass |
| | **Samples and trials** | |
| WORKF-058 | record a sample issue | Pass |
| WORKF-059 | issue it: stock 144 -> 142 | Pass |
| WORKF-060 | returned in good condition: stock back to 144 | Pass |
| | **Batches and expiry** | |
| WORKF-061 | add a batch expiring in 10 days | Pass |
| WORKF-062 | it shows in the expiry alerts | Pass |
| | **Tenders** | |
| WORKF-063 | record a tender | Pass |
| WORKF-064 | it is listed | Pass |
| | **Accounts** | |
| WORKF-065 | add an expense of 1,000 | Pass |
| WORKF-066 | add an investment of 50,000 | Pass |
| WORKF-067 | add a salary payment of 2,000 | Pass |
| WORKF-068 | profit & loss counts expenses 10600 and salaries 2000 | Pass |
| WORKF-069 | net profit = gross profit - expenses - salaries = -11598 | Pass |
| | **Reports and dashboard** | |
| WORKF-070 | sales report: 4 invoices, total 2533.46 | Pass |
| WORKF-071 | purchases report opens | Pass |
| WORKF-072 | payments report opens | Pass |
| WORKF-073 | inventory report opens | Pass |
| WORKF-074 | movements report opens | Pass |
| WORKF-075 | expiry report opens | Pass |
| WORKF-076 | tenders report opens | Pass |
| WORKF-077 | dashboard figures load | Pass |
| WORKF-078 | a product under its reorder level is in the low-stock list | Pass |
| | **Users and access** | |
| WORKF-079 | admin adds a staff login | Pass |
| WORKF-080 | staff signs in | Pass |
| WORKF-081 | staff cannot open Users | Pass |
| WORKF-082 | staff cannot delete an expense | Pass |
| WORKF-083 | admin deletes the login | Pass |
| WORKF-084 | deleted login cannot sign in | Pass |
| | **Import** | |
| WORKF-085 | import a product row | Pass |
| WORKF-086 | imported product is there with its stock | Pass |
| | **Deleting** | |
| WORKF-087 | delete a product | Pass |
| WORKF-088 | it is gone from the product list (kept hidden so old invoices still show it) | Pass |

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

## languages

**Language per country: menu, whole app, data untouched, back to English** - suite file `suites/languages.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| | **India: English, Hindi, Tamil** | |
| LANGU-001 | language menu: English, हिन्दी, தமிழ் | Pass |
| | **Tamil: the whole app** | |
| LANGU-002 | menu in Tamil | Pass |
| LANGU-003 | /: in Tamil (95 Tamil words; English words left: Packaged Water Litre carton Can pcs Drinking Sample trial Dec Sold Bottle) | Pass |
| LANGU-004 | /products: in Tamil (29 Tamil words; English words left: Water Can Litre Filters Spares Treatment Chemicals Jars Cans Packaging shrink PET) | Pass |
| LANGU-005 | /products/new: in Tamil (83 Tamil words; English words left: SKU Water Can Litre Filters Spares Treatment Chemicals Jars Cans Packaging shrink) | Pass |
| LANGU-006 | /customers: in Tamil (16 Tamil words; English words left: Hotel Temple View Tamil Nadu Dec Meenakshi Agencies Sri Lakshmi Preforms Caps) | Pass |
| LANGU-007 | /invoices: in Tamil (30 Tamil words; English words left: Hotel Temple View Dec item Meenakshi Agencies Nov) | Pass |
| LANGU-008 | /invoices/new: in Tamil (51 Tamil words; English words left: CGST SGST IGST) | Pass |
| LANGU-009 | /pos: in Tamil (21 Tamil words; English words left: Enter off UPI) | Pass |
| LANGU-010 | /purchase-orders: in Tamil (36 Tamil words; English words left: Hotel Temple View Meenakshi Agencies Sri Lakshmi Preforms Tamil Caps Closures Dec) | Pass |
| LANGU-011 | /production/new: in Tamil (59 Tamil words; English words left: Litre Water Can Drinking) | Pass |
| LANGU-012 | /reports: in Tamil (59 Tamil words; English words left: Hotel Temple View Litre Water Can) | Pass |
| LANGU-013 | /settings: in Tamil (22 Tamil words; English words left: none) | Pass |
| LANGU-014 | /expenses: in Tamil (47 Tamil words; English words left: Diesel for delivery van Indian Oil Bunk upi Electricity bill plant TANGEDCO) | Pass |
| LANGU-015 | /payments: in Tamil (42 Tamil words; English words left: UPI Credit Card Debit NEFT RTGS IMPS Dec Hotel Temple View Meenakshi) | Pass |
| LANGU-016 | customer names are not translated | Pass |
| | **Working in Tamil** | |
| LANGU-017 | POS adds a product; the Pay button reads "செலுத்து" | Pass |
| LANGU-018 | form placeholders translated ("பொருளின் பெயரை உள்ளிடவும்") | Pass |
| | **Back to English** | |
| LANGU-019 | menu back in English without reloading | Pass |
| LANGU-020 | Products page back in English | Pass |
| | **Hindi** | |
| LANGU-021 | Sales page in Hindi | Pass |
| | **Other countries offer their own languages** | |
| LANGU-022 | AE: language menu English, العربية | Pass |
| LANGU-023 | AE: page shown in العربية | Pass |
| LANGU-024 | LK: language menu English, සිංහල, தமிழ் | Pass |
| LANGU-025 | LK: page shown in සිංහල | Pass |
| LANGU-026 | MY: language menu English, Bahasa Melayu, 中文, தமிழ் | Pass |
| LANGU-027 | MY: page shown in Bahasa Melayu | Pass |
| LANGU-028 | SG: language menu English, 中文, Bahasa Melayu, தமிழ் | Pass |
| LANGU-029 | SG: page shown in 中文 | Pass |
| LANGU-030 | DE: language menu English | Pass |
| LANGU-031 | Tamil chosen, country changed to UAE: shown in English | Pass |

## countries

**Country per organization: India, UAE, Sri Lanka, Malaysia, Singapore** - suite file `suites/countries.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| COUNT-001 | unknown country refused | Pass |
| | **One organization per country: product, invoice, POS** | |
| COUNT-002 | IN Chennai Aqua: product 18% GST, invoice 236 CGST 18 + SGST 18, "Two Hundred Thirty Six Rupees Only" | Pass |
| COUNT-003 | AE Dubai Water LLC: product 5% VAT, invoice 210 VAT 10, "Two Hundred Ten Dirhams Only" | Pass |
| COUNT-004 | LK Colombo Drinks: product 18% VAT, invoice 236 VAT 36, "Two Hundred Thirty Six Rupees Only" | Pass |
| COUNT-005 | MY KL Minerals Sdn Bhd: product 8% SST, invoice 216 SST 16, "Two Hundred Sixteen Ringgit Only" | Pass |
| COUNT-006 | SG Lion City Water: product 9% GST, invoice 218 GST 18, "Two Hundred Eighteen Dollars Only" | Pass |
| COUNT-007 | organization list shows each country | Pass |
| | **Sub-organization and changing the country** | |
| COUNT-008 | sub-organization uses the main company country (AE) | Pass |
| COUNT-009 | country changed LK -> SG: new products get 9% GST (Colombo Drinks: Singapore · GST 0/9% · SGD) | Pass |
| COUNT-010 | unknown country refused on change | Pass |
| | **UAE company in the browser** | |
| COUNT-011 | Products: prices in AED, no ₹ | Pass |
| COUNT-012 | product form: tax rates Select Tax Rate/0%/5%, "HS Code" | Pass |
| COUNT-013 | customer form: "TRN" (no GSTIN) | Pass |
| COUNT-014 | invoice page: "VAT", no CGST/SGST, total AED 210 | Pass |
| COUNT-015 | PDF: AED and VAT, no CGST | Pass |
| COUNT-016 | POS: "Pay AED 105" with VAT | Pass |
| COUNT-017 | dashboard: no ₹ | Pass |
| COUNT-018 | Settings shows the country | Pass |
| | **India company keeps GST** | |
| COUNT-019 | India invoice: CGST + SGST, ₹236 | Pass |
| COUNT-020 | India PDF writes "Rs." (the PDF font has no ₹ sign) | Pass |
| | **Super admin: create with a country + filters** | |
| COUNT-021 | created in the browser with country Malaysia (form shows SST: true) | Pass |
| COUNT-022 | filter Country = Malaysia: 2 of 7 | Pass |
| COUNT-023 | search "penang" within Malaysia: 1 | Pass |
| COUNT-024 | clear filters: all again | Pass |
| COUNT-025 | filter licence "Not required" (no licences in this test): all | Pass |
| COUNT-026 | filter UAE: the company and its sub-organization | Pass |

## any-country

**Any country, own tax rates, products without barcode** - suite file `suites/any-country.test.js`

| ID | Test case (expected result) | Result |
|---|---|---|
| | **New organization form (super admin)** | |
| ANYCO-001 | Generate makes a strong password | Pass |
| ANYCO-002 | Germany organization created (country defaults) | Pass |
| ANYCO-003 | Fiji organization with own tax: {"taxName":"VAT","taxRates":[0,15],"taxIdLabel":"TIN","defaultTaxRate":15} | Pass |
| ANYCO-004 | usual rate not in the list is refused | Pass |
| | **Products without barcode / QR** | |
| ANYCO-005 | no barcode, no QR stored, tax 15% (Fiji own rate) | Pass |
| ANYCO-006 | two more products with blank barcodes: no clash | Pass |
| ANYCO-007 | a real barcode is still kept | Pass |
| ANYCO-008 | QR on request still answers (404) | Pass |
| | **Invoices in other countries** | |
| ANYCO-009 | Fiji invoice: 20 + 15% VAT = 23, "Twenty Three Dollars Only" | Pass |
| ANYCO-010 | Germany: 19% MwSt, total 119, "One Hundred Nineteen Euros Only" | Pass |
| | **Fiji admin in the browser** | |
| ANYCO-011 | product form tax rates: Select Tax Rate/0%/15% | Pass |
| ANYCO-012 | product saved in the browser with no barcode | Pass |
| ANYCO-013 | product list shows dollars, no ₹ | Pass |
| ANYCO-014 | Labels page lists the product (QR made there) | Pass |
| ANYCO-015 | invoice page: "VAT", no CGST/SGST | Pass |
| | **Country & tax dialog** | |
| ANYCO-016 | country changed to KE | Pass |
| ANYCO-017 | new products now get Kenya VAT 16% | Pass |
| ANYCO-018 | filter lists Fiji | Pass |
| | **Phone: new organization form** | |
| ANYCO-019 | phone: form fits the screen | Pass |
