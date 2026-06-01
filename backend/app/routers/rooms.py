import random
import string
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from ..database import get_db
from ..models import Room, Participant, ActionLog, Document
from ..schemas import RoomCreate, RoomOut, TeacherLogin, ParticipantJoin, ParticipantOut, ActionLogOut, ActivityEvent
from ..auth import hash_password, verify_password
from ..colors import pick_color

router = APIRouter(prefix="/api/rooms", tags=["rooms"])


def _gen_code() -> str:
    return "".join(random.choices(string.ascii_uppercase + string.digits, k=6))


@router.post("", response_model=RoomOut)
async def create_room(body: RoomCreate, db: AsyncSession = Depends(get_db)):
    code = _gen_code()
    while (await db.execute(select(Room).where(Room.code == code))).scalar_one_or_none():
        code = _gen_code()

    room = Room(
        code=code,
        teacher_name=body.teacher_name,
        password_hash=hash_password(body.password),
    )
    db.add(room)
    await db.flush()

    teacher = Participant(
        room_id=room.id,
        name=body.teacher_name,
        color="#374151",
        is_teacher=True,
    )
    db.add(teacher)

    doc = Document(room_id=room.id)
    db.add(doc)

    await db.commit()
    await db.refresh(room)
    return room


@router.post("/{code}/teacher-login", response_model=ParticipantOut)
async def teacher_login(code: str, body: TeacherLogin, db: AsyncSession = Depends(get_db)):
    room = (await db.execute(select(Room).where(Room.code == code))).scalar_one_or_none()
    if not room:
        raise HTTPException(404, "Room not found")
    if not verify_password(body.password, room.password_hash):
        raise HTTPException(401, "Wrong password")

    teacher = (await db.execute(
        select(Participant).where(Participant.room_id == room.id, Participant.is_teacher == True)
    )).scalar_one_or_none()
    if not teacher:
        raise HTTPException(500, "Teacher participant missing")
    return teacher


@router.post("/{code}/join", response_model=ParticipantOut)
async def join_room(code: str, body: ParticipantJoin, db: AsyncSession = Depends(get_db)):
    room = (await db.execute(select(Room).where(Room.code == code, Room.is_active == True))).scalar_one_or_none()
    if not room:
        raise HTTPException(404, "Room not found or inactive")

    existing = (await db.execute(
        select(Participant).where(Participant.room_id == room.id, Participant.name == body.name)
    )).scalar_one_or_none()

    if existing:
        if existing.is_kicked:
            now = datetime.utcnow()
            if existing.kicked_at and now - existing.kicked_at < timedelta(minutes=2):
                secs = int((timedelta(minutes=2) - (now - existing.kicked_at)).total_seconds())
                raise HTTPException(403, f"Warte noch {secs} Sekunden bevor du erneut beitrittst")
            if not existing.rejoin_allowed:
                raise HTTPException(403, "Du wurdest gekickt und kannst nicht erneut beitreten")
            existing.is_kicked = False
            existing.kicked_at = None
            existing.rejoin_allowed = False
            await db.commit()
            await db.refresh(existing)
        return existing

    used = (await db.execute(select(Participant.color).where(Participant.room_id == room.id))).scalars().all()
    color = pick_color(list(used))

    participant = Participant(room_id=room.id, name=body.name, color=color)
    db.add(participant)

    log = ActionLog(room_id=room.id, participant_name=body.name, action="join")
    db.add(log)

    await db.commit()
    await db.refresh(participant)
    return participant


@router.get("/{code}", response_model=RoomOut)
async def get_room(code: str, db: AsyncSession = Depends(get_db)):
    room = (await db.execute(select(Room).where(Room.code == code))).scalar_one_or_none()
    if not room:
        raise HTTPException(404, "Room not found")
    return room


@router.get("/{code}/log", response_model=list[ActionLogOut])
async def get_log(code: str, token: str, db: AsyncSession = Depends(get_db)):
    room = (await db.execute(select(Room).where(Room.code == code))).scalar_one_or_none()
    if not room:
        raise HTTPException(404)
    teacher = (await db.execute(
        select(Participant).where(
            Participant.session_token == token,
            Participant.room_id == room.id,
            Participant.is_teacher == True,
        )
    )).scalar_one_or_none()
    if not teacher:
        raise HTTPException(403)
    logs = (await db.execute(
        select(ActionLog).where(ActionLog.room_id == room.id).order_by(ActionLog.timestamp.desc()).limit(200)
    )).scalars().all()
    return logs


@router.post("/{code}/activity")
async def log_activity(code: str, token: str, body: ActivityEvent, db: AsyncSession = Depends(get_db)):
    room = (await db.execute(select(Room).where(Room.code == code))).scalar_one_or_none()
    if not room:
        raise HTTPException(404)
    participant = (await db.execute(
        select(Participant).where(
            Participant.session_token == token,
            Participant.room_id == room.id,
            Participant.is_kicked == False,
        )
    )).scalar_one_or_none()
    if not participant:
        raise HTTPException(403)
    db.add(ActionLog(
        room_id=room.id,
        participant_name=participant.name,
        action=body.action,
        detail=body.detail,
    ))
    await db.commit()
    return {"ok": True}
