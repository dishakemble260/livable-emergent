// Hand-written mirrors of the backend Pydantic models (backend/models/*.py). Keep in sync.

export type FormulaMode = "multiplier" | "gst_margin";
export type PricingMode = "default" | "multiplier" | "gst_margin" | "fixed";
export type BillModel = "gemini" | "openai" | "claude";

// models/settings.py
export interface Settings {
  default_mode: FormulaMode;
  default_gst_pct: number;
  default_margin_pct: number;
  default_multiplier: number;
  round_mrp: boolean;
  code_prefix: string;
  currency: string;
  report_email: string;
  monthly_report_enabled: boolean;
  shop_name: string;
  shop_phone: string;
  shop_address: string;
  gstin: string;
  service_gst_pct: number;
  service_sac: string;
  default_architect_pct: number;
  code_template: string;
  serial_digits: number;
  categories: CategoryDef[];
  units: string[];
  locations: string[];
  discount_categories: DiscountCategory[];
  label_width_mm: number;
  label_height_mm: number;
}

export interface CategoryDef {
  name: string;
  division: string;
  subcategories: string[];
  margin_pct?: number | null;
  architect_pct?: number | null;
  gst_pct?: number | null;
}

export interface DiscountCategory {
  name: string;
  pct: number;
}

export interface Today {
  date: string;
}

// models/product.py
export type Division = "trade" | "fabric" | "wallpaper" | "curtains" | "manufacturing";
export type Kind = "goods" | "raw_material" | "finished";

export interface RecipeLine {
  product_id: string;
  qty_per_unit: number;
}

export interface Recipe {
  materials: RecipeLine[];
  labour_per_unit: number;
  overhead_per_unit: number;
}

export interface ProductInput {
  code: string;
  item_code: string;
  name: string;
  in_qty: number;
  base_cost: number;
  pricing_mode: PricingMode;
  gst_pct: number | null;
  margin_pct: number | null;
  multiplier: number | null;
  fixed_mrp: number | null;
  division: Division;
  unit: string;
  kind: Kind;
  roll_sqft?: number | null;
  recipe?: Recipe | null;
  min_stock?: number | null;
  hsn?: string;
  supplier?: string;
  architect_pct?: number | null;
  max_discount_pct?: number | null;
  category?: string;
  subcategory?: string;
  location?: string;
}

export type ProductUpdate = Partial<ProductInput>;

export interface StockRow extends ProductInput {
  id: string;
  archived: boolean;
  created_at: string;
  mrp: number;
  formula_label: string;
  gst_rate: number;
  selling_pre_gst: number;
  gst_amount: number;
  owner_margin_value: number;
  architect_value: number;
  loss_discount_pct: number;
  max_discount_allowed: number;
  sold_qty: number;
  used_qty: number;
  closing_qty: number;
  investment_value: number;
  closing_value: number;
  sold_value: number;
  cost_of_sold: number;
  profit: number;
  discount_given: number;
  low_stock: boolean;
}

export interface BulkResult {
  created: number;
  restocked: number;
  codes: string[];
}

export interface NextCodes {
  codes: string[];
}

export interface Summary {
  product_count: number;
  total_in_qty: number;
  total_sold_qty: number;
  closing_qty: number;
  investment_value: number;
  closing_value: number;
  sold_value: number;
  cost_of_sold: number;
  profit: number;
  discount_given: number;
  sales_count: number;
}

export interface OkResult {
  ok: boolean;
}

// models/sale.py
export interface SaleCreate {
  product_id: string;
  qty: number;
  date?: string | null;
  selling_price?: number | null;
  discount_pct?: number | null;
  note?: string;
}

export interface Sale {
  id: string;
  product_id: string;
  product_code: string;
  product_name: string;
  date: string;
  qty: number;
  mrp: number;
  selling_price: number;
  discount_pct: number;
  discount_amount: number;
  revenue: number;
  cost: number;
  profit: number;
  note: string;
  order_id: string;
  created_at: string;
}

