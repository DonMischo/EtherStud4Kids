"""Tests for the document save / load endpoints."""
import base64
import pytest
from httpx import AsyncClient


async def test_load_document_empty(client: AsyncClient, room):
    room_json, token = room
    r = await client.get(f"/api/rooms/{room_json['code']}/document?token={token}")
    assert r.status_code == 200
    assert r.json()["ydoc_state"] is None


async def test_save_and_load_document(client: AsyncClient, room):
    room_json, token = room
    code = room_json["code"]
    payload = base64.b64encode(b"fake-ydoc-bytes").decode()

    save = await client.post(
        f"/api/rooms/{code}/document/save?token={token}",
        json={"ydoc_state": payload},
    )
    assert save.status_code == 200

    load = await client.get(f"/api/rooms/{code}/document?token={token}")
    assert load.status_code == 200
    assert load.json()["ydoc_state"] == payload


async def test_save_document_student_forbidden(client: AsyncClient, room_with_student):
    room_json, _, student = room_with_student
    code = room_json["code"]
    payload = base64.b64encode(b"data").decode()
    r = await client.post(
        f"/api/rooms/{code}/document/save?token={student['session_token']}",
        json={"ydoc_state": payload},
    )
    assert r.status_code == 403


async def test_load_document_student_allowed(client: AsyncClient, room_with_student):
    """Students can load the document (read-only)."""
    room_json, teacher_token, student = room_with_student
    code = room_json["code"]

    # Teacher saves first
    payload = base64.b64encode(b"content").decode()
    await client.post(
        f"/api/rooms/{code}/document/save?token={teacher_token}",
        json={"ydoc_state": payload},
    )

    r = await client.get(f"/api/rooms/{code}/document?token={student['session_token']}")
    assert r.status_code == 200
    assert r.json()["ydoc_state"] == payload


async def test_save_overwrites_previous(client: AsyncClient, room):
    room_json, token = room
    code = room_json["code"]

    first = base64.b64encode(b"first-state").decode()
    second = base64.b64encode(b"second-state").decode()

    await client.post(f"/api/rooms/{code}/document/save?token={token}", json={"ydoc_state": first})
    await client.post(f"/api/rooms/{code}/document/save?token={token}", json={"ydoc_state": second})

    r = await client.get(f"/api/rooms/{code}/document?token={token}")
    assert r.json()["ydoc_state"] == second
