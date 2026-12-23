"""Integration tests: GET /platform/stats counts real schools apart from workspaces (workspaces plan S7c).

The stats are platform-wide, so other tests' rows are in the same database. Each test reads the
stats before and after adding its own tenants and asserts on the difference. Redis is mocked to
always miss (integration conftest), so every request recomputes from the database.

Run with: uv run pytest app/tests/integration/test_platform_stats_workspaces.py -v
"""

import uuid

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.school import School, SchoolType
from app.models.user import User
from app.tests.integration.conftest import make_auth_header

COUNT_FIELDS = ("total_schools", "total_teacher_workspaces", "total_family_workspaces")


async def _counts(client: AsyncClient, admin: User) -> dict[str, int]:
    response = await client.get("/api/v1/platform/stats", headers=make_auth_header(admin))
    assert response.status_code == 200
    data = response.json()
    return {field: data[field] for field in COUNT_FIELDS}


def _tenant(school_type: SchoolType, status: str = "active") -> School:
    return School(
        id=uuid.uuid4(),
        name=f"{school_type} tenant",
        slug=f"s7c-{uuid.uuid4().hex[:8]}",
        status=status,
        type=school_type,
    )


async def test_platform_stats_when_workspaces_added_then_counted_apart_from_schools(
    client: AsyncClient, kaihle_admin: User, db_session: AsyncSession
) -> None:
    before = await _counts(client, kaihle_admin)
    db_session.add_all(
        [
            _tenant(SchoolType.SCHOOL),
            _tenant(SchoolType.TEACHER_WORKSPACE),
            _tenant(SchoolType.TEACHER_WORKSPACE),
            _tenant(SchoolType.FAMILY),
        ]
    )
    await db_session.commit()

    after = await _counts(client, kaihle_admin)

    assert after["total_schools"] - before["total_schools"] == 1
    assert after["total_teacher_workspaces"] - before["total_teacher_workspaces"] == 2
    assert after["total_family_workspaces"] - before["total_family_workspaces"] == 1


async def test_platform_stats_when_tenant_suspended_then_not_counted(
    client: AsyncClient, kaihle_admin: User, db_session: AsyncSession
) -> None:
    before = await _counts(client, kaihle_admin)
    db_session.add_all([_tenant(SchoolType.SCHOOL, status="suspended"), _tenant(SchoolType.FAMILY, status="suspended")])
    await db_session.commit()

    after = await _counts(client, kaihle_admin)

    assert after == before
