/**
 * api.js — Centralized API client for the AI Job Agent backend
 * All calls go to http://localhost:8000/api
 */

export const BASE = 'http://localhost:8000/api'

// ── Helpers ──────────────────────────────────────────────────────────────────

async function request(method, path, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  }
  if (body !== undefined) opts.body = JSON.stringify(body)

  const res = await fetch(`${BASE}${path}`, opts)

  if (!res.ok) {
    let msg = `HTTP ${res.status}`
    try { msg = (await res.json()).detail || msg } catch {}
    throw new Error(msg)
  }

  // 204 No Content
  if (res.status === 204) return null
  return res.json()
}

const get  = (path)        => request('GET',    path)
const post = (path, body)  => request('POST',   path, body)
const patch = (path, body) => request('PATCH',  path, body)
const del  = (path)        => request('DELETE', path)


// ── Settings API ─────────────────────────────────────────────────────────────

export const settingsApi = {
  /** Load current settings from backend */
  get() {
    return get('/settings')
  },

  /** Save (PATCH) settings — maps frontend shape → backend shape */
  save(settings) {
    return patch('/settings', {
      job_titles:               settings.queries,
      locations:                settings.location ? [settings.location] : undefined,
      experience_max:           settings.maxPerDay,   // reuse field as cap
      max_applications_per_run: settings.maxPerDay,
      scrapers:                 settings.enabledSites,
    })
  },

  /** Reset settings to defaults */
  reset() {
    return post('/settings/reset')
  },
}


// ── Resumes API ───────────────────────────────────────────────────────────────

/**
 * Normalize a raw backend resume object to the shape the frontend expects.
 * Backend uses snake_case and nested `parsed`; frontend uses camelCase flat fields.
 */
function normalizeResume(r) {
  const parsed = r.parsed || {}
  // Backend has inconsistent active field — prefer is_active, fall back to active
  const isActive = r.is_active ?? r.active ?? false
  return {
    id:          r.id,
    name:        r.filename || r.name || 'Untitled',
    active:      isActive,
    parseStatus: r.parse_status ?? (r.parsed ? 'done' : 'pending'),
    uploadedAt:  r.uploaded_at
      ? new Date(r.uploaded_at).toLocaleDateString()
      : '',
    size:        r.size || '',
    skillsCount: (parsed.skills || []).length,
    experience:  parsed.total_years_experience ?? 0,
    domains:     parsed.domains || [],
    filepath:    r.filepath,
    parsed,
  }
}

export const resumesApi = {
  /** List all uploaded resumes — returns normalized objects */
  list() {
    return get('/resumes').then(list => list.map(normalizeResume))
  },

  /** Upload a PDF resume file — returns normalized object */
  async upload(file) {
    const form = new FormData()
    form.append('file', file)
    const res = await fetch(`${BASE}/resumes/upload`, { method: 'POST', body: form })
    if (!res.ok) {
      let msg = `HTTP ${res.status}`
      try { msg = (await res.json()).detail || msg } catch {}
      throw new Error(msg)
    }
    return res.json().then(normalizeResume)
  },

  /** Set a resume as active */
  activate(id) {
    return post(`/resumes/${id}/activate`)
  },

  /** Delete a resume */
  remove(id) {
    return del(`/resumes/${id}`)
  },
}


// ── Jobs API ──────────────────────────────────────────────────────────────────

/** Normalize a raw backend job to the shape JobCard expects */
function normalizeJob(j) {
  // matchScore: frontend shows Math.round(x * 100) + '%' → needs 0-1 decimal
  // atsScore:   frontend shows `{x}/100`                 → needs 0-100 integer
  const toDecimal  = (v) => (v == null ? 0 : v > 1 ? v / 100 : v)
  const toHundreds = (v) => (v == null ? 0 : v <= 1 ? Math.round(v * 100) : Math.round(v))

  return {
    ...j,
    // Map job_id → id so approve/skip actions work
    id:             j.id         || j.job_id || '',
    matchScore:     toDecimal(j.match_score     ?? j.matchScore),
    atsScore:       toHundreds(j.ats_score      ?? j.atsScore),
    matchingSkills: j.matching_skills ?? j.matchingSkills ?? [],
    missingSkills:  j.missing_skills  ?? j.missingSkills  ?? [],
    applyUrl:       j.apply_url       ?? j.applyUrl       ?? j.url ?? '',
    site:           j.site            ?? j.source         ?? 'naukri',
  }
}


export const jobsApi = {
  /** Get matched/ranked jobs */
  getMatched() {
    return get('/jobs').then(list => list.map(normalizeJob))
  },

  /** Get raw scraped jobs */
  getRaw() {
    return get('/jobs/raw')
  },

  /** Trigger scrape + RAG pipeline */
  search(params = {}) {
    return post('/jobs/search', params)
  },

  /** Check if a search is running */
  status() {
    return get('/jobs/status')
  },

  /** Delete a job from matched list */
  remove(id) {
    return del(`/jobs/${id}`)
  },
}


// ── Apply API ─────────────────────────────────────────────────────────────────

export const applyApi = {
  /** Get jobs queued for auto-apply */
  queue() {
    return get('/apply/queue')
  },

  /** Add a job to the apply queue */
  approve(jobId) {
    return post(`/apply/approve/${jobId}`)
  },

  /** Remove a job from the apply queue */
  removeFromQueue(jobId) {
    return del(`/apply/queue/${jobId}`)
  },

  /** Start the auto-apply run */
  start() {
    return post('/apply/start')
  },

  /** Check if auto-apply is running */
  status() {
    return get('/apply/status')
  },

  /** Log a manual application */
  manual(jobId, notes = '') {
    return post(`/apply/manual/${jobId}`, { notes })
  },
}


// ── Tracker API ───────────────────────────────────────────────────────────────

export const trackerApi = {
  /** List all tracked applications */
  list(filters = {}) {
    const params = new URLSearchParams()
    if (filters.status)   params.set('status',   filters.status)
    if (filters.platform) params.set('platform', filters.platform)
    const qs = params.toString()
    return get(`/tracker${qs ? '?' + qs : ''}`)
  },

  /** Log a new manual application */
  create(data) {
    return post('/tracker', data)
  },

  /** Update application status */
  updateStatus(id, status, extra = {}) {
    return patch(`/tracker/${id}`, { status, ...extra })
  },

  /** Remove an application from tracker */
  remove(id) {
    return del(`/tracker/${id}`)
  },

  /** Get summary stats by status */
  stats() {
    return get('/tracker/stats')
  },
}
