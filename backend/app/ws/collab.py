from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from pycrdt_websocket import WebsocketServer
from sqlalchemy import select

from ..database import AsyncSessionLocal
from ..models import Participant, ActionLog

router = APIRouter()
yws_server = WebsocketServer()  # started in main.py lifespan


class _Adapter:
    """Adapts FastAPI WebSocket to the interface pycrdt-websocket expects."""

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
        except WebSocketDisconnect:
            raise StopAsyncIteration
        except Exception:
            raise StopAsyncIteration

    async def send(self, data: bytes) -> None:
        await self._ws.send_bytes(data)

    async def recv(self) -> bytes:
        return await self._ws.receive_bytes()


async def _log(room_id: str, name: str, action: str):
    async with AsyncSessionLocal() as db:
        db.add(ActionLog(room_id=room_id, participant_name=name, action=action))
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

    await _log(participant.room_id, participant.name, "connect")
    adapter = _Adapter(ws, room_code)
    try:
        async with yws_server.get_room(room_code) as room:
            await room.serve(adapter)
    except WebSocketDisconnect:
        pass
    finally:
        await _log(participant.room_id, participant.name, "disconnect")
