import PasswordInput from '../features/auth/PasswordInput'
import { useRef, useState, type FormEvent } from 'react'
import { isTcuEmail, normalizeEmail } from '../../shared/tcuEmail'
import { MIN_PASSWORD_LENGTH, type SignUpResult } from '../features/auth/authClient'
import { useAuthInternal, type SignInHandoff } from '../features/auth/authInternal'
import '../features/auth/auth.css'

type Failure = Exclude<Extract<SignUpResult, { ok: false }>, { reason: 'no-session' }>

const PASSWORD_RULE = `At least ${MIN_PASSWORD_LENGTH} characters.`
const GENERAL_REQUIREMENT = `Choose a password of at least ${MIN_PASSWORD_LENGTH} characters that is hard to guess.`

// sign-up 7b: one explanation per reason Supabase returns.
const WEAK_REASONS: Record<string, string> = {
  length: `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
  characters: 'Use a mix of letters, numbers, and symbols.',
  pwned: 'This password has appeared in a data leak; choose another.',
}

function failureMessage(failure: Failure): string {
  switch (failure.reason) {
    case 'already-registered':
      return 'An account couldn’t be created with this email address. If it’s yours, sign in instead.'
    case 'weak-password': {
      const known = failure.weakReasons.filter((reason) => reason in WEAK_REASONS).map((reason) => WEAK_REASONS[reason])
      const explained = known.length === failure.weakReasons.length && known.length > 0 ? known : [...known, GENERAL_REQUIREMENT]
      return `That password isn’t strong enough. ${explained.join(' ')}`
    }
    case 'unavailable':
      return 'Account creation is unavailable right now. Please try again.'
    case 'rate-limited':
      return 'There have been too many attempts. Please wait a few minutes before trying again.'
  }
}

interface FieldErrors {
  firstName?: string
  lastName?: string
  email?: string
  password?: string
  confirm?: string
}

interface SignUpProps {
  // Switches to the sign-in view: with no handoff for "Sign in instead" (1a1),
  // with the email and a notice for 7a1 and 7e1.
  onSignIn(handoff?: SignInHandoff): void
}

// UC-ACCT-sign-up steps 2-7. Rendered by RequireAuth in place of the app, so
// the requested URL is kept for step 8.
export default function SignUp({ onSignIn }: SignUpProps) {
  const { signingOut, signUp } = useAuthInternal()
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [failure, setFailure] = useState<Failure | null>(null)
  const [sentEmail, setSentEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const firstNameInput = useRef<HTMLInputElement>(null)
  const lastNameInput = useRef<HTMLInputElement>(null)
  const emailInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)
  const confirmInput = useRef<HTMLInputElement>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || signingOut) return
    // Step 5: every check runs, and every field's error shows at once.
    const errors: FieldErrors = {}
    if (!firstName.trim() || firstName.trim().length > 100) errors.firstName = 'Enter your first name (up to 100 characters).'
    if (!lastName.trim() || lastName.trim().length > 100) errors.lastName = 'Enter your last name (up to 100 characters).'
    if (!email.trim()) errors.email = 'Email is required.'
    else if (!isTcuEmail(email)) errors.email = 'Only TCU email addresses (@tcu.edu) can create an account.'
    if (!password) errors.password = 'Password is required.'
    else if (password.length < MIN_PASSWORD_LENGTH) errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
    if (!confirm) errors.confirm = 'Confirm your password.'
    const mismatch = Boolean(password && confirm && password !== confirm)
    if (mismatch) errors.confirm = 'Passwords don’t match.'
    setFieldErrors(errors)
    setFailure(null)
    if (errors.firstName || errors.lastName || errors.email || errors.password || errors.confirm) {
      // 5d clears both passwords, even when 5c also fails; 5c alone keeps them.
      if (mismatch) {
        setPassword('')
        setConfirm('')
      }
      // Both passwords are re-entered after a mismatch, so it starts at the first.
      const firstInvalid = errors.firstName ? firstNameInput : errors.lastName ? lastNameInput : errors.email ? emailInput : errors.password || mismatch ? passwordInput : confirmInput
      firstInvalid.current?.focus()
      return
    }

    const normalized = normalizeEmail(email)
    setBusy(true)
    const result = await signUp(normalized, password, { firstName: firstName.trim(), lastName: lastName.trim() })
    // On success the provider replaces this page with the requested one.
    if (result.ok) return
    setBusy(false)
    setPassword('')
    setConfirm('')
    if (result.reason === 'no-session') {
      onSignIn({ email: normalized, notice: 'account-created' })
      return
    }
    setSentEmail(normalized)
    setFailure(result)
  }

  const describedBy = (field: keyof FieldErrors, ...extra: string[]) =>
    [...extra, ...(fieldErrors[field] ? [`auth-signup-${field}-error`] : [])].join(' ') || undefined

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="brand auth-brand" aria-label="Neocortex">
          <span className="brand-mark" aria-hidden="true">N</span>
          <span className="brand-name" aria-hidden="true">Neocortex</span>
        </div>
        <h1 className="auth-title" tabIndex={-1}>Create an account</h1>
        <p className="auth-subtitle">Use your TCU email address and choose a password.</p>

        <form className="auth-form" noValidate onSubmit={submit} aria-busy={busy}>
          <div className="auth-field">
            <label className="auth-label" htmlFor="auth-signup-first-name">First name</label>
            <input ref={firstNameInput} className="auth-input" id="auth-signup-first-name" autoComplete="given-name" maxLength={100}
              value={firstName} onChange={event => setFirstName(event.target.value)} required
              aria-invalid={fieldErrors.firstName ? true : undefined} aria-describedby={describedBy('firstName')} />
            {fieldErrors.firstName && <p className="auth-field-error" id="auth-signup-firstName-error">{fieldErrors.firstName}</p>}
          </div>
          <div className="auth-field">
            <label className="auth-label" htmlFor="auth-signup-last-name">Last name</label>
            <input ref={lastNameInput} className="auth-input" id="auth-signup-last-name" autoComplete="family-name" maxLength={100}
              value={lastName} onChange={event => setLastName(event.target.value)} required
              aria-invalid={fieldErrors.lastName ? true : undefined} aria-describedby={describedBy('lastName')} />
            {fieldErrors.lastName && <p className="auth-field-error" id="auth-signup-lastName-error">{fieldErrors.lastName}</p>}
          </div>
          <div className="auth-field">
            <label className="auth-label" htmlFor="auth-signup-email">Email</label>
            <input
              ref={emailInput}
              id="auth-signup-email"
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
            {fieldErrors.email && <p className="auth-field-error" id="auth-signup-email-error">{fieldErrors.email}</p>}
          </div>

          <div className="auth-field">
            <label className="auth-label" htmlFor="auth-signup-password">Password</label>
            <PasswordInput label="Password"
              ref={passwordInput}
              id="auth-signup-password"
              className="auth-input"
              name="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={fieldErrors.password ? true : undefined}
              aria-describedby={describedBy('password', 'auth-signup-password-rule')}
              required
            />
            <p className="auth-hint" id="auth-signup-password-rule">{PASSWORD_RULE}</p>
            {fieldErrors.password && <p className="auth-field-error" id="auth-signup-password-error">{fieldErrors.password}</p>}
          </div>

          <div className="auth-field">
            <label className="auth-label" htmlFor="auth-signup-confirm">Confirm password</label>
            <PasswordInput label="Confirm password"
              ref={confirmInput}
              id="auth-signup-confirm"
              className="auth-input"
              name="confirm-password"
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              aria-invalid={fieldErrors.confirm ? true : undefined}
              aria-describedby={describedBy('confirm')}
              required
            />
            {fieldErrors.confirm && <p className="auth-field-error" id="auth-signup-confirm-error">{fieldErrors.confirm}</p>}
          </div>

          {/* The one announced error region, as on the sign-in page. */}
          <div role="alert" className={failure ? 'auth-error' : 'auth-visually-hidden'}>
            {failure ? failureMessage(failure) : [fieldErrors.firstName, fieldErrors.lastName, fieldErrors.email, fieldErrors.password, fieldErrors.confirm].filter(Boolean).join(' ')}
            {failure?.reason === 'unavailable' && (
              <button className="auth-secondary" type="button" onClick={() => passwordInput.current?.focus()}>Try again</button>
            )}
            {failure?.reason === 'already-registered' && (
              <button className="auth-secondary" type="button" onClick={() => onSignIn({ email: sentEmail, notice: 'account-exists' })}>
                Sign in
              </button>
            )}
          </div>

          <button className="auth-submit" type="submit" disabled={busy || signingOut}>
            {busy ? 'Creating your account…' : 'Create account'}
          </button>
          <p className="auth-status" role="status">
            {busy ? 'Creating your account…' : signingOut ? 'Finishing sign-out…' : ''}
          </p>
        </form>

        <p className="auth-switch">
          Already have an account?{' '}
          {/* Disabled while registering, so a late 7a or 7e handoff never
              arrives on an unmounted page. */}
          <button type="button" onClick={() => onSignIn()} disabled={busy}>Sign in instead</button>
        </p>
      </div>
    </main>
  )
}
