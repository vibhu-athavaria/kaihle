"""Integration tests for rate_limit_service against the real Redis from REDIS_URL.

The unit tests check the commands sent; these check that Redis actually keeps a fixed window:
the counter expires when the window ends, and later hits do not push the expiry back.
"""

import asyncio
import uuid
from collections.abc import AsyncGenerator

import pytest
import pytest_asyncio
from redis.asyncio import Redis

from app.core.config import settings
from app.services.rate_limit_service import RateLimitExceededError, hit_rate_limit


@pytest_asyncio.fixture
async def redis() -> AsyncGenerator[Redis, None]:
    client = Redis.from_url(settings.redis_url)
    yield client
    await client.aclose()


@pytest_asyncio.fixture
async def key(redis: Redis) -> AsyncGenerator[str, None]:
    name = f"ratelimit:test:{uuid.uuid4().hex}"
    yield name
    await redis.delete(name)


@pytest.mark.asyncio
async def test_hit_rate_limit_when_hits_exceed_limit_then_third_hit_rejected(redis: Redis, key: str) -> None:
    await hit_rate_limit(redis, key, limit=2, window_seconds=60)
    await hit_rate_limit(redis, key, limit=2, window_seconds=60)

    with pytest.raises(RateLimitExceededError) as exc:
        await hit_rate_limit(redis, key, limit=2, window_seconds=60)

    assert 0 < exc.value.retry_after_seconds <= 60
    assert int(await redis.get(key)) == 3


@pytest.mark.asyncio
async def test_hit_rate_limit_when_hit_again_then_expiry_not_extended(redis: Redis, key: str) -> None:
    await hit_rate_limit(redis, key, limit=5, window_seconds=60)
    await redis.expire(key, 30)  # stand-in for 30 seconds passing

    await hit_rate_limit(redis, key, limit=5, window_seconds=60)

    assert 0 < await redis.ttl(key) <= 30


@pytest.mark.asyncio
async def test_hit_rate_limit_when_window_ends_then_counter_starts_again(redis: Redis, key: str) -> None:
    await hit_rate_limit(redis, key, limit=1, window_seconds=1)
    with pytest.raises(RateLimitExceededError):
        await hit_rate_limit(redis, key, limit=1, window_seconds=1)

    await asyncio.sleep(1.2)

    await hit_rate_limit(redis, key, limit=1, window_seconds=1)
    assert int(await redis.get(key)) == 1
