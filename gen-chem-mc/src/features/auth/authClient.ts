import { createClient, isAuthError, isAuthRetryableFetchError, isAuthWeakPasswordError, type Session, type User } from '@supabase/supabase-js'
import type { AuthUser } from '../../../shared/auth'

// The only browser module that imports the Supabase SDK (docs/design/acct.md).
// It maps every SDK result to an application outcome, so no SDK message
// reaches the screen.

export const AUTH_STORAGE_KEY = 'neocortex-auth'

// Must match the Supabase project's minimum password length (acct.md setup
// checklist). Code cannot keep the two in sync.
export const MIN_PASSWORD_LENGTH = 8

export interface ProfileNames { firstName: string; lastName: string }
export type ProfileResult = { ok: true; user: AuthUser } | { ok: false; reason: 'unavailable' | 'session-ended' }

export type SignInResult =
  | { ok: true; user: AuthUser }
  | { ok: false; reason: 'invalid-credentials' | 'email-not-confirmed' | 'unavailable' | 'rate-limited' }

// 'no-session' means the account was created but no session was returned
// (sign-up 7e). 'weak-password' carries the provider's reasons (sign-up 7b).
export type SignUpResult =
  | { ok: true; user: AuthUser }
  | { ok: false; reason: 'weak-password'; weakReasons: string[] }
  | { ok: false; reason: 'already-registered' | 'unavailable' | 'rate-limited' }
  | { ok: false; reason: 'no-session' }

// 'ended' means the identity provider refused the stored session and the SDK
// removed it (sign-in 1b). 'unavailable' means it could not be reached and the
// stored session was kept (sign-in 1c).
export type SessionResult =
  | { kind: 'session'; user: AuthUser; accessToken: string }
  | { kind: 'none' }
  | { kind: 'ended' }
  | { kind: 'unavailable' }

export type AuthChange =
  | { event: 'SIGNED_IN' | 'TOKEN_REFRESHED' | 'USER_UPDATED'; user: AuthUser }
  | { event: 'SIGNED_OUT' }

export interface AuthClient {
  signInWithPassword(email: string, password: string): Promise<SignInResult>
  signUp(email: string, password: string, names?: ProfileNames): Promise<SignUpResult>
  completeProfile(firstName: string, lastName: string): Promise<ProfileResult>
  restoreSession(): Promise<SessionResult>
  getAccessToken(): Promise<SessionResult>
  signOutLocal(): Promise<void>
  clearLocalSession(): void
  onChange(listener: (change: AuthChange) => void): () => void
}

export interface AuthClientOptions {
  url: string
  publishableKey: string
  storage?: Storage
  requestTimeoutMs?: number
  sessionTimeoutMs?: number
  signOutTimeoutMs?: number
  fetch?: typeof fetch
}

const TIMED_OUT = Symbol('timed out')

function withDeadline<T>(work: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<typeof TIMED_OUT>((resolve) => { timer = setTimeout(() => resolve(TIMED_OUT), ms) })
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer))
}

function profileUser(user: User): AuthUser {
  const name = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 100 ? value.trim() : undefined
  const firstName = name(user.user_metadata?.first_name)
  const lastName = name(user.user_metadata?.last_name)
  return { id: user.id, email: user.email ?? null, ...(firstName ? { firstName } : {}), ...(lastName ? { lastName } : {}) }
}
function toUser(session: Session): AuthUser { return profileUser(session.user) }

function sessionFailure(error: unknown): SessionResult {
  return isAuthError(error) && !isAuthRetryableFetchError(error) ? { kind: 'ended' } : { kind: 'unavailable' }
}

function signInFailure(error: unknown): SignInResult {
  if (!isAuthError(error) || isAuthRetryableFetchError(error)) return { ok: false, reason: 'unavailable' }
  if (error.status === 429 || error.code === 'over_request_rate_limit') return { ok: false, reason: 'rate-limited' }
  if (error.code === 'email_not_confirmed') return { ok: false, reason: 'email-not-confirmed' }
  if (error.status !== undefined && error.status >= 400 && error.status < 500) return { ok: false, reason: 'invalid-credentials' }
  return { ok: false, reason: 'unavailable' }
}

// Separate from signInFailure, which treats every 4xx as wrong credentials.
function signUpFailure(error: unknown): SignUpResult {
  if (!isAuthError(error) || isAuthRetryableFetchError(error)) return { ok: false, reason: 'unavailable' }
  if (error.status === 429 || error.code === 'over_request_rate_limit') return { ok: false, reason: 'rate-limited' }
  if (error.code === 'user_already_exists' || error.code === 'email_exists') return { ok: false, reason: 'already-registered' }
  if (isAuthWeakPasswordError(error)) return { ok: false, reason: 'weak-password', weakReasons: [...error.reasons] }
  // Anything else, for example signup_disabled, gets 7c's message.
  return { ok: false, reason: 'unavailable' }
}

