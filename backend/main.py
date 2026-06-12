"""
AI Job Agent — FastAPI backend
Run: uvicorn backend.main:app --reload --port 8000
"""

from __future__ import annotations

import json
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from backend.routers import apply, jobs, resumes, settings, tracker
from backend.websocket import manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s — %(message)s",
)
logger = logging.getLogger(__name__)


# ── Startup ───────────────────────────────────────────────────────────────────

def _ensure_data_files() -> None:
    """Create data/ stubs so routers never crash on first run."""
    defaults: dict[str, object] = {
        "data/resumes.json": [],
        "data/raw_jobs.json": [],
        "data/matched_jobs.json": [],
        "data/tracker.json": [],
        "data/apply_queue.json": [],
        "data/settings.json": {
            "job_titles": ["Machine Learning Engineer", "Data Scientist"],
            "locations": ["Hyderabad", "Bangalore", "Remote"],
            "experience_min": 0,
            "experience_max": 5,
            "salary_min": 0,
            "keywords": [],
            "excluded_keywords": [],
            "scrapers": {"naukri": True},
            "auto_apply": False,
            "max_applications_per_run": 10,
            "notify_email": "",
        },
    }
    for filepath, default in defaults.items():
        p = Path(filepath)
        if not p.exists():
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(json.dumps(default, indent=2))
            logger.info("Created %s", filepath)


@asynccontextmanager
async def lifespan(app: FastAPI):  # type: ignore[type-arg]
    _ensure_data_files()
    logger.info("🚀  AI Job Agent backend started")
    yield
    logger.info("🛑  AI Job Agent backend shutting down")


# ── App ───────────────────────────────────────────────────────────────────────

app = FastAPI(
    title="AI Job Agent",
    version="0.1.0",
    description="Automated job search, matching, and application agent",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Routers ───────────────────────────────────────────────────────────────────

app.include_router(resumes.router,  prefix="/api")
app.include_router(jobs.router,     prefix="/api")
app.include_router(settings.router, prefix="/api")
app.include_router(tracker.router,  prefix="/api")
app.include_router(apply.router,    prefix="/api")


# ── WebSocket ─────────────────────────────────────────────────────────────────

@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await manager.connect(ws)
    try:
        while True:
            # Keep connection alive; clients can send pings
            data = await ws.receive_text()
            if data == "ping":
                await manager.send(ws, "pong")
    except WebSocketDisconnect:
        manager.disconnect(ws)


# ── Health ────────────────────────────────────────────────────────────────────

@app.get("/health", tags=["meta"])
def health() -> dict[str, str]:
    return {"status": "ok", "version": "0.1.0"}


@app.get("/", tags=["meta"])
def root() -> dict[str, str]:
    return {"message": "AI Job Agent API", "docs": "/docs"}
