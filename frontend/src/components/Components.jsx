import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  FileText,
  Search,
  BarChart2,
  Settings,
  Zap,
  Sun,
  Moon,
} from 'lucide-react'
import useStore from '../store/useStore'

const navItems = [
  { to: '/',         icon: LayoutDashboard, label: 'Home'        },
  { to: '/resumes',  icon: FileText,        label: 'Resumes'     },
  { to: '/search',   icon: Search,          label: 'Job Search'  },
  { to: '/tracker',  icon: BarChart2,       label: 'Tracker'     },
  { to: '/settings', icon: Settings,        label: 'Settings'    },
]

export default function Sidebar() {
  const { darkMode, toggleDarkMode, activeResume } = useStore()

  return (
    <aside
      style={{ width: 'var(--sidebar-width)' }}
      className="
        flex flex-col h-screen shrink-0
        bg-[var(--surface)] border-r border-[var(--border)]
        px-3 py-4
      "
    >
      {/* Logo */}
      <div className="flex items-center gap-2 px-3 mb-6">
        <div className="w-7 h-7 rounded-lg bg-[var(--brand)] flex items-center justify-center">
          <Zap size={14} className="text-white" />
        </div>
        <span className="text-sm font-semibold text-[var(--text-primary)]">
          JobAgent
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex flex-col gap-1 flex-1">
        {navItems.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              isActive ? 'nav-item-active' : 'nav-item'
            }
          >
            <Icon size={16} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Bottom section */}
      <div className="flex flex-col gap-3">

        {/* Active resume indicator */}
        {activeResume && (
          <div className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)]">
            <p className="text-xs text-[var(--text-tertiary)] mb-0.5">Active resume</p>
            <p className="text-xs font-medium text-[var(--text-primary)] truncate">
              {activeResume.name}
            </p>
          </div>
        )}

        <div className="divider my-0" />

        {/* Dark mode toggle */}
        <button
          onClick={toggleDarkMode}
          className="nav-item w-full justify-between"
        >
          <span className="flex items-center gap-3">
            {darkMode ? <Moon size={16} /> : <Sun size={16} />}
            <span>{darkMode ? 'Dark mode' : 'Light mode'}</span>
          </span>
          {/* Toggle pill */}
          <div className={`
            w-8 h-4 rounded-full transition-colors duration-200 relative
            ${darkMode ? 'bg-[var(--brand)]' : 'bg-[var(--border)]'}
          `}>
            <div className={`
              absolute top-0.5 w-3 h-3 rounded-full bg-white
              transition-transform duration-200
              ${darkMode ? 'translate-x-4' : 'translate-x-0.5'}
            `} />
          </div>
        </button>

      </div>
    </aside>
  )
}