# AI Job Agent

An automated job search, matching, and application assistant. Scrapes job boards, matches postings against your resume using RAG + LLM scoring, tailors your resume per job, and tracks applications — all from a single dashboard.

## Architecture

```
backend/          FastAPI app
  main.py          App entrypoint, CORS, router registration, WebSocket
  websocket.py     Broadcast/connection manager for live progress
  routers/
    resumes.py     Upload, list, activate, delete resumes
    jobs.py        Trigger scrape+match pipeline, fetch matched jobs
    settings.py    Search settings (queries, locations, scrapers, etc.)
    tracker.py     Application tracking (status, stats)
    apply.py       Approve jobs, run auto-apply pipeline

agents/            Background processing logic
  resume_parser.py    PDF → structured fields via Groq LLM
  job_scraper.py      Orchestrates per-site scrapers
  naukri_scraper.py   Naukri internal JSON API scraper
  rag_matcher.py      Embeddings + ChromaDB + LLM scoring
  resume_tailor.py    (planned) LLM resume rewrite + PDF export
  job_applier.py      (planned) Selenium auto-apply
  status_tracker.py   (planned) Daily application status polling

frontend/          React (Vite) dashboard
  src/api.js          Central API client + field mapping
  src/hooks/          useWebSocket for live progress
  src/pages/          Home, JobSearch, Resumes, Tracker, Settings
  src/store/          Zustand store (persisted UI state)

data/              Runtime JSON storage (gitignored)
```

## Setup

### Backend

```bash
cd backend
pip install -r requirements.txt   # or pip install fastapi uvicorn pydantic python-multipart
cp ../.env.example ../.env        # fill in NAUKRI_COOKIE, GROQ_API_KEY, etc.
```

Run from the project root:

```bash
uvicorn backend.main:app --reload --port 8000
```

API docs: http://localhost:8000/docs
WebSocket: ws://localhost:8000/ws

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Dashboard: http://localhost:5173

## Environment variables

See `.env.example` for the full list. Required for full functionality:

- `NAUKRI_COOKIE` — authenticated session cookie, refresh periodically
- `GROQ_API_KEY` — used for resume parsing, job matching, and tailoring (Llama 3.3-70B)

## Status

✅ Resume upload + parsing
✅ Naukri scraping (internal API, no Selenium)
✅ RAG-based job matching
✅ Job search trigger + live progress via WebSocket
✅ Settings, tracker, apply queue endpoints

🔲 Resume tailoring (LLM rewrite + PDF export)
🔲 Selenium auto-apply for additional sites
🔲 Scheduled status polling
🔲 Docker + nginx deployment
