import { Fragment, type ReactNode } from 'react'
import SignIn from '../../pages/SignIn'
import { useAuthInternal } from './authInternal'
import { SIGN_IN_NOT_CONFIGURED } from './AuthProvider'
import { useAuth } from './useAuth'
import './auth.css'

// Renders the protected app only for a signed-in student. It never changes the
// URL, so the requested page opens after sign-in (UC-ACCT-sign-in step 8).
export default function RequireAuth({ children }: { children: ReactNode }) {
  const { state } = useAuth()
  const { retry } = useAuthInternal()

  if (state.status === 'authenticated') {
    // Keyed by student, so no page state survives a change of account.
    return <Fragment key={state.user.id}>{children}</Fragment>
  }
  if (state.status === 'anonymous') return <SignIn />
  if (state.status === 'loading') {
    return (
      <main className="auth-page">
        <p className="auth-status auth-loading" role="status">Checking your sign-in…</p>
      </main>
    )
  }
  return (
    <main className="auth-page">
      <div className="auth-card">
        <div role="alert" className="auth-error">
          {state.message}
          {state.message !== SIGN_IN_NOT_CONFIGURED && (
            <button className="auth-secondary" type="button" onClick={retry}>Try again</button>
          )}
        </div>
      </div>
    </main>
  )
}
