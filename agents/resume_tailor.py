"""
resume_tailor.py — v3 (Production-Grade)
────────────────────────────────────────

Refactored for reliability, debuggability, and efficiency:
  1. Comprehensive logging (timestamps, stack traces, metadata)
  2. Explicit error handling (no silent failures)
  3. Input validation & sanitization
  4. Single Groq client (no redundant instantiation)
  5. Proper JSON parsing with markdown fence handling
  6. Exact company matching (no fuzzy substring confusion)
  7. Better ATS score calculation (no arbitrary fallbacks)
"""

import os
import json
import re
import html
import time
import uuid
import logging
from typing import List, Optional, Tuple
from datetime import datetime

from groq import Groq
from pydantic import BaseModel, ValidationError, field_validator
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.platypus import (
    BaseDocTemplate, PageTemplate, Frame,
    Paragraph, Spacer, HRFlowable, KeepTogether
)
from reportlab.platypus.flowables import Flowable

from config import GROQ_API_KEY, LLM_MODEL

# ── Configuration ──────────────────────────────────────────────────────────────
RESUMES_JSON = "data/resumes.json"
TAILORED_DIR = "data/tailored_resumes"
MAX_JOB_DESC_LENGTH = 2500
MAX_SKILLS = 50
MIN_SKILLS = 1

# ── Logging Setup ──────────────────────────────────────────────────────────────
logger = logging.getLogger(__name__)

# ── Brand colours ──────────────────────────────────────────────────────────────
INDIGO   = colors.HexColor("#4f46e5")
INDIGO_L = colors.HexColor("#eef2ff")
DARK     = colors.HexColor("#1e1b4b")
GREY     = colors.HexColor("#6b7280")
LGREY    = colors.HexColor("#f9fafb")
WHITE    = colors.white
BLACK    = colors.HexColor("#111827")


# ── Pydantic Models ────────────────────────────────────────────────────────────

class ExperienceItem(BaseModel):
    company: str
    role: str
    duration: str
    description: str


class EducationItem(BaseModel):
    degree: str
    institution: str
    year: Optional[str] = None


class ProjectItem(BaseModel):
    name: str
    technologies: Optional[str] = None
    description: str


class TailoredResume(BaseModel):
    name: str
    email: str
    phone: str
    linkedin: Optional[str] = None
    github: Optional[str] = None
    summary: str
    skills: List[str]
    experience: List[ExperienceItem]
    projects: Optional[List[ProjectItem]] = []
    education: List[EducationItem]
    domains: List[str]
    certifications: Optional[List[str]] = []
    fabrication_flags: List[str] = []

    @field_validator('skills')
    @classmethod
    def validate_skills(cls, v):
        if not v or len(v) < MIN_SKILLS:
            raise ValueError(f"Must have at least {MIN_SKILLS} skill")
        if len(v) > MAX_SKILLS:
            raise ValueError(f"Maximum {MAX_SKILLS} skills allowed")
        if len(set(v)) != len(v):
            raise ValueError("Duplicate skills not allowed")
        return v


# ── SafeGroqClient ────────────────────────────────────────────────────────────

class SafeGroqClient:
    """Handles Groq API calls with retry logic, error classification, and logging."""

    def __init__(self, api_key: str):
        if not api_key or not api_key.strip():
            raise ValueError("GROQ_API_KEY is empty or not set")
        self.client = Groq(api_key=api_key)
        self.logger = logger

    def call(
        self,
        messages: list,
        model: str,
        temperature: float,
        max_tokens: int,
        stage_name: str,
    ) -> str:
        """
        Call Groq API with retry logic and error classification.
        Distinguishes between retryable (timeout, 429) and fatal errors (auth, parsing).
        """
        max_retries = 3
        timeout_seconds = 60

        for attempt in range(max_retries):
            try:
                self.logger.debug(
                    f"[{stage_name}] API call",
                    extra={
                        "attempt": attempt + 1,
                        "model": model,
                        "max_tokens": max_tokens,
                        "temperature": temperature,
                    }
                )

                response = self.client.chat.completions.create(
                    model=model,
                    messages=messages,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    timeout=timeout_seconds,
                )

                if not response.choices or not response.choices[0].message:
                    raise RuntimeError("API returned empty response")

                content = response.choices[0].message.content
                if not content or not isinstance(content, str):
                    raise RuntimeError(f"API returned invalid content type: {type(content)}")

                self.logger.info(
                    f"[{stage_name}] API call successful",
                    extra={"output_length": len(content)}
                )
                return content.strip()

            except Exception as e:
                error_str = str(e)
                is_retryable = any(x in error_str.lower() for x in ["timeout", "429", "rate"])
                is_final_attempt = attempt == max_retries - 1

                if is_retryable and not is_final_attempt:
                    wait_time = 2 ** attempt
                    self.logger.warning(
                        f"[{stage_name}] Retryable error (attempt {attempt + 1}/{max_retries}): {error_str[:200]}",
                        extra={"wait_seconds": wait_time},
                        exc_info=True
                    )
                    time.sleep(wait_time)
                else:
                    self.logger.error(
                        f"[{stage_name}] API call failed",
                        extra={
                            "attempt": attempt + 1,
                            "is_retryable": is_retryable,
                            "error": error_str[:500],
                        },
                        exc_info=True
                    )
                    if is_final_attempt:
                        raise RuntimeError(
                            f"[{stage_name}] Failed after {max_retries} attempts: {error_str[:200]}"
                        )


