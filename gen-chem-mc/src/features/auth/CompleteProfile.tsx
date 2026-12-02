import { useRef, useState, type FormEvent } from 'react'
import type { AuthUser } from '../../../shared/auth'
import { useAuthInternal } from './authInternal'
import { useAuth } from './useAuth'

export default function CompleteProfile({ user }: { user: AuthUser }) {
  const [firstName, setFirstName] = useState(user.firstName ?? '')
  const [lastName, setLastName] = useState(user.lastName ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const firstInput = useRef<HTMLInputElement>(null)
  const lastInput = useRef<HTMLInputElement>(null)
  const { completeProfile } = useAuthInternal()
  const { signOut } = useAuth()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const firstInvalid = !firstName.trim() || firstName.trim().length > 100
    const lastInvalid = !lastName.trim() || lastName.trim().length > 100
    if (firstInvalid || lastInvalid) {
      setError('Enter your first and last name, using at most 100 characters each.')
      ;(firstInvalid ? firstInput : lastInput).current?.focus()
      return
    }
    setBusy(true)
    setError('')
    const result = await completeProfile(firstName.trim(), lastName.trim())
    if (!result.ok) {
      setBusy(false)
      setError('Your name could not be saved. Please try again.')
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <h1 className="auth-title">Tell us your name</h1>
        <p className="auth-subtitle">Add your first and last name to finish setting up your account.</p>
        <form className="auth-form" onSubmit={submit} noValidate aria-busy={busy}>
          <div className="auth-field">
            <label className="auth-label" htmlFor="profile-first-name">First name</label>
            <input ref={firstInput} className="auth-input" id="profile-first-name" autoComplete="given-name" maxLength={100} required
              value={firstName} onChange={event => setFirstName(event.target.value)} />
          </div>
          <div className="auth-field">
            <label className="auth-label" htmlFor="profile-last-name">Last name</label>
            <input ref={lastInput} className="auth-input" id="profile-last-name" autoComplete="family-name" maxLength={100} required
              value={lastName} onChange={event => setLastName(event.target.value)} />
          </div>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Saving your name…' : 'Save and continue'}</button>
          <button className="auth-secondary" type="button" onClick={() => { void signOut() }}>Sign out</button>
        </form>
      </div>
    </main>
  )
}
