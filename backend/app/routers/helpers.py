from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, or_

from ..models import Room


async def resolve_room(slug: str, db: AsyncSession) -> Room | None:
    """Find a room by code (case-insensitive) or room_name."""
    return (await db.execute(
        select(Room).where(
            or_(Room.code == slug.upper(), Room.room_name == slug)
        )
    )).scalar_one_or_none()
