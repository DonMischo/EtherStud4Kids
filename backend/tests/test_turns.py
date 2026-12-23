"""Tests for Wortstaffel: one student writes at a time, in turn."""
import asyncio

import pytest
from fastapi import WebSocketDisconnect

import app.ws.turns as turns


class FakeJsonSocket:
    def __init__(self):
        self.inbox: asyncio.Queue = asyncio.Queue()
        self.current: str | None = "nothing received"
        self.close_code: int | None = None

    async def accept(self):
        pass

    async def send_json(self, msg: dict):
        self.current = msg["current"]

    async def receive_json(self) -> dict:
        msg = await self.inbox.get()
        if msg is None:
            raise WebSocketDisconnect(1000)
        return msg

    async def close(self, code: int = 1000):
        self.close_code = code
        self.inbox.put_nowait(None)


@pytest.fixture(autouse=True)
def clean_state():
    turns._rooms.clear()


@pytest.fixture
async def classroom(client, room):
    """Teacher, Alice and Ben connected. Yields (sockets, ids, send)."""
    room_json, teacher_token = room
    sockets, ids, tasks = {}, {}, []

    async def connect(name: str, token: str):
        ws = sockets[name] = FakeJsonSocket()
        tasks.append(asyncio.create_task(turns.turns_ws(ws, room_json["code"], token)))
        while ws.current == "nothing received":
            await asyncio.sleep(0.01)

    async def send(name: str, msg: dict | None):
        sockets[name].inbox.put_nowait(msg)
        await asyncio.sleep(0.05)

    await connect("teacher", teacher_token)
    for name in ("Alice", "Ben"):
        p = (await client.post(f"/api/rooms/{room_json['code']}/join", json={"name": name})).json()
        ids[name] = p["id"]
        await connect(name, p["session_token"])
    yield sockets, ids, send
    for ws in sockets.values():
        ws.inbox.put_nowait(None)
    await asyncio.gather(*tasks)
    assert turns._rooms == {}  # nothing stays behind once everyone has left


def seen(sockets) -> set:
    return {ws.current for ws in sockets.values()}


async def test_teacher_sets_advances_and_clears_the_turn(classroom):
    sockets, ids, send = classroom
    assert seen(sockets) == {None}
    await send("teacher", {"action": "set_turn", "participant_id": ids["Ben"]})
    assert seen(sockets) == {ids["Ben"]}
    await send("teacher", {"action": "next_turn"})
    assert seen(sockets) == {ids["Alice"]}  # wraps around
    await send("teacher", {"action": "clear_turn"})
    assert seen(sockets) == {None}


async def test_student_passes_on_only_their_own_turn(classroom):
    sockets, ids, send = classroom
    await send("teacher", {"action": "set_turn", "participant_id": ids["Alice"]})
    await send("Ben", {"action": "next_turn"})
    await send("Ben", {"action": "set_turn", "participant_id": ids["Ben"]})
    assert seen(sockets) == {ids["Alice"]}
    await send("Alice", {"action": "next_turn"})
    assert seen(sockets) == {ids["Ben"]}


async def test_turn_is_cleared_when_that_student_leaves(classroom):
    sockets, ids, send = classroom
    await send("teacher", {"action": "set_turn", "participant_id": ids["Alice"]})
    await send("Alice", None)
    assert sockets["teacher"].current is None and sockets["Ben"].current is None


async def test_unknown_token_is_rejected(room):
    ws = FakeJsonSocket()
    await turns.turns_ws(ws, room[0]["code"], "wrong")
    assert ws.close_code == 4001
