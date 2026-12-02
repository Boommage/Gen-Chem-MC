// Test-only helpers: generated signing keys and fabricated students (8.2.10).

let projectCount = 0

export function testProjectUrl() {
  projectCount += 1
  return `https://test-only-${projectCount}.supabase.co`
}

function base64url(bytes: Uint8Array | string) {
  const raw = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes
  return btoa(String.fromCharCode(...raw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export interface TestSigner {
  kid: string
  jwk: JsonWebKey & { kid: string; alg: string }
  sign(payload: Record<string, unknown>, header?: Record<string, unknown>): Promise<string>
}

export async function createSigner(kid: string): Promise<TestSigner> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid, alg: 'ES256' }
  return {
    kid,
    jwk,
    async sign(payload, header = {}) {
      const head = base64url(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid, ...header }))
      const body = base64url(JSON.stringify(payload))
      const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(`${head}.${body}`))
      return `${head}.${body}.${base64url(new Uint8Array(signature))}`
    },
  }
}

export function unsignedToken(payload: Record<string, unknown>, header: Record<string, unknown>) {
  return `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}.${base64url('test-only-signature')}`
}

export const STUDENT_ID = '0b6f3c1e-8f1a-4c2d-9e3b-5a7d9c1f2e4a'

export function studentClaims(projectUrl: string, overrides: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000)
  return {
    iss: `${projectUrl}/auth/v1`,
    aud: 'authenticated',
    role: 'authenticated',
    sub: STUDENT_ID,
    email: 'student@tcu.edu',
    is_anonymous: false,
    iat: now,
    exp: now + 3600,
    ...overrides,
  }
}