# ── Global Groq Client (singleton) ─────────────────────────────────────────────

_groq_client: Optional[SafeGroqClient] = None


def get_groq_client() -> SafeGroqClient:
    """Get or create singleton Groq client."""
    global _groq_client
    if _groq_client is None:
        _groq_client = SafeGroqClient(GROQ_API_KEY)
    return _groq_client


# ── Helpers ────────────────────────────────────────────────────────────────────

def load_json(path: str) -> list:
    """Load JSON file with error handling."""
    if not os.path.exists(path):
        logger.debug(f"File not found: {path}")
        return []

    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except json.JSONDecodeError as e:
        logger.error(f"Malformed JSON in {path}", exc_info=True)
        raise ValueError(f"Invalid JSON file: {path}") from e
    except Exception as e:
        logger.error(f"Failed to load {path}", exc_info=True)
        raise


def get_active_resume() -> Optional[dict]:
    """Get active resume from resumes.json."""
    try:
        for r in load_json(RESUMES_JSON):
            if r.get("is_active"):
                logger.debug(f"Found active resume: {r.get('name', 'Unknown')}")
                return r
        logger.warning("No active resume found in resumes.json")
        return None
    except Exception as e:
        logger.error("Failed to get active resume", exc_info=True)
        raise


def validate_inputs(resume: dict, job: dict) -> Tuple[dict, dict]:
    """Validate resume and job dicts before processing."""
    if not resume:
        raise ValueError("Resume is None or empty")

    parsed = resume.get("parsed")
    if not parsed:
        raise ValueError("Resume not parsed yet. Run parse_resume first.")

    if not job:
        raise ValueError("Job dict is None or empty")

    job_title = job.get("title", "").strip()
    if not job_title:
        raise ValueError("Job missing required field: title")

    job_company = job.get("company", "").strip()
    if not job_company:
        raise ValueError("Job missing required field: company")

    logger.debug(
        "Inputs validated",
        extra={"resume_name": resume.get("name"), "job": f"{job_title} @ {job_company}"}
    )
    return parsed, job


def parse_json_response(raw: str) -> dict:
    """
    Parse JSON from LLM response, handling various markdown fence formats.
    Logs actual malformed JSON for debugging.
    """
    if not raw or not isinstance(raw, str):
        raise ValueError(f"Invalid response: expected string, got {type(raw).__name__}")

    raw = raw.strip()

    # Try multiple markdown formats
    for fence_str in ["```json\n", "```json", "```\n", "```"]:
        if fence_str in raw:
            try:
                parts = raw.split(fence_str, 1)
                if len(parts) < 2:
                    continue

                json_part = parts[1].split("```")[0].strip()
                if not json_part:
                    continue

                return json.loads(json_part)
            except json.JSONDecodeError as e:
                logger.debug(f"Failed to parse with fence '{fence_str}': {json_part[:200]}...")

    # Try direct parse (no fences)
    try:
        return json.loads(raw)
    except json.JSONDecodeError as e:
        logger.error(
            "Failed to parse LLM response as JSON",
            extra={"response_preview": raw[:500]},
            exc_info=True
        )
        raise ValueError(f"LLM response is not valid JSON: {str(e)[:100]}") from e


def clean_job_description(desc: str) -> str:
    """Remove HTML tags and decode entities."""
    if not desc:
        return ""

    desc = html.unescape(desc)
    desc = re.sub(r"<[^>]+>", " ", desc)
    return " ".join(desc.split())


