import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard, FileText, Search,
  BarChart2, Settings
} from 'lucide-react'

const navItems = [
  { to: '/',         icon: LayoutDashboard, label: 'Home'     },
  { to: '/resumes',  icon: FileText,        label: 'Resumes'  },
  { to: '/search',   icon: Search,          label: 'Search'   },
  { to: '/tracker',  icon: BarChart2,       label: 'Tracker'  },
  { to: '/settings', icon: Settings,        label: 'Settings' },
]

export default function BottomNav() {
  return (
    <nav className="
      fixed bottom-0 left-0 right-0 z-50
      bg-[var(--surface)] border-t border-[var(--border)]
      flex items-center justify-around
      px-2 py-2 safe-area-pb
    ">
      {navItems.map(function(item) {
        var Icon = item.icon
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={function(p) {
              return (
                'flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl transition-all ' +
                (p.isActive
                  ? 'text-[var(--brand)]'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]')
              )
            }}
          >
            <Icon size={20} />
            <span className="text-xs font-medium">{item.label}</span>
          </NavLink>
        )
      })}
    </nav>
  )
}
