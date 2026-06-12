import { useNavigate } from 'react-router-dom'
import {
  Send, Eye, Star, XCircle,
  FileText, Search, BarChart2,
  Clock, ChevronRight, Upload,
  TrendingUp, Briefcase
} from 'lucide-react'
import useStore from '../store/useStore'

const MOCK_STATS = {
  applied: 12, viewed: 5, shortlisted: 3, rejected: 4,
}

const MOCK_ACTIVITY = [
  { id: 1, type: 'applied',     company: 'Amazon',    role: 'ML Engineer',        site: 'Naukri',   time: '2 hours ago' },
  { id: 2, type: 'viewed',      company: 'Flipkart',  role: 'Data Scientist',     site: 'LinkedIn', time: '5 hours ago' },
  { id: 3, type: 'shortlisted', company: 'Microsoft', role: 'AI Engineer',        site: 'LinkedIn', time: '1 day ago'   },
  { id: 4, type: 'applied',     company: 'Swiggy',    role: 'Junior ML Engineer', site: 'Indeed',   time: '1 day ago'   },
  { id: 5, type: 'rejected',    company: 'Infosys',   role: 'Data Analyst',       site: 'Naukri',   time: '2 days ago'  },
]

function StatCard(props) {
  var Icon = props.icon
  var label = props.label
  var value = props.value
  var color = props.color
  return (
    <div className="stat-card flex-1 min-w-0">
      <div className="flex items-center justify-between mb-2 md:mb-3">
        <span className="stat-label text-xs">{label}</span>
        <div className={'w-7 h-7 md:w-8 md:h-8 rounded-lg flex items-center justify-center ' + color}>
          <Icon size={13} />
        </div>
      </div>
      <span className="text-xl md:text-2xl font-semibold text-[var(--text-primary)]">{value}</span>
    </div>
  )
}

function ActivityItem(props) {
  var item = props.item
  var config = {
    applied:     { color: 'badge-info',    label: 'Applied'     },
    viewed:      { color: 'badge-warning', label: 'Viewed'      },
    shortlisted: { color: 'badge-success', label: 'Shortlisted' },
    rejected:    { color: 'badge-danger',  label: 'Rejected'    },
  }
  var cfg = config[item.type] || config.applied

  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-[var(--border)] last:border-0">
      <div className="w-7 h-7 md:w-8 md:h-8 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] flex items-center justify-center shrink-0">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">{item.company[0]}</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs md:text-sm font-medium text-[var(--text-primary)] truncate">{item.role}</p>
        <p className="text-xs text-[var(--text-secondary)] truncate">{item.company} · {item.site}</p>
      </div>
      <div className="flex flex-col items-end gap-1 shrink-0">
        <span className={cfg.color + ' badge text-xs'}>{cfg.label}</span>
        <span className="text-xs text-[var(--text-tertiary)] hidden sm:block">{item.time}</span>
      </div>
    </div>
  )
}

function QuickAction(props) {
  var Icon = props.icon
  var label = props.label
  var description = props.description
  var onClick = props.onClick
  var variant = props.variant || 'default'

  return (
    <button
      onClick={onClick}
      className={
        'card-hover p-3 md:p-4 flex items-center gap-3 md:gap-4 w-full text-left ' +
        (variant === 'primary' ? 'border-[var(--brand)]/30 hover:border-[var(--brand)]/60' : '')
      }
    >
      <div className={
        'w-8 h-8 md:w-10 md:h-10 rounded-xl flex items-center justify-center shrink-0 ' +
        (variant === 'primary' ? 'bg-[var(--brand)]/10' : 'bg-[var(--surface-2)]')
      }>
        <Icon size={16} className={variant === 'primary' ? 'text-[var(--brand)]' : 'text-[var(--text-secondary)]'} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs md:text-sm font-medium text-[var(--text-primary)]">{label}</p>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5 hidden sm:block">{description}</p>
      </div>
      <ChevronRight size={14} className="text-[var(--text-tertiary)] shrink-0" />
    </button>
  )
}

