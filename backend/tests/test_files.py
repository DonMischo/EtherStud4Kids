"""Tests for uploading files into a room."""
import pytest
from httpx import AsyncClient

import app.routers.files as files


async def upload(client, room, token, name="bild.png", data=b"abc", mime="image/png"):
    return await client.post(f"/api/rooms/{room['code']}/files?token={token}", files={"file": (name, data, mime)})


async def test_student_uploads_and_file_is_served_safely(client: AsyncClient, room_with_student):
    room, _, student = room_with_student
    r = await upload(client, room, student["session_token"], "bild.svg", b"<svg/>", "image/svg+xml")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["filename"] == "bild.svg" and body["is_image"] is True
    served = await client.get(body["url"])
    assert served.content == b"<svg/>"
    assert served.headers["x-content-type-options"] == "nosniff"
    assert "sandbox" in served.headers["content-security-policy"]


async def test_document_is_not_an_image(client: AsyncClient, room):
    r = await upload(client, *room, "blatt.pdf", b"%PDF", "application/pdf")
    assert r.json()["is_image"] is False
    assert "content-security-policy" not in (await client.get(r.json()["url"])).headers  # Chrome blocks sandboxed PDFs


@pytest.mark.parametrize("name", ["seite.html", "x.js", "ohne", "a.png.exe"])
async def test_other_file_types_are_rejected(client: AsyncClient, room, name):
    assert (await upload(client, *room, name)).status_code == 400


async def test_too_large_file_is_rejected(client: AsyncClient, room, monkeypatch):
    monkeypatch.setattr(files, "MAX_FILE_BYTES", 2)
    assert (await upload(client, *room)).status_code == 413


async def test_only_current_participants_of_the_room_may_upload(client: AsyncClient, room_with_student):
    room, teacher_token, student = room_with_student
    other = (await client.post("/api/rooms", json={"teacher_name": "T2", "password": "x"})).json()
    assert (await upload(client, other, student["session_token"])).status_code == 403
    assert (await upload(client, room, "wrong")).status_code == 403
    await client.post(f"/api/rooms/{room['code']}/kick?token={teacher_token}", json={"participant_id": student["id"]})
    assert (await upload(client, room, student["session_token"])).status_code == 403
