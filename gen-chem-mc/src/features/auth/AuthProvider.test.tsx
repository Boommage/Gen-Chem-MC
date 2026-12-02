import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { StrictMode, useEffect } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { useAuthInternal } from './authInternal'
import AuthProvider, { SIGN_IN_NOT_CONFIGURED, SIGN_IN_UNAVAILABLE, TOKEN_UNAVAILABLE } from './AuthProvider'
import { createTestAuthClient, deferred, session, STUDENT_A, STUDENT_B, type TestAuthClient } from './testAuthClient'
import { useAuth, type AuthContextValue } from './useAuth'

afterEach(cleanup)

// The probe publishes the latest hook values for the test to call.
const seen = {} as { auth: AuthContextValue; internal: ReturnType<typeof useAuthInternal> }

function Probe() {
  const auth = useAuth()
  const internal = useAuthInternal()
  useEffect(() => {
    seen.auth = auth
    seen.internal = internal
  })
  const { state } = auth
  return (
    <p data-testid="probe">
      {state.status}
      {state.status === 'authenticated' ? `:${state.user.email}` : ''}
      {state.status === 'error' ? `:${state.message}` : ''}
      {internal.notice ? `|${internal.notice}` : ''}
      {internal.signingOut ? '|settling' : ''}
    </p>
  )
}

function mount(client: TestAuthClient | null) {
  render(<AuthProvider client={client}><Probe /></AuthProvider>)
  return () => screen.getByTestId('probe').textContent
}

describe('restoring the session on load', () => {
  it('subscribes to changes before restoring the session once', async () => {
    const client = createTestAuthClient(session(STUDENT_A))
    mount(client)
    await waitFor(() => expect(seen.auth.state.status).toBe('authenticated'))
    expect(client.onChange.mock.invocationCallOrder[0]).toBeLessThan(client.restoreSession.mock.invocationCallOrder[0])
    expect(client.restoreSession).toHaveBeenCalledTimes(1)
  })

  it('restores a valid stored session (sign-in 1a)', async () => {
    const probe = mount(createTestAuthClient(session(STUDENT_A)))
    expect(probe()).toBe('loading')
    await waitFor(() => expect(probe()).toBe('authenticated:student.a@tcu.edu')) // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it('is anonymous with no notice when nothing is stored (sign-in step 2)', async () => {
    const probe = mount(createTestAuthClient({ kind: 'none' }))
    await waitFor(() => expect(probe()).toBe('anonymous'))
  })

  it('is anonymous with the session-ended notice when the refresh is refused (sign-in 1b)', async () => {
    const client = createTestAuthClient({ kind: 'ended' })
    const probe = mount(client)
    await waitFor(() => expect(probe()).toBe('anonymous|session-ended'))
    expect(client.stored).toBe(false)
  })

  it('reports sign-in as unavailable, keeps the stored session, and retries (sign-in 1c)', async () => {
    const client = createTestAuthClient({ kind: 'unavailable' })
    client.restoreResults.push(session(STUDENT_A))
    const probe = mount(client)
    await waitFor(() => expect(probe()).toBe(`error:${SIGN_IN_UNAVAILABLE}`))
    expect(client.stored).toBe(true)
    act(() => seen.internal.retry())
    expect(probe()).toBe('loading')
    await waitFor(() => expect(probe()).toBe('authenticated:student.a@tcu.edu')) // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it('keeps the 1b notice when StrictMode restores twice', async () => {
    render(<StrictMode><AuthProvider client={createTestAuthClient({ kind: 'ended' })}><Probe /></AuthProvider></StrictMode>)
    await waitFor(() => expect(screen.getByTestId('probe').textContent).toBe('anonymous|session-ended'))
  })

  it('reports missing configuration as an error without a client', () => {
    expect(mount(null)()).toBe(`error:${SIGN_IN_NOT_CONFIGURED}`)
  })
})

