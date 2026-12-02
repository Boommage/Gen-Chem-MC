import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import App from '../../App'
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
    expect(await screen.findByText('Chat history for student.b@tcu.edu')).toBeTruthy()
    // Nothing rendered for student A from the moment sign-out began.
    expect(rendered.slice(renderedBeforeSwitch)).not.toContain('student.a@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(rendered.slice(renderedBeforeSwitch).length).toBeGreaterThan(0)
    expect(screen.queryByText(/student\.a/)).toBeNull()
  })
})
