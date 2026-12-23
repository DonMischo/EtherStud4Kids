"""Tests for the rooms API: create, get, teacher-login, patch, activity log."""
import pytest
from httpx import AsyncClient


# ---------------------------------------------------------------------------
# Room creation
# ---------------------------------------------------------------------------

async def test_create_room_minimal(client: AsyncClient):
    r = await client.post("/api/rooms", json={"teacher_name": "Frau Müller", "password": "pass"})
    assert r.status_code == 200
    data = r.json()
    assert len(data["code"]) == 6
    assert data["teacher_name"] == "Frau Müller"
    assert data["is_permanent"] is True
    assert data["room_name"] is None


async def test_create_room_with_name(client: AsyncClient):
    r = await client.post("/api/rooms", json={"teacher_name": "T", "password": "p", "room_name": "Mathe7b"})
    assert r.status_code == 200
    assert r.json()["room_name"] == "Mathe7b"


async def test_create_room_duplicate_name_returns_409(client: AsyncClient):
    await client.post("/api/rooms", json={"teacher_name": "T1", "password": "p", "room_name": "SameName"})
    r = await client.post("/api/rooms", json={"teacher_name": "T2", "password": "p", "room_name": "SameName"})
    assert r.status_code == 409


async def test_create_room_null_name_no_conflict(client: AsyncClient):
    """Two rooms with room_name=null must both succeed (NULL is not unique-checked)."""
    r1 = await client.post("/api/rooms", json={"teacher_name": "T1", "password": "p"})
    r2 = await client.post("/api/rooms", json={"teacher_name": "T2", "password": "p"})
    assert r1.status_code == 200
    assert r2.status_code == 200


# ---------------------------------------------------------------------------
# Room lookup
# ---------------------------------------------------------------------------

async def test_get_room_by_code(client: AsyncClient, room):
    room_json, _ = room
    r = await client.get(f"/api/rooms/{room_json['code']}")
    assert r.status_code == 200
    assert r.json()["code"] == room_json["code"]


async def test_get_room_by_name(client: AsyncClient):
    r = await client.post("/api/rooms", json={"teacher_name": "T", "password": "p", "room_name": "Bio10"})
    assert r.status_code == 200
    r2 = await client.get("/api/rooms/Bio10")
    assert r2.status_code == 200
    assert r2.json()["room_name"] == "Bio10"


async def test_get_room_code_case_insensitive(client: AsyncClient, room):
    room_json, _ = room
    code_lower = room_json["code"].lower()
    r = await client.get(f"/api/rooms/{code_lower}")
    assert r.status_code == 200


async def test_get_room_not_found(client: AsyncClient):
    r = await client.get("/api/rooms/XXXXXX")
    assert r.status_code == 404


# ---------------------------------------------------------------------------
# Teacher login
# ---------------------------------------------------------------------------

async def test_teacher_login_success(client: AsyncClient, room):
    room_json, token = room
    assert len(token) > 10  # valid UUID


async def test_teacher_login_wrong_password(client: AsyncClient, room):
    room_json, _ = room
    r = await client.post(f"/api/rooms/{room_json['code']}/teacher-login", json={"password": "wrong"})
    assert r.status_code == 401


async def test_teacher_login_unknown_room(client: AsyncClient):
    r = await client.post("/api/rooms/XXXXXX/teacher-login", json={"password": "x"})
    assert r.status_code == 404


# ---------------------------------------------------------------------------
# Patch (permanent toggle)
# ---------------------------------------------------------------------------

async def test_patch_room_permanent_toggle(client: AsyncClient, room):
    room_json, token = room
    code = room_json["code"]
    r = await client.patch(f"/api/rooms/{code}?token={token}", json={"is_permanent": False})
    assert r.status_code == 200
    assert r.json()["is_permanent"] is False


async def test_patch_room_unauthorized(client: AsyncClient, room, room_with_student):
    room_json, teacher_token, student = room_with_student
    student_token = student["session_token"]
    r = await client.patch(
        f"/api/rooms/{room_json['code']}?token={student_token}", json={"is_permanent": False}
    )
    assert r.status_code == 403


# ---------------------------------------------------------------------------
# Activity log
# ---------------------------------------------------------------------------

async def test_log_activity_and_get_log(client: AsyncClient, room_with_student):
    room_json, teacher_token, student = room_with_student
    code = room_json["code"]
    student_token = student["session_token"]

    # Student logs activity
    r = await client.post(
        f"/api/rooms/{code}/activity?token={student_token}",
        json={"action": "insert", "detail": '"hello"'},
    )
    assert r.status_code == 200

    # Teacher reads log
    log = await client.get(f"/api/rooms/{code}/log?token={teacher_token}")
    assert log.status_code == 200
    actions = [e["action"] for e in log.json()]
    assert "insert" in actions
    assert "join" in actions  # join was logged by the fixture


async def test_get_log_student_forbidden(client: AsyncClient, room_with_student):
    room_json, _, student = room_with_student
    r = await client.get(f"/api/rooms/{room_json['code']}/log?token={student['session_token']}")
    assert r.status_code == 403


async def test_log_activity_kicked_student_forbidden(client: AsyncClient, room_with_student):
    room_json, teacher_token, student = room_with_student
    code = room_json["code"]
    # Kick the student
    await client.post(
        f"/api/rooms/{code}/kick?token={teacher_token}",
        json={"participant_id": student["id"]},
    )
    r = await client.post(
        f"/api/rooms/{code}/activity?token={student['session_token']}",
        json={"action": "insert", "detail": "x"},
    )
    assert r.status_code == 403


# ---------------------------------------------------------------------------
# Writing mode
# ---------------------------------------------------------------------------

async def test_patch_room_mode_leaves_permanent_alone(client: AsyncClient, room):
    room_json, token = room
    url = f"/api/rooms/{room_json['code']}?token={token}"
    assert room_json["mode"] == "free"
    await client.patch(url, json={"is_permanent": False})
    r = await client.patch(url, json={"mode": "wortstaffel"})
    assert (r.json()["mode"], r.json()["is_permanent"]) == ("wortstaffel", False)
    assert (await client.patch(url, json={"mode": "quatsch"})).status_code == 422


async def test_database_from_an_older_version_is_upgraded(client: AsyncClient):
    """create_all never alters existing tables, so startup has to add the column."""
    from sqlalchemy import text
    from app.database import add_missing_columns, engine
    async with engine.begin() as conn:
        await conn.execute(text("ALTER TABLE rooms DROP COLUMN mode"))
        await conn.execute(text(
            "INSERT INTO rooms (id, code, teacher_name, password_hash, created_at, is_active, is_permanent)"
            " VALUES ('1', 'OLD123', 'T', 'x', '2026-01-01 00:00:00', 1, 1)"
        ))
        await conn.run_sync(add_missing_columns)
        await conn.run_sync(add_missing_columns)  # every later start
    assert (await client.get("/api/rooms/OLD123")).json()["mode"] == "free"
