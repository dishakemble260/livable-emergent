"""Stage 3 – invites by WhatsApp link, permission catalogue, record history. Stage 4 – bulk actions."""

from typing import Literal

from pydantic import BaseModel, Field


class PermInfo(BaseModel):
    key: str
    label: str


class PermCatalog(BaseModel):
    perms: list[PermInfo]
    roles: dict[str, list[str]]  # role → default permissions


class InviteCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    phone: str = Field(min_length=10, max_length=20)
    role: Literal["admin", "accountant", "staff"] = "staff"


class InviteOut(BaseModel):
    token: str
    company_id: str
    company_name: str
    name: str
    phone: str
    role: str
    status: str  # pending | used | expired | revoked
    created_by_name: str = ""
    created_at: str
    expires_at: str
    used_by_email: str = ""


class InvitePublic(BaseModel):
    company_name: str
    name: str
    role: str
    invited_by: str
    status: str  # pending | used | expired | revoked


class InviteAccepted(BaseModel):
    company_id: str
    company_name: str
    role: str


class HistoryChange(BaseModel):
    field: str
    old: str = ""
    new: str = ""


class HistoryRow(BaseModel):
    id: str
    at: str
    actor_name: str = ""
    actor_email: str = ""
    collection: str
    action: str  # create | update | delete | update_many | delete_many
    record_id: str = ""
    label: str = ""
    changes: list[HistoryChange] = []
    count: int = 1


class BulkAction(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=2000)
    action: Literal["archive", "restore", "set_location"]
    value: str = Field("", max_length=60)  # location for set_location


class CodeAssign(BaseModel):
    id: str
    code: str = Field(min_length=1, max_length=40)


class BulkCodes(BaseModel):
    items: list[CodeAssign] = Field(min_length=1, max_length=2000)


class BulkActionResult(BaseModel):
    changed: int
