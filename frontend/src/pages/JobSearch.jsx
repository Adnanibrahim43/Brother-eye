import { useState, useEffect } from 'react'
import {
  Search, SlidersHorizontal, Play,
  ChevronDown, ChevronUp, ExternalLink,
  CheckCircle, XCircle, Briefcase, MapPin,
  Building2, Clock, AlertCircle,
  Filter, Zap, Download
} from 'lucide-react'
import useStore from '../store/useStore'
import { jobsApi, applyApi, BASE } from '../api'
import { useWebSocket } from '../hooks/useWebSocket'

const SITE_CONFIG = {
  naukri:      { label: 'Naukri',       color: 'bg-blue-500/10 text-blue-400',    autoApply: true  },
  linkedin:    { label: 'LinkedIn',     color: 'bg-indigo-500/10 text-indigo-400',autoApply: true  },
  indeed:      { label: 'Indeed',       color: 'bg-purple-500/10 text-purple-400',autoApply: false },
  bayt:        { label: 'Bayt',         color: 'bg-teal-500/10 text-teal-400',    autoApply: false },
  wellfound:   { label: 'Wellfound',    color: 'bg-orange-500/10 text-orange-400',autoApply: false },
  cutshort:    { label: 'Cutshort',     color: 'bg-rose-500/10 text-rose-400',    autoApply: true  },
  instahyre:   { label: 'Instahyre',    color: 'bg-cyan-500/10 text-cyan-400',    autoApply: true  },
  naukrigulf:  { label: 'Naukri Gulf',  color: 'bg-amber-500/10 text-amber-400',  autoApply: false },
  internshala: { label: 'Internshala',  color: 'bg-lime-500/10 text-lime-400',    autoApply: true  },
  hirect:      { label: 'Hirect',       color: 'bg-pink-500/10 text-pink-400',    autoApply: false },
}

function ScoreBar({ value, color }) {
  return (
    <div className="w-full h-1.5 rounded-full bg-[var(--surface-2)]">
      <div
        className={'h-1.5 rounded-full transition-all duration-500 ' + (color || 'bg-indigo-500')}
        style={{ width: Math.round(value * 100) + '%' }}
      />
    </div>
  )
}

function getScoreTextColor(score) {
  if (score >= 0.75) return 'text-green-500'
  if (score >= 0.60) return 'text-yellow-500'
  return 'text-red-500'
}
function getScoreBarColor(score) {
  if (score >= 0.75) return 'bg-green-500'
  if (score >= 0.60) return 'bg-yellow-500'
  return 'bg-red-500'
}

