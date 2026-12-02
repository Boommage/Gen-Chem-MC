import PasswordInput from '../features/auth/PasswordInput'
import { useRef, useState, type FormEvent } from 'react'
import { isTcuEmail, normalizeEmail } from '../../shared/tcuEmail'
import type { SignInResult } from '../features/auth/authClient'
import { useAuthInternal, type SignInHandoff } from '../features/auth/authInternal'
import '../features/auth/auth.css'

type Failure = Extract<SignInResult, { ok: false }>['reason']

const FAILURE_MESSAGES: Record<Failure, string> = {
  'invalid-credentials': 'Email or password is incorrect.',
  'email-not-confirmed': 'Confirm your email address first, using the verification email sent when you signed up.',
  unavailable: 'Sign-in is unavailable right now. Please try again.',
  'rate-limited': 'There have been too many sign-in attempts. Please wait a few minutes before trying again.',
}

const NOTICES = {
  'signed-out': 'You are signed out. Sign in to continue.',
  'session-ended': 'Your session ended. Sign in again.',
  // Handed over from the create-account page (sign-up 7a1, 7e1).
  'account-exists': 'Sign in with the password for this account.',
  'account-created': 'Your account was created. Sign in to continue.',
} as const

interface FieldErrors {
  email?: string
  password?: string
}

interface SignInProps {
  // From the create-account page: the email to prefill and a notice, which
  // replaces the provider's signed-out or session-ended notice.
  handoff?: SignInHandoff
  // Switches to the create-account page (UC-ACCT-sign-up step 1).
  onCreateAccount(): void
}

// UC-ACCT-sign-in steps 2-7. Rendered by RequireAuth in place of the app, so
// the requested URL is kept for step 8.
export default function SignIn({ handoff, onCreateAccount }: SignInProps) {
  const { notice: providerNotice, signingOut, signIn } = useAuthInternal()
  const notice = handoff?.notice ?? providerNotice
  const [email, setEmail] = useState(handoff?.email ?? '')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [failure, setFailure] = useState<Failure | null>(null)
  const [busy, setBusy] = useState(false)
  const emailInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || signingOut) return
    const errors: FieldErrors = {}
    if (!email.trim()) errors.email = 'Email is required.'
    else if (!isTcuEmail(email)) errors.email = 'Only TCU email addresses (@tcu.edu) can sign in.'
    if (!password) errors.password = 'Password is required.'
    setFieldErrors(errors)
    setFailure(null)
    if (errors.email || errors.password) {
      const firstInvalid = errors.email ? emailInput : passwordInput
      firstInvalid.current?.focus()
      return
    }

    setBusy(true)
    const result = await signIn(normalizeEmail(email), password)
    // On success the provider replaces this page with the requested one.
    if (result.ok) return
    setBusy(false)
    setPassword('')
    setFailure(result.reason)
  }

  const describedBy = (field: keyof FieldErrors) => (fieldErrors[field] ? `auth-${field}-error` : undefined)

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand auth-brand" aria-label="Neocortex">
          <span className="brand-mark" aria-hidden="true">N</span>
          <span className="brand-name" aria-hidden="true">Neocortex</span>
        </div>
        <h1 className="auth-title" tabIndex={-1}>Sign in</h1>
        <p className="auth-subtitle">Use your TCU email address and password.</p>

        {notice && <p className="auth-notice" role="status">{NOTICES[notice]}</p>}

        <form className="auth-form" noValidate onSubmit={submit} aria-busy={busy}>
          <div className="auth-field">
            <label className="auth-label" htmlFor="auth-email">Email</label>
            <input
              ref={emailInput}
              id="auth-email"
              className="auth-input"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={describedBy('email')}
              required
            />
            {fieldErrors.email && <p className="auth-field-error" id="auth-email-error">{fieldErrors.email}</p>}
          </div>

          <div className="auth-field">
            <label className="auth-label" htmlFor="auth-password">Password</label>
            <PasswordInput label="Password"
              ref={passwordInput}
              id="auth-password"
              className="auth-input"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={fieldErrors.password ? true : undefined}
              aria-describedby={describedBy('password')}
              required
            />
            {fieldErrors.password && <p className="auth-field-error" id="auth-password-error">{fieldErrors.password}</p>}
          </div>

          {/* The one announced error region. Field errors are shown beside
              their fields, so here they are announced without a second copy
              on screen. */}
          <div role="alert" className={failure ? 'auth-error' : 'auth-visually-hidden'}>
            {failure ? FAILURE_MESSAGES[failure] : [fieldErrors.email, fieldErrors.password].filter(Boolean).join(' ')}
            {failure === 'unavailable' && (
              <button className="auth-secondary" type="button" onClick={() => passwordInput.current?.focus()}>Try again</button>
            )}
          </div>

          <button className="auth-submit" type="submit" disabled={busy || signingOut}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
          <p className="auth-status" role="status">
            {busy ? 'Signing in…' : signingOut ? 'Finishing sign-out…' : ''}
          </p>
        </form>

        <p className="auth-switch">
          New here?{' '}
          {/* Disabled while signing in, as "Sign in instead" is while registering. */}
          <button type="button" onClick={onCreateAccount} disabled={busy}>Create an account</button>
        </p>
      </div>
    </main>
  )
}
