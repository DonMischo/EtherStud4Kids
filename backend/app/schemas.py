from datetime import datetime
from typing import Literal
from pydantic import BaseModel


class RoomCreate(BaseModel):
    teacher_name: str
    password: str
    room_name: str | None = None


class RoomOut(BaseModel):
    id: str
    code: str
    room_name: str | None
    teacher_name: str
    created_at: datetime
    is_active: bool
    is_permanent: bool
    mode: str


class RoomPatch(BaseModel):
    is_permanent: bool | None = None
    mode: Literal["free", "wortstaffel"] | None = None


class TeacherLogin(BaseModel):
    password: str


class ParticipantJoin(BaseModel):
    name: str


class ParticipantListOut(BaseModel):
    id: str
    name: str
    color: str
    is_kicked: bool
    rejoin_allowed: bool
    is_teacher: bool
    joined_at: datetime


class ParticipantOut(ParticipantListOut):
    """Only for the person themselves: whoever has the token acts as them."""
    session_token: str


class KickRequest(BaseModel):
    participant_id: str


class RejoinToggle(BaseModel):
    participant_id: str
    allowed: bool


class ActionLogOut(BaseModel):
    id: str
    participant_name: str
    action: str
    detail: str | None
    timestamp: datetime


class DocumentSave(BaseModel):
    ydoc_state: str  # base64-encoded bytes


class ActivityEvent(BaseModel):
    action: str   # "insert" | "delete" | "replace"
    detail: str   # short human-readable description


class AdminSetup(BaseModel):
    username: str
    password: str


class AdminLogin(BaseModel):
    username: str
    password: str


class AdminToken(BaseModel):
    token: str
