import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from '../../App'
import AccountMenu from './AccountMenu'
import type { SignInResult, SignUpResult } from './authClient'
import AuthProvider from './AuthProvider'
import RequireAuth from './RequireAuth'
import { createTestAuthClient, deferred, session, STUDENT_A, STUDENT_B, type Deferred, type TestAuthClient } from './testAuthClient'
import { useAuth } from './useAuth'

// Stand-in for saved chats until the chat branch's SavedCoach is integrated:
// it holds the student's content, an in-flight request, and a late reply.
const rendered: string[] = []
const aborted: string[] = []
let pendingReply: Deferred<string>

function PrivateContent() {
  const { state } = useAuth()
  const email = state.status === 'authenticated' ? state.user.email : 'nobody'
  const [reply, setReply] = useState('')
  rendered.push(email ?? 'no email')
  useEffect(() => {
    const controller = new AbortController()
    controller.signal.addEventListener('abort', () => aborted.push(email ?? 'no email'))
    void pendingReply.promise.then((text) => { if (!controller.signal.aborted) setReply(text) })
    return () => controller.abort()
  }, [email])
  return <section><p>Chat history for {email}</p>{reply && <p>{reply}</p>}</section>
}

const controls = {} as { signOut: () => Promise<void> }
function SignOutControl() {
  const { signOut } = useAuth()
  useEffect(() => { controls.signOut = signOut })
  return null
}
const signOut = () => controls.signOut()

beforeEach(() => {
  rendered.length = 0
  aborted.length = 0
  pendingReply = deferred()
  window.history.replaceState({}, '', '/')
})
afterEach(cleanup)

function mountProtected(client: TestAuthClient) {
  render(
    <AuthProvider client={client}>
      <SignOutControl />
      <RequireAuth><PrivateContent /></RequireAuth>
    </AuthProvider>,
  )
}

const signInHeading = () => screen.queryByRole('heading', { name: 'Sign in' })

