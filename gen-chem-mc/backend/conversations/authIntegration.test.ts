// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import app from '../app.ts'
import type { WorkerEnv } from '../env.ts'
import { createSigner, studentClaims, testProjectUrl } from '../auth/testTokens.ts'
import { PNG_IMAGE } from '../../shared/imageFixtures.ts'
import { testDatabase } from './testDatabase.ts'

const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`
let storage: ReturnType<typeof testDatabase>
let env: WorkerEnv
let tokenA: string
let tokenB: string
let fetchKeys: ReturnType<typeof vi.fn>
let objects: Map<string, Uint8Array>
const first = (image = false) => ({ id: id(1), firstTurn: {
  clientTurnId: id(2), content: 'Help me plan my studying', ...(image ? { image: PNG_IMAGE } : {}),
} })
async function call(path = '', method = 'GET', body?: unknown, token = tokenA) {
  return app.fetch(new Request('https://coach.example/api/conversations' + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'X-Team-Token': 'test-only-team', 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }), env)
}
beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const project = testProjectUrl()
  const signer = await createSigner('test-only-chat-integration-key')
  fetchKeys = vi.fn(async () => Response.json({ keys: [signer.jwk] }))
  vi.stubGlobal('fetch', fetchKeys)
  tokenA = await signer.sign(studentClaims(project))
  tokenB = await signer.sign(studentClaims(project, { sub: id(99), email: 'other.student@tcu.edu' }))
  storage = testDatabase()
  objects = new Map()
  env = {
    SUPABASE_URL: project, SUPABASE_PUBLISHABLE_KEY: 'test-only-public',
    TEAM_API_TOKEN: 'test-only-team', DB: storage.db, CHAT_IMAGE_STORAGE_ENABLED: 'true',
    AI: { run: vi.fn(async (_model, input) => ({ choices: [{
      message: { content: input.max_completion_tokens === 64 ? 'Study planning' : 'What have you tried so far?' }, finish_reason: 'stop',
    }] })) },
    CHAT_IMAGES: {
      put: async (key: string, value: Uint8Array) => { objects.set(key, value); return {} },
      get: async (key: string) => {
        const bytes = objects.get(key)
        return bytes ? { size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) } : null
      },
      delete: async (key: string) => { objects.delete(key) },
    } as unknown as R2Bucket,
  }
})
afterEach(() => { storage.sqlite.close(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('the deployed composition verifies a student, saves the first turn and reopens it', async () => {
  expect((await call('', 'POST', first())).status).toBe(200)
  expect(await (await call()).json()).toMatchObject({ conversations: [{ id: id(1), title: 'Study planning' }] })
  expect(await (await call('/' + id(1) + '/messages')).json()).toMatchObject({
    messages: [{ role: 'user', content: 'Help me plan my studying' }, { role: 'assistant', content: 'What have you tried so far?' }],
  })
  const replay = await call('', 'POST', first())
  expect(replay.status).toBe(200)
  expect(env.AI.run).toHaveBeenCalledTimes(2) // reply and best-effort title; no extra inference on replay
})

it('another verified student cannot list, read, recover or write the first student’s chat', async () => {
  await call('', 'POST', first())
  expect(await (await call('', 'GET', undefined, tokenB)).json()).toEqual({ conversations: [], nextCursor: null })
  for (const suffix of ['/messages', '/turns/' + id(2)]) expect((await call('/' + id(1) + suffix, 'GET', undefined, tokenB)).status).toBe(404)
  expect((await call('/' + id(1) + '/turns', 'POST', { clientTurnId: id(3), content: 'Guessed chat ID' }, tokenB)).status).toBe(404)
  expect(storage.sqlite.prepare('SELECT COUNT(*) AS count FROM turns').get()?.count).toBe(1)
})

it('the real verifier also protects private image downloads', async () => {
  await call('', 'POST', first(true))
  const attachment = storage.sqlite.prepare('SELECT id FROM attachments').get()!
  const path = '/' + id(1) + '/attachments/' + attachment.id
  expect((await call(path, 'GET', undefined, tokenB)).status).toBe(404)
  const image = await call(path)
  expect(image.status).toBe(200)
  expect(image.headers.get('Content-Type')).toBe('image/png')
  expect(image.headers.get('Cache-Control')).toContain('no-store')
  expect((await image.arrayBuffer()).byteLength).toBeGreaterThan(0)
})

it('unsigned credentials and a team token alone never access storage or inference', async () => {
  storage.setFault(() => { throw new Error('Storage must not be touched') })
  expect((await call('', 'GET', undefined, 'test-only-team')).status).toBe(401)
  expect((await call('', 'POST', first(), 'malformed-test-token')).status).toBe(401)
  expect(fetchKeys).not.toHaveBeenCalled()
  expect(env.AI.run).not.toHaveBeenCalled()
})

it('a public-signing-key outage stays a retryable 503 without a partial save', async () => {
  fetchKeys.mockRejectedValue(new TypeError('test-only-network-unavailable'))
  const response = await call('', 'POST', first())
  expect(response.status).toBe(503)
  expect(await response.json()).toMatchObject({ error: { code: 'AUTH_UNAVAILABLE' } })
  expect(storage.sqlite.prepare('SELECT COUNT(*) AS count FROM conversations').get()?.count).toBe(0)
  expect(env.AI.run).not.toHaveBeenCalled()
})
