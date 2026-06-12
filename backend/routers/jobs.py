"""
Jobs router
-----------
POST /jobs/search   — kick off scraper + RAG pipeline in the background
GET  /jobs          — return current matched_jobs.json
GET  /jobs/raw      — return raw scraped jobs
GET  /jobs/{job_id} — single job detail
DELETE /jobs/{job_id} — remove a job from matched list
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from pathlib import Path
from typing import Any

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel

from backend.websocket import manager

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/jobs", tags=["jobs"])

RAW_JOBS_FILE = Path("data/raw_jobs.json")
MATCHED_JOBS_FILE = Path("data/matched_jobs.json")
SETTINGS_FILE = Path("data/settings.json")
RESUMES_FILE = Path("data/resumes.json")

# Track whether a search is already running
_search_running = False


# ── Helpers ──────────────────────────────────────────────────────────────────

def _load_json(path: Path, default: Any = None) -> Any:
    if path.exists():
        try:
            return json.loads(path.read_text())
        except json.JSONDecodeError:
            logger.warning("Corrupt JSON at %s", path)
    return default if default is not None else []


def _save_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2))


def _active_resume() -> dict[str, Any] | None:
    resumes = _load_json(RESUMES_FILE, [])
    for r in resumes:
        if r.get("is_active") or r.get("active"):
            return r
    return resumes[0] if resumes else None


# ── Background pipeline ───────────────────────────────────────────────────────

async def _run_search_pipeline(search_id: str, override: dict[str, Any]) -> None:
    """Full scrape → RAG pipeline with WebSocket progress broadcast."""
    global _search_running
    _search_running = True
    start = time.time()

    async def progress(stage: str, message: str, pct: int, extra: dict | None = None) -> None:
        await manager.broadcast("search_progress", {
            "search_id": search_id,
            "stage": stage,
            "message": message,
            "percent": pct,
            **(extra or {}),
        })
        logger.info("[%s] %s — %s (%d%%)", search_id, stage, message, pct)

    try:
        await progress("init", "Starting job search…", 0)

        # ── 1. Load settings ────────────────────────────────────────────────
        settings = _load_json(SETTINGS_FILE, {})
        settings.update(override)  # request-level overrides win
        await progress("settings", "Settings loaded", 5)

        # ── 2. Scrape ───────────────────────────────────────────────────────
        await progress("scraping", "Scraping job boards…", 10)

        # Import here so startup isn't blocked if deps missing
        try:
            from agents.job_scraper import run_scrapers  # type: ignore
            loop = asyncio.get_event_loop()
            raw_jobs: list[dict] = await loop.run_in_executor(
                None, run_scrapers, settings
            )
        except Exception as exc:
            logger.exception("Scraper failed: %s", exc)
            raw_jobs = _load_json(RAW_JOBS_FILE, [])
            await progress("scraping", f"Scraper error — using cached jobs ({len(raw_jobs)})", 30)
        else:
            _save_json(RAW_JOBS_FILE, raw_jobs)
            await progress("scraping", f"Scraped {len(raw_jobs)} jobs", 40)

        if not raw_jobs:
            await manager.broadcast("search_complete", {
                "search_id": search_id,
                "status": "no_jobs",
                "message": "No jobs found. Try adjusting your search settings.",
                "matched": 0,
                "duration_s": round(time.time() - start, 1),
            })
            return

        # ── 3. Active resume ────────────────────────────────────────────────
        resume = _active_resume()
        if not resume:
            await manager.broadcast("search_complete", {
                "search_id": search_id,
                "status": "no_resume",
                "message": "No resume found. Please upload a resume first.",
                "matched": 0,
                "duration_s": round(time.time() - start, 1),
            })
            return

        await progress("matching", f"Matching against resume: {resume.get('filename', 'resume')}", 50)

        # ── 4. RAG matching ─────────────────────────────────────────────────
        try:
            from agents.rag_matcher import match_jobs  # type: ignore
            loop = asyncio.get_event_loop()
            matched_jobs: list[dict] = await loop.run_in_executor(
                None, match_jobs, raw_jobs, resume
            )
        except Exception as exc:
            logger.exception("RAG matcher failed: %s", exc)
            await manager.broadcast("search_error", {
                "search_id": search_id,
                "stage": "matching",
                "message": f"Matching failed: {exc}",
            })
            return

        _save_json(MATCHED_JOBS_FILE, matched_jobs)
        await progress("matching", f"Matched and ranked {len(matched_jobs)} jobs", 90)

        # ── 5. Done ─────────────────────────────────────────────────────────
        duration = round(time.time() - start, 1)
        await manager.broadcast("search_complete", {
            "search_id": search_id,
            "status": "success",
            "message": f"Found {len(matched_jobs)} matching jobs in {duration}s",
            "matched": len(matched_jobs),
            "raw": len(raw_jobs),
            "duration_s": duration,
        })

    except Exception as exc:
        logger.exception("Search pipeline crashed: %s", exc)
        await manager.broadcast("search_error", {
            "search_id": search_id,
            "stage": "unknown",
            "message": str(exc),
        })
    finally:
        _search_running = False


# ── Request / Response models ─────────────────────────────────────────────────

class SearchRequest(BaseModel):
    """All fields optional — override defaults from settings.json."""
    job_titles: list[str] | None = None
    locations: list[str] | None = None
    experience_min: int | None = None
    experience_max: int | None = None
    keywords: list[str] | None = None
    scrapers: dict[str, bool] | None = None
    max_results: int | None = None


# ── Routes ────────────────────────────────────────────────────────────────────

@router.post("/search", summary="Trigger scrape + RAG pipeline")
async def search_jobs(
    req: SearchRequest,
    background_tasks: BackgroundTasks,
) -> dict[str, Any]:
    global _search_running

    if _search_running:
        raise HTTPException(status_code=409, detail="A search is already in progress.")

    search_id = str(uuid.uuid4())[:8]
    override = req.model_dump(exclude_none=True)

    background_tasks.add_task(
        asyncio.ensure_future,
        _run_search_pipeline(search_id, override),
    )

    return {
        "search_id": search_id,
        "status": "started",
        "message": "Search started. Connect to /ws for real-time progress.",
    }


@router.get("", summary="Get matched/ranked jobs")
def get_matched_jobs() -> list[dict[str, Any]]:
    return _load_json(MATCHED_JOBS_FILE, [])


@router.get("/raw", summary="Get raw scraped jobs")
def get_raw_jobs() -> list[dict[str, Any]]:
    return _load_json(RAW_JOBS_FILE, [])


@router.get("/status", summary="Is a search currently running?")
def search_status() -> dict[str, Any]:
    return {"running": _search_running}


@router.get("/{job_id}", summary="Get single matched job")
def get_job(job_id: str) -> dict[str, Any]:
    jobs = _load_json(MATCHED_JOBS_FILE, [])
    for job in jobs:
        if str(job.get("id")) == job_id or str(job.get("url", "")).endswith(job_id):
            return job
    raise HTTPException(status_code=404, detail="Job not found")


@router.delete("/{job_id}", summary="Remove job from matched list")
def delete_job(job_id: str) -> dict[str, Any]:
    jobs = _load_json(MATCHED_JOBS_FILE, [])
    original_count = len(jobs)
    jobs = [j for j in jobs if str(j.get("id")) != job_id]

    if len(jobs) == original_count:
        raise HTTPException(status_code=404, detail="Job not found")

    _save_json(MATCHED_JOBS_FILE, jobs)
    return {"deleted": job_id, "remaining": len(jobs)}
