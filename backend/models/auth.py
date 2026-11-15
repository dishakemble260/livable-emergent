from pydantic import BaseModel


class Member(BaseModel):
    user_id: str
    email: str = ""
    name: str = ""
    role: str


class UsersList(BaseModel):
    roles: list[str]  # roles the caller may grant
    users: list[Member]


class RoleIn(BaseModel):
    role: str
