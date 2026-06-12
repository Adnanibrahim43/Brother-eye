import os
import json
from typing import List

from langchain_community.embeddings import HuggingFaceEmbeddings
from langchain_community.vectorstores import Chroma
from langchain_core.documents import Document
from groq import Groq
from pydantic import BaseModel, ValidationError

from config import GROQ_API_KEY, LLM_MODEL, MIN_MATCH_SCORE, TOP_MATCHES

RESUMES_JSON      = "data/resumes.json"
RAW_JOBS_JSON     = "data/raw_jobs.json"
MATCHED_JOBS_JSON = "data/matched_jobs.json"
CHROMA_DIR        = "data/chroma"
COLLECTION_NAME   = "jobs"


# ── Pydantic model for LLM response ───────────────────────────────────────────

class JobMatch(BaseModel):
    match_score:      float
    ats_score:        float
    matching_skills:  List[str]
    missing_skills:   List[str]
    reasoning:        str


# ── Helpers ────────────────────────────────────────────────────────────────────

def load_json(path):
    if not os.path.exists(path):
        return []
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def save_json(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


def get_active_resume():
    resumes = load_json(RESUMES_JSON)
    for r in resumes:
        if r.get("is_active"):
            return r
    return None


def build_resume_context(resume):
    parsed = resume.get("parsed", {})
    skills  = ", ".join(parsed.get("skills", []))
    domains = ", ".join(parsed.get("domains", []))

    exp_parts = []
    for e in parsed.get("experience", []):
        exp_parts.append(e.get("role", "") + " at " + e.get("company", "") + " (" + e.get("duration", "") + ")")
    experience = "; ".join(exp_parts)

    edu_parts = []
    for e in parsed.get("education", []):
        edu_parts.append(e.get("degree", "") + " from " + e.get("institution", ""))
    education = "; ".join(edu_parts)

    total_years = str(parsed.get("total_years_experience", 0))

    context = (
        "Name: " + parsed.get("name", "") + "\n"
        "Skills: " + skills + "\n"
        "Domains: " + domains + "\n"
        "Experience: " + experience + "\n"
        "Education: " + education + "\n"
        "Total Years Experience: " + total_years
    )
    return context


def build_job_text(job):
    skills = ", ".join(job.get("skills", []))
    return (
        "Title: " + job.get("title", "") + "\n"
        "Company: " + job.get("company", "") + "\n"
        "Location: " + job.get("location", "") + "\n"
        "Skills: " + skills + "\n"
        "Description: " + job.get("description", "")[:1000]
    )


# ── Embedding + ChromaDB ───────────────────────────────────────────────────────

def get_embeddings():
    return HuggingFaceEmbeddings(model_name="all-MiniLM-L6-v2")


def index_jobs(jobs, embeddings):
    documents = []
    for i, job in enumerate(jobs):
        text = build_job_text(job)
        doc  = Document(page_content=text, metadata={"job_index": i, "url": job.get("url", "")})
        documents.append(doc)

    # clear old collection and reindex
    vectorstore = Chroma(
        collection_name=COLLECTION_NAME,
        embedding_function=embeddings,
        persist_directory=CHROMA_DIR,
    )
    vectorstore.delete_collection()

    vectorstore = Chroma.from_documents(
        documents=documents,
        embedding=embeddings,
        collection_name=COLLECTION_NAME,
        persist_directory=CHROMA_DIR,
    )
    print("[RAG] Indexed " + str(len(documents)) + " jobs in ChromaDB.")
    return vectorstore


def semantic_search(vectorstore, resume_context, k):
    results = vectorstore.similarity_search_with_score(resume_context, k=k)
    return results  # list of (Document, distance)


# ── LLM Scoring ───────────────────────────────────────────────────────────────

def score_with_llm(resume_context, job, client):
    job_text = build_job_text(job)

    system_prompt = (
        "You are an expert recruiter and ATS system. "
        "Given a candidate resume and a job description, evaluate the fit. "
        "Return ONLY valid JSON with exactly this schema, no markdown, no explanation:\n"
        "{\n"
        '  "match_score": 0-100,\n'
        '  "ats_score": 0-100,\n'
        '  "matching_skills": ["skill1", "skill2"],\n'
        '  "missing_skills": ["skill1", "skill2"],\n'
        '  "reasoning": "2-3 sentence explanation"\n'
        "}\n"
        "match_score = overall fit considering skills, experience, domain alignment.\n"
        "ats_score = keyword overlap between resume skills and job required skills."
    )

    user_prompt = (
        "RESUME:\n" + resume_context + "\n\n"
        "JOB:\n" + job_text
    )

    response = client.chat.completions.create(
        model=LLM_MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user",   "content": user_prompt},
        ],
        temperature=0.1,
    )

    raw = response.choices[0].message.content.strip()
    if raw.startswith("```"):
        raw = raw.split("```")[1]
        if raw.startswith("json"):
            raw = raw[4:]
    raw = raw.strip()

    return json.loads(raw)


