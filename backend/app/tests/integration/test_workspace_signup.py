"""Integration tests for self-serve workspace signup (plan slice S3a).

POST /auth/signup/workspace creates a workspace school, its owner (role TEACHER), the chosen
curriculum subscription and a password-setup magic link, in one transaction. It is behind
WORKSPACE_SIGNUP_ENABLED, off by default.
"""

import uuid
from collections.abc import AsyncGenerator, Generator
from typing import Any
from unittest.mock import AsyncMock, patch
from urllib.parse import parse_qs, urlparse

import pytest
import pytest_asyncio
from httpx import AsyncClient
from redis.asyncio import Redis
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import decode_token
from app.main import app
from app.models.curriculum import Curriculum
from app.models.school import School, SchoolCurriculum, SchoolType
from app.models.user import TeacherProfile, User, UserRole
from app.services.captcha_service import CaptchaUnavailableError, CaptchaVerificationError
from app.tests.integration.conftest import make_auth_header

SIGNUP_URL = "/api/v1/auth/signup/workspace"
SIGNUP_KEYS = "ratelimit:signup:*"


async def _clear_signup_counters(redis: Redis) -> None:
    keys = [key async for key in redis.scan_iter(match=SIGNUP_KEYS)]
    if keys:
        await redis.delete(*keys)


@pytest_asyncio.fixture
async def real_redis() -> AsyncGenerator[Redis, None]:
    """The real Redis from REDIS_URL, so rate limits are counted for real. Counters start empty."""
    redis = Redis.from_url(settings.redis_url)
    await _clear_signup_counters(redis)
    app.state.redis = redis
    yield redis
    await _clear_signup_counters(redis)
    await redis.aclose()


@pytest.fixture
def captcha() -> Generator[AsyncMock, None, None]:
    """Stand-in for the Turnstile call (an external service). Passes unless a test says otherwise."""
    with patch("app.services.workspace_service.verify_turnstile_token", new=AsyncMock()) as verify:
        yield verify


@pytest.fixture
def signup_enabled(monkeypatch: pytest.MonkeyPatch, real_redis: Redis, captcha: AsyncMock) -> None:
    monkeypatch.setattr(settings, "workspace_signup_enabled", True)


@pytest.fixture
def sent_emails() -> Generator[AsyncMock, None, None]:
    with patch("app.services.workspace_service.EmailService.send", new=AsyncMock()) as send:
        yield send


def _body(curriculum: Curriculum, **overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "kind": "teacher",
        "first_name": "Ana",
        "last_name": "Lim",
        "email": f"ana-{uuid.uuid4().hex[:8]}@example.com",
        "country": "Singapore",
        "timezone": "Asia/Singapore",
        "city": "Singapore",
        "curriculum_id": str(curriculum.id),
        "captcha_token": "turnstile-token",
    }
    body.update(overrides)
    return body


async def _school_count(db: AsyncSession) -> int:
    return await db.scalar(select(func.count()).select_from(School)) or 0


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("kind", "school_type"),
    [("teacher", SchoolType.TEACHER_WORKSPACE), ("family", SchoolType.FAMILY)],
)
async def test_signup_workspace_when_valid_then_creates_workspace_owner_and_curriculum(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    signup_enabled: None,
    sent_emails: AsyncMock,
    kind: str,
    school_type: str,
) -> None:
    body = _body(test_curriculum, kind=kind)

    response = await client.post(SIGNUP_URL, json=body)

    assert response.status_code == 202
    owner = await db_session.scalar(select(User).where(User.email == body["email"]))
    assert owner is not None
    assert owner.role == UserRole.TEACHER
    assert owner.is_active is True
    school = await db_session.get(School, owner.school_id)
    assert school is not None
    assert school.type == school_type
    assert school.owner_user_id == owner.id
    assert school.status == "active"
    assert school.slug.startswith("ws-")
    assert school.country == "Singapore"
    assert school.city == "Singapore"
    assert school.timezone == "Asia/Singapore"
    subscription = await db_session.scalar(select(SchoolCurriculum).where(SchoolCurriculum.school_id == school.id))
    assert subscription is not None
    assert subscription.curriculum_id == test_curriculum.id
    assert subscription.is_primary is True
    assert await db_session.scalar(select(TeacherProfile).where(TeacherProfile.user_id == owner.id)) is not None
    sent_emails.assert_awaited_once()


