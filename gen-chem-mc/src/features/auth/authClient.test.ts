import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AUTH_STORAGE_KEY, createAuthClient, type AuthChange } from './authClient'

// Runs the pinned supabase-js against a replaced transport (8.2.10), so these
// tests also guard the SDK behaviors the account design relies on.

const URL_BASE = 'https://test-only.supabase.co'
const STUDENT = { id: '0b6f3c1e-8f1a-4c2d-9e3b-5a7d9c1f2e4a', email: 'student@tcu.edu' } // ggignore: fabricated auth fixture; mocked transport, no live credentials

class MemoryStorage implements Storage {
  private items = new Map<string, string>()
  get length() { return this.items.size }
  clear() { this.items.clear() }
  getItem(key: string) { return this.items.get(key) ?? null }
  key(index: number) { return [...this.items.keys()][index] ?? null }
  removeItem(key: string) { this.items.delete(key) }
  setItem(key: string, value: string) { this.items.set(key, String(value)) }
}

function session(expiresInSeconds: number, token = 'test-only-access') { // ggignore: fabricated auth fixture; mocked transport, no live credentials
  const now = Math.floor(Date.now() / 1000)
  return {
    access_token: token,
    refresh_token: 'test-only-refresh', // ggignore: fabricated auth fixture; mocked transport, no live credentials
    token_type: 'bearer',
    expires_in: expiresInSeconds,
    expires_at: now + expiresInSeconds,
    user: { id: STUDENT.id, email: STUDENT.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-11-01T00:00:00Z' },
  }
}

type Responder = (url: URL, init?: RequestInit) => Promise<Response>
const failNetwork: Responder = () => Promise.reject(new TypeError('test-only network failure'))
const hang: Responder = (_, init) => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)))
const apiError = (status: number, code?: string): Responder => async () => Response.json({ error_code: code, msg: 'test-only SDK message' }, { status })

const clients: { dispose(): Promise<void> }[] = []
let storage: MemoryStorage
let respond: Responder
let requests: URL[]

beforeEach(() => {
  storage = new MemoryStorage()
  requests = []
  respond = failNetwork
})

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.dispose()))
  vi.useRealTimers()
})

function setup(options: { sessionTimeoutMs?: number; requestTimeoutMs?: number; signOutTimeoutMs?: number; store?: Storage } = {}) {
  const client = createAuthClient({
    url: URL_BASE,
    publishableKey: 'test-only-publishable', // ggignore: fabricated auth fixture; mocked transport, no live credentials
    storage: options.store ?? storage,
    sessionTimeoutMs: options.sessionTimeoutMs ?? 2000,
    requestTimeoutMs: options.requestTimeoutMs ?? 2000,
    signOutTimeoutMs: options.signOutTimeoutMs ?? 2000,
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input))
      requests.push(url)
      return respond(url, init)
    },
  })
  clients.push(client)
  const changes: AuthChange[] = []
  client.onChange((change) => changes.push(change))
  return { client, changes }
}

function store(value: unknown) {
  storage.setItem(AUTH_STORAGE_KEY, JSON.stringify(value))
}

