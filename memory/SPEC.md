# Bill2Stock — Stock Maintenance (SPEC)

## What it does
PIN-locked stock register for a retail shop:
- **Scan Bill** (/scan): photo/upload of a purchase bill → AI vision (Gemini 3 Flash default, GPT-5.2, Claude Sonnet 4.5 via Emergent LLM key) extracts line items → review grid assigns unique codes (auto PRD-0001…, editable; existing code/item_code/name match = "Restock") and MRP per product → Save to stock (`POST /api/products/bulk`). "Try sample bill" uses `/sample-bill.jpg` (5 items, Shree Ganesh Textiles, bill SGT/2451).
- **Import Excel** (/import): .xlsx/.csv → `POST /api/import/parse` (base64 JSON) → column mapping → same review grid → bulk save. Template at `/stock-template.csv`. Old .xls rejected (400).
- **Stock** (/): KPI cards (investment, closing value, sold value, profit, discount given) + stock table: code, product, stock in, base cost, formula, MRP, sold, closing, investment, sold value, profit, discount; sell/edit/delete; Export Excel (`GET /api/products/export`).
- **Sales** (/sales): dated sales entries (qty, selling price or discount %); delete returns stock.
- **Settings** (/settings): default formula, GST %, margin %, multiplier, round-up MRP, code prefix, currency; change PIN.

