import logging
import shutil
from collections import defaultdict
from datetime import datetime
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from pycrdt import Doc
from sqlalchemy import select

from ..database import AsyncSessionLocal
from ..models import Participant, ActionLog, Room, Document
from ..routers.helpers import room_files_dir

log = logging.getLogger(__name__)
router = APIRouter()

_docs: dict[str, Doc] = {}
_clients: dict[str, set[WebSocket]] = defaultdict(set)
_participant_ws: dict[str, WebSocket] = {}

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


def _apply_update(doc: Doc, update: bytes) -> None:
    """pycrdt reports damaged data as a Rust panic, which `except Exception` misses."""
    try:
        doc.apply_update(update)
    except BaseException as e:
        if type(e).__name__ != "PanicException":
            raise
        raise ValueError(f"Invalid Yjs update: {e}") from e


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


async def _write_log(room_id: str, name: str, action: str) -> None:
    try:
        async with AsyncSessionLocal() as db:
            db.add(ActionLog(room_id=room_id, participant_name=name, action=action))
            await db.commit()
    except Exception as e:
        log.warning("Failed to write action log: %s", e)


async def kick_ws(participant_id: str) -> None:
    ws = _participant_ws.get(participant_id)
    if ws:
        try:
            await ws.close(code=4003)
        except Exception:
            pass


@router.websocket("/ws/{room_slug}")
async def collab_ws(ws: WebSocket, room_slug: str, token: str = Query(...)):
    log.info("WS connect attempt: room=%s token=%s client=%s", room_slug, token[:8], ws.client)
    await ws.accept()

    try:
        async with AsyncSessionLocal() as db:
            participant = (await db.execute(
                select(Participant).where(
                    Participant.session_token == token,
                    Participant.is_kicked == False,
                )
            )).scalar_one_or_none()
    except Exception as e:
        log.error("DB error during WS auth: %s", e)
        await ws.close(code=1011)
        return

    if not participant:
        log.warning("WS auth failed for token %s", token[:8])
        await ws.close(code=4001)
        return

    # Resolve canonical room code from participant's room_id so slug vs. name
    # never causes two separate in-memory docs for the same room.
    try:
        async with AsyncSessionLocal() as db:
            _room = (await db.execute(
                select(Room).where(Room.id == participant.room_id)
            )).scalar_one_or_none()
            room_code = _room.code if _room else room_slug
    except Exception:
        room_code = room_slug

    log.info("WS authenticated: %s (room=%s)", participant.name, room_code)
    if room_code not in _docs:
        doc = Doc()
        try:
            async with AsyncSessionLocal() as db:
                room = (await db.execute(select(Room).where(Room.code == room_code))).scalar_one_or_none()
                if room:
                    saved = (await db.execute(select(Document).where(Document.room_id == room.id))).scalar_one_or_none()
                    if saved and saved.ydoc_state:
                        _apply_update(doc, bytes(saved.ydoc_state))
                        log.info("Seeded doc from DB for room=%s", room_code)
        except Exception as e:
            # Don't carry on with an empty document: it would later be saved
            # over the stored text. The browser reconnects and tries again.
            log.error("Could not seed doc from DB for room=%s: %s", room_code, e)
            await ws.close(code=1011)
            return
        # Someone else may have been faster while this one was loading.
        doc = _docs.setdefault(room_code, doc)
    else:
        doc = _docs[room_code]
    _clients[room_code].add(ws)
    old_ws = _participant_ws.get(participant.id)
    if old_ws and old_ws is not ws:
        _clients[room_code].discard(old_ws)
        try:
            await old_ws.close(code=1001)
        except Exception:
            pass
    _participant_ws[participant.id] = ws
    await _write_log(participant.room_id, participant.name, "connect")

    try:
        sv = bytes(doc.get_state())
        await ws.send_bytes(_sync1(sv))
    except Exception as e:
        log.error("Failed to send sync step 1: %s", e, exc_info=True)
        await ws.close(code=1011)
        _clients[room_code].discard(ws)
        _participant_ws.pop(participant.id, None)
        return

    try:
        while True:
            data = await ws.receive_bytes()
            if not data:
                continue
            try:
                msg_type, pos = _dec_varint(data, 0)

                if msg_type == MSG_SYNC:
                    sync_type, pos = _dec_varint(data, pos)
                    payload, _ = _dec_varbytes(data, pos)

                    if sync_type == SYNC_STEP1:
                        update = bytes(doc.get_update(payload))
                        await ws.send_bytes(_sync2(update))

                    elif sync_type in (SYNC_STEP2, SYNC_UPDATE):
                        if payload:
                            _apply_update(doc, payload)
                        await _broadcast(room_code, _update_msg(payload), exclude=ws)

                elif msg_type == MSG_AWARENESS:
                    await _broadcast(room_code, data, exclude=ws)

            except Exception as e:
                log.error("Error processing message from %s: %s", participant.name, e, exc_info=True)

    except WebSocketDisconnect:
        pass
    except Exception as e:
        log.error("Unexpected WS error for %s: %s", participant.name, e, exc_info=True)
    finally:
        _clients[room_code].discard(ws)
        if _participant_ws.get(participant.id) is ws:  # not the new socket after a reload
            del _participant_ws[participant.id]
        await _write_log(participant.room_id, participant.name, "disconnect")

        # When the last user leaves: delete temporär rooms, save permanent ones
        # and drop their document from memory
        if not _clients.get(room_code):
            try:
                async with AsyncSessionLocal() as db:
                    room = (await db.execute(
                        select(Room).where(Room.code == room_code)
                    )).scalar_one_or_none()
                    if room and not room.is_permanent:
                        await db.delete(room)
                        await db.commit()
                        _docs.pop(room_code, None)
                        shutil.rmtree(room_files_dir(room.id), ignore_errors=True)
                        log.info("Cleaned up temporär room %s", room_code)
                    elif room:
                        saved = (await db.execute(
                            select(Document).where(Document.room_id == room.id)
                        )).scalar_one_or_none()
                        if not saved:
                            saved = Document(room_id=room.id)
                            db.add(saved)
                        if saved.ydoc_state:  # keep what the save button stored
                            _apply_update(doc, bytes(saved.ydoc_state))
                        saved.ydoc_state = bytes(doc.get_update())
                        saved.saved_at = datetime.utcnow()
                        await db.commit()
                        if not _clients.get(room_code):
                            _docs.pop(room_code, None)
            except Exception as e:
                log.warning("Could not clean up room %s: %s", room_code, e)
