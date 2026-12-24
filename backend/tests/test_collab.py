"""Tests for the collaboration WebSocket: what it stores, and whose socket it tracks."""
import asyncio

import pytest
from fastapi import WebSocketDisconnect
from pycrdt import Doc, Text
from sqlalchemy import select

import app.ws.collab as collab
from app.database import AsyncSessionLocal
from app.models import Document, Room


class FakeWebSocket:
    """A client that sends the given frames and then stays until hang_up()."""
    client = None

    def __init__(self, *frames: bytes):
        self.inbox: asyncio.Queue = asyncio.Queue()
        self.sent: list[bytes] = []
        self.close_code: int | None = None
        for frame in frames:
            self.inbox.put_nowait(frame)

    async def accept(self):
        pass

    async def send_bytes(self, data: bytes):
        self.sent.append(data)

    async def receive_bytes(self) -> bytes:
        frame = await self.inbox.get()
        if frame is None:
            raise WebSocketDisconnect(1000)
        return frame

    async def close(self, code: int = 1000):
        self.close_code = code
        self.hang_up()

    def hang_up(self):
        self.inbox.put_nowait(None)


@pytest.fixture(autouse=True)
def clean_state():
    for store in (collab._docs, collab._clients, collab._participant_ws):
        store.clear()


def text_update(text: str) -> bytes:
    doc = Doc()
    doc["t"] = Text(text)
    return bytes(doc.get_update())


def read_text(state: bytes) -> str:
    doc = Doc()
    doc["t"] = Text()
    doc.apply_update(state)
    return str(doc["t"])


async def stored_state(code: str) -> bytes | None:
    async with AsyncSessionLocal() as db:
        return (await db.execute(
            select(Document.ydoc_state).join(Room).where(Room.code == code)
        )).scalar_one_or_none()


async def store_state(code: str, state: bytes) -> None:
    async with AsyncSessionLocal() as db:
        doc = (await db.execute(select(Document).join(Room).where(Room.code == code))).scalar_one()
        doc.ydoc_state = state
        await db.commit()


async def test_text_is_saved_when_last_person_leaves(room_with_student):
    room, _, student = room_with_student
    ws = FakeWebSocket(collab._update_msg(text_update("Hallo")))
    ws.hang_up()
    await collab.collab_ws(ws, room["code"], student["session_token"])
    assert read_text(await stored_state(room["code"])) == "Hallo"
    assert room["code"] not in collab._docs


async def test_leaving_keeps_text_saved_by_button(room_with_student):
    """The save button writes past the in-memory document; leaving must not undo that."""
    room, _, student = room_with_student
    ws = FakeWebSocket()
    task = asyncio.create_task(collab.collab_ws(ws, room["code"], student["session_token"]))
    while room["code"] not in collab._docs:
        await asyncio.sleep(0.01)
    await store_state(room["code"], text_update("per Knopf"))
    ws.hang_up()
    await task
    assert read_text(await stored_state(room["code"])) == "per Knopf"


async def test_unreadable_document_is_not_replaced_by_an_empty_one(room_with_student):
    room, _, student = room_with_student
    await store_state(room["code"], b"\xff\xff\xff")
    ws = FakeWebSocket()
    ws.hang_up()
    await collab.collab_ws(ws, room["code"], student["session_token"])
    assert ws.close_code == 1011
    assert room["code"] not in collab._docs
    assert await stored_state(room["code"]) == b"\xff\xff\xff"


async def test_damaged_message_does_not_end_the_connection(room_with_student):
    room, _, student = room_with_student
    ws = FakeWebSocket(collab._update_msg(b"\xff\xff\xff"), collab._update_msg(text_update("danach")))
    ws.hang_up()
    await collab.collab_ws(ws, room["code"], student["session_token"])
    assert read_text(await stored_state(room["code"])) == "danach"


async def test_kick_reaches_the_socket_opened_by_a_reload(room_with_student):
    room, _, student = room_with_student
    first, second = FakeWebSocket(), FakeWebSocket()
    t1 = asyncio.create_task(collab.collab_ws(first, room["code"], student["session_token"]))
    while collab._participant_ws.get(student["id"]) is not first:
        await asyncio.sleep(0.01)
    t2 = asyncio.create_task(collab.collab_ws(second, room["code"], student["session_token"]))
    await t1  # the server replaces the old socket
    assert first.close_code == 1001
    await collab.kick_ws(student["id"])
    assert second.close_code == 4003
    await t2


async def test_temporary_room_is_deleted_with_its_files(client, room_with_student):
    from app.routers.helpers import room_files_dir
    room, teacher_token, student = room_with_student
    await client.patch(f"/api/rooms/{room['code']}?token={teacher_token}", json={"is_permanent": False})
    folder = room_files_dir(room["id"])
    folder.mkdir(parents=True)
    (folder / "a.txt").write_text("x")
    ws = FakeWebSocket()
    ws.hang_up()
    await collab.collab_ws(ws, room["code"], student["session_token"])
    assert (await client.get(f"/api/rooms/{room['code']}")).status_code == 404
    assert not folder.exists()
