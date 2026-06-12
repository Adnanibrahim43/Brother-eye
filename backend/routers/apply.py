"""
Apply router
------------
POST /apply/approve/{job_id}  — approve job: queues AND kicks off resume tailoring
POST /apply/start             — trigger auto-apply for all queued jobs
GET  /apply/queue             — list jobs pending apply
DELETE /apply/queue/{job_id}  — remove from queue
POST /apply/manual/{job_id}   — log a manual application
GET  /apply/status            — is apply running?
GET  /apply/tailored/{pdf}    — download a tailored PDF
"""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, BackgroundTasks, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from backend.websocket import manager

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/apply", tags=["apply"])

MATCHED_JOBS_FILE = Path("data/matched_jobs.json")
APPLY_QUEUE_FILE  = Path("data/apply_queue.json")
TRACKER_FILE      = Path("data/tracker.json")
TAILORED_DIR      = Path("data/tailored_resumes")

_apply_running = False


# ── Helpers ──────────────────────────────────────────────────────────────────

def _load_json(path: Path, default: Any = None) -> Any:
    if path.exists():
        try:
            return json.loads(path.read_text())
        except json.JSONDecodeError:
            return default if default is not None else []
    return default if default is not None else []


def _save_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2))


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _get_matched_job(job_id: str) -> dict[str, Any] | None:
    for job in _load_json(MATCHED_JOBS_FILE, []):
        if str(job.get("id", "")) == job_id or str(job.get("job_id", "")) == job_id:
            return job
    return None


def _update_matched_job(job_id: str, patch: dict) -> None:
    """Patch fields on a job in matched_jobs.json."""
    jobs = _load_json(MATCHED_JOBS_FILE, [])
    for job in jobs:
        if str(job.get("id", "")) == job_id or str(job.get("job_id", "")) == job_id:
            job.update(patch)
            break
    _save_json(MATCHED_JOBS_FILE, jobs)


def _log_to_tracker(job: dict, status: str, notes: str = "") -> None:
    apps = _load_json(TRACKER_FILE, [])
    apps.append({
        "id":         str(uuid.uuid4()),
        "job_id":     job.get("id") or job.get("job_id", ""),
        "job_title":  job.get("title", ""),
        "company":    job.get("company", ""),
        "url":        job.get("url", ""),
        "platform":   job.get("site") or job.get("source", ""),
        "status":     status,
        "notes":      notes,
        "applied_at": _now(),
        "updated_at": _now(),
    })
    _save_json(TRACKER_FILE, apps)


# ── Background: tailor resume for a single job ────────────────────────────────

async def _run_tailor_for_job(job: dict) -> None:
    """
    Triggered on Approve & Apply.
    Runs the 5-stage LLM tailoring pipeline, saves the PDF, and updates matched_jobs.
    Broadcasts tailor_progress / tailor_complete / tailor_error via WebSocket.
    """
    job_id    = str(job.get("id") or job.get("job_id", ""))
    job_title = job.get("title", "")
    company   = job.get("company", "")

    await manager.broadcast("tailor_progress", {
        "job_id":  job_id,
        "message": f"Tailoring resume for {job_title} @ {company}…",
        "percent": 10,
    })

    try:
        from agents.resume_tailor import tailor_resume  # type: ignore

        await manager.broadcast("tailor_progress", {
            "job_id":  job_id,
            "message": "Running 5-stage LLM tailoring pipeline…",
            "percent": 30,
        })

        # Run blocking CPU/IO work in a thread pool so we don't block the event loop
        loop = asyncio.get_event_loop()
        result = await loop.run_in_executor(None, tailor_resume, job)

        pdf_name  = result["pdf_name"]
        ats_score = result["ats_score"]

        await manager.broadcast("tailor_progress", {
            "job_id":  job_id,
            "message": f"PDF generated — ATS score: {ats_score}%",
            "percent": 90,
        })

        # Persist back into matched_jobs.json
        _update_matched_job(job_id, {
            "ats_score":    ats_score,
            "tailored_ats": ats_score,
            "pdf_name":     pdf_name,
            "status":       "approved",
        })

        await manager.broadcast("tailor_complete", {
            "job_id":    job_id,
            "ats_score": ats_score,
            "pdf_name":  pdf_name,
            "message":   f"Resume tailored! ATS score: {ats_score}%",
        })

        logger.info("Tailoring complete — job %s, ATS %s%%, PDF: %s",
                    job_id, ats_score, pdf_name)

    except ImportError:
        # Tailor agent not available — mark approved without PDF
        _update_matched_job(job_id, {"status": "approved"})
        await manager.broadcast("tailor_complete", {
            "job_id":  job_id,
            "message": "Approved (tailoring agent not available)",
        })

    except Exception as exc:
        logger.exception("Tailoring failed for job %s: %s", job_id, exc)
        # Keep as approved even if tailoring fails
        _update_matched_job(job_id, {"status": "approved"})
        await manager.broadcast("tailor_error", {
            "job_id":  job_id,
            "message": f"Tailoring failed: {exc}",
        })


# ── Background: full auto-apply pipeline ─────────────────────────────────────