describe('mid-session refusal (sign-in, any step after 8)', () => {
  async function signedIn() {
    const client = createTestAuthClient(session(STUDENT_A))
    const probe = mount(client)
    await waitFor(() => expect(seen.auth.state.status).toBe('authenticated'))
    return { client, probe }
  }

  it('signs the student out with the session-ended notice on a SIGNED_OUT this tab did not start (refresh refused, or another tab)', async () => {
    const { client, probe } = await signedIn()
    act(() => client.emit({ event: 'SIGNED_OUT' }))
    expect(probe()).toBe('anonymous|session-ended')
  })

  it('signs the student out when a token read finds the session refused', async () => {
    const { client, probe } = await signedIn()
    client.tokenResult = { kind: 'ended' }
    await act(async () => expect(await seen.auth.getAccessToken()).toBeNull())
    expect(probe()).toBe('anonymous|session-ended')
  })

  it('keeps the student signed in and throws a safe error when the provider is unreachable', async () => {
    const { client, probe } = await signedIn()
    client.tokenResult = { kind: 'unavailable' }
    await expect(seen.auth.getAccessToken()).rejects.toThrow(TOKEN_UNAVAILABLE)
    expect(probe()).toBe('authenticated:student.a@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it('returns the current token for the signed-in student', async () => {
    await signedIn()
    expect(await seen.auth.getAccessToken()).toBe(`test-only-token-${STUDENT_A.id}`)
  })

  it('keeps the token when the same student’s details update during the call', async () => {
    const { client, probe } = await signedIn()
    const pending = deferred<ReturnType<typeof session>>()
    client.getAccessToken.mockImplementationOnce(() => pending.promise)
    let token!: Promise<string | null>
    act(() => { token = seen.auth.getAccessToken() })
    act(() => client.emit({ event: 'USER_UPDATED', user: { ...STUDENT_A, email: 'renamed.a@tcu.edu' } }))
    expect(probe()).toBe('authenticated:renamed.a@tcu.edu')
    await act(async () => pending.resolve(session(STUDENT_A)))
    expect(await token).toBe(`test-only-token-${STUDENT_A.id}`)
  })

  it('returns no token when the signed-in student changes during the call', async () => {
    const { client } = await signedIn()
    const pending = deferred<ReturnType<typeof session>>()
    client.getAccessToken.mockImplementationOnce(() => pending.promise)
    let token!: Promise<string | null>
    act(() => { token = seen.auth.getAccessToken() })
    act(() => client.emit({ event: 'SIGNED_IN', user: STUDENT_B }))
    await act(async () => pending.resolve(session(STUDENT_A)))
    expect(await token).toBeNull()
  })

  it('never hands out a token for a different student than the one on screen', async () => {
    const { client, probe } = await signedIn()
    client.tokenResult = session(STUDENT_B)
    await act(async () => expect(await seen.auth.getAccessToken()).toBeNull())
    expect(probe()).toBe('authenticated:student.b@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })
})

describe('signing out', () => {
  it('clears the user before ending the session, then shows the signed-out notice (sign-out main)', async () => {
    const client = createTestAuthClient(session(STUDENT_A))
    client.signOutGate = deferred()
    const probe = mount(client)
    await waitFor(() => expect(seen.auth.state.status).toBe('authenticated'))
    let done!: Promise<void>
    act(() => { done = seen.auth.signOut() })
    // The screen is cleared while the provider call is still running.
    expect(probe()).toBe('anonymous|signed-out|settling')
    expect(client.signOutLocal).toHaveBeenCalledTimes(1)
    expect(await seen.auth.getAccessToken()).toBeNull()
    await act(async () => {
      client.signOutGate!.resolve()
      await done
    })
    expect(probe()).toBe('anonymous|signed-out')
    expect(client.stored).toBe(false)
  })

  it('ignores events for the old session while sign-out settles (sign-out settling)', async () => {
    const client = createTestAuthClient(session(STUDENT_A))
    client.signOutGate = deferred()
    const probe = mount(client)
    await waitFor(() => expect(seen.auth.state.status).toBe('authenticated'))
    act(() => { void seen.auth.signOut() })
    act(() => {
      client.emit({ event: 'TOKEN_REFRESHED', user: STUDENT_A })
      client.emit({ event: 'SIGNED_IN', user: STUDENT_A })
    })
    expect(probe()).toBe('anonymous|signed-out|settling')
    await act(async () => client.signOutGate!.resolve())
    expect(probe()).toBe('anonymous|signed-out')
  })

  it('refuses a sign-in while sign-out settles', async () => {
    const client = createTestAuthClient(session(STUDENT_A))
    client.signOutGate = deferred()
    mount(client)
    await waitFor(() => expect(seen.auth.state.status).toBe('authenticated'))
    act(() => { void seen.auth.signOut() })
    expect(await seen.internal.signIn(STUDENT_B.email!, 'test-only-password')).toEqual({ ok: false, reason: 'unavailable' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(client.signInWithPassword).not.toHaveBeenCalled()
  })

  it('shares one sign-out when called twice', async () => {
    const client = createTestAuthClient(session(STUDENT_A))
    mount(client)
    await waitFor(() => expect(seen.auth.state.status).toBe('authenticated'))
    await act(async () => { await Promise.all([seen.auth.signOut(), seen.auth.signOut()]) })
    expect(client.signOutLocal).toHaveBeenCalledTimes(1)
  })

  it('does nothing when already signed out, keeping the session-ended notice', async () => {
    const client = createTestAuthClient(session(STUDENT_A))
    const probe = mount(client)
    await waitFor(() => expect(seen.auth.state.status).toBe('authenticated'))
    act(() => client.emit({ event: 'SIGNED_OUT' }))
    // For example, the chat team's signOut() on a 401 after the session ended.
    await act(async () => { await seen.auth.signOut() })
    expect(probe()).toBe('anonymous|session-ended')
    expect(client.signOutLocal).not.toHaveBeenCalled()
  })
})

describe('signing in', () => {
  it('becomes authenticated with the signed-in student and clears the notice', async () => {
    const client = createTestAuthClient({ kind: 'ended' })
    client.signInResult = { ok: true, user: STUDENT_B }
    const probe = mount(client)
    await waitFor(() => expect(probe()).toBe('anonymous|session-ended'))
    await act(async () => { await seen.internal.signIn(STUDENT_B.email!, 'test-only-password') }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(probe()).toBe('authenticated:student.b@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it('refuses a sign-up while sign-out settles (sign-up settling)', async () => {
    const client = createTestAuthClient(session(STUDENT_A))
    client.signOutGate = deferred()
    client.signUpResult = { ok: true, user: STUDENT_B }
    const probe = mount(client)
    await waitFor(() => expect(seen.auth.state.status).toBe('authenticated'))
    act(() => { void seen.auth.signOut() })
    expect(await seen.internal.signUp(STUDENT_B.email!, 'test-only-password')).toEqual({ ok: false, reason: 'unavailable' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(client.signUp).not.toHaveBeenCalled()
    expect(probe()).toBe('anonymous|signed-out|settling')
  })

  it('becomes authenticated with the new student and clears the notice after sign-up (sign-up step 8)', async () => {
    const client = createTestAuthClient({ kind: 'ended' })
    client.signUpResult = { ok: true, user: STUDENT_B }
    const probe = mount(client)
    await waitFor(() => expect(probe()).toBe('anonymous|session-ended'))
    await act(async () => { await seen.internal.signUp(STUDENT_B.email!, 'test-only-password') }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(probe()).toBe('authenticated:student.b@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(client.stored).toBe(true)
  })

  it('shows the new student once, whether SIGNED_IN or the sign-up result arrives first', async () => {
    const client = createTestAuthClient({ kind: 'none' })
    const pending = deferred<{ ok: true; user: typeof STUDENT_B }>()
    client.signUpResult = pending
    const renders: string[] = []
    function Recorder() {
      const { state } = useAuth()
      renders.push(state.status === 'authenticated' ? `${state.user.id}` : state.status)
      return null
    }
    render(<AuthProvider client={client}><Recorder /><Probe /></AuthProvider>)
    await waitFor(() => expect(seen.auth.state.status).toBe('anonymous'))
    let done!: Promise<unknown>
    act(() => { done = seen.internal.signUp(STUDENT_B.email!, 'test-only-password') }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    // The event arrives before the result, as with the SDK.
    act(() => client.emit({ event: 'SIGNED_IN', user: STUDENT_B }))
    const authenticatedRenders = renders.length
    await act(async () => {
      pending.resolve({ ok: true, user: STUDENT_B })
      await done
    })
    expect(seen.auth.state).toEqual({ status: 'authenticated', user: STUDENT_B })
    // The second arrival changed nothing, so nothing re-rendered.
    expect(renders.length).toBe(authenticatedRenders)
  })

  it('stays anonymous with no event when the account is created without a session (sign-up 7e)', async () => {
    const client = createTestAuthClient({ kind: 'none' })
    client.signUpResult = { ok: false, reason: 'no-session' }
    const probe = mount(client)
    await waitFor(() => expect(probe()).toBe('anonymous'))
    expect(await seen.internal.signUp(STUDENT_B.email!, 'test-only-password')).toEqual({ ok: false, reason: 'no-session' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(probe()).toBe('anonymous')
    expect(client.stored).toBe(false)
  })

  it('follows a sign-in in another tab', async () => {
    const client = createTestAuthClient({ kind: 'none' })
    const probe = mount(client)
    await waitFor(() => expect(probe()).toBe('anonymous'))
    act(() => client.emit({ event: 'SIGNED_IN', user: STUDENT_A }))
    expect(probe()).toBe('authenticated:student.a@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })
})
