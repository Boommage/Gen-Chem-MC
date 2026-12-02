import { useEffect, useState } from 'react'
import AppLayout from './components/AppLayout'
import Coach from './pages/Coach'
import Dashboard from './pages/Dashboard'
import Progress from './pages/Progress'
import Study from './pages/Study'
import AccountMenu from './features/auth/AccountMenu'
import RequireAuth from './features/auth/RequireAuth'
import './App.css'

const routes = {
  '/dashboard': Dashboard,
  '/study': Study,
  '/coach': Coach,
  '/progress': Progress,
} as const

type Route = keyof typeof routes

function getRoute(pathname: string): Route {
  return pathname in routes ? (pathname as Route) : '/dashboard'
}

function RetainedStudy({ active }: { active: boolean }) {
  const [opened, setOpened] = useState(active)
  // Acquire the timer's per-student browser lock only after Study is visited.
  // Thereafter keep the same instance alive while other sections are selected.
  if (active && !opened) setOpened(true)
  if (!active && !opened) return null
  return <div hidden={!active}><Study active={active} /></div>
}

function App() {
  const [route, setRoute] = useState<Route>(() => getRoute(window.location.pathname))

  useEffect(() => {
    if (!(window.location.pathname in routes)) {
      window.history.replaceState({}, '', '/dashboard')
    }
    const handlePopState = () => setRoute(getRoute(window.location.pathname))
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigate = (nextRoute: Route) => {
    if (nextRoute === route) return
    window.history.pushState({}, '', nextRoute)
    setRoute(nextRoute)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const Page = routes[route]

  return (
    <RequireAuth>
      <AppLayout activeRoute={route} onNavigate={navigate} accountMenu={<AccountMenu />}>
        <RetainedStudy active={route === '/study'} />
        <div hidden={route !== '/coach'}>
          <Coach active={route === '/coach'} />
        </div>
        {route !== '/study' && route !== '/coach' && <Page />}
      </AppLayout>
    </RequireAuth>
  )
}

export default App