// models/bill.py
export interface BillItem {
  item_code: string;
  name: string;
  qty: number;
  base_cost: number;
  gst_pct: number | null;
  bill_mrp: number | null;
}

export interface BillExtractResult {
  supplier: string;
  bill_no: string;
  bill_date: string;
  items: BillItem[];
  model_used: string;
}

export type SheetCell = string | number | boolean | null;

export interface ExcelParseResult {
  filename: string;
  columns: string[];
  rows: Record<string, SheetCell>[];
  mapping: Record<string, string | null>;
}

// models/auth.py
export type CompanyRole = "admin" | "accountant" | "staff";

export interface Me {
  user_id: string;
  email: string;
  name: string;
  platform_role: "superadmin" | "user";
}

export interface Entitlement {
  kind: string;
  note: string;
  granted_by: string;
  granted_at: string;
  expires_at: string | null;
}

export interface AccountOut {
  id: string;
  name: string;
  owner_email: string;
  status: string;
  entitlement: Entitlement;
  entitled: boolean;
  is_platform_owner: boolean;
  created_at: string;
}

export interface CompanyOut {
  id: string;
  name: string;
  account_id: string;
  role: CompanyRole;
  perms: string[];
  is_mine: boolean;
  archived: boolean;
  usable: boolean;
  is_demo: boolean;
  logo: string;
  signature: string;
  created_at: string;
}

export interface CompanyCreate {
  name: string;
}

export interface CompanyUpdate {
  name?: string | null;
  archived?: boolean | null;
}

export interface MemberOut {
  user_id: string;
  email: string;
  name: string;
  role: CompanyRole;
  is_account_owner: boolean;
  perms: string[];
  custom_perms: boolean;
}

export interface MemberAdd {
  email: string;
  role: CompanyRole;
}

export interface MemberRole {
  role: CompanyRole;
  perms?: string[] | null;
}

// ---- Stage 3/4: invites, permissions, history, bulk actions (models/team.py)
export interface PermInfo {
  key: string;
  label: string;
}

export interface PermCatalog {
  perms: PermInfo[];
  roles: Record<string, string[]>;
}

export interface InviteCreate {
  name: string;
  phone: string;
  role: CompanyRole;
}

export interface InviteOut {
  token: string;
  company_id: string;
  company_name: string;
  name: string;
  phone: string;
  role: CompanyRole;
  status: "pending" | "used" | "expired" | "revoked";
  created_by_name: string;
  created_at: string;
  expires_at: string;
  used_by_email: string;
}

export interface InvitePublic {
  company_name: string;
  name: string;
  role: CompanyRole;
  invited_by: string;
  status: "pending" | "used" | "expired" | "revoked";
}

export interface InviteAccepted {
  company_id: string;
  company_name: string;
  role: CompanyRole;
}

export interface HistoryChange {
  field: string;
  old: string;
  new: string;
}

export interface HistoryRow {
  id: string;
  at: string;
  actor_name: string;
  actor_email: string;
  collection: string;
  action: "create" | "update" | "delete" | "update_many" | "delete_many";
  record_id: string;
  label: string;
  changes: HistoryChange[];
  count: number;
}

export interface BulkAction {
  ids: string[];
  action: "archive" | "restore" | "set_location";
  value?: string;
}

export interface BulkActionResult {
  changed: number;
}

export interface SaOverview {
  customers: number;
  complimentary: number;
  entitled: number;
  not_activated: number;
  suspended: number;
  companies_active: number;
  companies_archived: number;
  users_total: number;
  new_registrations: number;
  new_companies: number;
  active_trials: number;
  active_paid: number;
  expired: number;
  revenue_total: number;
  gst_collected: number;
  collections: number;
  revenue_by_plan: Record<string, number>;
  pending_payments: number;
  failed_payments: number;
  refunded_payments: number;
  refunded_amount: number;
  renewal_rate: number;
  date_from: string;
  date_to: string;
}