function SearchSettings({ settings, onChange, onSearch, isSearching }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="card mb-4">
      <div className="flex items-center justify-between p-3 sm:p-4 gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[var(--brand)]/10 flex items-center justify-center shrink-0">
            <Search size={14} className="text-[var(--brand)]" />
          </div>
          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-medium text-[var(--text-primary)] truncate">Job search</p>
            <p className="text-xs text-[var(--text-secondary)] truncate">
              {settings.queries.length} queries · {settings.location} ·{' '}
              {Object.values(settings.enabledSites).filter(Boolean).length} sites
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={() => setOpen(o => !o)} className="btn-ghost text-xs px-2 sm:px-3">
            <SlidersHorizontal size={14} />
            <span className="hidden sm:inline">Settings</span>
            {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
          <button
            onClick={onSearch}
            disabled={isSearching}
            className={'btn-primary text-xs ' + (isSearching ? 'opacity-60 cursor-not-allowed' : '')}
          >
            {isSearching ? (
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin block" />
                <span className="hidden sm:inline">Searching...</span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                <Play size={13} fill="currentColor" />
                <span className="hidden xs:inline">Start </span>Search
              </span>
            )}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-[var(--border)] p-4 animate-fade-in">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="flex flex-col gap-4">
              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-2">Search queries</label>
                <div className="flex flex-col gap-2">
                  {settings.queries.map((q, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        className="input flex-1 text-xs"
                        value={q}
                        onChange={e => {
                          const updated = [...settings.queries]
                          updated[i] = e.target.value
                          onChange({ queries: updated })
                        }}
                      />
                      <button
                        onClick={() => onChange({ queries: settings.queries.filter((_, j) => j !== i) })}
                        className="text-[var(--text-tertiary)] hover:text-red-500 transition-colors"
                      >
                        <XCircle size={14} />
                      </button>
                    </div>
                  ))}
                  <button
                    onClick={() => onChange({ queries: [...settings.queries, ''] })}
                    className="btn-ghost text-xs self-start"
                  >+ Add query</button>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-2">Location</label>
                <input
                  className="input text-xs"
                  value={settings.location}
                  onChange={e => onChange({ location: e.target.value })}
                  placeholder="e.g. Hyderabad"
                />
              </div>
            </div>
            <div className="flex flex-col gap-4">
              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-2">Job sites</label>
                <div className="flex flex-col gap-2">
                  {Object.entries(settings.enabledSites).map(([site, enabled]) => (
                    <div key={site} className="flex items-center justify-between">
                      <span className={'badge ' + (SITE_CONFIG[site]?.color || '')}>
                        {SITE_CONFIG[site]?.label || site}
                      </span>
                      <button
                        onClick={() => onChange({ enabledSites: { ...settings.enabledSites, [site]: !enabled } })}
                        className={'w-8 h-4 rounded-full transition-colors relative ' + (enabled ? 'bg-[var(--brand)]' : 'bg-[var(--border)]')}
                      >
                        <div className={'absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ' + (enabled ? 'translate-x-4' : 'translate-x-0.5')} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-2">
                  Min match score: <span className="text-[var(--brand)]">{Math.round(settings.minScore * 100)}%</span>
                </label>
                <input
                  type="range" min="40" max="90" step="5"
                  value={settings.minScore * 100}
                  onChange={e => onChange({ minScore: e.target.value / 100 })}
                  className="w-full accent-indigo-500"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function ScrapingProgress({ progress }) {
  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : progress.percent || 0
  return (
    <div className="card p-4 mb-4 animate-fade-in">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-[var(--brand)] animate-pulse" />
          <span className="text-sm font-medium text-[var(--text-primary)]">Searching jobs...</span>
        </div>
        <span className="text-xs text-[var(--text-secondary)]">{pct}%</span>
      </div>
      <div className="w-full h-1.5 rounded-full bg-[var(--surface-2)] mb-2">
        <div
          className="h-1.5 rounded-full bg-[var(--brand)] transition-all duration-300"
          style={{ width: pct + '%' }}
        />
      </div>
      <p className="text-xs text-[var(--text-tertiary)]">{progress.message || progress.status}</p>
    </div>
  )
}

function JobCard({ job, onApprove, onSkip, applyingId }) {
  const [expanded, setExpanded] = useState(false)
  const isApplying = applyingId === job.id
  const siteCfg = SITE_CONFIG[job.site] || SITE_CONFIG.naukri

  if (job.status === 'skipped') return null

  return (
    <div className={
      'card p-5 flex flex-col gap-4 transition-all duration-150 ' +
      (job.status === 'approved'
        ? 'border-green-500/30 bg-green-500/5'
        : 'hover:border-[var(--border-hover)]')
    }>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center shrink-0 font-semibold text-sm text-[var(--text-secondary)]">
            {(job.company || '?')[0]}
          </div>
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">{job.title}</p>
            <div className="flex items-center gap-2 mt-0.5 flex-wrap">
              <span className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                <Building2 size={11} /> {job.company}
              </span>
              <span className="text-[var(--text-tertiary)] text-xs">·</span>
              <span className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                <MapPin size={11} /> {job.location}
              </span>
              {job.postedAt && <>
                <span className="text-[var(--text-tertiary)] text-xs">·</span>
                <span className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                  <Clock size={11} /> {job.postedAt}
                </span>
              </>}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <span className={'badge ' + siteCfg.color}>{siteCfg.label}</span>
          {job.salary && <span className="text-xs font-medium text-[var(--text-secondary)]">{job.salary}</span>}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-[var(--text-tertiary)]">Match score</span>
            <span className={'text-xs font-semibold ' + getScoreTextColor(job.matchScore)}>
              {Math.round(job.matchScore * 100)}%
            </span>
          </div>
          <ScoreBar value={job.matchScore} color={getScoreBarColor(job.matchScore)} />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-[var(--text-tertiary)]">ATS score</span>
            <span className="text-xs font-semibold text-[var(--text-primary)]">{job.atsScore}/100</span>
          </div>
          <ScoreBar value={job.atsScore / 100} color="bg-indigo-500" />
        </div>
      </div>

      {(job.matchingSkills.length > 0 || job.missingSkills.length > 0) && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {job.matchingSkills.map(s => <span key={s} className="badge badge-success">{s}</span>)}
            {job.missingSkills.map(s => <span key={s} className="badge badge-danger">{s}</span>)}
          </div>
          <p className="text-xs text-[var(--text-tertiary)]">
            <span className="text-green-500">●</span> matching{' '}
            <span className="text-red-500">●</span> missing
          </p>
        </div>
      )}

      {job.reasoning && (
        <div>
          <button
            onClick={() => setExpanded(e => !e)}
            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] flex items-center gap-1 transition-colors"
          >
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            {expanded ? 'Hide' : 'Show'} AI reasoning
          </button>
          {expanded && (
            <p className="text-xs text-[var(--text-secondary)] mt-2 p-3 rounded-lg bg-[var(--surface-2)] leading-relaxed animate-fade-in">
              {job.reasoning}
            </p>
          )}
        </div>
      )}

      <div className="flex items-center gap-2 pt-1 border-t border-[var(--border)]">
        {job.status === 'approved' ? (
          <div className="flex-1 flex flex-col gap-1.5">
            <div className="flex items-center justify-center gap-2 py-1">
              <CheckCircle size={13} className="text-green-500" fill="currentColor" />
              <span className="text-xs text-green-500 font-medium">
                {job._tailoringMessage
                  ? 'Tailoring resume…'
                  : job.pdfName ? 'Resume tailored ✓' : 'Queued for apply…'}
              </span>
              {job.tailoredAts != null && !job._tailoringMessage && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400">
                  ATS {job.tailoredAts}%
                </span>
              )}
              {job._tailoringMessage && (
                <span className="w-3 h-3 border-2 border-green-500 border-t-transparent rounded-full animate-spin block" />
              )}
            </div>
            {job._tailoringMessage && (
              <p className="text-xs text-center text-[var(--text-tertiary)] animate-pulse">
                {job._tailoringMessage}
              </p>
            )}
            {job.pdfName && !job._tailoringMessage && (
              <a
                href={BASE + '/apply/tailored/' + job.pdfName}
                target="_blank" rel="noopener noreferrer"
                className="btn-ghost text-xs justify-center"
              >
                <Download size={13} />
                Download tailored resume
              </a>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 w-full">
            <button
              onClick={() => onApprove(job.id)}
              disabled={isApplying}
              className={'btn-primary flex-1 justify-center text-xs ' + (isApplying ? 'opacity-60 cursor-not-allowed' : '')}
            >
              {isApplying ? (
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin block" />
                  Queuing...
                </span>
              ) : (
                <span className="flex items-center gap-1.5">
                  <CheckCircle size={13} />
                  Approve &amp; apply
                </span>
              )}
            </button>
            <button onClick={() => onSkip(job.id)} className="btn-secondary text-xs px-3">
              <XCircle size={13} />
              Skip
            </button>
            <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost text-xs px-3">
              <ExternalLink size={13} />
            </a>
          </div>
        )}
      </div>
    </div>
  )
}

function EmptyJobs({ hasResume, onSearch }) {
  if (!hasResume) {
    return (
      <div className="text-center py-16">
        <div className="w-14 h-14 rounded-2xl bg-[var(--surface-2)] flex items-center justify-center mx-auto mb-4">
          <AlertCircle size={24} className="text-[var(--text-tertiary)]" />
        </div>
        <p className="text-sm font-medium text-[var(--text-primary)] mb-1">No resume selected</p>
        <p className="text-xs text-[var(--text-tertiary)]">Go to Resumes and set an active resume first</p>
      </div>
    )
  }
  return (
    <div className="text-center py-16">
      <div className="w-14 h-14 rounded-2xl bg-[var(--surface-2)] flex items-center justify-center mx-auto mb-4">
        <Briefcase size={24} className="text-[var(--text-tertiary)]" />
      </div>
      <p className="text-sm font-medium text-[var(--text-primary)] mb-1">No jobs found yet</p>
      <p className="text-xs text-[var(--text-tertiary)] mb-4">Click Start search to scrape and match jobs</p>
      <button onClick={onSearch} className="btn-primary mx-auto">
        <Play size={13} fill="currentColor" />
        Start search
      </button>
    </div>
  )
}

export default function JobSearch() {
  const { activeResume, searchSettings, updateSearchSettings, scrapingActive, setScrapingActive, scrapingProgress, setScrapingProgress } = useStore()
  const { on } = useWebSocket()

  const [jobs, setJobs] = useState([])
  const [filterSite, setFilterSite] = useState('all')
  const [filterScore, setFilterScore] = useState('all')
  const [applyingId, setApplyingId] = useState(null)
  const [autoApplying, setAutoApplying] = useState(false)
  const [applyError, setApplyError] = useState('')

  // Load matched jobs on mount
  useEffect(() => {
    jobsApi.getMatched()
      .then(setJobs)
      .catch(() => {})
  }, [])

  // WebSocket: search_progress → update progress bar
  useEffect(() => on('search_progress', (data) => {
    setScrapingProgress({
      message: data.message,
      percent: data.percent,
      done: 0,
      total: 0,
      status: data.message,
    })
  }), [on, setScrapingProgress])

  // WebSocket: search_complete → reload jobs, clear progress
  useEffect(() => on('search_complete', (data) => {
    jobsApi.getMatched()
      .then(setJobs)
      .catch(() => {})
      .finally(() => {
        setScrapingActive(false)
        setScrapingProgress({ message: '', percent: 0, done: 0, total: 0, status: '' })
      })
  }), [on, setScrapingActive, setScrapingProgress])

  // WebSocket: search_error → clear progress
  useEffect(() => on('search_error', () => {
    setScrapingActive(false)
    setScrapingProgress({ message: '', percent: 0, done: 0, total: 0, status: '' })
  }), [on, setScrapingActive, setScrapingProgress])

  // WebSocket: tailor_progress → update job card to show tailoring spinner
  useEffect(() => on('tailor_progress', (data) => {
    if (!data.job_id) return
    setJobs(prev => prev.map(j =>
      j.id === data.job_id
        ? { ...j, _tailoringMessage: data.message }
        : j
    ))
  }), [on])

  // WebSocket: tailor_complete → update card with real ATS score + PDF link
  useEffect(() => on('tailor_complete', (data) => {
    if (!data.job_id) return
    setJobs(prev => prev.map(j =>
      j.id === data.job_id
        ? {
            ...j,
            atsScore:        data.ats_score ?? j.atsScore,
            tailoredAts:     data.ats_score,
            pdfName:         data.pdf_name,
            status:          'approved',
            _tailoringMessage: null,
          }
        : j
    ))
    setApplyingId(null)
  }), [on])

  // WebSocket: tailor_error → clear spinner, keep approved
  useEffect(() => on('tailor_error', (data) => {
    if (!data.job_id) return
    setJobs(prev => prev.map(j =>
      j.id === data.job_id ? { ...j, _tailoringMessage: null } : j
    ))
    setApplyingId(null)
  }), [on])

  // WebSocket: apply_progress → show live apply status
  useEffect(() => on('apply_progress', (data) => {
    setAutoApplying(true)
  }), [on])

  // WebSocket: apply_complete → refresh jobs, reset state
  useEffect(() => on('apply_complete', () => {
    jobsApi.getMatched().then(setJobs).catch(() => {})
    setApplyingId(null)
    setAutoApplying(false)
  }), [on])

  // WebSocket: apply_error → reset state
  useEffect(() => on('apply_error', () => {
    setAutoApplying(false)
  }), [on])

  const handleSearch = async () => {
    if (!activeResume) return
    setScrapingActive(true)
    setScrapingProgress({ message: 'Starting search…', percent: 0, done: 0, total: 0, status: 'Starting search…' })
    try {
      await jobsApi.search({
        job_titles: searchSettings.queries,
        locations:  searchSettings.location ? [searchSettings.location] : [],
        scrapers:   searchSettings.enabledSites,
      })
    } catch {
      setScrapingActive(false)
      setScrapingProgress({ message: '', percent: 0, done: 0, total: 0, status: '' })
    }
  }

  const handleAutoApply = async () => {
    setApplyError('')
    setAutoApplying(true)
    try {
      await applyApi.start()
      // Success — WebSocket events will update state
    } catch (err) {
      setAutoApplying(false)
      setApplyError(err.message || 'Failed to start auto-apply')
      setTimeout(() => setApplyError(''), 5000)
    }
  }

  const handleApprove = async (id) => {
    setApplyingId(id)
    setJobs(prev => prev.map(j => j.id === id ? { ...j, status: 'approved' } : j))
    try {
      await applyApi.approve(id)
    } catch {
      // Revert on failure
      setJobs(prev => prev.map(j => j.id === id ? { ...j, status: null } : j))
      setApplyingId(null)
    }
  }

  const handleSkip = (id) => {
    setJobs(prev => prev.map(j => j.id === id ? { ...j, status: 'skipped' } : j))
  }

  const filtered = jobs.filter(j => {
    if (j.status === 'skipped') return false
    if (filterSite !== 'all' && j.site !== filterSite) return false
    if (filterScore === 'high'   && j.matchScore < 0.75) return false
    if (filterScore === 'medium' && (j.matchScore < 0.60 || j.matchScore >= 0.75)) return false
    if (filterScore === 'low'    && j.matchScore >= 0.60) return false
    return true
  })

  const approvedCount = jobs.filter(j => j.status === 'approved').length

  const scoreFilterLabels = { all: 'All scores', high: '75%+ match', medium: '60–75%', low: 'Under 60%' }

  return (
    <div className="page-container max-w-5xl mx-auto">
      <div className="page-header flex items-start justify-between">
        <div>
          <h1 className="page-title">Job Search</h1>
          <p className="page-subtitle">
            {jobs.length > 0
              ? `${filtered.length} jobs matched · ${approvedCount} approved`
              : 'Configure and start your job search'
            }
          </p>
        </div>
        {applyError && (
          <div className="fixed top-5 right-5 z-50 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 flex items-center gap-2 text-sm font-medium shadow-xl animate-fade-in">
            <AlertCircle size={15} />
            {applyError}
          </div>
        )}
        {approvedCount > 0 && (
          <button
            onClick={handleAutoApply}
            disabled={autoApplying}
            className={'btn-primary ' + (autoApplying ? 'opacity-60 cursor-not-allowed' : '')}
          >
            {autoApplying ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin block" />
                Applying…
              </>
            ) : (
              <>
                <Zap size={14} />
                Apply to {approvedCount} approved
              </>
            )}
          </button>
        )}
      </div>

      <SearchSettings
        settings={searchSettings}
        onChange={updateSearchSettings}
        onSearch={handleSearch}
        isSearching={scrapingActive}
      />

      {scrapingActive && <ScrapingProgress progress={scrapingProgress} />}

      {jobs.length > 0 && !scrapingActive && (
        <div className="mb-4 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 text-xs text-[var(--text-tertiary)] shrink-0">
              <Filter size={12} />
              <span className="hidden sm:inline">Sites:</span>
            </div>
            <div className="overflow-x-auto flex-1 pb-1">
              <div className="flex items-center gap-1.5 w-max">
                {['all', ...Object.keys(SITE_CONFIG)].map(site => (
                  <button
                    key={site}
                    onClick={() => setFilterSite(site)}
                    className={
                      'px-2.5 py-1 rounded-lg text-xs font-medium transition-all whitespace-nowrap ' +
                      (filterSite === site ? 'bg-[var(--brand)] text-white' : 'bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]')
                    }
                  >
                    {site === 'all' ? 'All' : (SITE_CONFIG[site]?.label || site)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="overflow-x-auto flex-1 pb-1">
              <div className="flex items-center gap-1.5 w-max">
                {['all', 'high', 'medium', 'low'].map(score => (
                  <button
                    key={score}
                    onClick={() => setFilterScore(score)}
                    className={
                      'px-2.5 py-1 rounded-lg text-xs font-medium transition-all whitespace-nowrap ' +
                      (filterScore === score
                        ? 'bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-primary)]'
                        : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]')
                    }
                  >
                    {scoreFilterLabels[score]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {filtered.length === 0 && !scrapingActive ? (
        <EmptyJobs hasResume={!!activeResume} onSearch={handleSearch} />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filtered.map(job => (
            <JobCard key={job.id} job={job} onApprove={handleApprove} onSkip={handleSkip} applyingId={applyingId} />
          ))}
        </div>
      )}
    </div>
  )
}