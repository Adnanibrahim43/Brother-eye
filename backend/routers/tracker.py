"""
Tracker router
--------------
GET  /tracker              — list all tracked applications
POST /tracker              — manually log an application
PATCH /tracker/{app_id}   — update status
DELETE /tracker/{app_id}  — remove entry
GET  /tracker/stats        — summary counts by status
"""

from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/tracker", tags=["tracker"])

TRACKER_FILE = Path("data/tracker.json")

ApplicationStatus = Literal[
    "pending",
    "applied",
    "viewed",
    "shortlisted",
    "interview_scheduled",
    "interviewed",
    "offer",
    "rejected",
    "withdrawn",
]


# ── Helpers ──────────────────────────────────────────────────────────────────

def _load() -> list[dict[str, Any]]:
    if TRACKER_FILE.exists():
        try:
            return json.loads(TRACKER_FILE.read_text())
        except json.JSONDecodeError:
            return []
    return []


def _save(data: list[dict[str, Any]]) -> None:
    TRACKER_FILE.parent.mkdir(parents=True, exist_ok=True)
    TRACKER_FILE.write_text(json.dumps(data, indent=2))


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# ── Models ────────────────────────────────────────────────────────────────────

class ApplicationCreate(BaseModel):
    job_title: str
    company: str
    url: str = ""
    job_id: str = ""
    platform: str = ""
    status: ApplicationStatus = "applied"
    notes: str = ""
    resume_id: str = ""


class ApplicationUpdate(BaseModel):
    status: ApplicationStatus | None = None
    notes: str | None = None
    interview_date: str | None = None
    offer_amount: str | None = None


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("", summary="List all applications")
def list_applications(
    status: ApplicationStatus | None = None,
    platform: str | None = None,
) -> list[dict[str, Any]]:
    apps = _load()
    if status:
        apps = [a for a in apps if a.get("status") == status]
    if platform:
        apps = [a for a in apps if a.get("platform", "").lower() == platform.lower()]
    return sorted(apps, key=lambda a: a.get("applied_at", ""), reverse=True)


@router.post("", summary="Log a new application", status_code=201)
def create_application(body: ApplicationCreate) -> dict[str, Any]:
    apps = _load()
    entry: dict[str, Any] = {
        "id": str(uuid.uuid4()),
        "applied_at": _now(),
        "updated_at": _now(),
        **body.model_dump(),
    }
    apps.append(entry)
    _save(apps)
    logger.info("Application logged: %s @ %s", body.job_title, body.company)
    return entry


@router.patch("/{app_id}", summary="Update application status")
def update_application(app_id: str, body: ApplicationUpdate) -> dict[str, Any]:
    apps = _load()
    for app in apps:
        if app["id"] == app_id:
            patch = body.model_dump(exclude_none=True)
            app.update(patch)
            app["updated_at"] = _now()
            _save(apps)
            return app
    raise HTTPException(status_code=404, detail="Application not found")


@router.delete("/{app_id}", summary="Remove an application")
def delete_application(app_id: str) -> dict[str, Any]:
    apps = _load()
    filtered = [a for a in apps if a["id"] != app_id]
    if len(filtered) == len(apps):
        raise HTTPException(status_code=404, detail="Application not found")
    _save(filtered)
    return {"deleted": app_id}


@router.get("/stats", summary="Application counts by status")
def application_stats() -> dict[str, Any]:
    apps = _load()
    counts: dict[str, int] = {}
    for app in apps:
        s = app.get("status", "unknown")
        counts[s] = counts.get(s, 0) + 1
    return {
        "total": len(apps),
        "by_status": counts,
        "platforms": list({a.get("platform", "") for a in apps if a.get("platform")}),
    }