# ── Main Entry Point (called by CLI) ───────────────────────────────────────

def run_matching():
    print("[RAG] Starting matching pipeline...")

    # Step 1 — load resume
    resume = get_active_resume()
    if not resume:
        print("[RAG] ERROR: No active resume found.")
        return []

    if not resume.get("parsed"):
        print("[RAG] ERROR: Active resume has not been parsed yet.")
        return []

    resume_context = build_resume_context(resume)
    print("[RAG] Resume context built for: " + resume["parsed"].get("name", "Unknown"))

    # Step 2 — load raw jobs
    jobs = load_json(RAW_JOBS_JSON)
    if not jobs:
        print("[RAG] ERROR: No raw jobs found. Run scraper first.")
        return []

    print("[RAG] Loaded " + str(len(jobs)) + " raw jobs.")
    return match_jobs(jobs, resume)


def match_jobs(raw_jobs: list, resume: dict) -> list:
    """
    Match raw_jobs against resume using semantic search + LLM scoring.
    Called by the FastAPI jobs router with jobs and resume as arguments.
    Returns list of matched/ranked jobs.
    """
    if not raw_jobs:
        print("[RAG] No raw jobs to match.")
        return []

    resume_context = build_resume_context(resume)
    print("[RAG] Loaded " + str(len(raw_jobs)) + " raw jobs.")

    # Step 1 — embed and index
    embeddings  = get_embeddings()
    vectorstore = index_jobs(raw_jobs, embeddings)

    # Step 2 — semantic search (search all jobs)
    results = semantic_search(vectorstore, resume_context, k=len(raw_jobs))

    # Step 3 — filter by similarity threshold
    # chroma returns L2 distance — lower is better; convert to similarity score
    candidates = []
    for doc, distance in results:
        similarity = 1 / (1 + distance)  # convert distance to 0-1 score
        if similarity >= MIN_MATCH_SCORE:
            job_index = doc.metadata.get("job_index")
            candidates.append((raw_jobs[job_index], similarity))

    print("[RAG] " + str(len(candidates)) + " jobs passed similarity threshold.")

    if not candidates:
        print("[RAG] No candidates above threshold. Lowering threshold and taking top 5.")
        # fallback: take top 5 by similarity regardless
        for doc, distance in results[:5]:
            similarity  = 1 / (1 + distance)
            job_index   = doc.metadata.get("job_index")
            candidates.append((raw_jobs[job_index], similarity))

    # Step 4 — LLM scoring
    client  = Groq(api_key=GROQ_API_KEY)
    matched = []

    for job, similarity in candidates:
        print("[RAG] Scoring: " + job["title"] + " at " + job["company"])
        try:
            scores    = score_with_llm(resume_context, job, client)
            validated = JobMatch(**scores)

            matched.append({
                **job,
                "match_score":     validated.match_score,
                "ats_score":       validated.ats_score,
                "matching_skills": validated.matching_skills,
                "missing_skills":  validated.missing_skills,
                "reasoning":       validated.reasoning,
                "similarity":      round(similarity, 4),
            })

        except (json.JSONDecodeError, ValidationError, Exception) as e:
            print("[RAG] Scoring error for " + job["title"] + ": " + str(e))
            continue

    # Step 5 — sort by match_score and take top N
    matched.sort(key=lambda x: x["match_score"], reverse=True)
    top_matches = matched[:TOP_MATCHES]

    print("[RAG] Done. Top " + str(len(top_matches)) + " matches saved.")

    for m in top_matches:
        print("  " + m["title"] + " | match=" + str(m["match_score"]) + " ats=" + str(m["ats_score"]))

    return top_matches