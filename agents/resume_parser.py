import json
from pypdf import PdfReader
from groq import Groq
from pydantic import BaseModel, ValidationError
from typing import List, Optional
from config import GROQ_API_KEY, LLM_MODEL


# ── Pydantic Models ────────────────────────────────────────────────────────────

class ExperienceItem(BaseModel):
    company:     str
    role:        str
    duration:    str
    description: Optional[str] = ""

class EducationItem(BaseModel):
    degree:      str
    institution: str
    year:        Optional[str] = ""

class ParsedResume(BaseModel):
    name:                    str
    email:                   Optional[str] = ""
    phone:                   Optional[str] = ""
    skills:                  List[str]
    experience:              List[ExperienceItem]
    education:               List[EducationItem]
    domains:                 List[str]
    total_years_experience:  Optional[float] = 0.0


# ── Helpers ────────────────────────────────────────────────────────────────────

def extract_text_from_pdf(filepath: str) -> str:
    text = ""
    reader = PdfReader(filepath)
    for page in reader.pages:
        page_text = page.extract_text()
        if page_text:
            text += page_text + "\n"
    return text.strip()


def call_groq_llm(resume_text: str) -> dict:
    client = Groq(api_key=GROQ_API_KEY)

    system_prompt = (
        "You are an expert resume parser. "
        "Extract structured information from the resume text provided. "
        "Return ONLY a valid JSON object — no markdown, no explanation, no backticks. "
        "Use exactly this schema:\n"
        "{\n"
        '  "name": "string",\n'
        '  "email": "string",\n'
        '  "phone": "string",\n'
        '  "skills": ["skill1", "skill2"],\n'
        '  "experience": [\n'
        '    {"company": "string", "role": "string", "duration": "string", "description": "string"}\n'
        "  ],\n"
        '  "education": [\n'
        '    {"degree": "string", "institution": "string", "year": "string"}\n'
        "  ],\n"
        '  "domains": ["domain1", "domain2"],\n'
        '  "total_years_experience": 0.0\n'
        "}"
    )

    response = client.chat.completions.create(
        model=LLM_MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user",   "content": resume_text}
        ],
        temperature=0.1,
    )

    raw = response.choices[0].message.content.strip()

    # strip markdown fences if LLM adds them despite instructions
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    raw = raw.strip()

    return json.loads(raw)


def validate_parsed(data: dict) -> dict:
    parsed = ParsedResume(**data)

    # validation: skills must not be empty
    if not parsed.skills:
        raise ValueError("Parsed resume has no skills — likely a parsing failure.")

    return parsed.model_dump()


# ── Main Entry Point ───────────────────────────────────────────────────────────

def parse_resume(filepath: str) -> dict:
    """
    Parse a resume PDF and return the validated parsed dict.
    Persistence is handled by the caller (resumes router).
    """
    print(f"[Parser] Starting parse for: {filepath}")

    # Step 1 — extract text
    resume_text = extract_text_from_pdf(filepath)
    if not resume_text:
        raise ValueError(f"No text extracted from {filepath}")

    # Step 2 — call LLM
    raw_data = call_groq_llm(resume_text)

    # Step 3 — validate with Pydantic
    validated = validate_parsed(raw_data)

    print(f"[Parser] Done. Skills found: {validated['skills'][:5]}")
    return validated
