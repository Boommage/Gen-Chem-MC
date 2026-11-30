import { createClient, isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js'
import type { AuthUser } from '../../shared/auth.ts'
import { isTcuEmail, normalizeEmail } from '../../shared/tcuEmail.ts'
import type { WorkerEnv } from '../env.ts'
import { failure } from '../http.ts'

// Verifies the student's Supabase access token locally against the project's
// asymmetric signing keys (docs/design/acct.md, "Server verification uses
// getClaims()"). Nothing here is logged: see AGENTS.md and the PR follow-up
// about adding auth events to the logUsage allowlist.

const ALLOWED_ALGORITHMS = new Set(['ES256', 'RS256'])
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const JWKS_PATH = '/auth/v1/.well-known/jwks.json'
const JWKS_TIMEOUT_MS = 5000

// One client per project. Each holds only the public signing keys it caches,
// never a session, user, or token, so no request's identity is shared state.
const clients = new Map<string, SupabaseClient>()

function unauthorized() {
  return failure('UNAUTHORIZED', 'Your session is no longer valid. Sign in again.', 401)
}

function unavailable() {
  return failure('AUTH_UNAVAILABLE', 'Sign-in could not be checked. Please retry.', 503)
}

// The SDK falls back to a network getUser() call when it cannot find a signing
// key. This fetch serves only the JWKS endpoint and refuses everything else, so
// that fallback answers "not authorized" without the token leaving the Worker.
// A failed or slow JWKS fetch throws, which the SDK reports as a retryable
// fetch error (503 below).
async function keysOnlyFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.pathname !== JWKS_PATH) {
    return Response.json({ code: 'not_allowed', msg: 'Not allowed.' }, { status: 401 })
  }
  const response = await fetch(input, { ...init, signal: AbortSignal.timeout(JWKS_TIMEOUT_MS) })
  if (!response.ok) throw new Error('Signing keys are unavailable.')
  return response
}

function clientFor(url: string, key: string) {
  const id = `${url}\n${key}`
  let client = clients.get(id)
  if (!client) {
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: keysOnlyFetch },
    })
    clients.set(id, client)
  }
  return client
}

function decodeSegment(segment: string): unknown {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  const bytes = Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')), (c) => c.charCodeAt(0))
  return JSON.parse(new TextDecoder().decode(bytes))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Reads the header and payload before the SDK does, so a malformed token is a
// 401 rather than an unexpected error, and so only asymmetric tokens with a
// key ID reach getClaims().
function readToken(token: string): { header: Record<string, unknown>; payload: Record<string, unknown> } | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const header = decodeSegment(parts[0])
    const payload = decodeSegment(parts[1])
    return isRecord(header) && isRecord(payload) ? { header, payload } : null
  } catch {
    return null
  }
}

function hasAudience(aud: unknown) {
  return aud === 'authenticated' || (Array.isArray(aud) && aud.includes('authenticated'))
}

export async function requireUser(request: Request, env: WorkerEnv): Promise<AuthUser | Response> {
  const projectUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, '')
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY?.trim()
  if (!projectUrl || !publishableKey) {
    return failure('AUTH_NOT_CONFIGURED', 'Sign-in is not configured for saved conversations.', 503)
  }

  const authorization = request.headers.get('Authorization') ?? ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  const decoded = token ? readToken(token) : null
  if (!decoded) return unauthorized()
  const { alg, kid } = decoded.header
  if (typeof alg !== 'string' || !ALLOWED_ALGORITHMS.has(alg) || typeof kid !== 'string' || !kid) {
    return unauthorized()
  }

  let claims: Record<string, unknown>
  try {
    const { data, error } = await clientFor(projectUrl, publishableKey).auth.getClaims(token)
    if (error) {
      return isAuthRetryableFetchError(error) || error.name === 'AuthUnknownError' ? unavailable() : unauthorized()
    }
    if (!data || !isRecord(data.claims)) return unauthorized()
    claims = data.claims
  } catch (error) {
    // A failed key fetch is returned above, not thrown. A throw here comes from
    // importing the key or verifying the signature, for example an alg that
    // does not match the signing key, so the token is refused.
    return isAuthRetryableFetchError(error) ? unavailable() : unauthorized()
  }

  const { iss, aud, role, sub, is_anonymous: isAnonymous, email } = claims
  if (iss !== `${projectUrl}/auth/v1` || !hasAudience(aud) || role !== 'authenticated'
    || typeof sub !== 'string' || !UUID.test(sub) || isAnonymous === true
    || typeof email !== 'string' || !isTcuEmail(email)) {
    return unauthorized()
  }
  return { id: sub, email: normalizeEmail(email) }
}