export default function Home() {
  var navigate = useNavigate()
  var storeData = useStore()
  var activeResume = storeData.activeResume
  var applications = storeData.applications

  var stats = applications.length > 0
    ? {
        applied:     applications.length,
        viewed:      applications.filter(function(a) { return a.status === 'viewed'      }).length,
        shortlisted: applications.filter(function(a) { return a.status === 'shortlisted' }).length,
        rejected:    applications.filter(function(a) { return a.status === 'rejected'    }).length,
      }
    : MOCK_STATS

  var activity = applications.length > 0 ? applications.slice(0, 5) : MOCK_ACTIVITY

  return (
    <div className="page-container max-w-5xl">

      {/* Header */}
      <div className="page-header flex items-start justify-between gap-3">
        <div>
          <h1 className="page-title text-lg md:text-xl">Good morning 👋</h1>
          <p className="page-subtitle text-xs md:text-sm">Here's what's happening with your job search</p>
        </div>
        <button onClick={function() { navigate('/search') }} className="btn-primary text-xs md:text-sm shrink-0">
          <Search size={13} />
          <span className="hidden sm:inline">New search</span>
          <span className="sm:hidden">Search</span>
        </button>
      </div>

      {/* Stats bar — 2x2 on mobile, 4 across on md+ */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <StatCard icon={Send}    label="Applied"     value={stats.applied}     color="bg-blue-500/10 text-blue-500"    />
        <StatCard icon={Eye}     label="Viewed"      value={stats.viewed}      color="bg-yellow-500/10 text-yellow-500" />
        <StatCard icon={Star}    label="Shortlisted" value={stats.shortlisted} color="bg-green-500/10 text-green-500"  />
        <StatCard icon={XCircle} label="Rejected"    value={stats.rejected}    color="bg-red-500/10 text-red-500"      />
      </div>

      {/* Two column on md+, single column on mobile */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

        {/* Activity feed — full width on mobile, 2/3 on md+ */}
        <div className="md:col-span-2 card p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Clock size={14} className="text-[var(--text-tertiary)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Recent activity</h2>
            </div>
            <button onClick={function() { navigate('/tracker') }} className="btn-ghost text-xs">
              View all <ChevronRight size={12} />
            </button>
          </div>
          {activity.map(function(item) {
            return <ActivityItem key={item.id} item={item} />
          })}
          {activity.length === 0 && (
            <div className="py-8 text-center">
              <Briefcase size={22} className="mx-auto text-[var(--text-tertiary)] mb-2" />
              <p className="text-sm text-[var(--text-tertiary)]">No activity yet</p>
            </div>
          )}
        </div>

        {/* Right column */}
        <div className="flex flex-col gap-4">

          {/* Active resume */}
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-3">
              <FileText size={14} className="text-[var(--text-tertiary)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Active resume</h2>
            </div>
            {activeResume ? (
              <div>
                <div className="w-full h-1.5 rounded-full bg-[var(--surface-2)] mb-3">
                  <div className="h-1.5 rounded-full bg-[var(--brand)]" style={{ width: (activeResume.skillsCount || 60) + '%' }} />
                </div>
                <p className="text-sm font-medium text-[var(--text-primary)] truncate">{activeResume.name}</p>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {activeResume.skillsCount || 0} skills · {activeResume.experience || 0} yrs exp
                </p>
                <button onClick={function() { navigate('/resumes') }} className="btn-ghost text-xs mt-3 w-full justify-center">
                  Switch resume
                </button>
              </div>
            ) : (
              <div className="text-center py-2">
                <p className="text-xs text-[var(--text-tertiary)] mb-3">No resume selected</p>
                <button onClick={function() { navigate('/resumes') }} className="btn-primary text-xs w-full justify-center">
                  <Upload size={12} /> Upload resume
                </button>
              </div>
            )}
          </div>

          {/* Quick actions */}
          <div className="card p-4">
            <div className="flex items-center gap-2 mb-3">
              <TrendingUp size={14} className="text-[var(--text-tertiary)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Quick actions</h2>
            </div>
            <div className="flex flex-col gap-2">
              <QuickAction icon={Search}   label="Search jobs"    description="Find matching jobs"          onClick={function() { navigate('/search')  }} variant="primary" />
              <QuickAction icon={Upload}   label="Upload resume"  description="Add a new resume"            onClick={function() { navigate('/resumes') }} />
              <QuickAction icon={BarChart2} label="View tracker"  description="Check application status"   onClick={function() { navigate('/tracker') }} />
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