def validate_job(job: dict) -> dict:
    """Validate job structure and normalize fields."""
    if not isinstance(job, dict):
        raise TypeError(f"Job must be dict, got {type(job).__name__}")

    required_fields = ["title", "company"]
    for field in required_fields:
        if not job.get(field, "").strip():
            raise ValueError(f"Job missing required field: {field}")

    # Normalize skills field
    skills = job.get("skills", [])
    if not isinstance(skills, list):
        logger.warning("Job skills not a list, converting from comma-separated string")
        skills = [s.strip() for s in str(skills).split(",") if s.strip()]
        job["skills"] = skills

    # Clean description
    if job.get("description"):
        job["description"] = clean_job_description(job["description"])

    return job


def restore_original_company_data(
    exp_entry: dict,
    original_exp: list,
) -> Optional[dict]:
    """
    Restore factual company/role/duration from original resume.
    Uses exact matching only (no fuzzy substring matching).
    Returns None if company not found (indicates fabrication).
    """
    company = exp_entry.get("company", "").strip()
    if not company:
        return None

    # Exact match (case-insensitive)
    for orig in original_exp:
        if orig.get("company", "").lower() == company.lower():
            logger.debug(f"Restored company data: {company}")
            return {
                "company": orig["company"],
                "role": orig["role"],
                "duration": orig["duration"],
            }

    logger.warning(f"Company not in original resume (fabrication detected): {company}")
    return None


def compute_ats_score(tailored: dict, job: dict) -> int:
    """
    Compute ATS keyword overlap score (0-100).
    Only matches explicit job skills, not generic capitalized words.
    """
    # Build searchable text from tailored resume
    parts = [
        tailored.get("summary", ""),
        " ".join(tailored.get("skills", [])),
    ]

    for exp in tailored.get("experience", []):
        parts.append(exp.get("description", "") if isinstance(exp, dict) else "")
        parts.append(exp.get("role", "") if isinstance(exp, dict) else "")

    for proj in tailored.get("projects", []):
        parts.append(proj.get("description", "") if isinstance(proj, dict) else "")

    resume_text = " ".join(parts).lower()

    # Extract explicit job skills
    job_skills = {
        s.strip().lower() for s in job.get("skills", []) if isinstance(s, str) and s.strip()
    }

    # If no explicit skills, use generic tech keyword fallback
    if not job_skills:
        description = clean_job_description(job.get("description", "")).lower()
        common_tech = {
            "python", "java", "c++", "c#", "javascript", "typescript", "react",
            "angular", "vue", "node.js", "nodejs", "django", "flask", "spring", "sql",
            "mysql", "postgresql", "mongodb", "aws", "azure", "gcp", "docker",
            "kubernetes", "linux", "git", "machine learning", "deep learning",
            "nlp", "computer vision", "tensorflow", "pytorch", "scikit-learn",
            "pandas", "numpy", "data science", "data analysis", "statistics",
            "agile", "scrum", "rest api", "graphql", "ci/cd", "jenkins", "api"
        }
        job_skills = {tech for tech in common_tech if tech in description}

        if not job_skills:
            logger.warning("No job skills found in description. ATS score will be 0.")
            return 0

    # Calculate matching score
    matched_skills = sum(1 for sk in job_skills if sk in resume_text)
    score = round((matched_skills / len(job_skills)) * 100) if job_skills else 0

    logger.debug(
        "ATS score calculated",
        extra={
            "matched": matched_skills,
            "total": len(job_skills),
            "score": score,
            "job_skills": list(job_skills)[:10],  # Log first 10 for debugging
        }
    )

    return min(100, max(0, score))


def _resume_text(parsed: dict) -> str:
    """Render parsed resume as readable text for LLM context."""
    skills = ", ".join(parsed.get("skills", []))
    domains = ", ".join(parsed.get("domains", []))

    exp_parts = []
    for e in parsed.get("experience", []):
        exp_parts.append(
            f"- {e.get('role')} at {e.get('company')} ({e.get('duration')}):\n"
            f"  {e.get('description', '')}"
        )
    exp_text = "\n".join(exp_parts) or "No experience listed."

    proj_parts = []
    for p in parsed.get("projects", []):
        proj_parts.append(
            f"- {p.get('name', '')} ({p.get('technologies', '')}): {p.get('description', '')}"
        )
    proj_text = "\n".join(proj_parts)

    edu_parts = []
    for e in parsed.get("education", []):
        edu_parts.append(
            f"- {e.get('degree')} from {e.get('institution')} ({e.get('year', '')})"
        )
    edu_text = "\n".join(edu_parts)

    certs = ", ".join(parsed.get("certifications", []))

    return (
        f"Name: {parsed.get('name', '')}\n"
        f"Email: {parsed.get('email', '')}\n"
        f"Phone: {parsed.get('phone', '')}\n"
        f"LinkedIn: {parsed.get('linkedin', '')}\n"
        f"GitHub: {parsed.get('github', '')}\n"
        f"Skills: {skills}\n"
        f"Domains: {domains}\n"
        f"Experience:\n{exp_text}\n"
        + (f"Projects:\n{proj_text}\n" if proj_text else "")
        + f"Education:\n{edu_text}\n"
        + (f"Certifications: {certs}" if certs else "")
    )


