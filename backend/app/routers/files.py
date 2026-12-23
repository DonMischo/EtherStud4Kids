import uuid
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.staticfiles import StaticFiles
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from ..database import get_db
from ..models import Participant
from .helpers import resolve_room, room_files_dir

router = APIRouter(prefix="/api/rooms", tags=["files"])

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"}
ALLOWED_EXTENSIONS = IMAGE_EXTENSIONS | {
    ".pdf", ".docx", ".odt", ".pptx", ".odp", ".xlsx", ".ods", ".txt", ".csv", ".md",
}
MAX_FILE_BYTES = 20 * 1024 * 1024


class UploadedFiles(StaticFiles):
    """Serves uploads so that an SVG opened directly cannot run scripts as this app.
    PDFs are exempt from the sandbox because Chrome refuses to display them in it."""

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        response.headers["X-Content-Type-Options"] = "nosniff"
        if not path.lower().endswith(".pdf"):
            response.headers["Content-Security-Policy"] = (
                "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox")
        return response


@router.post("/{code}/files")
async def upload_file(code: str, token: str, file: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    room = await resolve_room(code, db)
    if not room:
        raise HTTPException(404, "Room not found")
    participant = (await db.execute(
        select(Participant).where(
            Participant.session_token == token,
            Participant.room_id == room.id,
            Participant.is_kicked == False,
        )
    )).scalar_one_or_none()
    if not participant:
        raise HTTPException(403, "Not authorized")

    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(400, f"Dateityp nicht erlaubt: {ext or 'ohne Endung'}")
    data = await file.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        raise HTTPException(413, "Datei zu groß (max. 20 MB)")

    folder = room_files_dir(room.id)
    folder.mkdir(parents=True, exist_ok=True)
    name = uuid.uuid4().hex + ext
    (folder / name).write_bytes(data)
    return {
        "url": f"/uploads/{room.id}/{name}",
        "filename": file.filename,
        "is_image": ext in IMAGE_EXTENSIONS,
    }
