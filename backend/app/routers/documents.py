import base64
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from ..database import get_db
from ..models import Room, Participant, Document, ActionLog
from ..schemas import DocumentSave

router = APIRouter(prefix="/api/rooms", tags=["documents"])


async def _require_teacher(code: str, token: str, db: AsyncSession):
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
    return room, teacher


@router.post("/{code}/document/save")
async def save_document(code: str, token: str, body: DocumentSave, db: AsyncSession = Depends(get_db)):
    room, teacher = await _require_teacher(code, token, db)
    doc = (await db.execute(select(Document).where(Document.room_id == room.id))).scalar_one_or_none()
    if not doc:
        doc = Document(room_id=room.id)
        db.add(doc)
    doc.ydoc_state = base64.b64decode(body.ydoc_state)
    doc.saved_at = datetime.utcnow()
    db.add(ActionLog(room_id=room.id, participant_name=teacher.name, action="save"))
    await db.commit()
    return {"ok": True}


@router.get("/{code}/document")
async def load_document(code: str, token: str, db: AsyncSession = Depends(get_db)):
    room = (await db.execute(select(Room).where(Room.code == code))).scalar_one_or_none()
    if not room:
        raise HTTPException(404)
    participant = (await db.execute(
        select(Participant).where(
            Participant.session_token == token,
            Participant.room_id == room.id,
        )
    )).scalar_one_or_none()
    if not participant:
        raise HTTPException(403)
    doc = (await db.execute(select(Document).where(Document.room_id == room.id))).scalar_one_or_none()
    if not doc or not doc.ydoc_state:
        return {"ydoc_state": None}
    return {"ydoc_state": base64.b64encode(doc.ydoc_state).decode()}
