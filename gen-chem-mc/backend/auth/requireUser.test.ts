// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import type { WorkerEnv } from '../env.ts'
import { requireUser } from './requireUser.ts'
import { createSigner, STUDENT_ID, studentClaims, testProjectUrl, unsignedToken, type TestSigner } from './testTokens.ts'

// UC-ACCT-sign-in, any step after 8: the server verifies every saved-data
// request's access token and refuses one it cannot trust.

let logSpies: MockInstance[] = []
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  logSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}))
})

afterEach(() => {
  // AGENTS.md: requireUser logs nothing, not even refusals.
  for (const spy of logSpies) expect(spy).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function setup(keys?: () => Promise<Response>) {
  const projectUrl = testProjectUrl()
  const signer = await createSigner('test-only-key')
  fetchMock = vi.fn(keys ?? (async () => Response.json({ keys: [signer.jwk] })))
  vi.stubGlobal('fetch', fetchMock)
  const env = { SUPABASE_URL: projectUrl, SUPABASE_PUBLISHABLE_KEY: 'test-only-publishable' } as WorkerEnv
  return { projectUrl, signer, env }
}

function requestWith(token: string) {
  return new Request('https://coach.example/api/conversations', { headers: { Authorization: `Bearer ${token}` } })
}

async function expectRefusal(response: unknown, status: number, code: string) {
  expect(response).toBeInstanceOf(Response)
  const refusal = response as Response
  expect(refusal.status).toBe(status)
  expect(refusal.headers.get('Cache-Control')).toBe('no-store')
  const body = await refusal.json()
  expect(body).toEqual({ error: { code, message: expect.any(String) } })
  return body as { error: { message: string } }
}

function fetchedPaths() {
  return fetchMock.mock.calls.map(([input]) => new URL(input instanceof Request ? input.url : String(input)).pathname)
}

describe('requireUser', () => {
  it('returns the verified student from the token subject', async () => {
    const { projectUrl, signer, env } = await setup()
    const token = await signer.sign(studentClaims(projectUrl, { email: 'Student@TCU.edu' }))
    expect(await requireUser(requestWith(token), env)).toEqual({ id: STUDENT_ID, email: 'student@tcu.edu' })
    expect(fetchedPaths()).toEqual(['/auth/v1/.well-known/jwks.json'])
  })

  it('verifies later requests with the cached signing keys', async () => {
    const { projectUrl, signer, env } = await setup()
    const token = await signer.sign(studentClaims(projectUrl))
    await requireUser(requestWith(token), env)
    await requireUser(requestWith(token), env)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['HS256', { alg: 'HS256' }],
    ['none', { alg: 'none' }],
    ['a missing key ID', { kid: undefined }],
  ])('refuses a token signed with %s without any network call', async (_, header) => {
    const { projectUrl, env } = await setup()
    const token = unsignedToken(studentClaims(projectUrl), { alg: 'ES256', kid: 'test-only-key', ...header })
    await expectRefusal(await requireUser(requestWith(token), env), 401, 'UNAUTHORIZED')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('refuses a key it does not know without asking the Auth server about the token', async () => {
    const { projectUrl, env } = await setup()
    const stranger = await createSigner('test-only-other-key')
    await expectRefusal(await requireUser(requestWith(await stranger.sign(studentClaims(projectUrl))), env), 401, 'UNAUTHORIZED')
    expect(fetchedPaths()).toEqual(['/auth/v1/.well-known/jwks.json'])
  })

  it('refuses a bad signature', async () => {
    const { projectUrl, signer, env } = await setup()
    const forger: TestSigner = await createSigner(signer.kid)
    await expectRefusal(await requireUser(requestWith(await forger.sign(studentClaims(projectUrl))), env), 401, 'UNAUTHORIZED')
  })

  it('refuses a token whose algorithm was switched from the signing key’s', async () => {
    const { projectUrl, signer, env } = await setup()
    // A real key ID, but RS256 against an EC key: importing the key fails.
    const token = await signer.sign(studentClaims(projectUrl), { alg: 'RS256' })
    await expectRefusal(await requireUser(requestWith(token), env), 401, 'UNAUTHORIZED')
    expect(fetchedPaths()).toEqual(['/auth/v1/.well-known/jwks.json'])
  })

  it.each(['', 'not-a-token', 'a.b', 'a.b.c', '%%%.%%%.%%%'])('refuses a malformed token %j', async (token) => {
    const { env } = await setup()
    await expectRefusal(await requireUser(requestWith(token), env), 401, 'UNAUTHORIZED')
  })

  it.each<[string, (projectUrl: string) => Record<string, unknown>]>([
    ['an expired token', (url) => studentClaims(url, { exp: Math.floor(Date.now() / 1000) - 1 })],
    ['a token with no expiry', (url) => studentClaims(url, { exp: undefined })],
    ['the wrong issuer', () => studentClaims('https://test-only-elsewhere.supabase.co')],
    ['the wrong audience', (url) => studentClaims(url, { aud: 'anon' })],
    ['the wrong role', (url) => studentClaims(url, { role: 'anon' })],
    ['the service role', (url) => studentClaims(url, { role: 'service_role' })],
    ['a non-UUID subject', (url) => studentClaims(url, { sub: 'student-a' })],
    ['an anonymous user', (url) => studentClaims(url, { is_anonymous: true })],
    ['a non-TCU email', (url) => studentClaims(url, { email: 'student@gmail.com' })],
    ['a lookalike TCU domain', (url) => studentClaims(url, { email: 'student@my.tcu.edu' })],
    ['no email', (url) => studentClaims(url, { email: undefined })],
  ])('refuses %s', async (_, claims) => {
    const { projectUrl, signer, env } = await setup()
    const body = await expectRefusal(await requireUser(requestWith(await signer.sign(claims(projectUrl))), env), 401, 'UNAUTHORIZED')
    expect(body.error.message).toBe('Your session is no longer valid. Sign in again.')
  })

  it('accepts an audience list that includes authenticated', async () => {
    const { projectUrl, signer, env } = await setup()
    const token = await signer.sign(studentClaims(projectUrl, { aud: ['authenticated', 'other'] }))
    expect(await requireUser(requestWith(token), env)).toEqual({ id: STUDENT_ID, email: 'student@tcu.edu' })
  })

  it.each<[string, () => Promise<Response>]>([
    ['the network fails', () => Promise.reject(new TypeError('test-only network failure'))],
    ['Auth is paused or erroring', async () => new Response('paused', { status: 540 })],
    ['Auth answers 500', async () => Response.json({ msg: 'test-only' }, { status: 500 })],
  ])('reports Auth as unavailable when %s fetching signing keys', async (_, keys) => {
    const { projectUrl, signer, env } = await setup(keys)
    await expectRefusal(await requireUser(requestWith(await signer.sign(studentClaims(projectUrl))), env), 503, 'AUTH_UNAVAILABLE')
  })

  it.each([
    ['SUPABASE_URL', { SUPABASE_URL: undefined }],
    ['SUPABASE_PUBLISHABLE_KEY', { SUPABASE_PUBLISHABLE_KEY: '  ' }],
  ])('reports missing %s as not configured', async (_, missing) => {
    const { projectUrl, signer, env } = await setup()
    const token = await signer.sign(studentClaims(projectUrl))
    await expectRefusal(await requireUser(requestWith(token), { ...env, ...missing }), 503, 'AUTH_NOT_CONFIGURED')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('never puts the token, email, or claims in a response', async () => {
    const { projectUrl, signer, env } = await setup()
    const token = await signer.sign(studentClaims(projectUrl, { email: 'student@gmail.com' }))
    const text = await ((await requireUser(requestWith(token), env)) as Response).text()
    for (const secret of [token, 'student@gmail.com', STUDENT_ID, projectUrl]) expect(text).not.toContain(secret)
  })
})
