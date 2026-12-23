import secrets
import shutil
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from ..database import get_db
from ..models import Room, AdminUser
from ..schemas import AdminSetup, AdminLogin, AdminToken, RoomOut
from ..auth import hash_password, verify_password
from .helpers import room_files_dir

router = APIRouter(prefix="/api/admin", tags=["admin"])

# In-memory token store (resets on server restart — intentional for simplicity)
_tokens: set[str] = set()


@router.get("/status")
async def admin_status(db: AsyncSession = Depends(get_db)):
    admin = (await db.execute(select(AdminUser))).scalar_one_or_none()
    return {"exists": admin is not None}


@router.post("/setup", response_model=AdminToken)
async def admin_setup(body: AdminSetup, db: AsyncSession = Depends(get_db)):
    existing = (await db.execute(select(AdminUser))).scalar_one_or_none()
    if existing:
        raise HTTPException(409, "Admin already exists")
    db.add(AdminUser(username=body.username, password_hash=hash_password(body.password)))
    await db.commit()
    token = secrets.token_hex(32)
    _tokens.add(token)
    return {"token": token}


@router.post("/login", response_model=AdminToken)
async def admin_login(body: AdminLogin, db: AsyncSession = Depends(get_db)):
    admin = (await db.execute(
        select(AdminUser).where(AdminUser.username == body.username)
    )).scalar_one_or_none()
    if not admin or not verify_password(body.password, admin.password_hash):
        raise HTTPException(401, "Invalid credentials")
    token = secrets.token_hex(32)
    _tokens.add(token)
    return {"token": token}


def _require_token(token: str) -> None:
    if token not in _tokens:
        raise HTTPException(401, "Not authenticated")


@router.get("/rooms", response_model=list[RoomOut])
async def list_rooms(token: str, db: AsyncSession = Depends(get_db)):
    _require_token(token)
    rooms = (await db.execute(
        select(Room).order_by(Room.created_at.desc())
    )).scalars().all()
    return rooms


@router.delete("/rooms/{code}")
async def delete_room(code: str, token: str, db: AsyncSession = Depends(get_db)):
    _require_token(token)
    room = (await db.execute(select(Room).where(Room.code == code))).scalar_one_or_none()
    if not room:
        raise HTTPException(404, "Room not found")
    await db.delete(room)
    await db.commit()
    shutil.rmtree(room_files_dir(room.id), ignore_errors=True)
    return {"ok": True}