describe('restoring a session (sign-in step 1)', () => {
  it('restores a valid session without ever showing the sign-in page (1a)', async () => {
    const pending = deferred<ReturnType<typeof session>>()
    const client = createTestAuthClient()
    client.restoreResults = [pending]
    mountProtected(client)
    expect(screen.getByRole('status').textContent).toBe('Checking your sign-in…')
    expect(signInHeading()).toBeNull()
    await act(async () => pending.resolve(session(STUDENT_A)))
    expect(screen.getByText('Chat history for student.a@tcu.edu')).toBeTruthy() // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(signInHeading()).toBeNull()
  })

  it('shows no private content while sign-in is unavailable, and Try again restores it (1c)', async () => {
    const client = createTestAuthClient({ kind: 'unavailable' })
    client.restoreResults.push(session(STUDENT_A))
    mountProtected(client)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Sign-in is unavailable right now.')
    expect(screen.queryByText(/Chat history/)).toBeNull()
    expect(signInHeading()).toBeNull()
    expect(client.stored).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Chat history for student.a@tcu.edu')).toBeTruthy() // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it('offers no retry when sign-in is not configured', () => {
    render(<AuthProvider client={null}><RequireAuth><PrivateContent /></RequireAuth></AuthProvider>)
    expect(screen.getByRole('alert').textContent).toBe('Sign-in is not configured for this site.')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('opening the requested page (sign-in step 8)', () => {
  async function signInThroughApp(path: string) {
    window.history.replaceState({}, '', path)
    const client = createTestAuthClient({ kind: 'none' })
    client.signInResult = { ok: true, user: STUDENT_A }
    client.tokenResult = session(STUDENT_A)
    render(<AuthProvider client={client}><RequireAuth><App /></RequireAuth></AuthProvider>)
    await screen.findByRole('heading', { name: 'Sign in' })
    // The sign-in page replaces the app in place and keeps the URL.
    expect(window.location.pathname).toBe(path)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: STUDENT_A.email } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-only-password' } }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    return screen.findByRole('heading', { level: 1 })
  }

  it('opens the page the student requested', async () => {
    expect((await signInThroughApp('/study')).textContent).toBe('Plan a study session')
    expect(window.location.pathname).toBe('/study')
  })

  it.each(['/', '/no-such-page'])('opens the dashboard for %s (8a)', async (path) => {
    expect((await signInThroughApp(path)).textContent).toBe('Good afternoon, Alex')
    expect(window.location.pathname).toBe('/dashboard')
  })
})

describe('signing out', () => {
  async function signedIn(client = createTestAuthClient(session(STUDENT_A))) {
    mountProtected(client)
    await screen.findByText('Chat history for student.a@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    return client
  }

  it('clears private content and aborts its requests before ending the session, then confirms (sign-out main)', async () => {
    const client = await signedIn()
    client.signOutGate = deferred()
    let done!: Promise<void>
    act(() => { done = signOut() })
    // Steps 2 and 4 happen before the provider call in step 3 finishes.
    expect(screen.queryByText(/Chat history/)).toBeNull()
    expect(aborted).toEqual(['student.a@tcu.edu']) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(client.signOutLocal).toHaveBeenCalledTimes(1)
    expect(client.stored).toBe(true)
    await act(async () => {
      client.signOutGate!.resolve()
      await done
    })
    expect(client.stored).toBe(false)
    expect(signInHeading()).toBeTruthy()
    expect(screen.getByText('You are signed out. Sign in to continue.')).toBeTruthy()
  })

  it('stops waiting for a reply that is still generating and never shows it (2a)', async () => {
    await signedIn()
    await act(async () => { await signOut() })
    await act(async () => pendingReply.resolve('A late coach reply'))
    expect(screen.queryByText('A late coach reply')).toBeNull()
    expect(aborted).toEqual(['student.a@tcu.edu']) // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it('completes on this device when the provider is unreachable (3a)', async () => {
    const client = await signedIn()
    client.signOutLocal.mockImplementationOnce(async () => client.clearLocalSession())
    await act(async () => { await signOut() })
    expect(client.stored).toBe(false)
    expect(screen.getByText('You are signed out. Sign in to continue.')).toBeTruthy()
  })

  it('keeps sign-in disabled until sign-out settles (sign-out settling)', async () => {
    const client = await signedIn()
    client.signOutGate = deferred()
    act(() => { void signOut() })
    const submit = screen.getByRole('button', { name: 'Sign in' })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Finishing sign-out…')).toBeTruthy()
    act(() => client.emit({ event: 'TOKEN_REFRESHED', user: STUDENT_A }))
    expect(screen.queryByText(/Chat history/)).toBeNull()
    await act(async () => client.signOutGate!.resolve())
    expect((screen.getByRole('button', { name: 'Sign in' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('clears private content when another tab signs out (sign-out, any step)', async () => {
    const client = await signedIn()
    act(() => client.emit({ event: 'SIGNED_OUT' }))
    expect(screen.queryByText(/Chat history/)).toBeNull()
    expect(aborted).toEqual(['student.a@tcu.edu']) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(signInHeading()).toBeTruthy()
  })

  it('never shows the previous student any content after an account switch (sign-out account switch)', async () => {
    const client = await signedIn()
    client.signOutGate = deferred()
    act(() => { void signOut() })
    const renderedBeforeSwitch = rendered.length
    await act(async () => client.signOutGate!.resolve())
    client.signInResult = { ok: true, user: STUDENT_B }
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: STUDENT_B.email } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-only-password' } }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Chat history for student.b@tcu.edu')).toBeTruthy() // ggignore: fabricated auth fixture; mocked transport, no live credentials
    // Nothing rendered for student A from the moment sign-out began.
    expect(rendered.slice(renderedBeforeSwitch)).not.toContain('student.a@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(rendered.slice(renderedBeforeSwitch).length).toBeGreaterThan(0)
    expect(screen.queryByText(/student\.a/)).toBeNull()
  })
})

describe('creating an account (UC-ACCT-sign-up)', () => {
  const signUpHeading = () => screen.queryByRole('heading', { name: 'Create an account' })

  async function signedOut(client = createTestAuthClient({ kind: 'none' }), initial: 'signed-out' | 'signed-in' = 'signed-out') {
    render(
      <AuthProvider client={client}>
        <SignOutControl />
        <RequireAuth><AccountMenu /><PrivateContent /></RequireAuth>
      </AuthProvider>,
    )
    // A client that starts with a session shows the student first.
    if (initial === 'signed-in') await screen.findByText('Chat history for student.a@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    else await screen.findByRole('heading', { name: 'Sign in' })
    return client
  }

  function openCreateAccount() {
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }))
  }

  function fillSignUp(email: string, password = 'test-only-password') { // ggignore: fabricated auth fixture; mocked transport, no live credentials
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Alex' } })
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Student' } }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: password } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
  }

  it('creates the account, announces progress, and signs the student in (main)', async () => {
    const client = await signedOut()
    openCreateAccount()
    expect(signUpHeading()).toBeTruthy()
    expect(screen.getByText('At least 8 characters.')).toBeTruthy()
    const pending = deferred<SignUpResult>()
    client.signUpResult = pending
    fillSignUp('student.a@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(screen.getAllByRole('status').some((node) => node.textContent === 'Creating your account…')).toBe(true)
    expect(screen.queryByText(/Chat history/)).toBeNull()
    await act(async () => pending.resolve({ ok: true, user: STUDENT_A }))
    expect(screen.getByText('Chat history for student.a@tcu.edu')).toBeTruthy() // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(screen.getByRole('button', { name: 'Account menu for student.a@tcu.edu' })).toBeTruthy() // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(document.querySelector('input[type="password"]')).toBeNull()
    expect(client.stored).toBe(true)
  })

  it('switches between the two pages, focusing each heading, with no provider call (1, 1a)', async () => {
    const client = await signedOut()
    // The first sign-in page takes no focus; only a switch moves it.
    expect(document.activeElement).toBe(document.body)
    openCreateAccount()
    expect(document.activeElement).toBe(signUpHeading())
    fireEvent.click(screen.getByRole('button', { name: 'Sign in instead' }))
    expect(document.activeElement).toBe(signInHeading())
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('')
    expect(client.signUp).not.toHaveBeenCalled()
    expect(client.signInWithPassword).not.toHaveBeenCalled()
    expect(window.location.pathname).toBe('/')
  })

  it('opens sign-in with the email prefilled after an existing account (7a1)', async () => {
    const client = await signedOut()
    openCreateAccount()
    client.signUpResult = { ok: false, reason: 'already-registered' }
    await act(async () => fillSignUp(' Student.A@TCU.edu ')) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(document.activeElement).toBe(signInHeading())
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('student.a@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(screen.getByText('Sign in with the password for this account.').getAttribute('role')).toBe('status')
    // The prefilled email signs in as usual (UC-ACCT-sign-in begins).
    client.signInResult = { ok: true, user: STUDENT_A }
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-only-password' } }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Chat history for student.a@tcu.edu')).toBeTruthy() // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(client.signInWithPassword).toHaveBeenCalledWith('student.a@tcu.edu', 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it('asks the student to sign in when the account was created without a session (7e)', async () => {
    const client = await signedOut()
    openCreateAccount()
    client.signUpResult = { ok: false, reason: 'no-session' }
    await act(async () => fillSignUp('student.a@tcu.edu')) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(document.activeElement).toBe(signInHeading())
    expect(screen.getByText('Your account was created. Sign in to continue.')).toBeTruthy()
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('student.a@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(screen.queryByText(/Chat history/)).toBeNull()
    expect(client.stored).toBe(false)
  })

  it('stays signed out with nothing stored when the provider is unavailable (7c)', async () => {
    const client = await signedOut()
    openCreateAccount()
    client.signUpResult = { ok: false, reason: 'unavailable' }
    await act(async () => fillSignUp('student.a@tcu.edu')) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(screen.getByRole('alert').textContent).toContain('Account creation is unavailable right now.')
    expect(signUpHeading()).toBeTruthy()
    expect(screen.queryByText(/Chat history/)).toBeNull()
    expect(client.stored).toBe(false)
  })

  it('shows the handoff notice in place of the signed-out notice', async () => {
    const client = await signedOut(createTestAuthClient(session(STUDENT_A)), 'signed-in')
    await act(async () => { await signOut() })
    expect(screen.getByText('You are signed out. Sign in to continue.')).toBeTruthy()
    openCreateAccount()
    client.signUpResult = { ok: false, reason: 'no-session' }
    await act(async () => fillSignUp('student.b@tcu.edu')) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(screen.getByText('Your account was created. Sign in to continue.')).toBeTruthy()
    expect(screen.queryByText('You are signed out. Sign in to continue.')).toBeNull()
  })

  it('keeps account creation disabled until sign-out settles (sign-up settling)', async () => {
    const client = await signedOut(createTestAuthClient(session(STUDENT_A)), 'signed-in')
    client.signOutGate = deferred()
    act(() => { void signOut() })
    openCreateAccount()
    const submit = screen.getByRole('button', { name: 'Create account' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    expect(screen.getByText('Finishing sign-out…')).toBeTruthy()
    fillSignUp('student.b@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(client.signUp).not.toHaveBeenCalled()
    await act(async () => client.signOutGate!.resolve())
    expect((screen.getByRole('button', { name: 'Create account' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('disables Create an account while a sign-in is in flight', async () => {
    const client = await signedOut()
    const pending = deferred<SignInResult>()
    client.signInResult = pending
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: STUDENT_A.email } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-only-password' } }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect((screen.getByRole('button', { name: 'Create an account' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => pending.resolve({ ok: false, reason: 'invalid-credentials' }))
    expect((screen.getByRole('button', { name: 'Create an account' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('discards the create-account view when the student leaves the signed-out state', async () => {
    const client = await signedOut()
    openCreateAccount()
    act(() => client.emit({ event: 'SIGNED_IN', user: STUDENT_A }))
    expect(screen.getByText('Chat history for student.a@tcu.edu')).toBeTruthy() // ggignore: fabricated auth fixture; mocked transport, no live credentials
    await act(async () => { await signOut() })
    expect(signInHeading()).toBeTruthy()
    expect(signUpHeading()).toBeNull()
  })
})

describe('opening Dashboard (sign-up step 8)', () => {
  async function signUpThroughApp(path: string) {
    window.history.replaceState({}, '', path)
    const client = createTestAuthClient({ kind: 'none' })
    client.signUpResult = { ok: true, user: STUDENT_A }
    // Protected pages fetch data after registration; return the new user's session.
    client.tokenResult = session(STUDENT_A)
    render(<AuthProvider client={client}><RequireAuth><App /></RequireAuth></AuthProvider>)
    await screen.findByRole('heading', { name: 'Sign in' })
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }))
    expect(window.location.pathname).toBe(path)
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Alex' } })
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Student' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: STUDENT_A.email } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-only-password' } }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'test-only-password' } }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Create an account' })).toBeNull())
    return screen.findByRole('heading', { level: 1 })
  }

  it('opens Dashboard instead of the requested page', async () => {
    expect((await signUpThroughApp('/study')).textContent).toBe('Good afternoon, Alex')
    expect(window.location.pathname).toBe('/dashboard')
  })

  it.each(['/', '/no-such-page'])('opens the dashboard for %s', async (path) => {
    expect((await signUpThroughApp(path)).textContent).toBe('Good afternoon, Alex')
    expect(window.location.pathname).toBe('/dashboard')
  })
})
