import { useState, useEffect } from 'react'
import {
  BarChart2, Filter, Download, RefreshCw,
  ExternalLink, Building2, Calendar,
  TrendingUp, Send, Eye, Star, XCircle,
  ChevronUp, ChevronDown, Search
} from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip,
  PieChart, Pie, Cell, ResponsiveContainer,
  LineChart, Line, CartesianGrid
} from 'recharts'
import { trackerApi } from '../api'

const SITE_CONFIG = {
  naukri:      { label: 'Naukri',       color: 'bg-blue-500/10 text-blue-400'    },
  linkedin:    { label: 'LinkedIn',     color: 'bg-indigo-500/10 text-indigo-400'},
  indeed:      { label: 'Indeed',       color: 'bg-purple-500/10 text-purple-400'},
  bayt:        { label: 'Bayt',         color: 'bg-teal-500/10 text-teal-400'    },
  wellfound:   { label: 'Wellfound',    color: 'bg-orange-500/10 text-orange-400'},
  cutshort:    { label: 'Cutshort',     color: 'bg-rose-500/10 text-rose-400'    },
  instahyre:   { label: 'Instahyre',    color: 'bg-cyan-500/10 text-cyan-400'    },
  naukrigulf:  { label: 'Naukri Gulf',  color: 'bg-amber-500/10 text-amber-400'  },
  internshala: { label: 'Internshala',  color: 'bg-lime-500/10 text-lime-400'    },
  hirect:      { label: 'Hirect',       color: 'bg-pink-500/10 text-pink-400'    },
}

const STATUS_CONFIG = {
  applied:              { label: 'Applied',              color: 'badge-info',    icon: Send    },
  viewed:               { label: 'Viewed',               color: 'badge-warning', icon: Eye     },
  shortlisted:          { label: 'Shortlisted',          color: 'badge-success', icon: Star    },
  rejected:             { label: 'Rejected',             color: 'badge-danger',  icon: XCircle },
  interview_scheduled:  { label: 'Interview Scheduled',  color: 'badge-info',    icon: Calendar},
  interviewed:          { label: 'Interviewed',          color: 'badge-success', icon: Star    },
  offer:                { label: 'Offer',                color: 'badge-success', icon: Star    },
  withdrawn:            { label: 'Withdrawn',            color: 'badge-danger',  icon: XCircle },
  pending:              { label: 'Pending',              color: 'badge-info',    icon: Send    },
}

const PIE_COLORS = {
  applied: '#3b82f6', viewed: '#f59e0b',
  shortlisted: '#22c55e', rejected: '#ef4444',
  interview_scheduled: '#8b5cf6', interviewed: '#06b6d4',
  offer: '#10b981', withdrawn: '#6b7280', pending: '#94a3b8',
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="card px-3 py-2 text-xs shadow-lg">
      <p className="text-[var(--text-secondary)] mb-1">{label}</p>
      {payload.map((p, i) => (
        <p key={i} className="font-medium text-[var(--text-primary)]">{p.name}: {p.value}</p>
      ))}
    </div>
  )
}

function StatCard({ label, value, icon: Icon, colorClass }) {
  return (
    <div className="stat-card">
      <div className="flex items-center justify-between mb-3">
        <span className="stat-label">{label}</span>
        <div className={'w-8 h-8 rounded-lg flex items-center justify-center ' + colorClass}>
          <Icon size={14} />
        </div>
      </div>
      <span className="stat-value">{value}</span>
    </div>
  )
}

function ApplicationRow({ app, onStatusChange }) {
  const siteCfg = SITE_CONFIG[app.platform || app.site] || SITE_CONFIG.naukri

  return (
    <tr className="border-b border-[var(--border)] hover:bg-[var(--surface-2)] transition-colors">
      <td className="py-3 px-4">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center text-xs font-semibold text-[var(--text-secondary)] shrink-0">
            {(app.company || '?')[0]}
          </div>
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">{app.job_title || app.title}</p>
            <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1">
              <Building2 size={10} /> {app.company}
            </p>
          </div>
        </div>
      </td>
      <td className="py-3 px-4">
        <span className={'badge ' + siteCfg.color}>{siteCfg.label}</span>
      </td>
      <td className="py-3 px-4">
        <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
          <Calendar size={11} />
          {(app.applied_at || app.appliedAt || '').slice(0, 10)}
        </div>
      </td>
      <td className="py-3 px-4">
        {/* PATCH — backend uses PATCH, not PUT */}
        <select
          value={app.status}
          onChange={e => onStatusChange(app.id, e.target.value)}
          className="text-xs bg-[var(--surface-2)] border border-[var(--border)] rounded-lg px-2 py-1 text-[var(--text-primary)] cursor-pointer"
        >
          {Object.keys(STATUS_CONFIG).map(s => (
            <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
          ))}
        </select>
      </td>
      <td className="py-3 px-4">
        <a href={app.url || '#'} target="_blank" rel="noopener noreferrer" className="btn-ghost text-xs px-2 py-1">
          <ExternalLink size={12} />
        </a>
      </td>
    </tr>
  )
}

