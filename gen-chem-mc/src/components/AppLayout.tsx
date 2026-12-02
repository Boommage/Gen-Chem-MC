import { useId, useRef, useState, type ReactNode } from 'react'
import { SidebarContext } from './SidebarContext'

type Route = '/dashboard' | '/study' | '/coach' | '/progress'
type IconName = 'dashboard' | 'study' | 'coach' | 'progress' | 'bell' | 'lock'

const navItems: { label: string; route: Route; icon: IconName }[] = [
  { label: 'Dashboard', route: '/dashboard', icon: 'dashboard' },
  { label: 'Study', route: '/study', icon: 'study' },
  { label: 'Coach', route: '/coach', icon: 'coach' },
  { label: 'Progress', route: '/progress', icon: 'progress' },
]

export function Icon({ name }: { name: IconName }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {name === 'dashboard' && <><rect {...common} x="4" y="4" width="16" height="16" rx="1.5" /><path {...common} d="M9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16" /></>}
      {name === 'study' && <><path {...common} d="M3.5 5.5c3.2-.7 5.9-.1 8.5 1.8v12c-2.6-1.9-5.3-2.5-8.5-1.8z" /><path {...common} d="M20.5 5.5c-3.2-.7-5.9-.1-8.5 1.8v12c2.6-1.9 5.3-2.5 8.5-1.8z" /></>}
      {name === 'coach' && <path {...common} d="M20.3 11.5a8 8 0 0 1-8.4 7.9 8.7 8.7 0 0 1-3-.7L4 20l1.4-4.2A8 8 0 1 1 20.3 11.5Z" />}
      {name === 'progress' && <><path {...common} d="M4 4v16h16" /><path {...common} d="m7 15 3.4-3.4 3 2.4 4.6-5" /></>}
      {name === 'bell' && <><path {...common} d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 8.5h18C21 15 18 15 18 8Z" /><path {...common} d="M10 20h4" /></>}
      {name === 'lock' && <><rect {...common} x="5" y="10" width="14" height="11" rx="2" /><path {...common} d="M8 10V7a4 4 0 0 1 8 0v3" /></>}
    </svg>
  )
}

interface AppLayoutProps {
  activeRoute: Route
  onNavigate: (route: Route) => void
  children: ReactNode
  accountMenu?: ReactNode
}

export default function AppLayout({ activeRoute, onNavigate, children, accountMenu }: AppLayoutProps) {
  const [expanded, setExpanded] = useState(false)
  const [sidebarSlot, setSidebarSlot] = useState<HTMLDivElement | null>(null)
  const panelId = useId()
  const titleId = useId()
  const sidebar = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const pageTitle = navItems.find(item => item.route === activeRoute)?.label

  return (
    <SidebarContext.Provider value={sidebarSlot}>
      <div className={`app-shell${expanded ? ' sidebar-expanded' : ''}`} onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded && !event.defaultPrevented && sidebar.current?.contains(event.target as Node)) {
          setExpanded(false)
          toggle.current?.focus()
        }
      }}>
        <aside className="sidebar" ref={sidebar} aria-label="App sidebar">
          <div className="sidebar-header">
            <div className="brand" aria-label="Neocortex">
              <span className="brand-mark" aria-hidden="true">N</span>
              <span className="brand-name" aria-hidden="true">Neocortex</span>
            </div>
            <button className="sidebar-toggle" ref={toggle} type="button"
              aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
              title={expanded ? 'Collapse sidebar' : 'Expand sidebar'} aria-expanded={expanded} aria-controls={panelId}
              onClick={() => setExpanded(value => !value)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4" width="17" height="16" rx="2" /><path d="M9 4v16" /></svg>
            </button>
          </div>
          <nav className="nav-list" aria-label="Primary navigation">
            {navItems.map((item) => (
              <button className={`nav-link${activeRoute === item.route ? ' active' : ''}`} type="button" key={item.route}
                aria-label={item.label} title={item.label} aria-current={activeRoute === item.route ? 'page' : undefined}
                onClick={() => {
                  onNavigate(item.route)
                  setExpanded(true)
                }}>
                <Icon name={item.icon} />
              </button>
            ))}
          </nav>
          <section className="sidebar-panel" id={panelId} aria-labelledby={titleId} hidden={!expanded}>
            <h2 className="sidebar-page-title" id={titleId}>{pageTitle}</h2>
            <div className="sidebar-chat-slot" ref={setSidebarSlot} />
          </section>
          <div className={'sidebar-footer' + (accountMenu ? ' has-account' : '')}>
            {accountMenu ?? <div className="profile-row">
              <span className="avatar" aria-hidden="true" />
              <span className="sidebar-profile-label">Profile / Settings</span>
            </div>}
            <p className="privacy-note">Your reflections are private by default.</p>
          </div>
        </aside>
        <main className={'main-area' + (activeRoute === '/coach' ? ' coach-main' : '')}>
          <header className="topbar">
            <span className="course-label">CHEM 101 · Fall term</span>
            <div className="topbar-actions">
              <button className="notification-button" type="button" aria-label="Notifications"><Icon name="bell" /></button>
              <span className="avatar" aria-label="Profile" />
            </div>
          </header>
          <div className="page-content">{children}</div>
        </main>
      </div>
    </SidebarContext.Provider>
  )
}
