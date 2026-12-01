"""Fixed-window rate limits kept in Redis.

Each limit is one counter key. The first hit in a window creates the key with a TTL of the
window length; later hits only increment it. When the TTL runs out the key disappears and the
next window starts at zero. Identifiers (IPs, emails) are hashed before they become part of a
key, so no PII is stored in Redis.
"""

import hashlib

import structlog
from redis.asyncio import Redis
from redis.exceptions import RedisError

from app.core.config import settings

logger = structlog.get_logger()

SIGNUP_IP_KEY_PREFIX = "ratelimit:signup:ip:"
SIGNUP_EMAIL_KEY_PREFIX = "ratelimit:signup:email:"
SIGNUP_CURRICULA_IP_KEY_PREFIX = "ratelimit:signup:curricula:ip:"


class RateLimitExceededError(Exception):
    """The caller has used up this window. `retry_after_seconds` is when the window resets."""

    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__("Rate limit exceeded")
        self.retry_after_seconds = retry_after_seconds


class RateLimitUnavailableError(Exception):
    """Redis could not be reached, so the limit cannot be checked. Callers fail closed."""


def hash_identifier(value: str) -> str:
    """Return the SHA-256 hex digest of a normalised identifier, for use in a key."""
    return hashlib.sha256(value.strip().lower().encode()).hexdigest()


async def hit_rate_limit(redis: Redis, key: str, limit: int, window_seconds: int) -> None:
    """Count one hit against `key` and raise if it goes over `limit` in the current window.

    Side effect: increments a Redis counter (and sets its expiry on the first hit). The hit
    is counted even when it is rejected, so retrying while blocked does not help.

    Raises:
        RateLimitExceededError: The hit is over the limit.
        RateLimitUnavailableError: Redis failed.
    """
    try:
        async with redis.pipeline(transaction=True) as pipe:
            pipe.incr(key)
            # NX: only the first hit of a window sets the expiry, so the window does not slide.
            pipe.expire(key, window_seconds, nx=True)
            pipe.ttl(key)
            count, _, ttl = await pipe.execute()
    except RedisError as e:
        logger.error("rate_limit_redis_error", key_prefix=key.rsplit(":", 1)[0], error_type=type(e).__name__)
        raise RateLimitUnavailableError from e

    if count > limit:
        retry_after = ttl if ttl > 0 else window_seconds
        logger.info("rate_limit_exceeded", key_prefix=key.rsplit(":", 1)[0], count=count, limit=limit)
        raise RateLimitExceededError(retry_after)


async def enforce_signup_rate_limits(redis: Redis, client_ip: str, email: str) -> None:
    """Apply the per-IP and then the per-email signup limits.

    The email counter runs for every address, registered or not, so a 429 never reveals
    whether an account exists. The IP check runs first: a flood from one address stops there.

    Raises:
        RateLimitExceededError, RateLimitUnavailableError: See hit_rate_limit.
    """
    await hit_rate_limit(
        redis,
        SIGNUP_IP_KEY_PREFIX + hash_identifier(client_ip),
        settings.signup_rate_limit_per_ip,
        settings.signup_rate_limit_ip_window_seconds,
    )
    await hit_rate_limit(
        redis,
        SIGNUP_EMAIL_KEY_PREFIX + hash_identifier(email),
        settings.signup_rate_limit_per_email,
        settings.signup_rate_limit_email_window_seconds,
    )


async def enforce_signup_curricula_rate_limit(redis: Redis, client_ip: str) -> None:
    """Apply the per-IP limit on the public signup curriculum list.

    The endpoint is unauthenticated and reads the database, so one client cannot call it
    without bound. The limit is generous; a real visitor never reaches it.

    Raises:
        RateLimitExceededError, RateLimitUnavailableError: See hit_rate_limit.
    """
    await hit_rate_limit(
        redis,
        SIGNUP_CURRICULA_IP_KEY_PREFIX + hash_identifier(client_ip),
        settings.signup_curricula_rate_limit_per_ip,
        settings.signup_curricula_rate_limit_window_seconds,
    )
