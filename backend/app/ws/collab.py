"""
Y.js sync protocol implementation using pycrdt.
Handles sync step 1/2, incremental updates, and awareness relay.
Also tracks active connections so kicked students can be disconnected immediately.
"""
from collections import defaultdict
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from pycrdt import Doc
from sqlalchemy import select

from ..database import AsyncSessionLocal
from ..models import Participant, ActionLog

router = APIRouter()

# room_code -> YDoc
_docs: dict[str, Doc] = {}
# room_code -> set of active WebSockets
_clients: dict[str, set[WebSocket]] = defaultdict(set)
# participant_id -> WebSocket (for kick)
_participant_ws: dict[str, WebSocket] = {}

# --- Y.js wire protocol helpers ---

MSG_SYNC = 0
MSG_AWARENESS = 1
SYNC_STEP1 = 0
SYNC_STEP2 = 1
SYNC_UPDATE = 2


def _enc_varint(n: int) -> bytes:
    buf = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            b |= 0x80
        buf.append(b)
        if not n:
            break
    return bytes(buf)


def _dec_varint(data: bytes, pos: int) -> tuple[int, int]:
    result = shift = 0
    while True:
        b = data[pos]; pos += 1
        result |= (b & 0x7F) << shift
        if not (b & 0x80):
            return result, pos
        shift += 7


def _enc_varbytes(data: bytes) -> bytes:
    return _enc_varint(len(data)) + data


def _dec_varbytes(data: bytes, pos: int) -> tuple[bytes, int]:
    length, pos = _dec_varint(data, pos)
    return data[pos: pos + length], pos + length


def _sync1(sv: bytes) -> bytes:
    return bytes([MSG_SYNC, SYNC_STEP1]) + _enc_varbytes(sv)


def _sync2(update: bytes) -> bytes:
    return bytes([MSG_SYNC, SYNC_STEP2]) + _enc_varbytes(update)


def _update_msg(update: bytes) -> bytes:
    return bytes([MSG_SYNC, SYNC_UPDATE]) + _enc_varbytes(update)


# --- helpers ---

async def _broadcast(room_code: str, data: bytes, exclude: WebSocket | None = None) -> None:
    dead: set[WebSocket] = set()
    for client in list(_clients.get(room_code, set())):
        if client is exclude:
            continue
        try:
            await client.send_bytes(data)
        except Exception:
            dead.add(client)
    _clients[room_code] -= dead


async def _log(room_id: str, name: str, action: str) -> None:
    async with AsyncSessionLocal() as db:
        db.add(ActionLog(room_id=room_id, participant_name=name, action=action))
        await db.commit()


async def kick_ws(participant_id: str) -> None:
    """Close the active WebSocket for a kicked participant."""
    ws = _participant_ws.get(participant_id)
    if ws:
        try:
            await ws.close(code=4003)
        except Exception:
            pass


# --- WebSocket endpoint ---

@router.websocket("/ws/{room_code}")
async def collab_ws(ws: WebSocket, room_code: str, token: str = Query(...)):
    await ws.accept()

    async with AsyncSessionLocal() as db:
        participant = (await db.execute(
            select(Participant).where(
                Participant.session_token == token,
                Participant.is_kicked == False,
            )
        )).scalar_one_or_none()

    if not participant:
        await ws.close(code=4001)
        return

    doc = _docs.setdefault(room_code, Doc())
    _clients[room_code].add(ws)
    _participant_ws[participant.id] = ws

    await _log(participant.room_id, participant.name, "connect")

    # Initiate sync: send our state vector so client can send us what we're missing
    await ws.send_bytes(_sync1(bytes(doc.get_state())))

    try:
        while True:
            data = await ws.receive_bytes()
            if not data:
                continue

            msg_type, pos = _dec_varint(data, 0)

            if msg_type == MSG_SYNC:
                sync_type, pos = _dec_varint(data, pos)
                payload, _ = _dec_varbytes(data, pos)

                if sync_type == SYNC_STEP1:
                    # Client sent its state vector → reply with what it's missing
                    update = bytes(doc.get_update(payload))
                    await ws.send_bytes(_sync2(update))

                elif sync_type in (SYNC_STEP2, SYNC_UPDATE):
                    # Client sent updates → apply and broadcast
                    doc.apply_update(payload)
                    await _broadcast(room_code, _update_msg(payload), exclude=ws)

            elif msg_type == MSG_AWARENESS:
                # Relay cursor/awareness to all other clients unchanged
                await _broadcast(room_code, data, exclude=ws)

    except WebSocketDisconnect:
        pass
    finally:
        _clients[room_code].discard(ws)
        _participant_ws.pop(participant.id, None)
        await _log(participant.room_id, participant.name, "disconnect")
