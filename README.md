# EtherStud4Kids

A real-time collaborative document editor for classroom use. Teachers create a room, students join by QR code or link, and everyone edits the same document simultaneously — with per-student colour coding and ownership enforcement so work stays attributable.

## Features

- **Real-time collaboration** via Yjs CRDT + WebSocket sync
- **Per-student colour coding** — each student's text is visually tagged with their colour
- **Line ownership** — students can only edit their own lines; teachers can edit everything
- **Free and locked blocks** — teachers can open a block for everyone or lock it completely
- **Wortstaffel** — optional writing mode in which one student writes at a time, in turn
- **Images and files** — paste, drop or upload images and documents (PDF, Office, text; max. 20 MB); documents appear as links
- **Automatic saving** — a permanent room is saved when the last person leaves
- **Teacher controls** — kick students, toggle rejoin permission, view live activity log
- **QR code** — floating overlay with the room join link, customisable base URL; click to enlarge
- **Export**
  - PDF — prints only the document content in a clean layout
  - LuaLaTeX `.tex` — fully formatted, ready to compile with `lualatex`
  - Activity log — CSV download of all room events
- **Dark / light theme**

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, TipTap (ProseMirror), Yjs |
| Backend | FastAPI, SQLAlchemy (async), PostgreSQL |
| Real-time | y-websocket (client) + pycrdt (server) |
| Proxy | nginx |
| Deployment | Docker Compose |

## Running locally

### Prerequisites

- Docker & Docker Compose
- (Optional) Python 3.12+ and Node 22.12+ for dev without Docker

### With Docker

1. Copy the example env file and set a database password and secret key:

   ```bash
   cp .env.example .env
   # edit .env
   ```

2. Start everything:

   ```bash
   docker compose up --build
   ```

   - Frontend: http://localhost:1337
   - Backend API: http://localhost:8000

### Without Docker (development)

**Backend**

```bash
cd backend
python -m venv .venv && source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
# set env vars (see .env.example)
uvicorn app.main:app --reload --port 8000
```

**Frontend**

```bash
cd frontend
npm install
npm run dev
```

The Vite dev server proxies `/api` and `/ws` to `localhost:8000`.

## Environment variables

| Variable | Description |
|---|---|
| `DATABASE_URL` | SQLAlchemy async URL, e.g. `postgresql+asyncpg://user:pass@db/dbname` |
| `SECRET_KEY` | Random secret used for session tokens |
| `DB_PASSWORD` | Postgres password (used by docker-compose only) |
| `UPLOAD_DIR` | Folder for uploaded files, default `uploads` (a named volume in docker-compose) |

## Compiling LuaLaTeX exports

Downloaded `.tex` files require LuaLaTeX and the following fonts (all included in TeX Live 2023+):

- **Linux Libertine O** — main serif font
- **Linux Biolinum O** — sans-serif headings
- **Inconsolata** — monospace / code

```bash
lualatex room-XXXXXX.tex
```

Run twice if the document contains cross-references.

## Project structure

```
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI app, lifespan, CORS
│   │   ├── models.py        # SQLAlchemy ORM models
│   │   ├── routers/
│   │   │   ├── rooms.py     # Room CRUD, join, activity log
│   │   │   ├── participants.py  # Kick, rejoin toggle
│   │   │   ├── documents.py    # Save / load Yjs state
│   │   │   └── files.py        # Uploads into a room
│   │   └── ws/
│   │       ├── collab.py    # WebSocket Yjs sync handler
│   │       └── turns.py     # Whose turn it is (Wortstaffel)
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── pages/           # Home, JoinRoom, Room
│       ├── components/      # Editor, Toolbar, ParticipantList, ActionLog, QRGenerator
│       ├── latexExport.ts   # HTML → LuaLaTeX converter
│       └── api.ts           # Typed API client
└── docker-compose.yml
```