## Divisions (v2)
Every product has `division` (trade | fabric | wallpaper | manufacturing), `unit` (pcs/mtr/sqft/kg/…) and `kind` (goods | raw_material | finished). Hooks/accessories stay in Trade. Stock page has division tabs; bill/Excel review grid has a "Division for all items" selector + per-row unit.
- **Services** (/services): service jobs charged per unit of work (₹/mtr stitching, ₹/sqft installation): amount = qty×rate×(1−disc%), profit = amount − labour_cost. `GET/POST/DELETE /api/services`.
- **Manufacturing** (/manufacturing): production batch = finished product + qty_produced + raw materials used + labour + overhead → unit_cost = total ÷ qty. Materials are consumed (`used_qty`, closing = in − sold − used); the finished product gets in_qty += qty and its base_cost is moving-averaged over the stock on hand, so its MRP follows its formula. Monthly usage and produced summaries. Deleting a batch puts the materials back (blocked if part is already sold; base_cost is not reverted). Deleting a product used in batches → 409. `GET/POST/DELETE /api/production`.
- **Expenses** (/expenses): category, division or "general" (whole business), amount. `GET/POST/DELETE /api/expenses`.
- **P&L** (/reports): `GET /api/reports/pnl?period=month|year&year=&division=all|…` → rows per period (sales, cost of goods, goods profit, discount, service income/labour, expenses, net) + totals + per-division cards (closing stock, net after the division's own expenses) + general_expenses.
- **AI Insights** (/insights): `POST /api/insights {models:[opus|sonnet|luna], question}` runs in the background (claude-opus-5-5, claude-sonnet-5-5, gpt-6-luna via EMERGENT_LLM_KEY) over a JSON snapshot of the business; poll `GET /api/insights/{id}`; history `GET /api/insights` (last 20). Empty question = full business review.

## v3 additions
- **Customer bills** (/orders, /orders/new, /orders/:id): one bill = goods lines (any product, qty, disc %) + service lines (stitching/installation, rate per unit, labour). `POST /api/orders` validates all stock first, then creates linked sales + service jobs (`order_id` on each) → bill no INV-0001…; `DELETE /api/orders/{id}` cancels and removes them (stock returns). Bill page is printable (header hidden in print) + "Send on WhatsApp" (wa.me link, 10-digit numbers get +91). Shop name/phone/address come from Settings.
- **Wallpaper calculator** (/wallpaper-calc): walls (ft × ft × count) − openings + wastage % → sqft needed; rolls = ceil(sqft ÷ product.roll_sqft) (roll size per wallpaper product, optional, overridable); charge by exact sqft OR full rolls; installation = net sqft × rate. "Create bill" prefills /orders/new via router state.
- **Recipes**: finished product `recipe {materials:[{product_id, qty_per_unit}], labour_per_unit, overhead_per_unit}` (PATCH /products/{id}). Manufacturing form auto-fills materials/labour/overhead from recipe × units; "Save as recipe (per unit)" stores the current batch ÷ units. Demo: PRD-0303 = 0.3 kg PRD-0301 + 1 PRD-0302 + ₹30 labour + ₹10 overhead per unit; PRD-0201 roll_sqft 57.
- **Monthly AI review**: `.emergent/crons.yml` → `POST /api/cron/monthly-review` on the 1st at 03:30 UTC (9:00 IST), Bearer WEBHOOK_CRON_SECRET (401 otherwise), idempotent per X-Webhook-Id (db.cron_runs) and per period (one monthly insight per YYYY-MM). Reviews the previous month vs the month before with Opus → Sonnet → Luna in sequence, saves as InsightRun kind="monthly", then emails via Emergent managed Resend (lib/email.py, from_name=EMAIL_FROM_NAME) to Settings.report_email (falls back to env REPORT_EMAIL = soujanyastirlapur08@gmail.com). Manual: `POST /api/insights/monthly/run-now` ("Run last month's review now" on Insights). Toggle + email in Settings.

## v4 additions
- **Low stock**: product `min_stock` (per product only; null = no alert) → StockRow `low_stock` (closing ≤ min_stock). Stock page "Low stock" panel grouped by division + red LOW badge in the table. `low_stock` list is in the AI context, and the monthly review prompt asks for reorder quantities. Demo: PRD-0102 min_stock 60, hsn 5208.
- **GST tax invoice** (per bill): `gst_invoice`, `gst_mode` inclusive (MRP includes GST → taxable = amount ÷ (1+r)) or exclusive (GST added on top), `igst` (else CGST/SGST 50/50), `customer_gstin`. Goods rate = product.gst_pct or default_gst_pct; services = settings.service_gst_pct with service_sac. HSN from product.hsn. Shop GSTIN in Settings. P&L revenue = price charged excluding GST added on top.
- **Payments & ledger**: Order.payments (advance = first), paid_total, balance; `POST /api/orders/{id}/payments` (rejects > balance). `GET /api/customers` groups bills by last-10 phone digits (else name) → billed / paid / balance / pending deliveries; /customers page with WhatsApp "Remind" listing unpaid bills.
- **Delivery**: Order `due_date` (ready-by) + `status` pending → ready → delivered (`PATCH /api/orders/{id}/status`). Stock page "Due today & overdue" panel with Ready/Delivered buttons; Bills list shows delivery status.

## MRP formula (backend/lib/pricing.py ≡ frontend/src/lib/pricing.ts)
pricing_mode per product: `default` (store settings entirely), `multiplier` (cost × m), `gst_margin` (cost × (1+gst/100) × (1+margin/100)), `fixed` (fixed_mrp). Null per-product params fall back to store defaults. If round_mrp → ceil to whole number.

## Data model (Mongo)
- settings {id:"global", default_mode, default_gst_pct, default_margin_pct, default_multiplier, round_mrp, code_prefix, currency}
- products {id, code (unique), item_code, name, in_qty, base_cost, pricing_mode, gst_pct, margin_pct, multiplier, fixed_mrp, created_at}
- sales {id, product_id, product_code, product_name, date, qty, mrp, selling_price, discount_pct, discount_amount, revenue, cost, profit, note, created_at}
- auth {id:"pin", hash} (absent → APP_PIN env, default 1234)
Derived per product: sold_qty, closing_qty = in_qty − sold, investment = cost × in_qty, sold_value = Σrevenue, profit = Σrevenue − Σcost, discount_given = Σ(mrp − price) × qty.
Sale qty > closing → 400. Bulk: existing code → restock (in_qty += qty, base_cost updated).

## Auth (v6 — Emergent-managed sign-in, replaces the PIN)
- Clerk via backend/clerk_auth.py (`/api/clerk/config`, `/api/__clerk` prod relay, `require_user`), frontend `components/auth/ClerkAuthProvider.tsx` (dark theme) around <Routes>; pages /sign-in/* and /sign-up/* (Google + email/password). api.ts sends `Authorization: Bearer <getToken()>` (registered by AppShell); exports download via `apiDownload` (blob) so the token is sent.
- Roles in db.users {user_id, role, env, email, name, created_at}; ROLES = owner > staff > pending (default). First verified sign-in whose email is in env ADMIN_EMAIL (soujanyastirlapur08@gmail.com) → owner; everyone else → pending (no data access, sees "Waiting for approval").
- lib/auth.py: `current_member`, `require_auth` = owner|staff, `require_owner`, `for_member()` blanks cost fields for staff (base_cost, investment_value, closing_value, cost_of_sold, profit, cost, labour_cost, unit_cost, margin_pct, multiplier, formula_label, recipe).
- Staff may: GET products/summary (masked), sales list/create (masked), services list/create (masked), orders (all but DELETE), payments, status, customers, daily closing, GET settings, today. Owner only: product create/edit/delete/bulk/export/next-codes, sale/service delete, production, expenses, bills scan + import, P&L, insights + run-now, GST, purchase orders + suppliers, PUT settings, /users.
- Team: `GET /api/me` (any signed-in, incl. pending), `GET /api/users` + `PATCH /api/users/{user_id}/role` (owner; grant ≤ own role; keep ≥1 owner → 409; unknown user 404). Settings page → Team card.
- Frontend: nav hides owner pages for staff; `<OwnerOnly>` route wrapper shows "Owner only"; `[data-role=staff] .owner-only` hides cost/profit columns, KPI row, edit/delete buttons.
- Cron endpoint keeps its own Bearer WEBHOOK_CRON_SECRET (not Clerk).

## Seed (backend/seed.py, idempotent — only if products empty)
PRD-0001 Cotton Kurta (default, 20 in, cost 350), PRD-0002 Leggings (×2.5, 40, 120), PRD-0003 Dupatta (5% GST + 60%, 25, 180), PRD-0004 Silk Saree (fixed 3499, 8, 1800), PRD-0005 Kids T-Shirt (default, 30, 95); 5 sales.
Second pass `seed_divisions()` (runs only if no fabric/wallpaper/manufacturing product exists): PRD-0101/0102 fabrics (mtr), PRD-0103 curtain hooks (trade, pcs), PRD-0201/0202 wallpapers (sqft), PRD-0301 foam (raw, kg), PRD-0302 zipper (raw, pcs), PRD-0303 cushion cover (finished; one batch of 40 @ ₹142.50 → MRP ₹314); 6 sales, 3 service jobs, 4 expenses (Rent 15,000 + Electricity 2,300 general; Tailor wages 3,000 fabric; Machine maintenance 800 manufacturing).
PRD-0006…0013 are the user's own items (tiles); never touch them.

## v5 additions
- **Payment mode**: Payment.mode cash | upi | card | bank (legacy payments infer mode from note). OrderCreate.advance_mode; PaymentCreate.mode; mode picker on New bill (advance) and Bill page.
- **Delivered date**: Order.delivered_on set to server today when status → delivered (cleared otherwise).
- **Daily closing** (/daily): `GET /api/reports/daily?date=` → collections per mode, payments list, bills made (date), deliveries done (delivered_on), due_pending, counter sales (sales without order_id), expenses. Prev/next day + WhatsApp "Share summary".
- **GST summary** (/gst): `GET /api/reports/gst?year=` (12 months of tax-invoice totals: taxable, CGST, SGST, IGST, invoice value); `GET /api/reports/gst/month?month=YYYY-MM` (invoice list B2B/B2C + HSN summary); `GET /api/reports/gst/export?month=` → xlsx with sheets Summary / Invoices / HSN Summary. Only bills with gst_invoice=true.
- **Purchase orders** (/purchase-orders): product `supplier` (editable in product dialog). Low-stock items grouped by supplier → dialog (suggested qty = max(1, ceil(2×min_stock − closing)), rate = base_cost) → `POST /api/purchase-orders` (PO-0001…, also sets supplier on products without one) → "Save & send on WhatsApp" opens wa.me with the item list. `POST /api/purchase-orders/{id}/receive` adds qty to in_qty and sets base_cost = rate (409 if already received); `DELETE` only while "sent" (409 otherwise). `GET /api/suppliers` = suppliers from products + POs with last phone. Stock page Low stock panel links here.


## v7 — SaaS Stage 1: companies, tenant isolation, Super Admin (Stages 2–5 pending)
- **Tenant isolation** (backend/lib/tenant.py): `lib.db.db` is a TenantDB; collections products, sales, services, production, expenses, orders, purchase_orders, settings, insights are auto-scoped by `company_id` (filters, inserts, upserts, aggregate $match). No company in context → RuntimeError (fail closed). `raw_db` only for migration/indexes. Cron sets `company_scope(cid)` per company.
- **Request flow**: frontend sends `X-Company-Id` (localStorage "b2s.company", lib/company.ts) + Clerk Bearer. `lib/auth.current_member` checks access (account owner = admin, else db.memberships), company not archived (409), account active (403) and entitled (402), then scopes. 404 for companies you can't open. `require_auth` = admin|staff, `require_owner` = company admin. Staff cost masking unchanged (`for_member`).
- **Collections**: users {user_id, email, name, platform_role superadmin|user, env}; accounts {id, owner_user_id, owner_email, name, status active|suspended, entitlement{kind none|complimentary, note, granted_by, granted_at, expires_at}, is_platform_owner}; companies {id, account_id, name, archived, migrated_default?}; memberships {company_id, user_id, role admin|staff}; audit_log {id, at, actor_user_id, actor_email, action, target_type, target_id, account_id, detail}.
- **Migration** (lib/migrate.py, startup, idempotent): platform owner account (ADMIN_EMAIL, complimentary forever, is_platform_owner) → company "Liavable design studio" (migrated_default) → tags untagged shop records → old roles owner→admin / staff→staff memberships → swaps unique indexes to per-company (company_id+code, company_id+bill_no, company_id+id for settings). Account binds to the real user on their first verified sign-in.
- **APIs**: GET /me (platform_role), GET /account (auto-creates, entitlement none), GET/POST /companies (create needs entitlement → else 402), PATCH /companies/{id} (rename admin; archive/restore account owner only). Team: GET/POST /company/members (add an already-signed-up user by email), PATCH/DELETE /company/members/{user_id}. Super Admin (/api/superadmin/*, platform_role superadmin): overview?preset=today|week|month|year|custom, accounts?q=, accounts/export (xlsx, formula-safe), accounts/{id}, POST accounts/{id}/entitlement {complimentary|none}, POST accounts/{id}/status {active|suspended}; platform owner account can't lose access or be suspended (409); every action audited; GET audit.
- **Frontend**: /companies (list, open, create, archive), header CompanySwitcher (+ All companies, Super Admin link), /superadmin (Overview tiles + date presets, Customers table + search + detail sheet with grant/remove/suspend/reactivate + audit, Audit log tab, Excel export). Settings → Team now per company. No company selected → redirect to /companies.
- **Not yet built (later stages)**: trial, plans, Razorpay, landing page (Stage 2); Accountant role, invites, custom permissions, record history (Stage 3); bulk actions, invoice cancel/credit notes, quotations, suppliers (Stage 4); revenue monitoring, OTP, sessions/login history (Stage 5). Company delete not offered (archive only).


## v8 — Company logo + SaaS Stage 2 (trial, plans, Razorpay, landing, demo)
- **Logo**: companies.logo (data URL ≤ 400 KB, resized to 256px client-side). PUT/DELETE /api/company/logo (company admin). Shown in CompanySwitcher, bill/tax-invoice header (OrderBill). Settings → LogoCard.
- **Platform config** (db.platform_config id "main", lib/billing.get_config): plans [{id monthly 999/30d, quarterly 2600/90d, yearly 10999/365d}], gst_pct 18 (added on top), grace_days 0, trial_days 2, sac 997331, seller_* (name/GSTIN/address/state for subscription invoices), support_email/phone. GET /api/public/config (no auth). Super Admin GET/PUT /api/superadmin/config ("Plans & settings" tab).
- **Entitlement** (accounts.entitlement): kind none | trial | paid | complimentary, expires_at; `entitlement_active` = status active and (complimentary, or now ≤ expires_at + grace). Expired → companies not usable (402), data kept.
- **Trial**: auto-starts when the account is first created (first visit after verified sign-up); POST /api/billing/start-trial for older accounts. One per account (trial_used) and per email (db.trial_registry unique email).
- **Payments** (db.payments {id, account_id, plan_id, plan_name, days, base, gst_pct, gst, total, status created|paid|failed|cancelled|refunded, razorpay_order_id, razorpay_payment_id, method, invoice_no SUB-00001, period_start/end, paid_at, refunded_at}): POST /api/billing/checkout {plan_id} → Razorpay order (platform owner blocked 409; no keys → 503) → Checkout.js → POST /api/billing/verify (HMAC order|payment signature + GET /payments/{id} from Razorpay: order & amount must match, capture if authorized) → mark_paid (idempotent) → apply_plan (stacks after current paid/trial expiry). POST /billing/payments/{id}/failed|cancel. Webhook POST /api/billing/webhook (X-Razorpay-Signature HMAC with RAZORPAY_WEBHOOK_SECRET, dedupe by x-razorpay-event-id): payment.captured/order.paid → paid, payment.failed → failed, refund.* → refunded (access not auto-revoked). GET /api/billing, PUT /api/billing/details (buyer name/GSTIN/state), GET /api/billing/payments/{id}/receipt (CGST+SGST, or IGST when buyer state ≠ seller state).
- **Reminders**: cron `billing-reminders` daily 04:00 UTC → POST /api/cron/billing-reminders (Bearer WEBHOOK_CRON_SECRET) emails trial (≤1 day) / paid (≤3 days) expiries once per expiry (accounts.reminded_for).
- **Super Admin**: overview adds active trials/paid/expired, revenue (before GST), GST, collections, revenue by plan, pending/failed/refunds, renewal rate (platform owner & demo excluded); Payments tab (filter + Excel export); account sheet: Assign plan (no payment, not revenue) and Extend days.
- **Landing** /welcome (signed-out "/" redirects here): hero, features, demo CTA, pricing from config, FAQ, support contact. **Demo company** co-demo (account acc-demo, is_demo): seeded once at startup (lib/demo.py), every signed-in user can open it, all non-GET requests → 403; listed on /companies as "Explore demo", hidden from Super Admin customers.
- Frontend: /billing (status, plans, pay, details, history), /billing/receipt/:id (printable), header trial chip; lib/razorpay.ts.

## Stage 3 — Roles, permissions, WhatsApp invites, record history
- Company roles: admin | accountant | staff. Permissions (lib/auth.PERMS): view_costs, stock_edit, sales_delete, manufacturing,
  expenses, reports, purchases, settings, history. Admin = all. Accountant default = view_costs, expenses, reports, purchases, history.
  Staff default = none (billing/sales/services/customers/day close only). Admin can pick custom perms per member
  (memberships.perms list; null = role defaults). Backend enforces via `require_perm(...)`; CompanyOut.perms drives UI
  (AppShell `data-perms` + CSS classes `.owner-only` (view_costs), `.need-stock_edit`, `.need-sales_delete`; routes via `<RequirePerm>`).
- Invites: Settings → Team → "Invite on WhatsApp" (name, mobile, role) → db.invites {token, 7-day expiry, single use}.
  Link `/invite/:token` (public view; sign in/up, then "Join company"; pending token kept in localStorage `b2s.invite`).
  APIs: POST/GET /api/company/invites, DELETE /api/company/invites/{token}, GET /api/invites/{token}, POST /api/invites/{token}/accept.
- Record history: every write to a tenant collection (lib/tenant.ScopedCollection) logs to db.record_history
  {actor, collection, action, record_id, label, changes[{field, old, new}]}. GET /api/history (perm history) → /history page.

## Stage 4 — Bulk actions
- Stock and Bills pages: row checkboxes + select-all (visible/filtered rows), floating bulk bar: Export (Excel of selected),
  Print (/stock/print, /orders/print — ids passed via router state), Archive / Restore (soft flag `archived`; stock & ledgers untouched).
  APIs: POST /api/products/bulk-action, POST /api/orders/bulk-action {ids, action: archive|restore}; GET /api/products/export?ids=,
  GET /api/orders/export?ids=. Archived items are hidden from the active list and from low-stock alerts.

## Round 5 — Pricing split, quotations, stock setup, assets (furniture showroom upgrade)
- Sign-in: Emergent-managed Clerk, **email + password only** (Google removed via clerk_init sign_in=["email"]). Phone OTP NOT built (needs user's SMS provider + DLT).
- Pricing (lib/pricing.py ⇄ frontend/src/lib/pricing.ts `priceSplit`): base cost (excl. GST) × (1 + margin% + architect%) = selling price before GST;
  GST = product gst_pct ?? category gst ?? store default (max 40%); final price (MRP) = pre-GST + GST (rounded up if round_mrp).
  Multiplier mode = cost × multiplier before GST, GST on top. Fixed = final incl. GST. Raw materials have no MRP.
  StockRow adds gst_rate, selling_pre_gst, gst_amount, owner_margin_value, architect_value, loss_discount_pct, max_discount_allowed
  (= min(product max_discount_pct, break-even)). Staff see only the owner cap; cost-derived fields masked.
- Loss guard: sales/bills/quote-conversion below base cost → 409 "LOSS: …" unless allow_loss=true by company admin (note + history).
- Product fields: category, subcategory, location, architect_pct, max_discount_pct, hsn, gst_pct. Division "curtains" added.
- Settings masters: categories (with subcategories + optional margin/architect/GST defaults), units, locations, discount_categories,
  code_template tokens {PREFIX}{CAT}{DIV}{MRPBAND}{DISC}{SERIAL}, serial_digits, label_width_mm/height_mm, default_architect_pct.
  Main company prefix set to LDS, 3 digits (existing PRD- codes untouched).
- Codes unique across products + assets (lib/codes.py). Bulk: /products/bulk-codes (fill LDS001→), bulk-action set_location.
- Quotations (db.quotations, QT-0001): POST /quotations (no stock change), /convert → invoice (frozen, status converted, linked), /cancel.
- Customer profiles (db.customers): GSTIN validated, registered flag, discount category; auto-saved from bills/quotes by phone; OrderForm autofills on phone blur.
- Assets & catalogs (db.assets, codes {PREFIX}A0001 / {PREFIX}C0001), /lookup?code= (barcode), Discontinued page (products archived + assets discontinued), restore.
- Barcode labels page /labels (Code128 via jsbarcode, @page = label size).
- Expenses kind: expense | restock | withdrawal | investment (only "expense" counts in P&L/day close). GET /reports/cash-flow?month= → Profit in hand card.
- Production batches accept services[] {category, provider, amount, paid} included in unit cost.
- GST export adds B2B, B2C and GSTR-3B prep sheets (HSN summary existed).

## Round 6 — Purchase receiving, signature, customer drilldown
- Purchase orders: status sent(ordered) | partial | received | cancelled; lines.received_qty; supplier_bills[{bill_no,date,amount,received_on}].
  POST /purchase-orders/{id}/receive {lines[{product_id,qty}] (empty = all pending), supplier_bill_no, supplier_bill_date, bill_amount}
  → adds only received qty to stock, sets base cost to PO rate; duplicate supplier bill no. per supplier → 409; over-receipt → 400.
  POST /purchase-orders/{id}/cancel (received goods stay). Delete only when nothing received. Creating a PO never touches stock.
- Company signature: PUT/DELETE /api/company/signature (admin, data URL) → CompanyOut.signature; printed on invoice, bulk bill print, quotation.
- Customers page: ?q= prefilter + auto-open; detail tabs Invoices / Quotations / Payments. Daily closing has "Outstanding customer balances" linking there.

## Round 7 — Purchase GST register, mobile layout
- db.purchase_bills (tenant): one per supplier bill {supplier, supplier_key, supplier_gstin, bill_no, bill_date, igst, source po|scan, po_no,
  lines[{code,name,hsn,qty,unit,rate,taxable,gst_pct,tax}], taxable, cgst, sgst, igst_amount, total}. Written on PO receive (with bill no) and
  POST /products/bulk with `bill` header (scanned bill save). Duplicate (supplier, bill_no) → 409 on both paths.
- GET /api/reports/purchases?month= (perm reports) → register, ITC totals, output GST, indicative net payable, inward HSN summary;
  /reports/purchases/export → Excel (register, lines, HSN inward, ITC summary for GSTR-3B 4(A)(5)). Shown on the GST page.
- Mobile: header nav collapses into a menu button (<md, `mobile-menu-button` / `mobile-nav`); Stock shows cards on phones (`stock-card-*`);
  bill form footer wraps.

## Round 8 — Quotation WhatsApp, asset import, templates, account deletion
- Quotation view: WhatsApp button (customer phone) with line items + totals text.
- POST /api/assets/bulk {items: AssetIn[]} (stock_edit) — all-or-nothing, duplicate codes → 409, blank codes auto. Assets page "Import Excel"
  (uses /api/import/parse; columns Type, Code, Name, Category, Location, Related codes, Qty, Value, Note). Templates: /assets-template.csv,
  /raw-materials-template.csv, /stock-template.csv (now with Category, Subcategory, HSN, Unit, Location, Max Discount %). Import auto-maps those columns.
- POST /api/me/delete {confirm:"DELETE"}: owners with active companies → 409 (archive first); superadmin blocked; otherwise removes memberships,
  anonymises the user doc, deletes the Clerk user. Business records are retained. UI: Companies page → "Delete my account".

## Round 9 — Re-sign-up keeps your data (Google-only logins)
- Google sign-in is off, so old Google-only logins have no sign-in method. Fix path: delete the old login in Emergent Manage → Users & Auth (Live),
  then sign up again at /sign-up with the same email + password.
- lib/auth.current_user → `_adopt_previous_logins` on first sign-in: for every older login with the same *verified* email that Clerk reports as gone
  (404 — deleted, or a preview login copied into Live), moves accounts.owner_user_id, memberships, marks the old users doc merged_into/deleted_at, audits "login.adopt".
  Logins that still exist are never taken over. get_or_create_account prefers the platform-owner / oldest account when a person owns several.

## Round 10 — Test-login reset (fresh re-registration)
- lib/login_reset.py: plan_reset(email) (read-only) / execute_reset(email, actor). For one email: Clerk logins (looked up by email), users docs
  (soft: email cleared, deleted_at, reset_of), owned accounts (deleted) + their companies with every TENANT_COLLECTIONS record, record_history,
  invites, memberships; its staff seats elsewhere; trial_registry entry; non-paid payments. Blocked (409): ADMIN_EMAIL / platform-owner account,
  migrated_default company, paid/refunded payments. Audited "login.reset". Company names are NOT unique (no name check exists).
- ONE_TIME_RESETS = ["livabledesignstudio@gmail.com"]: runs once per environment at startup (db.maintenance_runs id "login-reset:<email>").
- Super Admin → Logins tab: GET /api/superadmin/logins/google-only (Clerk users with Google and no password), GET /logins/reset-plan?email=,
  POST /logins/reset {email, confirm:"RESET"}.
- ClerkAuthProvider `localization.unstable__errors`: clear messages for form_password_pwned(__sign_in) and form_identifier_exists__email_address
  (breach check itself stays on). Sign-in is email + password only (Google off).
