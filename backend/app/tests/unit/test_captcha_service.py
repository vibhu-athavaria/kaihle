"""Unit tests for captcha_service. Cloudflare is replaced with httpx.MockTransport."""

from collections.abc import Callable
from urllib.parse import parse_qs

import httpx
import pytest

from app.core.config import settings
from app.services.captcha_service import (
    TURNSTILE_VERIFY_URL,
    CaptchaUnavailableError,
    CaptchaVerificationError,
    verify_turnstile_token,
)


@pytest.fixture(autouse=True)
def turnstile_secret(monkeypatch: pytest.MonkeyPatch) -> str:
    secret = "test-turnstile-secret"
    monkeypatch.setattr(settings, "turnstile_secret_key", secret)
    return secret


def _transport(handler: Callable[[httpx.Request], httpx.Response]) -> httpx.MockTransport:
    return httpx.MockTransport(handler)


@pytest.mark.asyncio
async def test_verify_turnstile_token_when_success_then_returns_and_sends_secret_token_and_ip(
    turnstile_secret: str,
) -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"success": True})

    await verify_turnstile_token("token-abc", "203.0.113.7", transport=_transport(handler))

    assert len(seen) == 1
    assert str(seen[0].url) == TURNSTILE_VERIFY_URL
    form = parse_qs(seen[0].content.decode())
    assert form == {"secret": [turnstile_secret], "response": ["token-abc"], "remoteip": ["203.0.113.7"]}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "body",
    [
        {"success": False, "error-codes": ["invalid-input-response"]},
        {"success": False, "error-codes": ["timeout-or-duplicate"]},
        {"error-codes": []},
        ["not", "an", "object"],
    ],
)
async def test_verify_turnstile_token_when_rejected_then_raises_verification_error(body: object) -> None:
    transport = _transport(lambda request: httpx.Response(200, json=body))

    with pytest.raises(CaptchaVerificationError):
        await verify_turnstile_token("token-abc", "203.0.113.7", transport=transport)


@pytest.mark.asyncio
async def test_verify_turnstile_token_when_provider_times_out_then_raises_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timed out", request=request)

    with pytest.raises(CaptchaUnavailableError):
        await verify_turnstile_token("token-abc", "203.0.113.7", transport=_transport(handler))


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "response",
    [httpx.Response(500, text="oops"), httpx.Response(200, text="<html>not json</html>")],
)
async def test_verify_turnstile_token_when_provider_answers_badly_then_raises_unavailable(
    response: httpx.Response,
) -> None:
    with pytest.raises(CaptchaUnavailableError):
        await verify_turnstile_token("token-abc", "203.0.113.7", transport=_transport(lambda request: response))