@pytest.mark.asyncio
async def test_signup_workspace_when_valid_then_magic_link_scope_is_password_setup(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    signup_enabled: None,
    sent_emails: AsyncMock,
) -> None:
    body = _body(test_curriculum)

    response = await client.post(SIGNUP_URL, json=body)

    assert response.status_code == 202
    call = sent_emails.await_args
    assert call is not None
    ctx = call.kwargs["ctx"]
    token = parse_qs(urlparse(str(ctx["verify_url"])).query)["token"][0]
    payload = decode_token(token)
    owner = await db_session.scalar(select(User).where(User.email == body["email"]))
    assert owner is not None
    assert payload["scope"] == "password_setup"
    assert payload["sub"] == str(owner.id)
    assert call.kwargs["to"] == body["email"]


@pytest.mark.asyncio
async def test_signup_workspace_when_link_followed_then_verify_returns_owner_for_password_setup(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    signup_enabled: None,
    sent_emails: AsyncMock,
) -> None:
    body = _body(test_curriculum)
    await client.post(SIGNUP_URL, json=body)
    call = sent_emails.await_args
    assert call is not None
    verify_url = str(call.kwargs["ctx"]["verify_url"])
    token = parse_qs(urlparse(verify_url).query)["token"][0]

    response = await client.get("/api/v1/auth/magic-link/verify", params={"token": token})

    # The emailed link opens the teacher app, which exchanges the token via the API.
    assert verify_url.startswith(f"{settings.teacher_app_url}/verify?token=")
    assert response.status_code == 200
    data = response.json()
    owner = await db_session.scalar(select(User).where(User.email == body["email"]))
    assert owner is not None
    assert decode_token(data["setup_token"])["scope"] == "password_setup"
    assert data["user"]["id"] == str(owner.id)
    assert data["user"]["role"] == UserRole.TEACHER
    assert data["user"]["school_id"] == str(owner.school_id)


@pytest.mark.asyncio
async def test_signup_workspace_when_name_omitted_then_derived_from_owner(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    signup_enabled: None,
    sent_emails: AsyncMock,
) -> None:
    body = _body(test_curriculum, kind="family")

    await client.post(SIGNUP_URL, json=body)

    owner = await db_session.scalar(select(User).where(User.email == body["email"]))
    assert owner is not None
    school = await db_session.get(School, owner.school_id)
    assert school is not None
    assert school.name == "Lim family"


@pytest.mark.asyncio
async def test_signup_workspace_when_email_already_registered_then_same_202_and_nothing_created(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    user: User,
    signup_enabled: None,
    sent_emails: AsyncMock,
) -> None:
    before = await _school_count(db_session)

    response = await client.post(SIGNUP_URL, json=_body(test_curriculum, email=user.email))

    # Same status and body as a new signup, so the endpoint cannot be used to probe for accounts.
    assert response.status_code == 202
    new_signup = await client.post(SIGNUP_URL, json=_body(test_curriculum))
    assert response.json() == new_signup.json()
    assert await _school_count(db_session) == before + 1  # only the second, new signup
    assert sent_emails.await_count == 1


@pytest.mark.asyncio
async def test_signup_workspace_when_flag_off_then_404(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    sent_emails: AsyncMock,
) -> None:
    before = await _school_count(db_session)

    response = await client.post(SIGNUP_URL, json=_body(test_curriculum))

    assert response.status_code == 404
    assert await _school_count(db_session) == before
    sent_emails.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "overrides",
    [
        {"kind": "school"},
        {"kind": "SCHOOL_ADMIN"},
        {"timezone": "Mars/Olympus"},
        {"email": "not-an-email"},
        {"captcha_token": ""},
    ],
)
async def test_signup_workspace_when_invalid_body_then_422(
    client: AsyncClient,
    test_curriculum: Curriculum,
    signup_enabled: None,
    sent_emails: AsyncMock,
    overrides: dict[str, str],
) -> None:
    response = await client.post(SIGNUP_URL, json=_body(test_curriculum, **overrides))

    assert response.status_code == 422
    sent_emails.assert_not_awaited()


@pytest.mark.asyncio
async def test_signup_workspace_when_curriculum_unknown_then_400_and_nothing_created(
    client: AsyncClient,
    db_session: AsyncSession,
    signup_enabled: None,
    sent_emails: AsyncMock,
) -> None:
    before = await _school_count(db_session)
    body = _body(Curriculum(id=uuid.uuid4()))

    response = await client.post(SIGNUP_URL, json=body)

    assert response.status_code == 400
    assert await _school_count(db_session) == before
    assert await db_session.scalar(select(User).where(User.email == body["email"])) is None
    sent_emails.assert_not_awaited()


