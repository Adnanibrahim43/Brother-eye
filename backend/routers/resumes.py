"""
Resumes router
--------------
POST   /resumes/upload          — upload PDF, trigger background parse
GET    /resumes                 — list all resumes
GET    /resumes/{resume_id}     — get single resume with parsed fields
POST   /resumes/{resume_id}/activate — set as active resume
DELETE /resumes/{resume_id}     — delete resume
"""

from __future__ import annotations

import json
import logging
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, BackgroundTasks, HTTPException, UploadFile

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/resumes", tags=["resumes"])

RESUMES_DIR = Path("data/resume_files")
RESUMES_FILE = Path("data/resumes.json")


# ── Helpers ──────────────────────────────────────────────────────────────────

def _load() -> list[dict[str, Any]]:
    if RESUMES_FILE.exists():
        try:
            return json.loads(RESUMES_FILE.read_text())
        except json.JSONDecodeError:
            return []
    return []


def _save(data: list[dict[str, Any]]) -> None:
    RESUMES_FILE.parent.mkdir(parents=True, exist_ok=True)
    RESUMES_FILE.write_text(json.dumps(data, indent=2))


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_in_background(resume_id: str, filepath: str) -> None:
    """Called as a background task after upload."""
    try:
        from agents.resume_parser import parse_resume  # type: ignore
        parsed = parse_resume(filepath)

        resumes = _load()
        for r in resumes:
            if r["id"] == resume_id:
                r["parsed"] = parsed
                r["parse_status"] = "done"
                r["parsed_at"] = _now()
                break
        _save(resumes)
        logger.info("Resume %s parsed successfully", resume_id)
    except Exception as exc:
        logger.exception("Resume parse failed for %s: %s", resume_id, exc)
        resumes = _load()
        for r in resumes:
            if r["id"] == resume_id:
                r["parse_status"] = "failed"
                r["parse_error"] = str(exc)
                break
        _save(resumes)


# ── Routes ────────────────────────────────────────────────────────────────────

@router.post("/upload", summary="Upload a resume PDF", status_code=201)
async def upload_resume(
    file: UploadFile,
    background_tasks: BackgroundTasks,
) -> dict[str, Any]:
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted")

    RESUMES_DIR.mkdir(parents=True, exist_ok=True)
    resume_id = str(uuid.uuid4())
    dest = RESUMES_DIR / f"{resume_id}.pdf"

    with dest.open("wb") as f:
        shutil.copyfileobj(file.file, f)

    resumes = _load()

    # First upload becomes active automatically
    is_first = len(resumes) == 0

    entry: dict[str, Any] = {
        "id": resume_id,
        "filename": file.filename,
        "filepath": str(dest),
        "uploaded_at": _now(),
        "active": is_first,
        "parse_status": "pending",
        "parsed": None,
    }
    resumes.append(entry)
    _save(resumes)

    background_tasks.add_task(_parse_in_background, resume_id, str(dest))

    logger.info("Resume uploaded: %s → %s", file.filename, resume_id)
    return entry


@router.get("", summary="List all resumes")
def list_resumes() -> list[dict[str, Any]]:
    return _load()


@router.get("/{resume_id}", summary="Get resume details")
def get_resume(resume_id: str) -> dict[str, Any]:
    for r in _load():
        if r["id"] == resume_id:
            return r
    raise HTTPException(status_code=404, detail="Resume not found")


@router.post("/{resume_id}/activate", summary="Set resume as active")
def activate_resume(resume_id: str) -> dict[str, Any]:
    resumes = _load()
    found = False
    for r in resumes:
        r["active"] = r["id"] == resume_id
        if r["id"] == resume_id:
            found = True
    if not found:
        raise HTTPException(status_code=404, detail="Resume not found")
    _save(resumes)
    return {"activated": resume_id}


@router.delete("/{resume_id}", summary="Delete a resume")
def delete_resume(resume_id: str) -> dict[str, Any]:
    resumes = _load()
    target = next((r for r in resumes if r["id"] == resume_id), None)
    if not target:
        raise HTTPException(status_code=404, detail="Resume not found")

    # Delete file if it exists
    fp = Path(target.get("filepath", ""))
    if fp.exists():
        fp.unlink()

    filtered = [r for r in resumes if r["id"] != resume_id]

    # If deleted resume was active, promote the next one
    if target.get("active") and filtered:
        filtered[0]["active"] = True

    _save(filtered)
    return {"deleted": resume_id}
