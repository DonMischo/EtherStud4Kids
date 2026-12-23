"""Wortstaffel: one student writes at a time, and the turn moves round the room.

Who may type is enforced in the browser (the editor is read-only while waiting);
this socket only agrees on whose turn it is.
"""
from dataclasses import dataclass, field
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from sqlalchemy import select

from ..database import AsyncSessionLocal
from ..models import Participant, Room

router = APIRouter()


@dataclass
class _RoomTurns:
    current: str | None = None  # participant id
    students: dict[str, WebSocket] = field(default_factory=dict)  # in order of arrival = writing order
    teachers: set[WebSocket] = field(default_factory=set)

    async def send_state(self) -> None:
        for ws in [*self.students.values(), *self.teachers]:
            try:
                await ws.send_json({"current": self.current})
            except Exception:
                pass  # its own handler notices the disconnect and cleans up

    def next(self) -> str | None:
        order = list(self.students)
        if not order:
            return None
        return order[(order.index(self.current) + 1) % len(order)] if self.current in order else order[0]


_rooms: dict[str, _RoomTurns] = {}


@router.websocket("/ws/{room_slug}/turns")
async def turns_ws(ws: WebSocket, room_slug: str, token: str = Query(...)):
    await ws.accept()
    async with AsyncSessionLocal() as db:
        row = (await db.execute(
            select(Participant, Room.code).join(Room).where(
                Participant.session_token == token,
                Participant.is_kicked == False,
            )
        )).first()
    if not row:
        await ws.close(code=4001)
        return
    participant, code = row  # the token decides the room, as in collab_ws

    turns = _rooms.setdefault(code, _RoomTurns())
    if participant.is_teacher:
        turns.teachers.add(ws)
    else:
        turns.students[participant.id] = ws

    try:
        await ws.send_json({"current": turns.current})
        while True:
            msg = await ws.receive_json()
            action = msg.get("action")
            if action == "next_turn" and (participant.is_teacher or turns.current == participant.id):
                turns.current = turns.next()
            elif action == "set_turn" and participant.is_teacher:
                turns.current = msg.get("participant_id")
            elif action == "clear_turn" and participant.is_teacher:
                turns.current = None
            else:
                continue
            await turns.send_state()
    except WebSocketDisconnect:
        pass
    finally:
        turns.teachers.discard(ws)
        if turns.students.get(participant.id) is ws:  # not the new socket after a reload
            del turns.students[participant.id]
            if turns.current == participant.id:
                turns.current = None
                await turns.send_state()
        if not turns.students and not turns.teachers:
            _rooms.pop(code, None)
