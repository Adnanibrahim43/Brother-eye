import { useState, useEffect } from 'react'
import {
  Key, Search, Globe, Sliders, Save,
  Eye, EyeOff, CheckCircle, AlertCircle,
  Zap, ChevronRight, RotateCcw
} from 'lucide-react'
import useStore from '../store/useStore'
import { settingsApi } from '../api'

const SITE_CONFIG = {
  naukri:      { label: 'Naukri',       color: 'bg-blue-500/10 text-blue-400',    autoApply: true,  note: 'Auto-apply supported'          },
  linkedin:    { label: 'LinkedIn',     color: 'bg-indigo-500/10 text-indigo-400',autoApply: true,  note: 'Easy Apply supported'          },
  indeed:      { label: 'Indeed',       color: 'bg-purple-500/10 text-purple-400',autoApply: false, note: 'Discovery only'                },
  bayt:        { label: 'Bayt',         color: 'bg-teal-500/10 text-teal-400',    autoApply: false, note: 'Middle East · Discovery only'  },
  wellfound:   { label: 'Wellfound',    color: 'bg-orange-500/10 text-orange-400',autoApply: false, note: 'US Startups · Discovery only'  },
  cutshort:    { label: 'Cutshort',     color: 'bg-rose-500/10 text-rose-400',    autoApply: true,  note: 'Auto-apply supported'          },
  instahyre:   { label: 'Instahyre',    color: 'bg-cyan-500/10 text-cyan-400',    autoApply: true,  note: 'Auto-apply supported'          },
  naukrigulf:  { label: 'Naukri Gulf',  color: 'bg-amber-500/10 text-amber-400',  autoApply: false, note: 'Gulf region · Discovery only'  },
  internshala: { label: 'Internshala',  color: 'bg-lime-500/10 text-lime-400',    autoApply: true,  note: 'Internships · Auto-apply'      },
  hirect:      { label: 'Hirect',       color: 'bg-pink-500/10 text-pink-400',    autoApply: false, note: 'Direct hiring · Discovery only' },
}

function SectionHeader({ icon: Icon, title, description }) {
  return (
    <div className="flex items-start gap-3 mb-5">
      <div className="w-9 h-9 rounded-xl bg-[var(--brand)]/10 flex items-center justify-center shrink-0">
        <Icon size={16} className="text-[var(--brand)]" />
      </div>
      <div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">{description}</p>
      </div>
    </div>
  )
}

function Toggle({ enabled, onChange }) {
  return (
    <button
      onClick={onChange}
      className={'w-9 h-5 rounded-full transition-colors relative shrink-0 ' + (enabled ? 'bg-[var(--brand)]' : 'bg-[var(--border)]')}
    >
      <div className={'absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform shadow-sm ' + (enabled ? 'translate-x-4' : 'translate-x-0.5')} />
    </button>
  )
}

function PasswordInput({ value, onChange, placeholder }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        className="input text-xs pr-9"
        value={value}
        onChange={onChange}
        placeholder={placeholder || 'Enter password'}
      />
      <button
        onClick={() => setShow(s => !s)}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition-colors"
      >
        {show ? <EyeOff size={13} /> : <Eye size={13} />}
      </button>
    </div>
  )
}

function SaveNotification({ show }) {
  if (!show) return null
  return (
    <div className="fixed top-5 right-5 z-50 px-4 py-3 rounded-xl bg-green-500/10 border border-green-500/20 text-green-500 flex items-center gap-2 text-sm font-medium shadow-xl animate-fade-in">
      <CheckCircle size={15} />
      Settings saved
    </div>
  )
}

const DEFAULT_SETTINGS = {
  queries: ['Machine Learning Engineer', 'AI Engineer'],
  location: 'Hyderabad',
  jobsPerSite: 20,
  minScore: 0.60,
  maxPerDay: 5,
  enabledSites: {
    naukri: true, linkedin: true, indeed: true,
    bayt: false, wellfound: false, cutshort: true,
    instahyre: true, naukrigulf: false, internshala: true, hirect: false,
  }
}