function SortIcon({ col, sortCol, sortDir }) {
  if (sortCol !== col) return <ChevronDown size={12} className="text-[var(--text-tertiary)]" />
  return sortDir === 'asc'
    ? <ChevronUp size={12} className="text-[var(--brand)]" />
    : <ChevronDown size={12} className="text-[var(--brand)]" />
}

export default function Tracker() {
  const [apps, setApps]             = useState([])
  const [loading, setLoading]       = useState(true)
  const [filterStatus, setFilterStatus] = useState('all')
  const [filterSite, setFilterSite] = useState('all')
  const [search, setSearch]         = useState('')
  const [sortCol, setSortCol]       = useState('applied_at')
  const [sortDir, setSortDir]       = useState('desc')
  const [dailyData, setDailyData]   = useState([])

  const loadApps = () => {
    setLoading(true)
    trackerApi.list()
      .then(data => {
        setApps(Array.isArray(data) ? data : [])
        // Build daily chart data from real applications
        const byDate = {}
        data.forEach(a => {
          const d = (a.applied_at || '').slice(0, 10)
          if (d) byDate[d] = (byDate[d] || 0) + 1
        })
        setDailyData(
          Object.entries(byDate)
            .sort(([a], [b]) => a.localeCompare(b))
            .slice(-14)
            .map(([date, applied]) => ({ date: date.slice(5), applied }))
        )
      })
      .catch(() => setApps([]))
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadApps() }, [])

  const handleStatusChange = (id, newStatus) => {
    // Optimistic update
    setApps(prev => prev.map(a => a.id === id ? { ...a, status: newStatus } : a))
    // PATCH — not PUT
    trackerApi.updateStatus(id, newStatus).catch(() => {
      // Revert on failure
      loadApps()
    })
  }

  const handleSort = (col) => {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('desc') }
  }

  const stats = {
    total:       apps.length,
    applied:     apps.filter(a => a.status === 'applied').length,
    viewed:      apps.filter(a => a.status === 'viewed').length,
    shortlisted: apps.filter(a => a.status === 'shortlisted').length,
    rejected:    apps.filter(a => a.status === 'rejected').length,
  }

  const pieData = Object.entries(
    apps.reduce((acc, a) => { acc[a.status] = (acc[a.status] || 0) + 1; return acc }, {})
  )
    .filter(([, v]) => v > 0)
    .map(([key, value]) => ({ name: STATUS_CONFIG[key]?.label || key, value, key }))

  const siteData = Object.entries(
    apps.reduce((acc, a) => {
      const s = a.platform || a.site || 'other'
      acc[s] = (acc[s] || 0) + 1
      return acc
    }, {})
  )
    .map(([s, count]) => ({ name: SITE_CONFIG[s]?.label || s, count }))
    .filter(d => d.count > 0)

  const filtered = apps
    .filter(a => {
      if (filterStatus !== 'all' && a.status !== filterStatus) return false
      const site = a.platform || a.site || ''
      if (filterSite !== 'all' && site !== filterSite) return false
      if (search) {
        const q = search.toLowerCase()
        const title = (a.job_title || a.title || '').toLowerCase()
        const company = (a.company || '').toLowerCase()
        if (!title.includes(q) && !company.includes(q)) return false
      }
      return true
    })
    .sort((a, b) => {
      let av = a[sortCol] || ''
      let bv = b[sortCol] || ''
      if (typeof av === 'string') av = av.toLowerCase()
      if (typeof bv === 'string') bv = bv.toLowerCase()
      if (av < bv) return sortDir === 'asc' ? -1 : 1
      if (av > bv) return sortDir === 'asc' ? 1 : -1
      return 0
    })

  const tableColumns = [
    { col: 'job_title',  label: 'Job'     },
    { col: 'platform',   label: 'Site'    },
    { col: 'applied_at', label: 'Date'    },
    { col: 'status',     label: 'Status'  },
    { col: null,         label: ''        },
  ]

  return (
    <div className="page-container max-w-6xl mx-auto">
      <div className="page-header flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title">Application Tracker</h1>
          <p className="page-subtitle">{apps.length} total applications</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={loadApps} className="btn-ghost text-xs">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        <StatCard label="Total"       value={stats.total}       icon={BarChart2} colorClass="bg-[var(--surface-2)] text-[var(--text-secondary)]" />
        <StatCard label="Applied"     value={stats.applied}     icon={Send}      colorClass="bg-blue-500/10 text-blue-500"    />
        <StatCard label="Viewed"      value={stats.viewed}      icon={Eye}       colorClass="bg-yellow-500/10 text-yellow-500" />
        <StatCard label="Shortlisted" value={stats.shortlisted} icon={Star}      colorClass="bg-green-500/10 text-green-500"  />
        <StatCard label="Rejected"    value={stats.rejected}    icon={XCircle}   colorClass="bg-red-500/10 text-red-500"      />
      </div>

      {apps.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
          <div className="lg:col-span-2 card p-4">
            <div className="flex items-center gap-2 mb-4">
              <TrendingUp size={14} className="text-[var(--text-tertiary)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Applications over time</h2>
            </div>
            <ResponsiveContainer width="100%" height={160}>
              <LineChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} width={20} />
                <Tooltip content={CustomTooltip} />
                <Line type="monotone" dataKey="applied" stroke="var(--brand)" strokeWidth={2} dot={{ fill: 'var(--brand)', r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-2 mb-4">
              <BarChart2 size={14} className="text-[var(--text-tertiary)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Status breakdown</h2>
            </div>
            <ResponsiveContainer width="100%" height={120}>
              <PieChart>
                <Pie data={pieData} cx="50%" cy="50%" innerRadius={35} outerRadius={55} paddingAngle={3} dataKey="value">
                  {pieData.map(entry => (
                    <Cell key={entry.key} fill={PIE_COLORS[entry.key] || '#94a3b8'} opacity={0.85} />
                  ))}
                </Pie>
                <Tooltip content={CustomTooltip} />
              </PieChart>
            </ResponsiveContainer>
            <div className="flex flex-col gap-1.5 mt-2">
              {pieData.map(entry => (
                <div key={entry.key} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full" style={{ background: PIE_COLORS[entry.key] || '#94a3b8' }} />
                    <span className="text-[var(--text-secondary)]">{entry.name}</span>
                  </div>
                  <span className="font-medium text-[var(--text-primary)]">{entry.value}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {siteData.length > 0 && (
        <div className="card p-4 mb-6">
          <div className="flex items-center gap-2 mb-4">
            <BarChart2 size={14} className="text-[var(--text-tertiary)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Applications by site</h2>
          </div>
          <ResponsiveContainer width="100%" height={Math.max(80, siteData.length * 28)}>
            <BarChart data={siteData} layout="vertical">
              <XAxis type="number" tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: 'var(--text-tertiary)' }} axisLine={false} tickLine={false} width={70} />
              <Tooltip content={CustomTooltip} />
              <Bar dataKey="count" fill="var(--brand)" radius={[0, 4, 4, 0]} opacity={0.85} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" />
          <input
            className="input text-xs pl-7 w-48"
            placeholder="Search jobs..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <Filter size={13} className="text-[var(--text-tertiary)]" />
        <div className="flex items-center gap-1.5 flex-wrap">
          {['all', ...Object.keys(STATUS_CONFIG)].map(s => (
            <button
              key={s}
              onClick={() => setFilterStatus(s)}
              className={
                'px-2.5 py-1 rounded-lg text-xs font-medium transition-all ' +
                (filterStatus === s
                  ? 'bg-[var(--brand)] text-white'
                  : 'bg-[var(--surface-2)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]')
              }
            >
              {s === 'all' ? 'All status' : (STATUS_CONFIG[s]?.label || s)}
            </button>
          ))}
        </div>
        <span className="text-xs text-[var(--text-tertiary)] ml-auto">{filtered.length} results</span>
      </div>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--text-secondary)]">
            <div className="w-4 h-4 border-2 border-[var(--brand)] border-t-transparent rounded-full animate-spin" />
            Loading applications...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]">
                  {tableColumns.map((item, i) => (
                    <th
                      key={i}
                      onClick={item.col ? () => handleSort(item.col) : undefined}
                      className={
                        'text-left py-2.5 px-4 text-xs font-medium text-[var(--text-secondary)] ' +
                        (item.col ? 'cursor-pointer hover:text-[var(--text-primary)] select-none' : '')
                      }
                    >
                      <span className="flex items-center gap-1">
                        {item.label}
                        {item.col && <SortIcon col={item.col} sortCol={sortCol} sortDir={sortDir} />}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(app => (
                  <ApplicationRow key={app.id} app={app} onStatusChange={handleStatusChange} />
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-sm text-[var(--text-tertiary)]">
                      {apps.length === 0 ? 'No applications yet — approve and apply to jobs to see them here' : 'No applications match your filters'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}