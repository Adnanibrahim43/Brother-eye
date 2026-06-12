import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useEffect, Component } from 'react'
import Sidebar from './components/Sidebar'
import BottomNav from './components/BottomNav'
import Home from './pages/Home'
import Resumes from './pages/Resumes'
import JobSearch from './pages/JobSearch'
import Tracker from './pages/Tracker'
import Settings from './pages/Settings'
import useStore from './store/useStore'

// ── Error Boundary ────────────────────────────────────────────────────────────
class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', height: '100vh', gap: '16px',
          background: '#0f0f0f', color: '#f0f0f0', padding: '24px',
          fontFamily: 'Inter, system-ui, sans-serif',
        }}>
          <div style={{ fontSize: '32px' }}>⚠️</div>
          <h2 style={{ fontSize: '18px', fontWeight: 600 }}>Something went wrong</h2>
          <pre style={{
            background: '#1a1a1a', border: '1px solid #2a2a2a',
            borderRadius: '8px', padding: '16px', maxWidth: '600px',
            width: '100%', overflow: 'auto', fontSize: '12px', color: '#f87171',
          }}>
            {this.state.error.message}
            {'\n\n'}
            {this.state.error.stack?.split('\n').slice(0, 6).join('\n')}
          </pre>
          <button
            onClick={() => window.location.reload()}
            style={{
              padding: '8px 20px', borderRadius: '8px', background: '#818cf8',
              color: 'white', border: 'none', cursor: 'pointer', fontSize: '14px',
            }}
          >
            Reload page
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

export default function App() {
  const { darkMode } = useStore()

  useEffect(function() {
    if (darkMode) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [darkMode])

  return (
    <BrowserRouter>
      <div className="flex h-screen overflow-hidden bg-[var(--bg)]">

        {/* Sidebar — hidden on mobile, visible md+ */}
        <div className="hidden md:block">
          <Sidebar />
        </div>

        {/* Main content */}
        <main className="flex-1 overflow-auto pb-16 md:pb-0">
          <ErrorBoundary>
            <Routes>
              <Route path="/"         element={<Home />}      />
              <Route path="/resumes"  element={<Resumes />}   />
              <Route path="/search"   element={<JobSearch />} />
              <Route path="/tracker"  element={<Tracker />}   />
              <Route path="/settings" element={<Settings />}  />
              <Route path="*"         element={<Navigate to="/" replace />} />
            </Routes>
          </ErrorBoundary>
        </main>

        {/* Bottom nav — visible on mobile only */}
        <div className="block md:hidden">
          <BottomNav />
        </div>

      </div>
    </BrowserRouter>
  )
}