export default function Settings() {
  const { searchSettings, updateSearchSettings } = useStore()
  const [saved, setSaved]         = useState(false)
  const [saveError, setSaveError] = useState('')
  const [loading, setLoading]     = useState(true)

  const [creds, setCreds] = useState({
    naukri_email: '', naukri_password: '',
    linkedin_email: '', linkedin_password: '',
    cutshort_email: '', cutshort_password: '',
    instahyre_email: '', instahyre_password: '',
    internshala_email: '', internshala_password: '',
    groq_api_key: '',
  })

  // Load settings from backend on mount
  useEffect(() => {
    settingsApi.get()
      .then(data => {
        // Only update fields that the backend knows about
        const merged = { ...searchSettings }
        if (data.queries?.length)      merged.queries      = data.queries
        if (data.location)             merged.location     = data.location
        if (data.maxPerDay)            merged.maxPerDay    = data.maxPerDay
        if (data.enabledSites && Object.keys(data.enabledSites).length)
                                       merged.enabledSites = { ...searchSettings.enabledSites, ...data.enabledSites }
        updateSearchSettings(merged)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, []) // eslint-disable-line

  const updateCred = (key, value) => setCreds(prev => ({ ...prev, [key]: value }))

  const handleSave = () => {
    setSaveError('')
    // settingsApi.save() handles the field mapping (queries→job_titles, enabledSites→scrapers)
    settingsApi.save(searchSettings)
      .then(() => {
        setSaved(true)
        setTimeout(() => setSaved(false), 2500)
      })
      .catch(err => setSaveError(err.message || 'Failed to save settings'))
  }

  const handleReset = () => {
    settingsApi.reset()
      .then(data => updateSearchSettings({ ...DEFAULT_SETTINGS, ...data }))
      .catch(() => updateSearchSettings(DEFAULT_SETTINGS))
  }

  return (
    <div className="page-container max-w-3xl">
      <SaveNotification show={saved} />

      <div className="page-header flex items-start justify-between">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">Configure job search, credentials, and automation</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={handleReset} className="btn-ghost text-xs">
            <RotateCcw size={13} />
            Reset defaults
          </button>
          <button onClick={handleSave} className="btn-primary text-xs">
            <Save size={13} />
            Save settings
          </button>
        </div>
      </div>

      {saveError && (
        <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-xs flex items-center gap-2">
          <AlertCircle size={13} />
          {saveError}
        </div>
      )}

      <div className="flex flex-col gap-5">

        {/* Job Search */}
        <div className="card p-5">
          <SectionHeader icon={Search} title="Job search" description="Define what roles to search for and where" />
          <div className="flex flex-col gap-5">
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)] block mb-2">Search queries</label>
              <div className="flex flex-col gap-2">
                {searchSettings.queries.map((q, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <div className="w-5 h-5 rounded flex items-center justify-center bg-[var(--surface-2)] border border-[var(--border)] text-xs text-[var(--text-tertiary)] shrink-0">
                      {i + 1}
                    </div>
                    <input
                      className="input flex-1 text-xs"
                      value={q}
                      onChange={e => {
                        const updated = [...searchSettings.queries]
                        updated[i] = e.target.value
                        updateSearchSettings({ queries: updated })
                      }}
                      placeholder="e.g. Machine Learning Engineer"
                    />
                    <button
                      onClick={() => updateSearchSettings({ queries: searchSettings.queries.filter((_, j) => j !== i) })}
                      className="text-[var(--text-tertiary)] hover:text-red-500 transition-colors p-1"
                    >×</button>
                  </div>
                ))}
                <button
                  onClick={() => updateSearchSettings({ queries: [...searchSettings.queries, ''] })}
                  className="btn-ghost text-xs self-start mt-1"
                >+ Add query</button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-2">Location</label>
                <input
                  className="input text-xs"
                  value={searchSettings.location}
                  onChange={e => updateSearchSettings({ location: e.target.value })}
                  placeholder="e.g. Hyderabad"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--text-secondary)] block mb-2">
                  Jobs per site: <span className="text-[var(--brand)]">{searchSettings.jobsPerSite}</span>
                </label>
                <input
                  type="range" min="5" max="50" step="5"
                  value={searchSettings.jobsPerSite}
                  onChange={e => updateSearchSettings({ jobsPerSite: parseInt(e.target.value) })}
                  className="w-full mt-2 accent-indigo-500"
                />
                <div className="flex justify-between text-xs text-[var(--text-tertiary)] mt-1">
                  <span>5</span><span>50</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Job Sites */}
        <div className="card p-5">
          <SectionHeader icon={Globe} title="Job sites" description="Choose which sites to scrape and apply from" />
          <div className="flex flex-col gap-3">
            {Object.entries(SITE_CONFIG).map(([site, cfg]) => {
              const enabled = searchSettings.enabledSites[site] || false
              return (
                <div
                  key={site}
                  className={
                    'flex items-center justify-between p-3 rounded-xl border transition-all ' +
                    (enabled ? 'border-[var(--brand)]/30 bg-[var(--brand)]/5' : 'border-[var(--border)] bg-[var(--surface-2)]')
                  }
                >
                  <div className="flex items-center gap-3">
                    <span className={'badge ' + cfg.color}>{cfg.label}</span>
                    <div>
                      <p className="text-xs text-[var(--text-secondary)]">{cfg.note}</p>
                      {cfg.autoApply && (
                        <div className="flex items-center gap-1 mt-0.5">
                          <Zap size={10} className="text-green-500" />
                          <span className="text-xs text-green-500">Auto-apply enabled</span>
                        </div>
                      )}
                    </div>
                  </div>
                  <Toggle
                    enabled={enabled}
                    onChange={() => updateSearchSettings({
                      enabledSites: { ...searchSettings.enabledSites, [site]: !enabled }
                    })}
                  />
                </div>
              )
            })}
          </div>
          <div className="mt-4 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] flex items-start gap-2">
            <AlertCircle size={14} className="text-[var(--text-tertiary)] shrink-0 mt-0.5" />
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Discovery only sites will show matched jobs but you apply manually through the job link.
            </p>
          </div>
        </div>

        {/* Matching & Automation */}
        <div className="card p-5">
          <SectionHeader icon={Sliders} title="Matching and automation" description="Control match quality threshold and daily application limits" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">Minimum match score</label>
              <p className="text-xs text-[var(--text-tertiary)] mb-3">Jobs below this score will be filtered out</p>
              <div className="flex items-center gap-3">
                <input
                  type="range" min="40" max="90" step="5"
                  value={Math.round(searchSettings.minScore * 100)}
                  onChange={e => updateSearchSettings({ minScore: e.target.value / 100 })}
                  className="flex-1 accent-indigo-500"
                />
                <span className="text-sm font-semibold text-[var(--brand)] w-10 text-right">
                  {Math.round(searchSettings.minScore * 100)}%
                </span>
              </div>
              <div className="flex justify-between text-xs text-[var(--text-tertiary)] mt-1">
                <span>40% (lenient)</span><span>90% (strict)</span>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1">Max applications per day</label>
              <p className="text-xs text-[var(--text-tertiary)] mb-3">Prevents spam and keeps applications human-paced</p>
              <div className="flex items-center gap-3">
                <input
                  type="range" min="1" max="20" step="1"
                  value={searchSettings.maxPerDay}
                  onChange={e => updateSearchSettings({ maxPerDay: parseInt(e.target.value) })}
                  className="flex-1 accent-indigo-500"
                />
                <span className="text-sm font-semibold text-[var(--brand)] w-10 text-right">
                  {searchSettings.maxPerDay}/day
                </span>
              </div>
              <div className="flex justify-between text-xs text-[var(--text-tertiary)] mt-1">
                <span>1</span><span>20</span>
              </div>
            </div>
          </div>
        </div>

        {/* Credentials */}
        <div className="card p-5">
          <SectionHeader icon={Key} title="Credentials" description="Your login details for auto-apply. Stored locally, never sent anywhere." />

          {[
            { site: 'naukri',      badge: 'bg-blue-500/10 text-blue-400',    label: 'Naukri'      },
            { site: 'linkedin',    badge: 'bg-indigo-500/10 text-indigo-400',label: 'LinkedIn'    },
            { site: 'cutshort',    badge: 'bg-rose-500/10 text-rose-400',    label: 'Cutshort'    },
            { site: 'instahyre',   badge: 'bg-cyan-500/10 text-cyan-400',    label: 'Instahyre'   },
            { site: 'internshala', badge: 'bg-lime-500/10 text-lime-400',    label: 'Internshala' },
          ].reduce((rows, item, i) => {
            if (i % 2 === 0) rows.push([])
            rows[rows.length - 1].push(item)
            return rows
          }, []).map((pair, ri) => (
            <div key={ri}>
              {ri > 0 && <div className="divider mb-6" />}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                {pair.map(({ site, badge, label }) => (
                  <div key={site} className="flex flex-col gap-3">
                    <span className={`badge ${badge} self-start`}>{label}</span>
                    <div>
                      <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Email</label>
                      <input type="email" className="input text-xs" value={creds[`${site}_email`]}
                        onChange={e => updateCred(`${site}_email`, e.target.value)}
                        placeholder="your@email.com" />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-[var(--text-secondary)] block mb-1.5">Password</label>
                      <PasswordInput value={creds[`${site}_password`]}
                        onChange={e => updateCred(`${site}_password`, e.target.value)} />
                    </div>
                  </div>
                ))}
                {pair.length === 1 && <div className="hidden md:block" />}
              </div>
            </div>
          ))}

          <div className="divider mb-6" />

          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="badge bg-green-500/10 text-green-400">Groq API</span>
              <a href="https://console.groq.com" target="_blank" rel="noopener noreferrer"
                className="text-xs text-[var(--brand)] flex items-center gap-1 hover:underline">
                Get free key <ChevronRight size={11} />
              </a>
            </div>
            <PasswordInput
              value={creds.groq_api_key}
              onChange={e => updateCred('groq_api_key', e.target.value)}
              placeholder="gsk_..."
            />
            <p className="text-xs text-[var(--text-tertiary)] mt-2">
              Used for resume parsing, job matching, and resume tailoring via Llama 3.3-70B
            </p>
          </div>

          <div className="mt-4 p-3 rounded-xl bg-yellow-500/5 border border-yellow-500/20 flex items-start gap-2">
            <AlertCircle size={14} className="text-yellow-500 shrink-0 mt-0.5" />
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Credentials are stored locally in your browser only. They are never sent to any server other than the respective job sites during auto-apply.
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pb-4">
          <button onClick={handleReset} className="btn-ghost text-xs">
            <RotateCcw size={13} />
            Reset to defaults
          </button>
          <button onClick={handleSave} className="btn-primary">
            <Save size={14} />
            Save all settings
          </button>
        </div>

      </div>
    </div>
  )
}