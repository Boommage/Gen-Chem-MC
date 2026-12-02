import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import CompleteProfile from './CompleteProfile'
import SignIn from '../../pages/SignIn'
import SignUp from '../../pages/SignUp'
import { useAuthInternal, type SignInHandoff } from './authInternal'
import { SIGN_IN_NOT_CONFIGURED } from './AuthProvider'
import { useAuth } from './useAuth'
import './auth.css'

type SignedOutView = { name: 'sign-in'; handoff?: SignInHandoff } | { name: 'sign-up' }

// The two views of the signed-out state (docs/design/acct.md). Mounted only
// while anonymous, so the view and handoff are discarded when that ends.
function SignedOut() {
  const [view, setView] = useState<SignedOutView>({ name: 'sign-in' })
  const container = useRef<HTMLDivElement>(null)
  const switched = useRef(false)

  // Focus moves to the new page's heading only when the view changes.
  useEffect(() => {
    if (switched.current) container.current?.querySelector<HTMLElement>('h1')?.focus()
  }, [view])

  function show(next: SignedOutView) {
    switched.current = true
    setView(next)
  }

  return (
    <div ref={container}>
      {view.name === 'sign-up'
        ? <SignUp onSignIn={(handoff) => show({ name: 'sign-in', handoff })} />
        : <SignIn handoff={view.handoff} onCreateAccount={() => show({ name: 'sign-up' })} />}
    </div>
  )
}

// Renders the protected app only for a signed-in student. It never changes the
// URL on sign-in. Successful sign-up explicitly opens Dashboard (step 8).
export default function RequireAuth({ children }: { children: ReactNode }) {
  const { state } = useAuth()
  const { retry } = useAuthInternal()

  if (state.status === 'authenticated') {
    // Keyed by student, so no page state survives a change of account.
    return <Fragment key={state.user.id}>{state.user.firstName && state.user.lastName ? children : <CompleteProfile user={state.user} />}</Fragment>
  }
  if (state.status === 'anonymous') return <SignedOut />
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
