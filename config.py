import os
from dotenv import load_dotenv

load_dotenv()

# ── API Keys ──────────────────────────────────────────────
GROQ_API_KEY = os.getenv("GROQ_API_KEY")

# ── Job Portal Credentials ────────────────────────────────
NAUKRI_EMAIL    = os.getenv("NAUKRI_EMAIL")
NAUKRI_PASSWORD = os.getenv("NAUKRI_PASSWORD")
NAUKRI_COOKIE   = os.getenv("NAUKRI_COOKIE", "")

LINKEDIN_EMAIL    = os.getenv("LINKEDIN_EMAIL")
LINKEDIN_PASSWORD = os.getenv("LINKEDIN_PASSWORD")

# ── Job Search Settings ───────────────────────────────────
JOB_SEARCH_QUERIES = [
    "Machine Learning Engineer",
    "AI Engineer",
    "Junior ML Engineer",
    "Data Scientist"
]

JOB_LOCATION      = "Hyderabad"
JOBS_PER_SITE     = 20
TOP_MATCHES       = 5
MIN_MATCH_SCORE   = 0.60
MAX_APPS_PER_DAY  = 5

# ── LLM Settings ──────────────────────────────────────────
LLM_MODEL        = "llama-3.3-70b-versatile"
LLM_TEMPERATURE  = 0.1
LLM_MAX_TOKENS   = 2000
EMBEDDING_MODEL  = "all-MiniLM-L6-v2"

# ── Resume Variants ───────────────────────────────────────
RESUME_VARIANTS = {
    "ml_eng":    "resumes/base_ml_engineer.pdf",
    "data_sci":  "resumes/base_data_scientist.pdf",
    "ai_eng":    "resumes/base_ai_engineer.pdf"
}

# ── File Paths ────────────────────────────────────────────
RESUME_ORIGINAL     = "resumes/original.pdf"
TAILORED_RESUME_DIR = "resumes/tailored/"

DATA_DIR            = "data/"
JOBS_RAW_PATH       = "data/jobs_raw.json"
JOBS_MATCHED_PATH   = "data/jobs_matched.json"
RESUME_PARSED_PATH  = "data/resume_parsed.json"
APPLICATIONS_LOG    = "data/applications_log.csv"

# ── Scraper Settings ──────────────────────────────────────
SCRAPER_MIN_DELAY  = 1.5
SCRAPER_MAX_DELAY  = 4.2
MAX_JOBS_PER_SESSION = 15

USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0.0.0 Safari/537.36 Edg/118.0.0.0"
]

# ── Application Settings ──────────────────────────────────
APPLY_TIME_GAP_HOURS  = 2
DUPLICATE_WINDOW_DAYS = 30

# ── Validation ────────────────────────────────────────────
def validate_config():
    missing = []

    if not GROQ_API_KEY:
        missing.append("GROQ_API_KEY")
    if not NAUKRI_EMAIL:
        missing.append("NAUKRI_EMAIL")
    if not NAUKRI_PASSWORD:
        missing.append("NAUKRI_PASSWORD")
    if not LINKEDIN_EMAIL:
        missing.append("LINKEDIN_EMAIL")
    if not LINKEDIN_PASSWORD:
        missing.append("LINKEDIN_PASSWORD")

    if missing:
        raise EnvironmentError(
            f"Missing required environment variables: {', '.join(missing)}\n"
            f"Check your .env file."
        )

    print("Config loaded successfully")
    print(f"  Searching for: {JOB_SEARCH_QUERIES}")
    print(f"  Location: {JOB_LOCATION}")
    print(f"  Min match score: {MIN_MATCH_SCORE}")
    print(f"  Max applications/day: {MAX_APPS_PER_DAY}")


if __name__ == "__main__":
    validate_config()