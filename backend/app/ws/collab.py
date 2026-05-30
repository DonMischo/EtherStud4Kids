"""
Y.js WebSocket sync endpoint.
Uses pycrdt-websocket to handle the y-websocket protocol.
Each room code maps to one shared YDoc in memory.
Ownership enforcement (phase 5) will intercept updates here.
"""
import asyncio
import json
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from pycrdt_websocket import WebsocketServer
from sqlalchemy import select

from ..database import AsyncSessionLocal
from ..models import Participant, ActionLog

router = APIRouter()
_yws_server = WebsocketServer()

# active connections: room_code -> set of participant names
_room_connections: dict[str, set[str]] = {}


class _FastAPIAdapter:
    """Adapts a FastAPI WebSocket to the interface pycrdt-websocket expects."""

    def __init__(self, ws: WebSocket, path: str):
        self._ws = ws
        self._path = path

    @property
    def path(self) -> str:
        return self._path

    def __aiter__(self):
        return self

    async def __anext__(self) -> bytes:
        try:
            return await self._ws.receive_bytes()
        except Exception:
            raise StopAsyncIteration

    async def send(self, data: bytes) -> None:
        await self._ws.send_bytes(data)

    async def recv(self) -> bytes:
        return await self._ws.receive_bytes()


async def _log(room_id: str, name: str, action: str, detail: str | None = None):
    async with AsyncSessionLocal() as db:
        db.add(ActionLog(room_id=room_id, participant_name=name, action=action, detail=detail))
        await db.commit()


@router.websocket("/ws/{room_code}")
async def collab_ws(ws: WebSocket, room_code: str, token: str = Query(...)):
    await ws.accept()

    async with AsyncSessionLocal() as db:
        result = await db.execute(
            select(Participant).where(
                Participant.session_token == token,
                Participant.is_kicked == False,
            )
        )
        participant = result.scalar_one_or_none()

    if not participant:
        await ws.close(code=4001)
        return

    # Track connection
    _room_connections.setdefault(room_code, set()).add(participant.name)
    await _log(participant.room_id, participant.name, "connect")

    # Broadcast updated presence to room (simple JSON message on a side channel)
    await _broadcast_presence(room_code, ws)

    adapter = _FastAPIAdapter(ws, room_code)
    try:
        async with _yws_server.get_room(room_code) as room:
            await room.serve(adapter)
    except WebSocketDisconnect:
        pass
    finally:
        _room_connections.get(room_code, set()).discard(participant.name)
        await _log(participant.room_id, participant.name, "disconnect")


async def _broadcast_presence(room_code: str, _ws: WebSocket):
    # Presence is handled via Y.js awareness protocol automatically.
    # This is a placeholder for any extra signalling needed.
    pass


def get_ydoc_state(room_code: str) -> bytes | None:
    """Return current in-memory Y.js doc state for saving."""
    room = _yws_server._rooms.get(room_code)
    if room is None:
        return None
    return bytes(room.ydoc.get_state())
