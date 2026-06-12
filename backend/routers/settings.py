"""
Settings router — GET /settings, PATCH /settings, POST /settings/reset
Reads and writes data/settings.json.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/settings", tags=["settings"])

SETTINGS_FILE = Path("data/settings.json")

DEFAULT_SETTINGS: dict[str, Any] = {
    "job_titles": ["Machine Learning Engineer", "Data Scientist", "AI Engineer"],
    "locations": ["Hyderabad", "Bangalore", "Remote"],
    "experience_min": 0,
    "experience_max": 5,
    "salary_min": 0,
    "keywords": [],
    "excluded_keywords": [],
    "scrapers": {
        "naukri": True,
        "linkedin": False,
        "indeed": False,
        "glassdoor": False,
        "instahyre": False,
        "wellfound": False,
        "shine": False,
        "monster": False,
        "hirist": False,
        "foundit": False,
    },
    "auto_apply": False,
    "max_applications_per_run": 10,
    "notify_email": "",
}


def _load() -> dict[str, Any]:
    if SETTINGS_FILE.exists():
        try:
            return json.loads(SETTINGS_FILE.read_text())
        except json.JSONDecodeError:
            logger.warning("settings.json corrupt — returning defaults")
    return DEFAULT_SETTINGS.copy()


def _save(data: dict[str, Any]) -> None:
    SETTINGS_FILE.parent.mkdir(parents=True, exist_ok=True)
    SETTINGS_FILE.write_text(json.dumps(data, indent=2))


# ── Pydantic models ──────────────────────────────────────────────────────────

class ScraperToggles(BaseModel):
    naukri: bool = True
    linkedin: bool = False
    indeed: bool = False
    glassdoor: bool = False
    instahyre: bool = False
    wellfound: bool = False
    shine: bool = False
    monster: bool = False
    hirist: bool = False
    foundit: bool = False


class SettingsUpdate(BaseModel):
    """All fields optional — PATCH semantics."""
    job_titles: list[str] | None = None
    locations: list[str] | None = None
    experience_min: int | None = Field(None, ge=0, le=30)
    experience_max: int | None = Field(None, ge=0, le=30)
    salary_min: int | None = Field(None, ge=0)
    keywords: list[str] | None = None
    excluded_keywords: list[str] | None = None
    scrapers: ScraperToggles | None = None
    auto_apply: bool | None = None
    max_applications_per_run: int | None = Field(None, ge=1, le=50)
    notify_email: str | None = None


# ── Routes ───────────────────────────────────────────────────────────────────

@router.get("", summary="Get current settings")
def get_settings() -> dict[str, Any]:
    return _load()


@router.patch("", summary="Update settings (partial)")
def patch_settings(update: SettingsUpdate) -> dict[str, Any]:
    current = _load()
    patch = update.model_dump(exclude_none=True)

    # Merge scrapers dict instead of replacing wholesale
    if "scrapers" in patch:
        current.setdefault("scrapers", {}).update(patch.pop("scrapers"))

    current.update(patch)
    _save(current)
    logger.info("Settings updated: %s", list(patch.keys()))
    return current


@router.post("/reset", summary="Reset settings to defaults")
def reset_settings() -> dict[str, Any]:
    _save(DEFAULT_SETTINGS.copy())
    logger.info("Settings reset to defaults")
    return DEFAULT_SETTINGS.copy()