def run_tailor_pipeline(resume: dict, job: dict) -> dict:
    """
    5-stage LLM pipeline:
      1 — Brutal Honest Review
      2 — ATS Optimizer
      3 — Bullet Point Transformer
      4 — Industry Tone Match
      5 — Final Polish
      → JSON Extraction
    """
    parsed, _ = validate_inputs(resume, job)
    job = validate_job(job)

    resume_txt = _resume_text(parsed)
    job_title = job.get("title", "")
    job_company = job.get("company", "")
    job_skills = ", ".join(job.get("skills", []))

    job_desc = job.get("description", "")
    if len(job_desc) > MAX_JOB_DESC_LENGTH:
        logger.warning(
            f"Job description truncated",
            extra={"original_length": len(job_desc), "truncated_to": MAX_JOB_DESC_LENGTH}
        )
        job_desc = job_desc[:MAX_JOB_DESC_LENGTH]

    industry = ", ".join(parsed.get("domains", ["AI/ML"]))

    client = get_groq_client()

    # ── Stage 1: Brutal Honest Review ──────────────────────────────────────────
    logger.info("[Stage 1/5] Brutal Honest Review")
    stage1 = client.call(
        messages=[
            {
                "role": "system",
                "content": (
                    f"You are a senior hiring manager at a top company in {industry}. "
                    "Respond with brutal honesty — no encouragement, only direct, specific critique."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Here is my resume.\n\n{resume_txt}\n\n"
                    f"Pretend you are a senior hiring manager at a top company in {industry}. "
                    "Tell me honestly what's weak, what's missing, and what would make you "
                    f"reject this resume immediately.\n\n"
                    f"(I am targeting: {job_title} at {job_company})"
                ),
            },
        ],
        model=LLM_MODEL,
        temperature=0.15,
        max_tokens=2000,
        stage_name="Stage 1",
    )

    # ── Stage 2: ATS Optimizer ────────────────────────────────────────────────
    logger.info("[Stage 2/5] ATS Optimizer")
    stage2 = client.call(
        messages=[
            {
                "role": "system",
                "content": (
                    "You are an expert ATS specialist and resume strategist. "
                    "Give an exact, actionable gap analysis — list missing keywords verbatim."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Here is a job description I'm applying for:\n\n"
                    f"Title: {job_title} | Company: {job_company}\n"
                    f"Required skills: {job_skills}\n"
                    f"Full description:\n{job_desc}\n\n"
                    f"Here is my resume:\n\n{resume_txt}\n\n"
                    "Compare it with my resume and tell me exactly which keywords are missing, "
                    "which skills I should highlight more, and how I should restructure my bullet "
                    "points to pass ATS screening.\n\n"
                    f"Also factor in this hiring critique:\n{stage1}"
                ),
            },
        ],
        model=LLM_MODEL,
        temperature=0.15,
        max_tokens=2000,
        stage_name="Stage 2",
    )

    # ── Stage 3: Bullet Point Transformer ─────────────────────────────────────
    logger.info("[Stage 3/5] Bullet Point Transformer")
    stage3 = client.call(
        messages=[
            {
                "role": "system",
                "content": (
                    f"You are a professional resume writer for {industry} roles. "
                    "ABSOLUTE RULE: NEVER invent numbers, percentages, or metrics not present "
                    "in the original resume. If no number exists, use the strongest specific "
                    "qualitative result possible — tied only to real work in the original resume. "
                    "Every claim must be directly traceable to the original."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Here is my resume:\n\n{resume_txt}\n\n"
                    f"ATS analysis (embed these keywords and restructure as directed):\n{stage2}\n\n"
                    "Rewrite each of my bullet points using the formula: "
                    "Action Verb + Task + Measurable Result. "
                    "Where I haven't provided numbers, derive the most impactful honest qualitative "
                    "result from the work described — do NOT fabricate metrics.\n\n"
                    "Requirements:\n"
                    "• Each bullet: strong past-tense action verb → specific task → concrete result\n"
                    "• Naturally embed the missing ATS keywords from the analysis above\n"
                    "• Company names, job titles, and dates: unchanged\n"
                    "• Return the rewritten experience section only — one bullet per line"
                ),
            },
        ],
        model=LLM_MODEL,
        temperature=0.15,
        max_tokens=2000,
        stage_name="Stage 3",
    )

    # ── Stage 4: Industry Tone Match ──────────────────────────────────────────
    logger.info("[Stage 4/5] Industry Tone Match")
    stage4 = client.call(
        messages=[
            {
                "role": "system",
                "content": (
                    "You are a senior resume branding consultant for top-tier tech companies. "
                    "You match candidates' voices to the precise culture and language of target companies."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Based on the tone, language, and values of companies like {job_company} "
                    f"in {industry}, rewrite my resume summary and skills section so it sounds "
                    "like I belong in this industry — not like a generic applicant.\n\n"
                    f"My resume:\n{resume_txt}\n\n"
                    f"Rewritten experience bullets:\n{stage3}\n\n"
                    "Deliver:\n"
                    "1. A powerful 3-sentence summary:\n"
                    f"   • Sentence 1: Who I am + my core {industry} expertise\n"
                    "   • Sentence 2: The specific, measurable value I bring\n"
                    f"   • Sentence 3: Why '{job_title}' at {job_company} is the exact right fit\n"
                    "2. Skills list — reordered so the most relevant skills for this role appear first\n\n"
                    "STRICT RULES:\n"
                    "• Do NOT add any skill, tool, framework, or technology not in my original resume\n"
                    "• No buzzwords, no clichés, no generic filler\n"
                    "• Every word must sound like it came from someone who actually works in this space"
                ),
            },
        ],
        model=LLM_MODEL,
        temperature=0.15,
        max_tokens=2000,
        stage_name="Stage 4",
    )

    # ── Stage 5: Final Polish ─────────────────────────────────────────────────
    logger.info("[Stage 5/5] Final Polish")
    stage5 = client.call(
        messages=[
            {
                "role": "system",
                "content": (
                    "You are a meticulous copy editor for executive-level professional resumes. "
                    "You have zero tolerance for vague, generic, or clichéd language. "
                    "You replace every weak phrase with specific, powerful language tied to real work."
                ),
            },
            {
                "role": "user",
                "content": (
                    "Do a final review of my resume. Check for: consistency in tense, "
                    "any clichés or overused phrases (like 'team player' or 'hardworking'), "
                    "anything that sounds generic or could apply to anyone. "
                    "Replace all of it with specific, powerful language.\n\n"
                    f"--- SUMMARY & SKILLS ---\n{stage4}\n\n"
                    f"--- EXPERIENCE BULLETS ---\n{stage3}\n\n"
                    "Return the complete polished resume containing:\n"
                    "• Professional Summary\n"
                    "• Skills\n"
                    "• Experience (role | company | duration header + polished bullets)\n"
                    "• Education\n\n"
                    "Absolute rules:\n"
                    "- All names, companies, roles, dates, and education facts stay identical\n"
                    "- Only language quality improves — no content is added or invented\n"
                    "- Past tense for all experience bullets\n"
                    "- Zero clichés: remove 'team player', 'hardworking', 'passionate', "
                    "'detail-oriented', 'results-driven', 'self-starter', 'go-getter', "
                    "'dynamic', 'synergy', 'leverage', 'utilize'"
                ),
            },
        ],
        model=LLM_MODEL,
        temperature=0.15,
        max_tokens=2000,
        stage_name="Stage 5",
    )

    # ── Extract structured JSON ───────────────────────────────────────────────
    original_exp = parsed.get("experience", [])
    allowed_companies = "; ".join(
        f"{e.get('company')} ({e.get('role')})"
        for e in original_exp
    )
    original_projects = parsed.get("projects", [])

    logger.info("Extracting structured JSON from polished output")
    extraction_raw = client.call(
        messages=[
            {
                "role": "system",
                "content": (
                    "You are a precise data extraction assistant. "
                    "Extract structured resume data and return ONLY valid JSON — "
                    "no markdown, no explanation, no extra text."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"ORIGINAL RESUME (ground truth — all factual data must come from here):\n"
                    f"{resume_txt}\n\n"
                    f"POLISHED RESUME TEXT (enhanced language — extract content from here):\n{stage5}\n\n"
                    f"ALLOWED COMPANIES (ONLY these may appear — NO fabrications):\n"
                    f"{allowed_companies}\n\n"
                    "Extract and return this exact JSON schema:\n"
                    "{\n"
                    '  "name": "string",\n'
                    '  "email": "string",\n'
                    '  "phone": "string",\n'
                    '  "linkedin": "string or null",\n'
                    '  "github": "string or null",\n'
                    '  "summary": "string",\n'
                    '  "skills": ["skill1", ...],\n'
                    '  "experience": [{"company":"","role":"","duration":"","description":""}],\n'
                    '  "projects": [{"name":"","technologies":"","description":""}],\n'
                    '  "education": [{"degree":"","institution":"","year":""}],\n'
                    '  "domains": ["domain1", ...],\n'
                    '  "certifications": [],\n'
                    '  "fabrication_flags": []\n'
                    "}\n\n"
                    "STRICT RULES:\n"
                    "1. name/email/phone/education must match original EXACTLY\n"
                    "2. experience: ONLY include companies from allowed list — copy company/role/duration "
                    "   verbatim from original, only description gets polished language\n"
                    "3. projects: from original only, enhanced with polished language\n"
                    "4. certifications: only if in original resume\n"
                    "5. skills: most relevant first for target role\n"
                    "6. fabrication_flags: list any company, tool, metric not in original resume"
                ),
            },
        ],
        model=LLM_MODEL,
        temperature=0.15,
        max_tokens=2500,
        stage_name="JSON Extraction",
    )

    raw_data = parse_json_response(extraction_raw)

    # ── Post-validation: restore original company/role/duration ────────────────
    for entry in raw_data.get("experience", []):
        orig_data = restore_original_company_data(entry, original_exp)
        if orig_data:
            entry.update(orig_data)
        else:
            entry["_FABRICATED"] = True

    raw_data["experience"] = [
        e for e in raw_data.get("experience", []) if not e.pop("_FABRICATED", False)
    ]

    # Fallback to original if all experience was stripped
    if not raw_data.get("experience"):
        logger.warning("Pipeline stripped all experience entries. Using original.")
        raw_data["experience"] = original_exp

    if not raw_data.get("projects") and original_projects:
        raw_data["projects"] = original_projects

    logger.debug(
        "Pipeline complete",
        extra={
            "experience_count": len(raw_data.get("experience", [])),
            "skills_count": len(raw_data.get("skills", [])),
            "fabrication_flags": len(raw_data.get("fabrication_flags", [])),
        }
    )

    return raw_data