@pytest.mark.asyncio
async def test_signup_workspace_when_curriculum_inactive_then_400(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    signup_enabled: None,
    sent_emails: AsyncMock,
) -> None:
    test_curriculum.is_active = False
    await db_session.commit()

    response = await client.post(SIGNUP_URL, json=_body(test_curriculum))

    assert response.status_code == 400
    sent_emails.assert_not_awaited()


@pytest.mark.asyncio
async def test_signup_workspace_when_concurrent_signup_takes_email_then_same_202(
    client: AsyncClient,
    test_curriculum: Curriculum,
    signup_enabled: None,
) -> None:
    # The unique index on users.email catches the race the pre-check cannot; the caller sees
    # the same response as any other signup.
    race = IntegrityError("INSERT INTO users", {}, Exception("users_email_unique"))
    with patch("app.api.v1.routes.auth.sign_up_workspace", new=AsyncMock(side_effect=race)):
        response = await client.post(SIGNUP_URL, json=_body(test_curriculum))

    assert response.status_code == 202
    assert "message" in response.json()


# ── GET /auth/signup/curricula (public curriculum list for the signup form) ──

SIGNUP_CURRICULA_URL = "/api/v1/auth/signup/curricula"


@pytest.mark.asyncio
async def test_signup_curricula_when_flag_on_then_lists_active_curricula_without_auth(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    signup_enabled: None,
) -> None:
    retired = Curriculum(name=f"Retired {uuid.uuid4().hex[:8]}", code=f"old-{uuid.uuid4().hex[:6]}", is_active=False)
    db_session.add(retired)
    await db_session.commit()
    retired_id = str(retired.id)

    response = await client.get(SIGNUP_CURRICULA_URL)

    assert response.status_code == 200
    by_id = {c["id"]: c for c in response.json()}
    assert by_id[str(test_curriculum.id)] == {
        "id": str(test_curriculum.id),
        "name": test_curriculum.name,
        "code": test_curriculum.code,
    }
    assert retired_id not in by_id


@pytest.mark.asyncio
async def test_signup_curricula_when_flag_off_then_404(client: AsyncClient, test_curriculum: Curriculum) -> None:
    response = await client.get(SIGNUP_CURRICULA_URL)

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_signup_curricula_when_ip_over_limit_then_429_with_retry_after(
    client: AsyncClient,
    test_curriculum: Curriculum,
    signup_enabled: None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "signup_curricula_rate_limit_per_ip", 2)

    allowed = [await client.get(SIGNUP_CURRICULA_URL) for _ in range(2)]
    blocked = await client.get(SIGNUP_CURRICULA_URL)

    assert [r.status_code for r in allowed] == [200, 200]
    assert blocked.status_code == 429
    retry_after = int(blocked.headers["Retry-After"])
    assert 0 < retry_after <= settings.signup_curricula_rate_limit_window_seconds


@pytest.mark.asyncio
async def test_signup_curricula_when_redis_unreachable_then_503(
    client: AsyncClient,
    test_curriculum: Curriculum,
    signup_enabled: None,
) -> None:
    # Port 1 has nothing listening: a real connection failure, not a mock.
    unreachable = Redis.from_url("redis://127.0.0.1:1/0", socket_connect_timeout=0.5)
    app.state.redis = unreachable

    try:
        response = await client.get(SIGNUP_CURRICULA_URL)
    finally:
        await unreachable.aclose()

    assert response.status_code == 503


# ── Abuse guards: rate limits and CAPTCHA (plan slice S3c) ───────────────────


@pytest.mark.asyncio
async def test_signup_workspace_when_ip_over_limit_then_429_with_retry_after_and_nothing_created(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    signup_enabled: None,
    sent_emails: AsyncMock,
    captcha: AsyncMock,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "signup_rate_limit_per_ip", 2)
    before = await _school_count(db_session)

    allowed = [await client.post(SIGNUP_URL, json=_body(test_curriculum)) for _ in range(2)]
    blocked = await client.post(SIGNUP_URL, json=_body(test_curriculum))

    assert [r.status_code for r in allowed] == [202, 202]
    assert blocked.status_code == 429
    retry_after = int(blocked.headers["Retry-After"])
    assert 0 < retry_after <= settings.signup_rate_limit_ip_window_seconds
    assert await _school_count(db_session) == before + 2
    # The limit is checked before the CAPTCHA, so a flood never reaches Cloudflare.
    assert captcha.await_count == 2