describe('restoring a stored session', () => {
  it('restores a valid stored session without contacting the provider (sign-in 1a)', async () => {
    store(session(3600))
    const { client } = setup()
    expect(await client.restoreSession()).toEqual({ kind: 'session', user: STUDENT, accessToken: 'test-only-access' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(requests).toEqual([])
  })

  it('reports no session when none is stored (sign-in step 2)', async () => {
    const { client } = setup()
    expect(await client.restoreSession()).toEqual({ kind: 'none' })
  })

  it('clears a session whose refresh the provider refuses (sign-in 1b)', async () => {
    store(session(-60))
    respond = apiError(400, 'refresh_token_not_found')
    const { client, changes } = setup()
    expect(await client.restoreSession()).toEqual({ kind: 'ended' })
    expect(storage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    expect(changes).toContainEqual({ event: 'SIGNED_OUT' })
    // React may restore twice on mount; the second restore still reports 1b.
    expect(await client.restoreSession()).toEqual({ kind: 'ended' })
  })

  it('reports no session after this device signs out, even if one was stored at start-up', async () => {
    store(session(3600))
    respond = async () => new Response(null, { status: 204 })
    const { client } = setup()
    await client.signOutLocal()
    expect(await client.restoreSession()).toEqual({ kind: 'none' })
  })

  it.each<[string, Responder]>([
    ['a timeout', hang],
    ['a network failure', failNetwork],
    ['a 500', apiError(500)],
    ['a 503', apiError(503)],
  ])('keeps the stored session after %s (sign-in 1c, not 1b)', async (_, responder) => {
    store(session(-60))
    respond = responder
    const { client, changes } = setup({ requestTimeoutMs: 50, sessionTimeoutMs: 300 })
    expect(await client.restoreSession()).toEqual({ kind: 'unavailable' })
    expect(JSON.parse(storage.getItem(AUTH_STORAGE_KEY) ?? 'null')).toMatchObject({ refresh_token: 'test-only-refresh' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(changes).not.toContainEqual({ event: 'SIGNED_OUT' })
  })

  it('restores the kept session on a later retry once the provider answers (sign-in 1c1)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    store(session(-60))
    respond = failNetwork
    const { client } = setup({ requestTimeoutMs: 50, sessionTimeoutMs: 300 })
    expect(await client.restoreSession()).toEqual({ kind: 'unavailable' })
    // The SDK keeps retrying a failed refresh with backoff for 30 s of its
    // clock, then reuses the failure for 60 s before trying again.
    vi.setSystemTime(Date.now() + 31_000)
    await new Promise((done) => setTimeout(done, 1500))
    expect(await client.restoreSession()).toEqual({ kind: 'unavailable' })
    respond = async (url) => url.pathname === '/auth/v1/token' ? Response.json(session(3600, 'test-only-refreshed')) : Response.json({}) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(await client.restoreSession()).toEqual({ kind: 'unavailable' })
    vi.setSystemTime(Date.now() + 61_000)
    expect(await client.restoreSession()).toEqual({ kind: 'session', user: STUDENT, accessToken: 'test-only-refreshed' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(JSON.parse(storage.getItem(AUTH_STORAGE_KEY) ?? 'null')).toMatchObject({ access_token: 'test-only-refreshed' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })
})

describe('signing in', () => {
  it('stores the session and announces the student on success (sign-in steps 7, 8)', async () => {
    respond = async () => Response.json(session(3600))
    const { client, changes } = setup()
    expect(await client.signInWithPassword('student@tcu.edu', 'test-only-password')).toEqual({ ok: true, user: STUDENT }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(storage.getItem(AUTH_STORAGE_KEY)).not.toBeNull()
    expect(changes).toContainEqual({ event: 'SIGNED_IN', user: STUDENT })
    expect(requests[0].searchParams.get('grant_type')).toBe('password')
  })

  it.each<[string, Responder, string]>([
    ['wrong credentials', apiError(400, 'invalid_credentials'), 'invalid-credentials'],
    ['an unconfirmed email', apiError(400, 'email_not_confirmed'), 'email-not-confirmed'],
    ['a 429', apiError(429, 'over_request_rate_limit'), 'rate-limited'],
    ['a network failure', failNetwork, 'unavailable'],
    ['a timeout', hang, 'unavailable'],
    ['a 500', apiError(500), 'unavailable'],
  ])('maps %s to an application outcome and stores nothing', async (_, responder, reason) => {
    respond = responder
    const { client } = setup({ requestTimeoutMs: 50 })
    expect(await client.signInWithPassword('student@tcu.edu', 'test-only-password')).toEqual({ ok: false, reason }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(storage.length).toBe(0)
  })
})

describe('signing up', () => {
  const weakPassword = (reasons: string[]): Responder => async () =>
    Response.json({ error_code: 'weak_password', msg: 'test-only SDK message', weak_password: { reasons } }, { status: 422 })

  it('stores the session and announces the student when the account is created (sign-up steps 6-8)', async () => {
    respond = async () => Response.json(session(3600))
    const { client, changes } = setup()
    expect(await client.signUp('student@tcu.edu', 'test-only-password')).toEqual({ ok: true, user: STUDENT }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(storage.getItem(AUTH_STORAGE_KEY)).not.toBeNull()
    expect(changes).toContainEqual({ event: 'SIGNED_IN', user: STUDENT })
    expect(requests.map((url) => url.pathname)).toEqual(['/auth/v1/signup'])
    // No redirect URL is sent.
    expect(requests[0].searchParams.get('redirect_to')).toBeNull()
  })

  it('sends only the email and password, with no user metadata', async () => {
    let body: Record<string, unknown> = {}
    respond = async (_, init) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>
      return Response.json(session(3600))
    }
    const { client } = setup()
    await client.signUp('student@tcu.edu', 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(body).toMatchObject({ email: 'student@tcu.edu', password: 'test-only-password', data: {} }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it('reports an account created without a session, storing nothing and announcing nothing (sign-up 7e)', async () => {
    respond = async () => Response.json(session(3600).user)
    const { client, changes } = setup()
    expect(await client.signUp('student@tcu.edu', 'test-only-password')).toEqual({ ok: false, reason: 'no-session' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(storage.length).toBe(0)
    expect(changes).toEqual([])
  })

  it('maps a weak password to weak-password with the provider’s reasons (sign-up 7b)', async () => {
    respond = weakPassword(['length', 'pwned'])
    const { client } = setup()
    expect(await client.signUp('student@tcu.edu', 'test-only-password')).toEqual({ ok: false, reason: 'weak-password', weakReasons: ['length', 'pwned'] }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(storage.length).toBe(0)
  })

  it.each<[string, Responder, string]>([
    ['user_already_exists', apiError(422, 'user_already_exists'), 'already-registered'],
    ['email_exists', apiError(422, 'email_exists'), 'already-registered'],
    ['a 429', apiError(429, 'over_request_rate_limit'), 'rate-limited'],
    ['over_request_rate_limit without a 429', apiError(400, 'over_request_rate_limit'), 'rate-limited'],
    ['a network failure', failNetwork, 'unavailable'],
    ['a timeout', hang, 'unavailable'],
    ['a 503', apiError(503), 'unavailable'],
    ['a 500', apiError(500), 'unavailable'],
    ['signup_disabled', apiError(422, 'signup_disabled'), 'unavailable'],
    ['email_address_invalid', apiError(400, 'email_address_invalid'), 'unavailable'],
  ])('maps %s to an application outcome and stores nothing (sign-up 7a, 7c, 7d)', async (_, responder, reason) => {
    respond = responder
    const { client, changes } = setup({ requestTimeoutMs: 50 })
    expect(await client.signUp('student@tcu.edu', 'test-only-password')).toEqual({ ok: false, reason }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(storage.length).toBe(0)
    expect(changes).toEqual([])
  })
})

describe('signing out', () => {
  it('ends the session with the provider and removes it (sign-out step 3)', async () => {
    store(session(3600))
    respond = async () => new Response(null, { status: 204 })
    const { client, changes } = setup()
    await client.signOutLocal()
    expect(requests.map((url) => url.pathname)).toContain('/auth/v1/logout')
    expect(storage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    expect(changes).toContainEqual({ event: 'SIGNED_OUT' })
  })

  it('falls back to removing the stored session when the SDK sign-out cannot finish (sign-out 3a1)', async () => {
    // An expired session makes the SDK refresh before signing out. With the
    // provider unreachable that refresh hangs, so only the fallback can have
    // cleared storage when signOutLocal() returns.
    store(session(-60))
    storage.setItem(`${AUTH_STORAGE_KEY}-code-verifier`, 'test-only-verifier')
    storage.setItem(`${AUTH_STORAGE_KEY}-user`, '{}')
    storage.setItem('unrelated-setting', 'kept')
    respond = hang
    const { client } = setup({ requestTimeoutMs: 10_000, signOutTimeoutMs: 100 })
    await client.signOutLocal()
    expect(requests.map((url) => url.pathname)).not.toContain('/auth/v1/logout')
    expect(storage.getItem(AUTH_STORAGE_KEY)).toBeNull()
    expect(storage.getItem(`${AUTH_STORAGE_KEY}-code-verifier`)).toBeNull()
    expect(storage.getItem(`${AUTH_STORAGE_KEY}-user`)).toBeNull()
    expect(storage.getItem('unrelated-setting')).toBe('kept')
  })

  // The SDK itself clears a valid session before its network call; these
  // guard that pinned-version behavior, not the fallback.
  it.each<[string, Responder]>([['a network failure', failNetwork], ['a timeout', hang]])(
    'removes every stored entry under the key after %s (sign-out 3a, SDK path)', async (_, responder) => {
      store(session(3600))
      storage.setItem(`${AUTH_STORAGE_KEY}-code-verifier`, 'test-only-verifier')
      storage.setItem(`${AUTH_STORAGE_KEY}-user`, '{}')
      storage.setItem('unrelated-setting', 'kept')
      respond = responder
      const { client } = setup({ requestTimeoutMs: 50, signOutTimeoutMs: 200 })
      await client.signOutLocal()
      expect(storage.getItem(AUTH_STORAGE_KEY)).toBeNull()
      expect(storage.getItem(`${AUTH_STORAGE_KEY}-code-verifier`)).toBeNull()
      expect(storage.getItem(`${AUTH_STORAGE_KEY}-user`)).toBeNull()
      expect(storage.getItem('unrelated-setting')).toBe('kept')
      // A reload finds no session.
      expect(await setup().client.restoreSession()).toEqual({ kind: 'none' })
    },
  )

  it('reports a sign-out from another tab that removed the stored key (sign-out, any step)', async () => {
    window.localStorage.clear()
    const { changes } = setup({ store: window.localStorage })
    window.dispatchEvent(new StorageEvent('storage', { key: AUTH_STORAGE_KEY, oldValue: '{}', newValue: null, storageArea: window.localStorage }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated-setting', newValue: null, storageArea: window.localStorage }))
    expect(changes).toEqual([{ event: 'SIGNED_OUT' }])
  })
})


describe('profile names in Supabase Auth metadata', () => {
  const metadata = { first_name: 'Jordan', last_name: 'Student' }
  const named = { ...STUDENT, firstName: 'Jordan', lastName: 'Student' }

  it('sends trimmed signup names as metadata and restores them with the stored session', async () => {
    let payload: unknown
    respond = async (_, init) => {
      payload = JSON.parse(String(init?.body))
      const value = session(3600)
      return Response.json({ ...value, user: { ...value.user, user_metadata: metadata } })
    }
    const { client } = setup()
    expect(await client.signUp(STUDENT.email, 'test-only-password', { firstName: ' Jordan ', lastName: ' Student ' })).toEqual({ ok: true, user: named }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(payload).toMatchObject({ data: metadata })
    expect(await client.restoreSession()).toMatchObject({ kind: 'session', user: named })
  })

  it('updates names on the signed-in user and persists them for the next restore', async () => {
    const value = session(3600)
    store(value)
    let payload: unknown
    respond = async (url, init) => {
      expect(url.pathname).toBe('/auth/v1/user')
      expect(init?.method).toBe('PUT')
      payload = JSON.parse(String(init?.body))
      return Response.json({ ...value.user, user_metadata: metadata })
    }
    const { client, changes } = setup()
    expect(await client.completeProfile(' Jordan ', ' Student ')).toEqual({ ok: true, user: named })
    expect(payload).toMatchObject({ data: metadata })
    expect(changes).toContainEqual({ event: 'USER_UPDATED', user: named })
    expect(await client.restoreSession()).toMatchObject({ kind: 'session', user: named })
  })

  it.each([401, 403, 500])('maps a profile update HTTP %s without exposing provider messages', async (status) => {
    store(session(3600))
    respond = apiError(status)
    const { client } = setup()
    expect(await client.completeProfile('Jordan', 'Student')).toEqual({ ok: false, reason: status === 500 ? 'unavailable' : 'session-ended' })
  })

  it('rejects blank or oversized profile names without contacting Supabase', async () => {
    store(session(3600))
    const { client } = setup()
    for (const [first, last] of [[' ', 'Student'], ['Jordan', ''], ['x'.repeat(101), 'Student']]) {
      expect(await client.completeProfile(first, last)).toEqual({ ok: false, reason: 'unavailable' })
    }
    expect(requests).toEqual([])
  })

  it('omits malformed metadata so an existing user must complete the profile', async () => {
    const value = session(3600)
    store({ ...value, user: { ...value.user, user_metadata: { first_name: 42, last_name: 'x'.repeat(101) } } })
    const { client } = setup()
    expect(await client.restoreSession()).toMatchObject({ kind: 'session', user: STUDENT })
  })
})
