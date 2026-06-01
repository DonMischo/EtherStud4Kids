from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from ..database import get_db
from ..models import Room, Participant, ActionLog
from ..schemas import ParticipantOut, KickRequest, RejoinToggle
from ..ws.collab import kick_ws

router = APIRouter(prefix="/api/rooms", tags=["participants"])


async def _require_teacher(code: str, token: str, db: AsyncSession) -> tuple[Room, Participant]:
    room = (await db.execute(select(Room).where(Room.code == code))).scalar_one_or_none()
    if not room:
        raise HTTPException(404, "Room not found")
    teacher = (await db.execute(
        select(Participant).where(
            Participant.session_token == token,
            Participant.room_id == room.id,
            Participant.is_teacher == True,
        )
    )).scalar_one_or_none()
    if not teacher:
        raise HTTPException(403, "Not authorized")
    return room, teacher


@router.get("/{code}/participants", response_model=list[ParticipantOut])
async def list_participants(code: str, token: str, db: AsyncSession = Depends(get_db)):
    room, _ = await _require_teacher(code, token, db)
    participants = (await db.execute(
        select(Participant).where(Participant.room_id == room.id).order_by(Participant.joined_at)
    )).scalars().all()
    return participants


@router.post("/{code}/kick")
async def kick_participant(code: str, token: str, body: KickRequest, db: AsyncSession = Depends(get_db)):
    room, _ = await _require_teacher(code, token, db)
    p = (await db.execute(
        select(Participant).where(Participant.id == body.participant_id, Participant.room_id == room.id)
    )).scalar_one_or_none()
    if not p:
        raise HTTPException(404)
    if p.is_teacher:
        raise HTTPException(400, "Cannot kick the teacher")
    p.is_kicked = True
    p.kicked_at = datetime.utcnow()
    p.rejoin_allowed = False
    db.add(ActionLog(room_id=room.id, participant_name=p.name, action="kick"))
    await db.commit()
    await kick_ws(p.id)  # close active WebSocket immediately
    return {"ok": True}


@router.post("/{code}/rejoin-toggle")
async def toggle_rejoin(code: str, token: str, body: RejoinToggle, db: AsyncSession = Depends(get_db)):
    room, _ = await _require_teacher(code, token, db)
    p = (await db.execute(
        select(Participant).where(Participant.id == body.participant_id, Participant.room_id == room.id)
    )).scalar_one_or_none()
    if not p:
        raise HTTPException(404)
    p.rejoin_allowed = body.allowed
    await db.commit()
    return {"ok": True}