# ── Custom Flowables ───────────────────────────────────────────────────────────

class SidebarBackground(Flowable):
    """Draws the indigo sidebar rect behind left column content."""

    def __init__(self, width, height):
        super().__init__()
        self.width = width
        self.height = height

    def draw(self):
        self.canv.setFillColor(INDIGO)
        self.canv.rect(0, 0, self.width, self.height, fill=1, stroke=0)


class SkillPill(Flowable):
    """A rounded pill badge for a single skill."""

    PADDING_H = 6
    PADDING_V = 3
    FONT_SIZE = 7.5
    FONT = "Helvetica"

    def __init__(self, text, max_width=None):
        super().__init__()
        self._text = text
        self._max_width = max_width or 200

    def wrap(self, available_width, available_height):
        tw = stringWidth(self._text, self.FONT, self.FONT_SIZE)
        self.width = min(tw + self.PADDING_H * 2, self._max_width)
        self.height = self.FONT_SIZE + self.PADDING_V * 2
        return self.width, self.height

    def draw(self):
        c = self.canv
        r = self.height / 2
        c.setFillColor(INDIGO_L)
        c.roundRect(0, 0, self.width, self.height, r, fill=1, stroke=0)
        c.setFillColor(INDIGO)
        c.setFont(self.FONT, self.FONT_SIZE)
        c.drawString(self.PADDING_H, self.PADDING_V + 1, self._text)


