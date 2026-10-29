from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    pin: str = Field(min_length=1, max_length=12)


class PinChange(BaseModel):
    current_pin: str = Field(min_length=1, max_length=12)
    new_pin: str = Field(pattern=r"^\d{4,8}$")


class Me(BaseModel):
    authenticated: bool
