from typing import Literal, Optional

from pydantic import BaseModel, Field


class Plan(BaseModel):
    id: str = Field(pattern=r"^[a-z0-9_-]{2,20}$")
    name: str = Field(min_length=1, max_length=40)
    price: float = Field(gt=0)  # before GST, INR
    days: int = Field(gt=0, le=3660)


class PlatformConfig(BaseModel):
    plans: list[Plan]
    gst_pct: float = Field(18, ge=0, le=28)
    grace_days: int = Field(0, ge=0, le=60)
    trial_days: int = Field(2, ge=0, le=60)
    sac: str = Field("997331", max_length=12)  # SAC on subscription invoices
    seller_name: str = Field("Bill2Stock", max_length=100)
    seller_gstin: str = Field("", max_length=15)
    seller_address: str = Field("", max_length=300)
    seller_state: str = Field("", max_length=40)
    support_email: str = Field("", max_length=120)
    support_phone: str = Field("", max_length=20)


class PublicConfig(BaseModel):
    plans: list[Plan]
    gst_pct: float
    trial_days: int
    support_email: str
    support_phone: str
    payments_enabled: bool


class BillingDetails(BaseModel):
    business_name: str = Field("", max_length=100)
    gstin: str = Field("", max_length=15)
    state: str = Field("", max_length=40)


class PaymentOut(BaseModel):
    id: str
    account_id: str
    plan_id: str
    plan_name: str
    days: int
    base: float
    gst_pct: float
    gst: float
    total: float
    status: Literal["created", "paid", "failed", "cancelled", "refunded"]
    razorpay_order_id: str = ""
    razorpay_payment_id: str = ""
    method: str = ""
    invoice_no: str = ""
    failure_reason: str = ""
    created_at: str
    paid_at: str = ""
    refunded_at: str = ""
    period_start: str = ""
    period_end: str = ""


class BillingOut(BaseModel):
    kind: str  # none | trial | paid | complimentary
    plan_name: str = ""
    started_at: str = ""
    expires_at: Optional[str] = None
    active: bool
    status: str
    trial_available: bool
    is_platform_owner: bool
    payments_enabled: bool
    details: BillingDetails
    payments: list[PaymentOut]


class CheckoutIn(BaseModel):
    plan_id: str


class CheckoutOut(BaseModel):
    payment_id: str
    key_id: str
    order_id: str
    amount_paise: int
    currency: str
    name: str
    description: str
    prefill_email: str


class VerifyIn(BaseModel):
    payment_id: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class FailIn(BaseModel):
    reason: str = Field("", max_length=300)


class ReceiptOut(BaseModel):
    payment: PaymentOut
    seller_name: str
    seller_gstin: str
    seller_address: str
    seller_state: str
    support_email: str
    support_phone: str
    sac: str
    buyer_name: str
    buyer_email: str
    buyer_gstin: str
    buyer_state: str
    cgst: float
    sgst: float
    igst: float


# ---- Super Admin
class SaPaymentRow(PaymentOut):
    account_name: str = ""
    owner_email: str = ""
    companies: str = ""
    renewal: str = ""  # "new" | "renewal"


class SaPlanIn(BaseModel):
    plan_id: str
    note: str = Field("", max_length=300)


class SaExtendIn(BaseModel):
    days: int = Field(gt=0, le=3660)
    note: str = Field("", max_length=300)