@pytest.mark.asyncio
@pytest.mark.parametrize("registered", [True, False])
async def test_signup_workspace_when_email_over_limit_from_many_ips_then_same_429_registered_or_not(
    client: AsyncClient,
    test_curriculum: Curriculum,
    user: User,
    signup_enabled: None,
    sent_emails: AsyncMock,
    monkeypatch: pytest.MonkeyPatch,
    registered: bool,
) -> None:
    monkeypatch.setattr(settings, "trusted_proxy_hops", 1)
    monkeypatch.setattr(settings, "signup_rate_limit_per_email", 2)
    email = user.email if registered else f"new-{uuid.uuid4().hex[:8]}@example.com"

    responses = [
        await client.post(
            SIGNUP_URL,
            json=_body(test_curriculum, email=email),
            headers={"X-Forwarded-For": f"203.0.113.{n}"},
        )
        for n in range(3)
    ]

    # Each request comes from a different IP, so only the per-email counter can block it.
    # A registered email is limited exactly like a new one: the 429 reveals nothing.
    assert [r.status_code for r in responses] == [202, 202, 429]
    assert responses[2].json() == {"detail": "Too many signup attempts. Please try again later."}


@pytest.mark.asyncio
async def test_signup_workspace_when_captcha_rejected_then_400_and_nothing_created(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    signup_enabled: None,
    sent_emails: AsyncMock,
    captcha: AsyncMock,
) -> None:
    captcha.side_effect = CaptchaVerificationError("CAPTCHA check failed")
    before = await _school_count(db_session)

    response = await client.post(SIGNUP_URL, json=_body(test_curriculum))

    assert response.status_code == 400
    assert await _school_count(db_session) == before
    sent_emails.assert_not_awaited()


@pytest.mark.asyncio
async def test_signup_workspace_when_captcha_provider_unavailable_then_503_and_nothing_created(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    signup_enabled: None,
    sent_emails: AsyncMock,
    captcha: AsyncMock,
) -> None:
    captcha.side_effect = CaptchaUnavailableError()
    before = await _school_count(db_session)

    response = await client.post(SIGNUP_URL, json=_body(test_curriculum))

    assert response.status_code == 503
    assert await _school_count(db_session) == before
    sent_emails.assert_not_awaited()


@pytest.mark.asyncio
async def test_signup_workspace_when_redis_unreachable_then_503_and_nothing_created(
    client: AsyncClient,
    db_session: AsyncSession,
    test_curriculum: Curriculum,
    signup_enabled: None,
    sent_emails: AsyncMock,
    captcha: AsyncMock,
) -> None:
    # Port 1 has nothing listening: a real connection failure, not a mock.
    unreachable = Redis.from_url("redis://127.0.0.1:1/0", socket_connect_timeout=0.5)
    app.state.redis = unreachable
    before = await _school_count(db_session)

    try:
        response = await client.post(SIGNUP_URL, json=_body(test_curriculum))
    finally:
        await unreachable.aclose()

    # Fail closed: without its rate limit the endpoint refuses rather than accept unchecked signups.
    assert response.status_code == 503
    assert await _school_count(db_session) == before
    captcha.assert_not_awaited()
    sent_emails.assert_not_awaited()


# ── POST /auth/register is KAIHLE_ADMIN only (plan decision D7) ──────────────


@pytest.mark.asyncio
async def test_register_when_unauthenticated_then_401_or_403(client: AsyncClient, school: School) -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": f"anon-{uuid.uuid4().hex[:8]}@example.com",
            "password": "a-long-enough-pass",
            "role": "SCHOOL_ADMIN",
            "school_id": str(school.id),
            "first_name": "Anon",
            "last_name": "Caller",
        },
    )

    assert response.status_code in (401, 403)


@pytest.mark.asyncio
async def test_register_when_caller_not_kaihle_admin_then_403(
    client: AsyncClient, school: School, school_admin: User, teacher: User, student: User
) -> None:
    for caller in (school_admin, teacher, student):
        response = await client.post(
            "/api/v1/auth/register",
            json={
                "email": f"x-{uuid.uuid4().hex[:8]}@example.com",
                "password": "a-long-enough-pass",
                "role": "TEACHER",
                "school_id": str(school.id),
                "first_name": "X",
                "last_name": "Y",
            },
            headers=make_auth_header(caller),
        )

        assert response.status_code == 403, caller.role
