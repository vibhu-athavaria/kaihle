"""Authentication API routes."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.client_ip import get_client_ip
from app.core.config import settings
from app.core.database import get_db
from app.core.deps import CurrentUser, get_token_payload, require_full_access, require_role
from app.core.security import InvalidTokenError
from app.models.user import UserRole
from app.schemas.auth import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ImpersonationRedeemRequest,
    LoginRequest,
    LoginResponse,
    LogoutRequest,
    MagicLinkRequest,
    MagicLinkVerifyResponse,
    RefreshRequest,
    RegisterRequest,
    RegisterResponse,
    ResetPasswordRequest,
    SetPasswordRequest,
    TokenResponse,
)
from app.schemas.workspace import SignupCurriculumOption, WorkspaceSignupRequest, WorkspaceSignupResponse
from app.services.auth_service import AuthService, SchoolNotFoundError
from app.services.captcha_service import CaptchaUnavailableError, CaptchaVerificationError
from app.services.rate_limit_service import (
    RateLimitExceededError,
    RateLimitUnavailableError,
    enforce_signup_curricula_rate_limit,
)
from app.services.workspace_service import (
    WorkspaceRestrictionError,
    WorkspaceSignupError,
    guard_workspace_signup,
    list_signup_curricula,
    sign_up_workspace,
)

router = APIRouter(prefix="/auth", tags=["auth"])


WORKSPACE_SIGNUP_MESSAGE = "If this email can be used, we have sent a link to set up your account."
SIGNUP_RATE_LIMITED_MESSAGE = "Too many signup attempts. Please try again later."
SIGNUP_CAPTCHA_FAILED_MESSAGE = "We could not verify that you are human. Please try again."
SIGNUP_UNAVAILABLE_MESSAGE = "Signup is temporarily unavailable. Please try again shortly."
TOO_MANY_REQUESTS_MESSAGE = "Too many requests. Please try again later."


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
async def register(
    body: RegisterRequest,
    current_user: CurrentUser = Depends(require_role(UserRole.KAIHLE_ADMIN)),
    db: AsyncSession = Depends(get_db),
) -> RegisterResponse:
    """Create a user with any role in any school. KAIHLE_ADMIN only (plan decision D7).

    Public self-serve signup is POST /auth/signup/workspace.
    """
    service = AuthService(db)
    try:
        return await service.register(
            email=body.email,
            password=body.password,
            role=body.role,
            school_id=body.school_id,
            first_name=body.first_name,
            last_name=body.last_name,
            username=body.username,
        )
    except SchoolNotFoundError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except WorkspaceRestrictionError as e:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(e))
    except IntegrityError:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email or username already registered")


@router.get("/signup/curricula", response_model=list[SignupCurriculumOption])
async def signup_curricula(request: Request, db: AsyncSession = Depends(get_db)) -> list[SignupCurriculumOption]:
    """Curricula a new workspace can choose. Public, so the signup page can list them before login.

    Behind WORKSPACE_SIGNUP_ENABLED like the signup itself (404 when off). Rate limited per IP
    (429); if Redis is down it fails closed (503), like the signup endpoint.
    """
    if not settings.workspace_signup_enabled:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    try:
        await enforce_signup_curricula_rate_limit(request.app.state.redis, get_client_ip(request))
    except RateLimitExceededError as e:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=TOO_MANY_REQUESTS_MESSAGE,
            headers={"Retry-After": str(e.retry_after_seconds)},
        )
    except RateLimitUnavailableError:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=SIGNUP_UNAVAILABLE_MESSAGE)
    curricula = await list_signup_curricula(db)
    return [SignupCurriculumOption(id=c.id, name=c.name, code=c.code) for c in curricula]


@router.post(
    "/signup/workspace",
    response_model=WorkspaceSignupResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def signup_workspace(
    body: WorkspaceSignupRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> WorkspaceSignupResponse:
    """Self-serve signup for an independent teacher or a family. Public, behind WORKSPACE_SIGNUP_ENABLED.

    Returns the same 202 body whether or not the email is new, so it cannot be used to probe accounts.
    Rate limited per IP and per email (429) and CAPTCHA-checked (400). If Redis or Turnstile is
    down it fails closed (503) rather than accept unchecked signups.
    """
    if not settings.workspace_signup_enabled:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    try:
        await guard_workspace_signup(request.app.state.redis, get_client_ip(request), body)
    except RateLimitExceededError as e:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=SIGNUP_RATE_LIMITED_MESSAGE,
            headers={"Retry-After": str(e.retry_after_seconds)},
        )
    except CaptchaVerificationError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=SIGNUP_CAPTCHA_FAILED_MESSAGE)
    except (RateLimitUnavailableError, CaptchaUnavailableError):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=SIGNUP_UNAVAILABLE_MESSAGE)
    try:
        await sign_up_workspace(db, body)
    except WorkspaceSignupError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except IntegrityError:
        # A concurrent signup took this email between the check and the insert.
        await db.rollback()
    return WorkspaceSignupResponse(message=WORKSPACE_SIGNUP_MESSAGE)


@router.post("/login", response_model=LoginResponse)
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)) -> LoginResponse:
    """Login with email or username and password."""
    service = AuthService(db)
    try:
        return await service.login(body.email, body.password)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )


@router.post("/magic-link")
async def send_magic_link(
    body: MagicLinkRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> dict[str, str]:
    """Send a magic link to the user's email."""
    service = AuthService(db)
    base_url = str(request.base_url).rstrip("/")
    await service.send_magic_link(body.email, base_url)
    # Always return success — never reveal whether email exists
    return {"message": "If that email is registered, a login link has been sent."}


