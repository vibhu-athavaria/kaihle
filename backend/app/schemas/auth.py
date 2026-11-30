"""Authentication Pydantic schemas."""

import uuid
from typing import Any

from pydantic import BaseModel, EmailStr, Field, model_validator


class RegisterRequest(BaseModel):
    email: EmailStr | None = None
    username: str | None = Field(default=None, min_length=3, max_length=100)
    password: str
    role: str
    school_id: uuid.UUID | None = None
    first_name: str
    last_name: str

    @model_validator(mode="after")
    def validate_email_or_username(self) -> "RegisterRequest":
        if not self.email and not self.username:
            raise ValueError("Either email or username must be provided")
        return self

    @model_validator(mode="after")
    def validate_school_id_for_role(self) -> "RegisterRequest":
        # Mirrors the CHECK constraint chk_user_school_id_required, so a missing school is a
        # 422 here rather than an IntegrityError at commit.
        if self.role != "KAIHLE_ADMIN" and self.school_id is None:
            raise ValueError("school_id is required for every role except KAIHLE_ADMIN")
        return self


class RegisterResponse(BaseModel):
    user_id: uuid.UUID
    email: str | None = None
    username: str | None = None
    role: str


class LoginRequest(BaseModel):
    email: str = Field(min_length=1)  # Accepts email or username
    password: str = Field(min_length=1)


class LoginResponse(BaseModel):
    access_token: str
    # None for impersonated sessions only. Those are deliberately not refreshable:
    # refresh_access_token rebuilds the token from the User row and would drop the
    # `act` claim, laundering an impersonated session into an unmarked one.
    refresh_token: str | None
    token_type: str
    must_change_password: bool = False
    user: dict[str, Any]
    # Present only when this session was started by a Kaihle Admin impersonating
    # the user. Drives the persistent banner in the target app.
    impersonator: dict[str, Any] | None = None


class TokenResponse(BaseModel):
    access_token: str


class ImpersonationStartResponse(BaseModel):
    """Response from POST /api/v1/platform/users/{user_id}/impersonate."""

    redirect_url: str
    target_app_url: str
    target_user_id: uuid.UUID
    target_role: str
    expires_in_seconds: int


class ImpersonationRedeemRequest(BaseModel):
    token: str = Field(min_length=1)


class MagicLinkRequest(BaseModel):
    email: EmailStr


class MagicLinkVerifyResponse(BaseModel):
    """Response from magic link verification.

    `setup_token` is scoped to password setup only. `user` has the same shape as
    LoginResponse.user, so the frontend can route to the right app's setup page; the
    scoped token cannot call /users/me to find out.
    """

    setup_token: str
    token_type: str = "bearer"
    requires_password_setup: bool = True
    user: dict[str, Any]


class SetPasswordRequest(BaseModel):
    """Request body for POST /api/v1/auth/set-password."""

    password: str = Field(
        ...,
        min_length=8,
        description="New password — minimum 8 characters",
    )
    confirm_password: str = Field(..., description="Must match password")

    @model_validator(mode="after")
    def passwords_match(self) -> "SetPasswordRequest":
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match")
        return self


class RefreshRequest(BaseModel):
    refresh_token: str


class LogoutRequest(BaseModel):
    refresh_token: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    password: str = Field(..., min_length=8)
    confirm_password: str

    @model_validator(mode="after")
    def passwords_match(self) -> "ResetPasswordRequest":
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match")
        return self


class ChangePasswordRequest(BaseModel):
    """Request body for POST /api/v1/auth/change-password."""

    current_password: str
    new_password: str = Field(..., min_length=8)
    confirm_password: str

    @model_validator(mode="after")
    def passwords_match(self) -> "ChangePasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("Passwords do not match")
        return self

    @model_validator(mode="after")
    def new_differs_from_current(self) -> "ChangePasswordRequest":
        if self.current_password == self.new_password:
            raise ValueError("New password must differ from current password")
        return self
