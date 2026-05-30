from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import engine
from .models import Base
from .routers import rooms, participants, documents
from .ws import collab


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with collab.yws_server:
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
app.include_router(collab.router)


@app.get("/health")
async def health():
    return {"ok": True}
