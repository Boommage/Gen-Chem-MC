import { vi } from 'vitest'
import type { AuthUser } from '../../../shared/auth'
import type { AuthChange, AuthClient, SessionResult, SignInResult, SignUpResult, ProfileResult } from './authClient'

// Test-only fake of the auth client (8.2.10: fabricated users, replaced
// Supabase transport). Each operation resolves when the test says so.

export const STUDENT_A: AuthUser = { id: '0b6f3c1e-8f1a-4c2d-9e3b-5a7d9c1f2e4a', email: 'student.a@tcu.edu', firstName: 'Alex', lastName: 'Student' } // ggignore: fabricated auth fixture; mocked transport, no live credentials
export const STUDENT_B: AuthUser = { id: '7d2e4f6a-1b3c-4d5e-8f9a-0b1c2d3e4f5a', email: 'student.b@tcu.edu', firstName: 'Blair', lastName: 'Student' } // ggignore: fabricated auth fixture; mocked transport, no live credentials

export interface Deferred<T> {
  promise: Promise<T>
  resolve(value: T): void
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

export function session(user: AuthUser, accessToken = `test-only-token-${user.id}`): SessionResult {
  return { kind: 'session', user, accessToken }
}

export function createTestAuthClient(initial: SessionResult = { kind: 'none' }) {
  const listeners = new Set<(change: AuthChange) => void>()
  let stored = initial.kind === 'session' || initial.kind === 'unavailable'
  const client = {
    restoreResults: [initial] as (SessionResult | Deferred<SessionResult>)[],
    signInResult: null as SignInResult | Deferred<SignInResult> | null,
    signUpResult: null as SignUpResult | Deferred<SignUpResult> | null,
    tokenResult: null as SessionResult | null,
    profileResult: null as ProfileResult | Deferred<ProfileResult> | null,
    signOutGate: null as Deferred<void> | null,
    get stored() { return stored },

    restoreSession: vi.fn(async (): Promise<SessionResult> => {
      const next = client.restoreResults.length > 1 ? client.restoreResults.shift()! : client.restoreResults[0]
      const result = 'promise' in next ? await next.promise : next
      if (result.kind === 'ended' || result.kind === 'none') stored = false
      return result
    }),
    signInWithPassword: vi.fn(async (): Promise<SignInResult> => {
      const next = client.signInResult ?? { ok: false, reason: 'invalid-credentials' }
      const result = 'promise' in next ? await next.promise : next
      if (result.ok) {
        stored = true
        client.emit({ event: 'SIGNED_IN', user: result.user })
      }
      return result
    }),
    // Like the SDK, a returned session is stored and SIGNED_IN fires before
    // the result resolves; any other outcome stores nothing and emits nothing.
    signUp: vi.fn(async (): Promise<SignUpResult> => {
      const next = client.signUpResult ?? { ok: false, reason: 'unavailable' }
      const result = 'promise' in next ? await next.promise : next
      if (result.ok) {
        stored = true
        client.emit({ event: 'SIGNED_IN', user: result.user })
      }
      return result
    }),
    completeProfile: vi.fn(async (firstName: string, lastName: string): Promise<ProfileResult> => {
      const initialUser = initial.kind === 'session' ? initial.user : STUDENT_A
      const next = client.profileResult ?? { ok: true, user: { ...initialUser, firstName, lastName } }
      const result = 'promise' in next ? await next.promise : next
      if (result.ok) {
        client.tokenResult = session(result.user)
        client.emit({ event: 'USER_UPDATED', user: result.user })
      }
      return result
    }),
    getAccessToken: vi.fn(async (): Promise<SessionResult> => {
      if (client.tokenResult) return client.tokenResult
      return client.restoreResults[0] && !('promise' in client.restoreResults[0]) ? client.restoreResults[0] : { kind: 'none' }
    }),
    signOutLocal: vi.fn(async () => {
      if (client.signOutGate) await client.signOutGate.promise
      stored = false
      client.emit({ event: 'SIGNED_OUT' })
    }),
    clearLocalSession: vi.fn(() => { stored = false }),
    onChange: vi.fn((listener: (change: AuthChange) => void) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    }),
    emit(change: AuthChange) {
      for (const listener of [...listeners]) listener(change)
    },
  }
  return client satisfies AuthClient
}

export type TestAuthClient = ReturnType<typeof createTestAuthClient>