export interface SaAccountRow {
  id: string;
  name: string;
  owner_email: string;
  status: string;
  entitlement: string;
  is_platform_owner: boolean;
  companies: number;
  users: number;
  created_at: string;
}

export interface SaCompanyRow {
  id: string;
  name: string;
  archived: boolean;
  members: number;
  created_at: string;
}

export interface AuditRow {
  id: string;
  at: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_id: string;
  account_id: string;
  detail: string;
}

export interface SaAccountDetail {
  account: SaAccountRow;
  entitlement: Entitlement;
  companies: SaCompanyRow[];
  audit: AuditRow[];
}

export interface SaEntitlementIn {
  kind: "complimentary" | "none";
  note: string;
}

export interface SaStatusIn {
  status: "active" | "suspended";
  reason: string;
}

// Frontend-only: a row in the bill / excel review grid before it is saved.
export interface DraftItem extends ProductInput {
  key: string;
  bill_mrp: number | null;
}

// models/ops.py
export type ServiceDivision = "fabric" | "wallpaper" | "curtains" | "trade" | "manufacturing";
export type ExpenseDivision = "general" | Division;

export interface ServiceCreate {
  division: ServiceDivision;
  service_type: string;
  date?: string | null;
  qty: number;
  unit: string;
  rate: number;
  discount_pct: number;
  labour_cost: number;
  customer: string;
  note: string;
}

export interface ServiceJob extends ServiceCreate {
  id: string;
  date: string;
  gross: number;
  discount_amount: number;
  amount: number;
  profit: number;
  order_id: string;
  created_at: string;
}

export interface MaterialUseIn {
  product_id: string;
  qty: number;
}

export interface MaterialUse {
  product_id: string;
  code: string;
  name: string;
  unit: string;
  qty: number;
  unit_cost: number;
  cost: number;
}

export interface ProductionCreate {
  date?: string | null;
  finished_product_id: string;
  qty_produced: number;
  materials: MaterialUseIn[];
  labour_cost: number;
  overhead_cost: number;
  services?: ServiceCost[];
  note: string;
}

export interface ServiceCost {
  category: string;
  provider: string;
  amount: number;
  paid: number;
}

export interface ProductionBatch {
  id: string;
  date: string;
  finished_product_id: string;
  finished_code: string;
  finished_name: string;
  finished_unit: string;
  qty_produced: number;
  materials: MaterialUse[];
  material_cost: number;
  labour_cost: number;
  overhead_cost: number;
  services: ServiceCost[];
  services_cost: number;
  total_cost: number;
  unit_cost: number;
  note: string;
  created_at: string;
}

export interface ExpenseCreate {
  date?: string | null;
  category: string;
  division: ExpenseDivision;
  amount: number;
  note: string;
  kind?: ExpenseKind;
}

export type ExpenseKind = "expense" | "withdrawal" | "investment" | "restock";

export interface CashFlow {
  period: string;
  received: number;
  expense: number;
  withdrawal: number;
  investment: number;
  restock: number;
  remaining: number;
  accounting_profit: number;
  by_category: Record<string, number>;
}

export interface Expense extends ExpenseCreate {
  id: string;
  date: string;
  created_at: string;
}

export interface PnlRow {
  period: string;
  sales_revenue: number;
  cost_of_goods: number;
  goods_profit: number;
  discount_given: number;
  service_income: number;
  service_cost: number;
  service_profit: number;
  expenses: number;
  net_profit: number;
  sold_qty: number;
}

export interface DivisionSummary {
  division: Division;
  product_count: number;
  closing_qty: number;
  closing_value: number;
  investment_value: number;
  sales_revenue: number;
  goods_profit: number;
  discount_given: number;
  service_income: number;
  service_profit: number;
  expenses: number;
  net_profit: number;
}