# ── PDF Generation ────────────────────────────────────────────────────────────

def generate_pdf(tailored: dict, job: dict, ats_score: int, output_path: str):
    """Generate a clean single-column PDF resume."""
    try:
        # Validate required fields
        required_fields = ["name", "email", "phone"]
        for field in required_fields:
            if not tailored.get(field):
                raise ValueError(f"Tailored resume missing required field: {field}")

        os.makedirs(os.path.dirname(output_path), exist_ok=True)

        PW, PH = A4
        MARGIN_L = 18 * mm
        MARGIN_R = 18 * mm
        MARGIN_T = 16 * mm
        MARGIN_B = 16 * mm
        CONTENT_W = PW - MARGIN_L - MARGIN_R

        NAVY = colors.HexColor("#1a237e")
        ACCENT = colors.HexColor("#3949ab")
        MID = colors.HexColor("#5c6bc0")
        DARK = colors.HexColor("#1f2937")
        SUB = colors.HexColor("#6b7280")
        BLK = colors.HexColor("#111827")

        BF = "Helvetica-Bold"
        RF = "Helvetica"
        IF = "Helvetica-Oblique"

        def S(name, **kw):
            return ParagraphStyle(name, **kw)

        styles = {
            "name": S("name", fontName=BF, fontSize=22, textColor=NAVY,
                      leading=26, spaceAfter=1, alignment=1),
            "tagline": S("tl", fontName=RF, fontSize=10, textColor=ACCENT,
                         leading=13, spaceAfter=2, alignment=1),
            "contact": S("ct", fontName=RF, fontSize=8.5, textColor=SUB,
                         leading=12, spaceAfter=6, alignment=1),
            "section": S("sec", fontName=BF, fontSize=10, textColor=ACCENT,
                         spaceBefore=8, spaceAfter=2),
            "body": S("body", fontName=RF, fontSize=9, textColor=DARK,
                      leading=13, spaceAfter=2),
            "bold_sm": S("bsm", fontName=BF, fontSize=9.5, textColor=BLK,
                         spaceAfter=0),
            "italic_sm": S("ism", fontName=IF, fontSize=8.5, textColor=SUB,
                           spaceAfter=3),
            "bullet": S("bul", fontName=RF, fontSize=9, textColor=DARK,
                        leading=13, leftIndent=12, firstLineIndent=0,
                        spaceAfter=2),
            "proj_name": S("pn", fontName=BF, fontSize=9, textColor=BLK,
                           spaceAfter=0),
            "proj_tech": S("pt", fontName=IF, fontSize=8.5, textColor=SUB,
                           spaceAfter=2),
        }

        frame = Frame(
            MARGIN_L, MARGIN_B,
            CONTENT_W, PH - MARGIN_T - MARGIN_B,
            leftPadding=0, rightPadding=0,
            topPadding=0, bottomPadding=0,
            id="main",
        )

        doc = BaseDocTemplate(
            output_path,
            pagesize=A4,
            leftMargin=MARGIN_L, rightMargin=MARGIN_R,
            topMargin=MARGIN_T, bottomMargin=MARGIN_B,
        )
        doc.addPageTemplates([PageTemplate(id="Single", frames=[frame])])

        story = []

        def section_header(title):
            story.append(Spacer(1, 4))
            story.append(Paragraph(title, styles["section"]))
            story.append(HRFlowable(
                width="100%", thickness=0.8, color=MID, spaceAfter=4
            ))

        def bullet_line(text):
            text = text.strip().rstrip(".")
            story.append(Paragraph(f"• {text}.", styles["bullet"]))

        # Header
        name = tailored.get("name", "")
        story.append(Paragraph(name, styles["name"]))

        domains = tailored.get("domains", [])
        tagline = "  ·  ".join(domains) if domains else job.get("title", "")
        if tagline:
            story.append(Paragraph(tagline, styles["tagline"]))

        contact_parts = list(filter(None, [
            tailored.get("email"),
            tailored.get("phone"),
            tailored.get("linkedin"),
            tailored.get("github"),
        ]))
        if contact_parts:
            story.append(Paragraph("  |  ".join(contact_parts), styles["contact"]))

        story.append(HRFlowable(width="100%", thickness=1.2, color=ACCENT, spaceAfter=6))

        # Summary
        if tailored.get("summary"):
            section_header("SUMMARY")
            story.append(Paragraph(tailored["summary"], styles["body"]))

        # Technical Skills
        if tailored.get("skills"):
            section_header("TECHNICAL SKILLS")
            skills_text = "  ·  ".join(tailored["skills"])
            story.append(Paragraph(skills_text, styles["body"]))

        # Experience
        if tailored.get("experience"):
            section_header("EXPERIENCE")
            for exp in tailored["experience"]:
                role = exp.get("role", "") if isinstance(exp, dict) else exp.role
                company = exp.get("company", "") if isinstance(exp, dict) else exp.company
                dur = exp.get("duration", "") if isinstance(exp, dict) else exp.duration
                desc = exp.get("description", "") if isinstance(exp, dict) else exp.description

                block = []
                block.append(Paragraph(f"<b>{role}</b>", styles["bold_sm"]))
                sub_line = f"{company}"
                if dur:
                    sub_line += f'  <font color="#9ca3af">|</font>  {dur}'
                block.append(Paragraph(sub_line, styles["italic_sm"]))

                if desc:
                    for b in desc.split(";"):
                        b = b.strip()
                        if b:
                            b_clean = b.rstrip(".")
                            block.append(Paragraph(f"• {b_clean}.", styles["bullet"]))

                block.append(Spacer(1, 5))
                story.append(KeepTogether(block))

        # Projects
        projects = tailored.get("projects", [])
        if projects:
            section_header("PROJECTS")
            for proj in projects:
                pname = proj.get("name", "") if isinstance(proj, dict) else proj.name
                tech = proj.get("technologies", "") if isinstance(proj, dict) else proj.technologies
                pdesc = proj.get("description", "") if isinstance(proj, dict) else proj.description

                block = []
                block.append(Paragraph(f"<b>{pname}</b>", styles["proj_name"]))
                if tech:
                    block.append(Paragraph(tech, styles["proj_tech"]))

                if pdesc:
                    for b in pdesc.split(";"):
                        b = b.strip()
                        if b:
                            b_clean = b.rstrip(".")
                            block.append(Paragraph(f"• {b_clean}.", styles["bullet"]))

                block.append(Spacer(1, 4))
                story.append(KeepTogether(block))

        # Education
        if tailored.get("education"):
            section_header("EDUCATION")
            for edu in tailored["education"]:
                deg = edu.get("degree", "") if isinstance(edu, dict) else edu.degree
                inst = edu.get("institution", "") if isinstance(edu, dict) else edu.institution
                yr = edu.get("year", "") if isinstance(edu, dict) else edu.year

                block = [
                    Paragraph(f"<b>{deg}</b>", styles["bold_sm"]),
                    Paragraph(
                        f'{inst}  <font color="#9ca3af">|</font>  {yr}' if yr else inst,
                        styles["italic_sm"]
                    ),
                    Spacer(1, 4),
                ]
                story.append(KeepTogether(block))

        # Certifications
        certs = tailored.get("certifications", [])
        if certs:
            section_header("CERTIFICATIONS & AWARDS")
            for c in certs:
                story.append(Paragraph(f"• {c}", styles["bullet"]))

        doc.build(story)

        # Validate PDF was created
        if not os.path.exists(output_path):
            raise RuntimeError(f"PDF file not created: {output_path}")

        file_size = os.path.getsize(output_path)
        if file_size == 0:
            raise RuntimeError(f"PDF file is empty: {output_path}")

        logger.info(
            f"PDF generated successfully",
            extra={"path": output_path, "size_bytes": file_size}
        )

    except Exception as e:
        logger.error(
            f"PDF generation failed",
            extra={"output_path": output_path},
            exc_info=True
        )
        raise