export function createAuthClient(options: AuthClientOptions): AuthClient & { dispose(): Promise<void> } {
  const storage = options.storage ?? window.localStorage
  const requestTimeoutMs = options.requestTimeoutMs ?? 10_000
  const sessionTimeoutMs = options.sessionTimeoutMs ?? 10_000
  const signOutTimeoutMs = options.signOutTimeoutMs ?? 5_000
  const baseFetch = options.fetch ?? ((input, init) => fetch(input, init))

  // Every Auth request is bounded. An abort surfaces as the SDK's retryable
  // fetch error, which keeps the stored session (sign-in 1c, not 1b).
  const timedFetch: typeof fetch = (input, init) => {
    const timeout = AbortSignal.timeout(requestTimeoutMs)
    return baseFetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout })
  }

  // The SDK refreshes an expired stored session while it starts, before the
  // first restore runs, and removes it if the refresh is refused. Remember that
  // a session was stored so that restore can still report 1b, not step 2.
  let storedAtStartup = storage.getItem(AUTH_STORAGE_KEY) !== null

  const supabase = createClient(options.url, options.publishableKey, {
    auth: { storage, storageKey: AUTH_STORAGE_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    global: { fetch: timedFetch },
  })

  async function readSession(): Promise<SessionResult> {
    try {
      const result = await withDeadline(supabase.auth.getSession(), sessionTimeoutMs)
      if (result === TIMED_OUT) return { kind: 'unavailable' }
      const { data, error } = result
      if (data.session) return { kind: 'session', user: toUser(data.session), accessToken: data.session.access_token }
      return error ? sessionFailure(error) : { kind: 'none' }
    } catch (error) {
      return sessionFailure(error)
    }
  }

  function clearLocalSession() {
    const keys: string[] = []
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i)
      if (key?.startsWith(AUTH_STORAGE_KEY)) keys.push(key)
    }
    for (const key of keys) storage.removeItem(key)
  }

  return {
    async signInWithPassword(email, password) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password })
        if (error || !data.session) return signInFailure(error)
        storedAtStartup = false
        return { ok: true, user: toUser(data.session) }
      } catch (error) {
        return signInFailure(error)
      }
    },

    // UC-ACCT-sign-up steps 6-7. The SDK stores a returned session and emits
    // SIGNED_IN before this resolves. Names are display metadata, never authorization.
    async signUp(email, password, names) {
      try {
        const { data, error } = await supabase.auth.signUp({ email, password, ...(names ? { options: { data: { first_name: names.firstName.trim(), last_name: names.lastName.trim() } } } : {}) })
        if (error) return signUpFailure(error)
        if (!data.session) return { ok: false, reason: 'no-session' }
        storedAtStartup = false
        return { ok: true, user: toUser(data.session) }
      } catch (error) {
        return signUpFailure(error)
      }
    },

    async completeProfile(firstName, lastName) {
      const first = firstName.trim()
      const last = lastName.trim()
      if (!first || !last || first.length > 100 || last.length > 100) return { ok: false, reason: 'unavailable' }
      try {
        const { data, error } = await supabase.auth.updateUser({ data: { first_name: first, last_name: last } })
        if (error || !data.user) return { ok: false, reason: isAuthError(error) && (error.status === 401 || error.status === 403) ? 'session-ended' : 'unavailable' }
        const user = profileUser(data.user)
        return user.firstName && user.lastName ? { ok: true, user } : { ok: false, reason: 'unavailable' }
      } catch { return { ok: false, reason: 'unavailable' } }
    },

    // Repeatable: React may restore twice on mount, and both must report 1b.
    async restoreSession() {
      const result = await readSession()
      return result.kind === 'none' && storedAtStartup ? { kind: 'ended' } : result
    },

    getAccessToken: readSession,

    // Ends this device's session (sign-out step 3). If the SDK fails, throws,
    // or takes too long, the stored session is removed directly (3a1).
    async signOutLocal() {
      storedAtStartup = false
      try {
        const result = await withDeadline(supabase.auth.signOut({ scope: 'local' }), signOutTimeoutMs)
        if (result === TIMED_OUT || result.error) clearLocalSession()
      } catch {
        clearLocalSession()
      }
    },

    clearLocalSession,

    onChange(listener) {
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') listener({ event })
        else if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') && session) {
          listener({ event, user: toUser(session) })
        }
      })
      // The SDK broadcasts its own sign-outs to other tabs. A session removed
      // by clearLocalSession() reaches them only through this storage event.
      const onStorage = (event: StorageEvent) => {
        if (event.storageArea !== storage) return
        if (event.key === null || (event.key === AUTH_STORAGE_KEY && event.newValue === null)) listener({ event: 'SIGNED_OUT' })
      }
      window.addEventListener('storage', onStorage)
      return () => {
        data.subscription.unsubscribe()
        window.removeEventListener('storage', onStorage)
      }
    },

    dispose: () => supabase.auth.dispose(),
  }
}

let appClient: AuthClient | null | undefined

// The application's client, or null when the public Supabase settings are
// missing (the provider then reports sign-in as not configured).
export function getAuthClient(): AuthClient | null {
  if (appClient === undefined) {
    const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
    const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
    appClient = url && publishableKey ? createAuthClient({ url, publishableKey }) : null
  }
  return appClient
}