export interface PnlReport {
  period_type: "month" | "year";
  year: number | null;
  division: string;
  rows: PnlRow[];
  totals: PnlRow;
  divisions: DivisionSummary[];
  general_expenses: number;
}

export type InsightModel = "opus" | "sonnet" | "luna";

export interface InsightRequest {
  models: InsightModel[];
  question: string;
  year?: number | null;
}

export interface InsightAnswer {
  model: InsightModel;
  model_name: string;
  status: "pending" | "done" | "error";
  text: string;
  error: string;
  seconds: number;
}

export interface InsightRun {
  id: string;
  question: string;
  status: "running" | "done";
  answers: InsightAnswer[];
  kind: "manual" | "monthly";
  period: string;
  email_to: string;
  email_status: string;
  created_at: string;
}

export interface MonthlyTrigger {
  started: boolean;
  period: string;
  run_id: string;
  message: string;
}

// customer bills
export interface OrderGoodsIn {
  product_id: string;
  qty: number;
  discount_pct: number;
}

export interface OrderServiceIn {
  division: ServiceDivision;
  service_type: string;
  qty: number;
  unit: string;
  rate: number;
  discount_pct: number;
  labour_cost: number;
  note: string;
}

export interface OrderCreate {
  customer_name: string;
  customer_phone: string;
  date?: string | null;
  goods: OrderGoodsIn[];
  services: OrderServiceIn[];
  advance_paid: number;
  advance_mode: PaymentMode;
  note: string;
  due_date: string;
  gst_invoice: boolean;
  gst_mode: "inclusive" | "exclusive";
  igst: boolean;
  customer_gstin: string;
  discount_category?: string;
  allow_loss?: boolean;
}

// ---- models/sales_docs.py
export interface CustomerProfileIn {
  name: string;
  phone: string;
  registered: boolean;
  gstin: string;
  address: string;
  discount_category: string;
}

export interface CustomerProfile extends CustomerProfileIn {
  id: string;
  created_at: string;
}

export interface QuotationCreate extends OrderCreate {
  valid_till: string;
}

export interface Quotation {
  id: string;
  quote_no: string;
  date: string;
  status: "open" | "converted" | "cancelled" | "converting";
  valid_till: string;
  request: OrderCreate;
  preview: Order;
  order_id: string;
  order_bill_no: string;
  converted_at: string;
  created_at: string;
}

export interface QuoteConvert {
  advance_paid: number;
  advance_mode: PaymentMode;
  allow_loss: boolean;
}

export type AssetKind = "asset" | "catalog";

export interface AssetIn {
  kind: AssetKind;
  code: string;
  name: string;
  category: string;
  location: string;
  related: string;
  qty: number;
  value: number;
  note: string;
}

export interface Asset extends AssetIn {
  id: string;
  status: "active" | "discontinued";
  created_at: string;
}

export interface LookupResult {
  type: "product" | "asset" | "catalog";
  id: string;
  code: string;
  name: string;
  status: string;
}

export interface CodeAssign {
  id: string;
  code: string;
}

export type OrderStatus = "pending" | "ready" | "delivered";

export type PaymentMode = "cash" | "upi" | "card" | "bank";

export interface Payment {
  id: string;
  date: string;
  amount: number;
  note: string;
  mode: PaymentMode;
}

export interface PaymentCreate {
  amount: number;
  date?: string | null;
  note: string;
  mode: PaymentMode;
}

export interface CustomerSummary {
  key: string;
  name: string;
  phone: string;
  bills: number;
  total_billed: number;
  total_paid: number;
  balance: number;
  last_date: string;
  pending_deliveries: number;
  order_ids: string[];
}

export interface OrderLine {
  kind: "goods" | "service";
  ref_id: string;
  code: string;
  description: string;
  qty: number;
  unit: string;
  rate: number;
  discount_pct: number;
  discount_amount: number;
  amount: number;
  hsn: string;
  gst_pct: number;
  taxable: number;
  tax: number;
  line_total: number;
}

