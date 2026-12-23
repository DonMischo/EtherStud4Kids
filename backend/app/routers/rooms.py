import random
import string
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from ..database import get_db
from ..models import Room, Participant, ActionLog, Document
from ..schemas import RoomCreate, RoomOut, RoomPatch, TeacherLogin, ParticipantJoin, ParticipantOut, ActionLogOut, ActivityEvent
from ..auth import hash_password, verify_password
from ..colors import pick_color
from .helpers import resolve_room

router = APIRouter(prefix="/api/rooms", tags=["rooms"])


def _gen_code() -> str:
    return "".join(random.choices(string.ascii_uppercase + string.digits, k=6))


@router.post("", response_model=RoomOut)
async def create_room(body: RoomCreate, db: AsyncSession = Depends(get_db)):
    code = _gen_code()
    while (await db.execute(select(Room).where(Room.code == code))).scalar_one_or_none():
        code = _gen_code()

    if body.room_name:
        clash = (await db.execute(select(Room).where(Room.room_name == body.room_name))).scalar_one_or_none()
        if clash:
            raise HTTPException(409, "Room name already taken")

    room = Room(
        code=code,
        room_name=body.room_name,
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


@router.post("/{slug}/teacher-login", response_model=ParticipantOut)
async def teacher_login(slug: str, body: TeacherLogin, db: AsyncSession = Depends(get_db)):
    room = await resolve_room(slug, db)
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


@router.post("/{slug}/join", response_model=ParticipantOut)
async def join_room(slug: str, body: ParticipantJoin, db: AsyncSession = Depends(get_db)):
    room = await resolve_room(slug, db)
    if not room or not room.is_active:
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


@router.patch("/{slug}", response_model=RoomOut)
async def patch_room(slug: str, body: RoomPatch, token: str, db: AsyncSession = Depends(get_db)):
    room = await resolve_room(slug, db)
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
    if body.is_permanent is not None:
        room.is_permanent = body.is_permanent
    if body.mode is not None:
        room.mode = body.mode
    await db.commit()
    await db.refresh(room)
    return room


@router.get("/{slug}", response_model=RoomOut)
async def get_room(slug: str, db: AsyncSession = Depends(get_db)):
    room = await resolve_room(slug, db)
    if not room:
        raise HTTPException(404, "Room not found")
    return room


@router.get("/{slug}/log", response_model=list[ActionLogOut])
async def get_log(slug: str, token: str, db: AsyncSession = Depends(get_db)):
    room = await resolve_room(slug, db)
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


@router.post("/{slug}/activity")
async def log_activity(slug: str, token: str, body: ActivityEvent, db: AsyncSession = Depends(get_db)):
    room = await resolve_room(slug, db)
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
