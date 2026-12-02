// Explicit local test entry. Not imported by the production application.
import { StrictMode, useCallback, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AuthContext, type AuthContextValue } from '../../src/features/auth/AuthContext'
import AppLayout from '../../src/components/AppLayout'
import Coach from '../../src/pages/Coach'
import Study from '../../src/pages/Study'
import Progress from '../../src/pages/Progress'
import AccountMenu from '../../src/features/auth/AccountMenu'
import '../../src/index.css'
import '../../src/App.css'

export default function LocalChatTest() {
  const [student, setStudent] = useState<string | null>('a')
  const [route, setRoute] = useState<'/coach' | '/study' | '/progress' | '/dashboard'>('/coach')
  const getAccessToken = useCallback(async () => student ? 'local-test-' + student : null, [student])
  const auth: AuthContextValue = { state: student ? { status: 'authenticated', user: { id: 'local-test-' + student, email: 'test.student.' + student + '@tcu.edu' } } : { status: 'anonymous' },
    getAccessToken, signOut: async () => { setStudent(null) } }
  return <AuthContext.Provider value={auth}>
    <div style={{ padding: 12, background: '#fff3d6', fontSize: 14 }}>
      <strong>Local integration test</strong> · isolated local D1/R2 · test accounts · canned replies<br />
      <button type="button" onClick={() => setStudent('a')}>Test student A</button>{' '}
      <button type="button" onClick={() => setStudent('b')}>Test student B</button>{' '}
      <span>Current test account: {student?.toUpperCase() ?? 'signed out'}</span>
      <p>Start a message with [test failure] to fail its first response, then use Retry.</p>
    </div>
    {student ? <AppLayout key={student} activeRoute={route} onNavigate={setRoute} accountMenu={<AccountMenu />}><div hidden={route !== '/study'}><Study active={route === '/study'} /></div><div hidden={route !== '/coach'}><Coach active={route === '/coach'} /></div>{route !== '/study' && route !== '/coach' && <Progress />}</AppLayout>
      : <p role="status">Signed out of the local fixture. Choose a test student to continue.</p>}
  </AuthContext.Provider>
}

createRoot(document.getElementById('root')!).render(<StrictMode><LocalChatTest /></StrictMode>)