# ── Main Entry Point ───────────────────────────────────────────────────────────

def tailor_resume(job: dict) -> dict:
    """
    Tailor active resume for a job using the 5-stage LLM pipeline.

    Returns:
        {
            "tailored": TailoredResume dict,
            "pdf_path": full path to generated PDF,
            "pdf_name": filename only,
            "ats_score": 0-100 keyword overlap,
            "flags": fabrication_flags list,
        }
    """
    try:
        # Validate and load active resume
        resume = get_active_resume()
        if resume is None:
            raise ValueError("No active resume found. Check resumes.json.")

        parsed, _ = validate_inputs(resume, job)

        job_id = job.get("job_id") or job.get("id") or "unknown"
        job_title = job.get("title", "")
        job_company = job.get("company", "")

        logger.info(
            f"Starting tailoring pipeline",
            extra={"job_id": job_id, "job": f"{job_title} @ {job_company}"}
        )

        # Run 5-stage pipeline
        raw = run_tailor_pipeline(resume, job)

        # Validate with Pydantic
        try:
            validated = TailoredResume(**raw)
        except ValidationError as e:
            logger.error(
                "Resume validation failed",
                extra={"errors": [str(err) for err in e.errors()]},
                exc_info=True
            )
            raise

        if validated.fabrication_flags:
            logger.warning(
                f"Fabrication flags detected",
                extra={"flags": validated.fabrication_flags}
            )

        tailored = validated.model_dump()

        # Compute ATS score
        ats_score = compute_ats_score(tailored, job)
        logger.info(f"ATS score: {ats_score}%")

        # Generate PDF
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        unique_id = uuid.uuid4().hex[:8]
        pdf_name = f"{job_id}_{timestamp}_{unique_id}.pdf"
        pdf_path = os.path.join(TAILORED_DIR, pdf_name)

        generate_pdf(tailored, job, ats_score, pdf_path)

        logger.info(
            "Tailoring pipeline complete",
            extra={
                "job_id": job_id,
                "ats_score": ats_score,
                "pdf_name": pdf_name,
                "fabrication_flags": len(validated.fabrication_flags),
            }
        )

        return {
            "tailored": tailored,
            "pdf_path": pdf_path,
            "pdf_name": pdf_name,
            "ats_score": ats_score,
            "flags": validated.fabrication_flags,
        }

    except Exception as e:
        logger.error(
            "Tailoring pipeline failed",
            extra={"job_id": job.get("job_id", "unknown")},
            exc_info=True
        )
        raise
