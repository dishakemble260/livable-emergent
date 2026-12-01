from typing import Literal, Optional

from pydantic import BaseModel, Field


class Me(BaseModel):
    user_id: str
    email: str = ""
    name: str = ""
    platform_role: str = "user"  # superadmin | user


class Entitlement(BaseModel):
    kind: str = "none"  # none | complimentary (Stage 2: trial | paid)
    note: str = ""
    granted_by: str = ""
    granted_at: str = ""
    expires_at: Optional[str] = None


class AccountOut(BaseModel):
    id: str
    name: str
    owner_email: str = ""
    status: str = "active"
    entitlement: Entitlement = Entitlement()
    entitled: bool
    is_platform_owner: bool = False
    created_at: str = ""


class CompanyOut(BaseModel):
    id: str
    name: str
    account_id: str
    role: str  # my role here: admin | accountant | staff
    perms: list[str] = []  # what I may do here (see lib/auth.PERMS)
    is_mine: bool  # I own the account this company belongs to
    archived: bool = False
    usable: bool  # account active + entitled and company not archived
    is_demo: bool = False
    logo: str = ""  # small data: URL (≤ 300 KB)
    signature: str = ""  # scanned authorised signature (data: URL) printed on invoices
    created_at: str = ""


class CompanyCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)


class CompanyUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    archived: Optional[bool] = None


class MemberOut(BaseModel):
    user_id: str
    email: str = ""
    name: str = ""
    role: str
    is_account_owner: bool = False
    perms: list[str] = []  # effective permissions
    custom_perms: bool = False  # True when the admin picked permissions by hand


class MemberAdd(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    role: Literal["admin", "accountant", "staff"] = "staff"


class MemberRole(BaseModel):
    role: Literal["admin", "accountant", "staff"]
    perms: Optional[list[str]] = None  # None = the role's default permissions


# ---- Super Admin
class SaOverview(BaseModel):
    customers: int
    complimentary: int
    entitled: int
    not_activated: int
    suspended: int
    companies_active: int
    companies_archived: int
    users_total: int
    new_registrations: int  # accounts created in the date range
    new_companies: int
    active_trials: int
    active_paid: int
    expired: int
    revenue_total: float  # paid in range, before GST
    gst_collected: float
    collections: float  # incl. GST
    revenue_by_plan: dict[str, float]
    pending_payments: int
    failed_payments: int
    refunded_payments: int
    refunded_amount: float
    renewal_rate: float  # % of paying customers who paid more than once
    date_from: str
    date_to: str


class SaAccountRow(BaseModel):
    id: str
    name: str
    owner_email: str
    status: str
    entitlement: str
    is_platform_owner: bool
    companies: int
    users: int
    created_at: str


class SaCompanyRow(BaseModel):
    id: str
    name: str
    archived: bool
    members: int
    created_at: str


class AuditRow(BaseModel):
    id: str
    at: str
    actor_email: str
    action: str
    target_type: str
    target_id: str
    account_id: str = ""
    detail: str = ""


class SaAccountDetail(BaseModel):
    account: SaAccountRow
    entitlement: Entitlement
    companies: list[SaCompanyRow]
    audit: list[AuditRow]


class LogoIn(BaseModel):
    data_url: str = Field(pattern=r"^data:image/(png|jpeg|webp);base64,", max_length=400_000)


class SaEntitlementIn(BaseModel):
    kind: Literal["complimentary", "none"]
    note: str = Field("", max_length=300)


class SaStatusIn(BaseModel):
    status: Literal["active", "suspended"]
    reason: str = Field("", max_length=300)


class DeleteMe(BaseModel):
    confirm: str = Field("", max_length=10)  # must be "DELETE"


class ResetLogin(BaseModel):
    clerk_user_id: str
    methods: list[str]


class ResetCompany(BaseModel):
    id: str
    name: str
    records: int
    migrated_default: bool = False


class LoginResetPlan(BaseModel):
    email: str
    clerk_logins: list[ResetLogin]
    app_users: int
    accounts: list[str]
    companies: list[ResetCompany]
    other_memberships: int
    trial_registered: bool
    blocked: str = ""
    done: bool = False


class LoginResetIn(BaseModel):
    email: str
    confirm: str


class GoogleOnlyLogin(BaseModel):
    clerk_user_id: str
    email: str
    methods: list[str]
