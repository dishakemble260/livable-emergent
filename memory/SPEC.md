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
