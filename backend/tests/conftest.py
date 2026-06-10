"""
Shared fixtures for all backend tests.

We swap the production Postgres engine for an in-memory SQLite database by
setting DATABASE_URL *before* any app module is imported (pydantic-settings
reads env vars on first import of config.py).  The same SQLite engine is then
also used by the FastAPI dependency-override of get_db, so every request in a
test hits the same database that our fixtures have populated.

Each test gets a clean schema: the autouse `reset_database` fixture calls
create_all before the test and drop_all after.
"""
import os
import sys
from unittest.mock import MagicMock, AsyncMock

# ---------------------------------------------------------------------------
# Must happen before any app import
# ---------------------------------------------------------------------------

# pydantic_settings reads DATABASE_URL from os.environ on first Settings() call
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///./tests/test_temp.db"
os.environ.setdefault("SECRET_KEY", "test-secret-key")

# pycrdt requires a Rust extension that may not be available in CI / dev.
# Stub it out — tests never use WebSocket/CRDT functionality.
_pycrdt_stub = MagicMock()
_pycrdt_stub.Doc = MagicMock
sys.modules.setdefault("pycrdt", _pycrdt_stub)
sys.modules.setdefault("pycrdt_websocket", MagicMock())

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport

# Import app modules AFTER env is set
from app.models import Base
from app.database import engine, AsyncSessionLocal, get_db


# ---------------------------------------------------------------------------
# Database lifecycle
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture(autouse=True)
async def reset_database():
    """Create all tables before each test; drop them after."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # Admin uses an in-memory token set — clear it to prevent cross-test leakage
    from app.routers import admin as admin_mod
    admin_mod._tokens.clear()

    yield

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


# ---------------------------------------------------------------------------
# HTTP client
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def client():
    """Async HTTP client wired to the FastAPI app with the test database."""
    from app.main import app

    async def override_get_db():
        async with AsyncSessionLocal() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# Higher-level helpers used across test modules
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def room(client: AsyncClient):
    """Create a room and return (room_json, teacher_token)."""
    r = await client.post("/api/rooms", json={"teacher_name": "Teacher", "password": "secret"})
    assert r.status_code == 200, r.text
    room_json = r.json()
    login = await client.post(
        f"/api/rooms/{room_json['code']}/teacher-login", json={"password": "secret"}
    )
    assert login.status_code == 200
    return room_json, login.json()["session_token"]


@pytest_asyncio.fixture
async def room_with_student(room, client: AsyncClient):
    """A room fixture that also has one student already joined."""
    room_json, teacher_token = room
    join = await client.post(
        f"/api/rooms/{room_json['code']}/join", json={"name": "Alice"}
    )
    assert join.status_code == 200
    return room_json, teacher_token, join.json()
