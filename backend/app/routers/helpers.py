from pathlib import Path
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_

from ..config import settings
from ..models import Room


def room_files_dir(room_id: str) -> Path:
    return Path(settings.upload_dir) / room_id


async def resolve_room(slug: str, db: AsyncSession) -> Room | None:
    """Find a room by code (case-insensitive) or room_name."""
    return (await db.execute(
        select(Room).where(
            or_(Room.code == slug.upper(), Room.room_name == slug)
        )
    )).scalars().first()
