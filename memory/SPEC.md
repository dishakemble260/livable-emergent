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

## MRP formula (backend/lib/pricing.py ≡ frontend/src/lib/pricing.ts)
pricing_mode per product: `default` (store settings entirely), `multiplier` (cost × m), `gst_margin` (cost × (1+gst/100) × (1+margin/100)), `fixed` (fixed_mrp). Null per-product params fall back to store defaults. If round_mrp → ceil to whole number.

## Data model (Mongo)
- settings {id:"global", default_mode, default_gst_pct, default_margin_pct, default_multiplier, round_mrp, code_prefix, currency}
- products {id, code (unique), item_code, name, in_qty, base_cost, pricing_mode, gst_pct, margin_pct, multiplier, fixed_mrp, created_at}
- sales {id, product_id, product_code, product_name, date, qty, mrp, selling_price, discount_pct, discount_amount, revenue, cost, profit, note, created_at}
- auth {id:"pin", hash} (absent → APP_PIN env, default 1234)
Derived per product: sold_qty, closing_qty = in_qty − sold, investment = cost × in_qty, sold_value = Σrevenue, profit = Σrevenue − Σcost, discount_given = Σ(mrp − price) × qty.
Sale qty > closing → 400. Bulk: existing code → restock (in_qty += qty, base_cost updated).

## Auth
Single owner PIN → `POST /api/auth/login {pin}` sets httpOnly cookie `stock_session` (JWT). All other /api routes require it (401 otherwise). Default PIN **1234**.

## Seed (backend/seed.py, idempotent — only if products empty)
PRD-0001 Cotton Kurta (default, 20 in, cost 350), PRD-0002 Leggings (×2.5, 40, 120), PRD-0003 Dupatta (5% GST + 60%, 25, 180), PRD-0004 Silk Saree (fixed 3499, 8, 1800), PRD-0005 Kids T-Shirt (default, 30, 95); 5 sales.
Second pass `seed_divisions()` (runs only if no fabric/wallpaper/manufacturing product exists): PRD-0101/0102 fabrics (mtr), PRD-0103 curtain hooks (trade, pcs), PRD-0201/0202 wallpapers (sqft), PRD-0301 foam (raw, kg), PRD-0302 zipper (raw, pcs), PRD-0303 cushion cover (finished; one batch of 40 @ ₹142.50 → MRP ₹314); 6 sales, 3 service jobs, 4 expenses (Rent 15,000 + Electricity 2,300 general; Tailor wages 3,000 fabric; Machine maintenance 800 manufacturing).
PRD-0006…0013 are the user's own items (tiles); never touch them.
