from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .database import add_missing_columns, engine
from .models import Base
from .routers import rooms, participants, documents, admin, files
from .ws import collab, turns


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(add_missing_columns)
    yield


app = FastAPI(title="EtherStud4Kids", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(rooms.router)
app.include_router(participants.router)
app.include_router(documents.router)
app.include_router(files.router)
app.include_router(collab.router)
app.include_router(turns.router)
app.include_router(admin.router)
app.mount("/uploads", files.UploadedFiles(directory=settings.upload_dir, check_dir=False))


@app.get("/health")
async def health():
    return {"ok": True}
