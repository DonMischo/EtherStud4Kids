"""Tests for the admin endpoints: setup, login, room management."""
import pytest
from httpx import AsyncClient


async def _admin_token(client: AsyncClient, username="admin", password="adminpass") -> str:
    r = await client.post("/api/admin/setup", json={"username": username, "password": password})
    assert r.status_code == 200
    return r.json()["token"]


# ---------------------------------------------------------------------------
# Status
# ---------------------------------------------------------------------------

async def test_status_no_admin(client: AsyncClient):
    r = await client.get("/api/admin/status")
    assert r.status_code == 200
    assert r.json()["exists"] is False


async def test_status_after_setup(client: AsyncClient):
    await _admin_token(client)
    r = await client.get("/api/admin/status")
    assert r.json()["exists"] is True


# ---------------------------------------------------------------------------
# Setup
# ---------------------------------------------------------------------------

async def test_setup_creates_admin(client: AsyncClient):
    r = await client.post("/api/admin/setup", json={"username": "root", "password": "pass"})
    assert r.status_code == 200
    assert "token" in r.json()


async def test_setup_conflict_if_already_exists(client: AsyncClient):
    await _admin_token(client)
    r = await client.post("/api/admin/setup", json={"username": "other", "password": "x"})
    assert r.status_code == 409


# ---------------------------------------------------------------------------
# Login
# ---------------------------------------------------------------------------

async def test_login_success(client: AsyncClient):
    await _admin_token(client, "admin", "adminpass")
    r = await client.post("/api/admin/login", json={"username": "admin", "password": "adminpass"})
    assert r.status_code == 200
    assert len(r.json()["token"]) == 64  # secrets.token_hex(32) → 64 hex chars


async def test_login_wrong_password(client: AsyncClient):
    await _admin_token(client)
    r = await client.post("/api/admin/login", json={"username": "admin", "password": "wrong"})
    assert r.status_code == 401


async def test_login_unknown_user(client: AsyncClient):
    r = await client.post("/api/admin/login", json={"username": "ghost", "password": "x"})
    assert r.status_code == 401


# ---------------------------------------------------------------------------
# Room management
# ---------------------------------------------------------------------------

async def test_list_rooms_empty(client: AsyncClient):
    token = await _admin_token(client)
    r = await client.get(f"/api/admin/rooms?token={token}")
    assert r.status_code == 200
    assert r.json() == []


async def test_list_rooms_shows_created_rooms(client: AsyncClient):
    token = await _admin_token(client)
    await client.post("/api/rooms", json={"teacher_name": "T1", "password": "p"})
    await client.post("/api/rooms", json={"teacher_name": "T2", "password": "p"})
    r = await client.get(f"/api/admin/rooms?token={token}")
    assert r.status_code == 200
    assert len(r.json()) == 2


async def test_list_rooms_unauthenticated(client: AsyncClient):
    r = await client.get("/api/admin/rooms?token=fake-token")
    assert r.status_code == 401


async def test_delete_room(client: AsyncClient):
    token = await _admin_token(client)
    create = await client.post("/api/rooms", json={"teacher_name": "T", "password": "p"})
    code = create.json()["code"]

    r = await client.delete(f"/api/admin/rooms/{code}?token={token}")
    assert r.status_code == 200

    r2 = await client.get(f"/api/rooms/{code}")
    assert r2.status_code == 404


async def test_delete_room_not_found(client: AsyncClient):
    token = await _admin_token(client)
    r = await client.delete(f"/api/admin/rooms/XXXXXX?token={token}")
    assert r.status_code == 404


async def test_delete_room_unauthenticated(client: AsyncClient):
    create = await client.post("/api/rooms", json={"teacher_name": "T", "password": "p"})
    code = create.json()["code"]
    r = await client.delete(f"/api/admin/rooms/{code}?token=fake")
    assert r.status_code == 401
