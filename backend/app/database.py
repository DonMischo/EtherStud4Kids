from sqlalchemy import inspect, text
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from .config import settings

engine = create_async_engine(settings.database_url, echo=False)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False)

def add_missing_columns(conn) -> None:
    """Bring a database from an older version up to date: create_all only creates
    missing tables, it never adds columns to existing ones."""
    if "mode" not in {c["name"] for c in inspect(conn).get_columns("rooms")}:
        conn.execute(text("ALTER TABLE rooms ADD COLUMN mode VARCHAR(16) NOT NULL DEFAULT 'free'"))

async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        yield session