async def _run_apply_pipeline(queue: list[dict]) -> None:
    """
    Iterates the apply queue and attempts to apply to each job via the
    job_applier agent. Results are logged to tracker.json.
    """
    global _apply_running
    _apply_running = True

    try:
        await manager.broadcast("apply_progress", {
            "message": f"Starting auto-apply for {len(queue)} jobs…",
            "percent": 0,
        })

        results: dict[str, int] = {"success": 0, "failed": 0, "skipped": 0}

        for i, job in enumerate(queue):
            pct = int((i / len(queue)) * 90)
            await manager.broadcast("apply_progress", {
                "message": f"Applying to {job.get('title')} @ {job.get('company')}…",
                "job_id":  job.get("id") or job.get("job_id"),
                "percent": pct,
            })

            try:
                from agents.job_applier import apply_to_job  # type: ignore
                loop = asyncio.get_event_loop()
                result = await loop.run_in_executor(None, apply_to_job, job)
                ok = result.get("success", False)
                status = "applied" if ok else "failed"
                notes  = result.get("message", "")
                results["success" if ok else "failed"] += 1
            except ImportError:
                status = "pending"
                notes  = "Auto-apply agent not yet implemented — apply manually via the job link"
                results["skipped"] += 1
            except Exception as exc:
                logger.exception("Apply failed for job %s: %s",
                                 job.get("id") or job.get("job_id"), exc)
                status = "failed"
                notes  = str(exc)
                results["failed"] += 1

            _log_to_tracker(job, status, notes)

            # Remove from queue after processing
            current_queue = _load_json(APPLY_QUEUE_FILE, [])
            current_queue = [
                q for q in current_queue
                if (q.get("id") or q.get("job_id")) != (job.get("id") or job.get("job_id"))
            ]
            _save_json(APPLY_QUEUE_FILE, current_queue)

        await manager.broadcast("apply_complete", {
            "message": "Auto-apply run complete",
            "results": results,
            "percent": 100,
        })

    except Exception as exc:
        logger.exception("Apply pipeline crashed: %s", exc)
        await manager.broadcast("apply_error", {"message": str(exc)})
    finally:
        _apply_running = False


# ── Models ────────────────────────────────────────────────────────────────────

class ManualApplyBody(BaseModel):
    notes: str = ""


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("/queue", summary="Jobs queued for auto-apply")
def get_queue() -> list[dict[str, Any]]:
    return _load_json(APPLY_QUEUE_FILE, [])


@router.post("/approve/{job_id}", summary="Approve job: tailor resume + queue for apply")
async def approve_job(job_id: str, background_tasks: BackgroundTasks) -> dict[str, Any]:
    job = _get_matched_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found in matched list")

    # Add to queue (idempotent)
    queue = _load_json(APPLY_QUEUE_FILE, [])
    job_key = job.get("id") or job.get("job_id", "")
    if not any((q.get("id") or q.get("job_id", "")) == job_key for q in queue):
        queue.append({**job, "queued_at": _now(), "status": "approved"})
        _save_json(APPLY_QUEUE_FILE, queue)

    # Mark approved immediately in matched_jobs
    _update_matched_job(job_id, {"status": "approved"})

    # ✅ CORRECT: FastAPI BackgroundTasks handles async functions natively
    background_tasks.add_task(_run_tailor_for_job, job)

    return {
        "queued":  job_id,
        "title":   job.get("title"),
        "company": job.get("company"),
        "message": "Job approved. Resume tailoring started in background.",
    }


@router.delete("/queue/{job_id}", summary="Remove job from apply queue")
def remove_from_queue(job_id: str) -> dict[str, Any]:
    queue    = _load_json(APPLY_QUEUE_FILE, [])
    filtered = [
        q for q in queue
        if str(q.get("id", "")) != job_id and str(q.get("job_id", "")) != job_id
    ]
    if len(filtered) == len(queue):
        raise HTTPException(status_code=404, detail="Job not in queue")
    _save_json(APPLY_QUEUE_FILE, filtered)
    return {"removed": job_id}


@router.post("/start", summary="Run auto-apply on all queued jobs")
async def start_apply(background_tasks: BackgroundTasks) -> dict[str, Any]:
    global _apply_running

    if _apply_running:
        raise HTTPException(status_code=409, detail="Apply run already in progress")

    queue = _load_json(APPLY_QUEUE_FILE, [])
    if not queue:
        # Also check matched_jobs for approved jobs not yet in queue
        matched = _load_json(MATCHED_JOBS_FILE, [])
        queue = [j for j in matched if j.get("status") == "approved"]
        if queue:
            _save_json(APPLY_QUEUE_FILE, queue)
        else:
            raise HTTPException(
                status_code=400,
                detail="No approved jobs in queue. Click 'Approve & Apply' on a job first."
            )

    # ✅ CORRECT: pass the async function directly, not wrapped in ensure_future
    background_tasks.add_task(_run_apply_pipeline, queue)

    return {
        "status":  "started",
        "queued":  len(queue),
        "message": f"Auto-applying to {len(queue)} jobs. Watch the job cards for progress.",
    }


@router.post("/manual/{job_id}", summary="Log a manual application")
def manual_apply(job_id: str, body: ManualApplyBody) -> dict[str, Any]:
    job = _get_matched_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found in matched list")

    _log_to_tracker(job, "applied", body.notes or "Manual application")
    return {
        "logged":  job_id,
        "title":   job.get("title"),
        "company": job.get("company"),
        "status":  "applied",
    }


@router.get("/status", summary="Is auto-apply running?")
def apply_status() -> dict[str, Any]:
    queue = _load_json(APPLY_QUEUE_FILE, [])
    return {
        "running": _apply_running,
        "queued":  len(queue),
    }


@router.get("/tailored/{pdf_name}", summary="Download a tailored resume PDF")
def download_tailored(pdf_name: str) -> FileResponse:
    safe_name = Path(pdf_name).name          # sanitize — no path traversal
    pdf_path  = TAILORED_DIR / safe_name
    if not pdf_path.exists():
        raise HTTPException(status_code=404, detail="Tailored PDF not found")
    return FileResponse(
        path=str(pdf_path),
        media_type="application/pdf",
        filename=safe_name,
    )
