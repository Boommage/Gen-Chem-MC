// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createAppHandler } from '../app.ts'
import type { WorkerEnv } from '../env.ts'
import { json } from '../http.ts'
import { requireUser } from './requireUser.ts'
import { createSigner, STUDENT_ID, studentClaims, testProjectUrl, unsignedToken } from './testTokens.ts'

// UC-ACCT-sign-in, any step after 8: through the shared router, only a token
// this project signed for a TCU student reaches the conversation handler.

beforeEach(() => vi.spyOn(console, 'log').mockImplementation(() => {}))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function setup() {
  const projectUrl = testProjectUrl()
  const signer = await createSigner('test-only-key')
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ keys: [signer.jwk] })))
  const env = { SUPABASE_URL: projectUrl, SUPABASE_PUBLISHABLE_KEY: 'test-only-publishable', TEAM_API_TOKEN: 'test-only-team' } as WorkerEnv
  const handleConversations = vi.fn().mockResolvedValue(json({ conversations: [], nextCursor: null }))
  const app = createAppHandler({ requireUser, handleConversations })
  const send = (token: string) => app.fetch(new Request('https://coach.example/api/conversations', {
    headers: { 'X-Team-Token': 'test-only-team', Authorization: `Bearer ${token}` },
  }), env)
  return { projectUrl, signer, env, handleConversations, send }
}

it('passes a verified student to the conversation handler', async () => {
  const { projectUrl, signer, env, handleConversations, send } = await setup()
  expect((await send(await signer.sign(studentClaims(projectUrl)))).status).toBe(200)
  expect(handleConversations).toHaveBeenCalledExactlyOnceWith(expect.any(Request), env, { id: STUDENT_ID, email: 'student@tcu.edu' })
})

it('never passes an unsigned token to the conversation handler', async () => {
  const { projectUrl, handleConversations, send } = await setup()
  expect((await send(unsignedToken(studentClaims(projectUrl), { alg: 'none', typ: 'JWT' }))).status).toBe(401)
  expect(handleConversations).not.toHaveBeenCalled()
})

it('never passes a forged token to the conversation handler', async () => {
  const { projectUrl, signer, handleConversations, send } = await setup()
  const forger = await createSigner(signer.kid)
  expect((await send(await forger.sign(studentClaims(projectUrl)))).status).toBe(401)
  expect(handleConversations).not.toHaveBeenCalled()
})

it('never passes a token from another project to the conversation handler', async () => {
  const { handleConversations, send } = await setup()
  const otherProject = await createSigner('test-only-other-project-key')
  expect((await send(await otherProject.sign(studentClaims('https://test-only-other.supabase.co')))).status).toBe(401)
  expect(handleConversations).not.toHaveBeenCalled()
})

it('never passes a token whose claims were edited to the conversation handler', async () => {
  const { projectUrl, signer, handleConversations, send } = await setup()
  const [header, , signature] = (await signer.sign(studentClaims(projectUrl))).split('.')
  const edited = btoa(JSON.stringify(studentClaims(projectUrl, { sub: '11111111-2222-4333-8444-555555555555' }))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  expect((await send(`${header}.${edited}.${signature}`)).status).toBe(401)
  expect(handleConversations).not.toHaveBeenCalled()
})
