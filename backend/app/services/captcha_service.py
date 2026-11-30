"""Server-side verification of Cloudflare Turnstile CAPTCHA tokens.

The browser widget produces a single-use token; only this check, made with our secret key,
proves a person solved it. Turnstile was chosen because it does not profile visitors for
advertising, which matters for a product used by children's teachers and families (plan D2).
"""

import httpx
import structlog

from app.core.config import settings

logger = structlog.get_logger()

TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"


class CaptchaVerificationError(Exception):
    """The token is missing, invalid, expired or already used."""


class CaptchaUnavailableError(Exception):
    """Turnstile could not be reached or answered badly, so the token cannot be checked."""


async def verify_turnstile_token(
    token: str,
    remote_ip: str,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> None:
    """Ask Turnstile whether `token` is valid. Returns normally only if it is.

    Side effect: one HTTPS call to Cloudflare, bounded by TURNSTILE_TIMEOUT_SECONDS. The
    token and secret are never logged. `transport` exists for tests (httpx.MockTransport).

    Raises:
        CaptchaVerificationError: Turnstile rejected the token.
        CaptchaUnavailableError: Network error, timeout, non-200 status or unreadable body.
    """
    try:
        async with httpx.AsyncClient(timeout=settings.turnstile_timeout_seconds, transport=transport) as client:
            response = await client.post(
                TURNSTILE_VERIFY_URL,
                data={"secret": settings.turnstile_secret_key, "response": token, "remoteip": remote_ip},
            )
        response.raise_for_status()
        result = response.json()
    except (httpx.HTTPError, ValueError) as e:
        logger.error("turnstile_verify_unavailable", error_type=type(e).__name__)
        raise CaptchaUnavailableError from e

    if not isinstance(result, dict) or result.get("success") is not True:
        error_codes = result.get("error-codes", []) if isinstance(result, dict) else []
        logger.info("turnstile_verify_rejected", error_codes=error_codes)
        raise CaptchaVerificationError("CAPTCHA check failed")
    logger.info("turnstile_verify_passed")
