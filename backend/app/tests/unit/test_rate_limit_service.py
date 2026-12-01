"""Unit tests for rate_limit_service. Redis is mocked; real expiry is covered in integration tests."""

from unittest.mock import AsyncMock, MagicMock

import pytest
from redis.exceptions import ConnectionError as RedisConnectionError

from app.core.config import settings
from app.services.rate_limit_service import (
    SIGNUP_CURRICULA_IP_KEY_PREFIX,
    SIGNUP_EMAIL_KEY_PREFIX,
    SIGNUP_IP_KEY_PREFIX,
    RateLimitExceededError,
    RateLimitUnavailableError,
    enforce_signup_curricula_rate_limit,
    enforce_signup_rate_limits,
    hash_identifier,
    hit_rate_limit,
)


def _redis(*results: list[int | bool]) -> tuple[MagicMock, MagicMock]:
    """A Redis mock whose pipeline returns `results` in order, one per execute()."""
    pipe = MagicMock()
    pipe.execute = AsyncMock(side_effect=list(results))
    redis = MagicMock()
    redis.pipeline.return_value.__aenter__ = AsyncMock(return_value=pipe)
    redis.pipeline.return_value.__aexit__ = AsyncMock(return_value=None)
    return redis, pipe


@pytest.mark.asyncio
async def test_hit_rate_limit_when_under_limit_then_counts_and_sets_window_expiry() -> None:
    redis, pipe = _redis([3, True, 3500])

    await hit_rate_limit(redis, "ratelimit:test:abc", limit=3, window_seconds=3600)

    pipe.incr.assert_called_once_with("ratelimit:test:abc")
    # NX keeps the window fixed: later hits must not push the expiry back.
    pipe.expire.assert_called_once_with("ratelimit:test:abc", 3600, nx=True)


@pytest.mark.asyncio
async def test_hit_rate_limit_when_over_limit_then_raises_with_remaining_ttl() -> None:
    redis, _ = _redis([4, False, 1234])

    with pytest.raises(RateLimitExceededError) as exc:
        await hit_rate_limit(redis, "ratelimit:test:abc", limit=3, window_seconds=3600)

    assert exc.value.retry_after_seconds == 1234


@pytest.mark.asyncio
@pytest.mark.parametrize("ttl", [-1, -2, 0])
async def test_hit_rate_limit_when_over_limit_and_ttl_unknown_then_retry_after_is_window(ttl: int) -> None:
    redis, _ = _redis([4, False, ttl])

    with pytest.raises(RateLimitExceededError) as exc:
        await hit_rate_limit(redis, "ratelimit:test:abc", limit=3, window_seconds=3600)

    assert exc.value.retry_after_seconds == 3600


@pytest.mark.asyncio
async def test_hit_rate_limit_when_redis_fails_then_raises_unavailable() -> None:
    redis = MagicMock()
    redis.pipeline.return_value.__aenter__ = AsyncMock(side_effect=RedisConnectionError("down"))
    redis.pipeline.return_value.__aexit__ = AsyncMock(return_value=None)

    with pytest.raises(RateLimitUnavailableError):
        await hit_rate_limit(redis, "ratelimit:test:abc", limit=3, window_seconds=3600)


def test_hash_identifier_when_case_or_spaces_differ_then_same_digest() -> None:
    assert hash_identifier(" Ana@Example.com ") == hash_identifier("ana@example.com")
    assert hash_identifier("ana@example.com") != hash_identifier("bob@example.com")


@pytest.mark.asyncio
async def test_enforce_signup_rate_limits_when_called_then_ip_then_email_with_hashed_keys() -> None:
    redis, pipe = _redis([1, True, 3600], [1, True, 86400])

    await enforce_signup_rate_limits(redis, "203.0.113.7", "Ana@Example.com")

    keys = [call.args[0] for call in pipe.incr.call_args_list]
    assert keys == [
        SIGNUP_IP_KEY_PREFIX + hash_identifier("203.0.113.7"),
        SIGNUP_EMAIL_KEY_PREFIX + hash_identifier("ana@example.com"),
    ]
    assert all("203.0.113.7" not in key and "example.com" not in key.lower() for key in keys)
    windows = [call.args[1] for call in pipe.expire.call_args_list]
    assert windows == [settings.signup_rate_limit_ip_window_seconds, settings.signup_rate_limit_email_window_seconds]


@pytest.mark.asyncio
async def test_enforce_signup_rate_limits_when_ip_over_limit_then_email_not_counted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "signup_rate_limit_per_ip", 2)
    redis, pipe = _redis([3, False, 100])

    with pytest.raises(RateLimitExceededError):
        await enforce_signup_rate_limits(redis, "203.0.113.7", "ana@example.com")

    pipe.incr.assert_called_once()


@pytest.mark.asyncio
async def test_enforce_signup_curricula_rate_limit_when_called_then_hashed_ip_key_and_configured_window() -> None:
    redis, pipe = _redis([1, True, 60])

    await enforce_signup_curricula_rate_limit(redis, "203.0.113.7")

    pipe.incr.assert_called_once_with(SIGNUP_CURRICULA_IP_KEY_PREFIX + hash_identifier("203.0.113.7"))
    pipe.expire.assert_called_once()
    assert pipe.expire.call_args.args[1] == settings.signup_curricula_rate_limit_window_seconds


@pytest.mark.asyncio
async def test_enforce_signup_curricula_rate_limit_when_over_limit_then_raises(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "signup_curricula_rate_limit_per_ip", 2)
    redis, _ = _redis([3, False, 42])

    with pytest.raises(RateLimitExceededError) as exc:
        await enforce_signup_curricula_rate_limit(redis, "203.0.113.7")

    assert exc.value.retry_after_seconds == 42