@router.get("/magic-link/verify", response_model=MagicLinkVerifyResponse)
async def verify_magic_link(token: str, db: AsyncSession = Depends(get_db)) -> MagicLinkVerifyResponse:
    """Verify a magic link token and return a scoped JWT for password setup, plus the user."""
    service = AuthService(db)
    try:
        return await service.verify_magic_link_for_setup(token)
    except InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Magic link is invalid or has expired",
        )


@router.post("/impersonate/redeem", response_model=LoginResponse)
async def redeem_impersonation(
    body: ImpersonationRedeemRequest,
    db: AsyncSession = Depends(get_db),
) -> LoginResponse:
    """Exchange a Kaihle Admin impersonation handoff token for a session.

    Unauthenticated by design — the single-use token IS the credential, exactly
    as with magic link verification. The token is minted only by
    POST /api/v1/platform/users/{user_id}/impersonate, which is KAIHLE_ADMIN-only.

    The returned session has no refresh token and expires on its own.
    """
    service = AuthService(db)
    try:
        return await service.redeem_impersonation(body.token)
    except InvalidTokenError as e:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(e))


@router.post("/refresh", response_model=TokenResponse)
async def refresh(body: RefreshRequest, db: AsyncSession = Depends(get_db)) -> TokenResponse:
    """Refresh an access token using a refresh token."""
    service = AuthService(db)
    try:
        return await service.refresh_access_token(body.refresh_token)
    except InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token is invalid or expired",
        )


@router.post("/set-password", response_model=LoginResponse)
async def set_password(
    body: SetPasswordRequest,
    token_payload: Annotated[dict[str, Any], Depends(get_token_payload)],
    db: AsyncSession = Depends(get_db),
) -> LoginResponse:
    """Set password for a magic-link-invited user on first login.

    Requires a JWT with scope: password_setup (issued by verify_magic_link).
    Returns a full-access JWT pair (access + refresh) on success.
    Raises 400 if token is invalid or password already set.
    """
    service = AuthService(db)
    try:
        return await service.set_password_from_scoped_token(token_payload, body.password)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    except InvalidTokenError as e:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(e))


@router.post("/forgot-password")
async def forgot_password(body: ForgotPasswordRequest, db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    """Send a password reset link to the user's email.

    Always returns 200 — never reveals whether the email is registered.
    """
    service = AuthService(db)
    await service.send_password_reset_email(body.email)
    return {"message": "If that email is registered, a reset link has been sent."}


@router.post("/reset-password")
async def reset_password(body: ResetPasswordRequest, db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    """Reset password using a valid reset token from the forgot-password email."""
    service = AuthService(db)
    try:
        await service.reset_password(body.token, body.password)
        return {"message": "Password reset successfully"}
    except InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Reset link is invalid or has expired",
        )


@router.post("/logout")
async def logout(body: LogoutRequest, db: AsyncSession = Depends(get_db)) -> dict[str, str]:
    """Logout by invalidating the refresh token."""
    service = AuthService(db)
    await service.logout(body.refresh_token)
    return {"message": "Logged out"}


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    body: ChangePasswordRequest,
    current_user: CurrentUser = Depends(require_full_access),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Change the current user's password.

    Requires a full-access JWT (not a password_setup scoped token).
    Returns 204 on success with no response body.
    Returns 400 if current password is incorrect.
    """
    service = AuthService(db)
    try:
        await service.change_password(current_user.id, body.current_password, body.new_password)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