export interface Order {
  id: string;
  bill_no: string;
  date: string;
  customer_name: string;
  customer_phone: string;
  lines: OrderLine[];
  goods_total: number;
  service_total: number;
  discount_total: number;
  grand_total: number;
  advance_paid: number;
  balance: number;
  note: string;
  due_date: string;
  status: OrderStatus;
  delivered_on: string;
  gst_invoice: boolean;
  gst_mode: "inclusive" | "exclusive";
  igst: boolean;
  customer_gstin: string;
  taxable_total: number;
  cgst: number;
  sgst: number;
  igst_amount: number;
  tax_total: number;
  payments: Payment[];
  paid_total: number;
  archived: boolean;
  created_at: string;
}

/** Frontend-only: router state used to prefill a new bill (e.g. from the wallpaper calculator). */
export interface OrderPrefill {
  goods?: OrderGoodsIn[];
  services?: OrderServiceIn[];
  note?: string;
}

// models/closing.py — GST summary
export interface GstTotals {
  period: string;
  invoices: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
  invoice_value: number;
}

export interface GstYear {
  year: number;
  months: GstTotals[];
  totals: GstTotals;
}

export interface GstInvoiceRow {
  order_id: string;
  bill_no: string;
  date: string;
  customer: string;
  gstin: string;
  type: string;
  supply: string;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
  invoice_value: number;
}

export interface GstHsnRow {
  hsn: string;
  description: string;
  gst_pct: number;
  qty: number;
  unit: string;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
}

export interface GstMonth {
  period: string;
  invoices: GstInvoiceRow[];
  hsn: GstHsnRow[];
  totals: GstTotals;
  b2b_count: number;
  b2c_count: number;
  non_gst_bills: number;
}

// models/closing.py — daily closing
export interface ModeTotal {
  mode: string;
  amount: number;
  count: number;
}

export interface DailyPayment {
  order_id: string;
  bill_no: string;
  customer: string;
  mode: string;
  amount: number;
  note: string;
}

export interface DailyBill {
  order_id: string;
  bill_no: string;
  customer: string;
  grand_total: number;
  balance: number;
  gst_invoice: boolean;
}

export interface DailyDelivery {
  order_id: string;
  bill_no: string;
  customer: string;
  due_date: string;
}

export interface DailyClosing {
  date: string;
  collections: ModeTotal[];
  collected_total: number;
  payments: DailyPayment[];
  bills: DailyBill[];
  billed_total: number;
  deliveries: DailyDelivery[];
  due_pending: number;
  counter_sales_count: number;
  counter_sales_total: number;
  expenses_total: number;
}

// models/purchase.py
export interface PurchaseLineIn {
  product_id: string;
  qty: number;
  rate?: number | null;
}

export interface PurchaseOrderCreate {
  supplier: string;
  supplier_phone: string;
  note: string;
  lines: PurchaseLineIn[];
}

export interface PurchaseLine {
  product_id: string;
  code: string;
  name: string;
  unit: string;
  qty: number;
  rate: number;
  amount: number;
  received_qty: number;
}

export interface PurchaseOrder {
  id: string;
  po_no: string;
  date: string;
  supplier: string;
  supplier_phone: string;
  note: string;
  lines: PurchaseLine[];
  total: number;
  status: "sent" | "partial" | "received" | "cancelled";
  received_on: string;
  supplier_bills: SupplierBill[];
  created_at: string;
}

export interface SupplierInfo {
  name: string;
  phone: string;
}

// models/billing.py
export interface Plan {
  id: string;
  name: string;
  price: number;
  days: number;
}

export interface PlatformConfig {
  plans: Plan[];
  gst_pct: number;
  grace_days: number;
  trial_days: number;
  sac: string;
  seller_name: string;
  seller_gstin: string;
  seller_address: string;
  seller_state: string;
  support_email: string;
  support_phone: string;
}

export interface PublicConfig {
  plans: Plan[];
  gst_pct: number;
  trial_days: number;
  support_email: string;
  support_phone: string;
  payments_enabled: boolean;
}

export interface BillingDetails {
  business_name: string;
  gstin: string;
  state: string;
}

export type PaymentStatus = "created" | "paid" | "failed" | "cancelled" | "refunded";

export interface PaymentOut {
  id: string;
  account_id: string;
  plan_id: string;
  plan_name: string;
  days: number;
  base: number;
  gst_pct: number;
  gst: number;
  total: number;
  status: PaymentStatus;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  method: string;
  invoice_no: string;
  failure_reason: string;
  created_at: string;
  paid_at: string;
  refunded_at: string;
  period_start: string;
  period_end: string;
}

export interface BillingOut {
  kind: string;
  plan_name: string;
  started_at: string;
  expires_at: string | null;
  active: boolean;
  status: string;
  trial_available: boolean;
  is_platform_owner: boolean;
  payments_enabled: boolean;
  details: BillingDetails;
  payments: PaymentOut[];
}

export interface CheckoutIn {
  plan_id: string;
}

export interface CheckoutOut {
  payment_id: string;
  key_id: string;
  order_id: string;
  amount_paise: number;
  currency: string;
  name: string;
  description: string;
  prefill_email: string;
}

export interface VerifyIn {
  payment_id: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface ReceiptOut {
  payment: PaymentOut;
  seller_name: string;
  seller_gstin: string;
  seller_address: string;
  seller_state: string;
  support_email: string;
  support_phone: string;
  sac: string;
  buyer_name: string;
  buyer_email: string;
  buyer_gstin: string;
  buyer_state: string;
  cgst: number;
  sgst: number;
  igst: number;
}

export interface SaPaymentRow extends PaymentOut {
  account_name: string;
  owner_email: string;
  companies: string;
  renewal: string;
}

export interface LogoIn {
  data_url: string;
}

export interface SupplierBill {
  bill_no: string;
  date: string;
  amount: number;
  received_on: string;
}

export interface ReceiveIn {
  lines: { product_id: string; qty: number }[];
  supplier_bill_no: string;
  supplier_bill_date: string;
  bill_amount: number;
  supplier_gstin?: string;
  igst?: boolean;
}

// ---- models/purchase_bill.py + BulkBillHeader (models/product.py)
export interface BulkBillHeader {
  supplier: string;
  supplier_gstin: string;
  bill_no: string;
  bill_date: string;
  igst: boolean;
}

export interface PurchaseBillLine {
  code: string;
  name: string;
  hsn: string;
  qty: number;
  unit: string;
  rate: number;
  taxable: number;
  gst_pct: number;
  tax: number;
}

export interface PurchaseBill extends BulkBillHeader {
  id: string;
  source: "po" | "scan";
  po_no: string;
  lines: PurchaseBillLine[];
  taxable: number;
  cgst: number;
  sgst: number;
  igst_amount: number;
  total: number;
  created_at: string;
}

export interface PurchaseRegister {
  period: string;
  bills: PurchaseBill[];
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total_itc: number;
  output_tax: number;
  net_payable: number;
  hsn: { hsn: string; taxable: number; tax: number }[];
}

export interface ResetLogin { clerk_user_id: string; methods: string[] }
export interface ResetCompany { id: string; name: string; records: number; migrated_default: boolean }
export interface LoginResetPlan {
  email: string;
  clerk_logins: ResetLogin[];
  app_users: number;
  accounts: string[];
  companies: ResetCompany[];
  other_memberships: number;
  trial_registered: boolean;
  blocked: string;
  done: boolean;
}
export interface GoogleOnlyLogin { clerk_user_id: string; email: string; methods: string[] }
