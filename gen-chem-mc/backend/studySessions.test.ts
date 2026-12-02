// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppHandler } from './app.ts'
import { testDatabase } from './conversations/testDatabase.ts'
import type { WorkerEnv } from './env.ts'
import { failure } from './http.ts'

const id = '00000000-0000-4000-8000-000000000001'
const entry = { id, source: 'manual', method: '  Concept mapping  ', startedAt: '2020-10-01T18:00:00-05:00', totalMs: 181 * 60_000 }
const app = createAppHandler({
  requireUser: async (request) => {
    const token = request.headers.get('Authorization')
    return token === 'Bearer a' || token === 'Bearer b'
      ? { id: token.slice(7), email: null }
      : failure('UNAUTHORIZED', 'Sign in.', 401)
  },
  handleConversations: vi.fn(),
})

let storage: ReturnType<typeof testDatabase>
beforeEach(() => {
  storage = testDatabase()
  for (const migration of ['0004_study_sessions', '0005_study_session_deletion', '0006_timer_history']) {
    storage.sqlite.exec(readFileSync(new URL('../migrations/' + migration + '.sql', import.meta.url), 'utf8'))
  }
})
afterEach(() => storage.sqlite.close())

function request(method = 'GET', value?: unknown, owner?: string, suffix = '') {
  return app.fetch(new Request('http://localhost/api/study-sessions' + suffix, {
    method,
    headers: owner ? { Authorization: 'Bearer ' + owner } : {},
    body: value === undefined ? undefined : JSON.stringify(value),
  }), { DB: storage.db } as WorkerEnv)
}

describe('manual Study Log routes', () => {
  it('saves a normalized entry, accepts a duration above the timer cap, and deduplicates retries', async () => {
    const first = await request('POST', entry, 'a')
    expect(first.status).toBe(201)
    const saved = await first.json()
    expect(saved).toMatchObject({ id, method: 'Concept mapping', startedAt: '2020-10-01T23:00:00.000Z', totalMs: entry.totalMs, focusMs: null, breakMs: null })
    const retry = await request('POST', entry, 'a')
    expect(retry.status).toBe(200)
    expect(await retry.json()).toEqual(saved)
    expect((await request('POST', { ...entry, method: 'Different method' }, 'a')).status).toBe(409)
    expect(await (await request('GET', undefined, 'a')).json()).toEqual({ sessions: [saved] })
  })

  it('isolates both records and duplicate IDs by the verified owner and sorts by start time', async () => {
    expect((await request('GET')).status).toBe(401)
    expect((await request('POST', entry, 'expired')).status).toBe(401)
    expect((await request('POST', entry, 'a')).status).toBe(201)
    expect(await (await request('GET', undefined, 'b')).json()).toEqual({ sessions: [] })
    expect((await request('POST', { ...entry, method: 'Flashcards', owner_id: 'a' }, 'b')).status).toBe(201)
    expect((await request('POST', { ...entry, id: '00000000-0000-4000-8000-000000000002', method: 'Review notes', startedAt: '2020-10-02T20:00:00Z' }, 'a')).status).toBe(201)
    const a = await (await request('GET', undefined, 'a')).json() as { sessions: { method: string }[] }
    expect(a.sessions.map(s => s.method)).toEqual(['Review notes', 'Concept mapping'])
    const b = await (await request('GET', undefined, 'b')).json()
    expect(b).toMatchObject({ sessions: [{ id, method: 'Flashcards' }] })
  })

  it('rejects blank methods, fractional minutes, invalid dates and sessions ending in the future', async () => {
    const invalid = [
      [{ ...entry, method: ' ' }, 'INVALID_STUDY_METHOD'],
      [{ ...entry, totalMs: 90_000 }, 'INVALID_STUDY_DURATION'],
      [{ ...entry, startedAt: '2020-02-30T15:00:00Z' }, 'INVALID_STUDY_START'],
      [{ ...entry, startedAt: new Date(Date.now() - 60_000).toISOString() }, 'INVALID_STUDY_START'],
    ] as const
    for (const [body, code] of invalid) {
      const response = await request('POST', body, 'a')
      expect(response.status).toBe(400)
      expect(await response.json()).toMatchObject({ error: { code } })
    }
    expect(await (await request('GET', undefined, 'a')).json()).toEqual({ sessions: [] })
  })

  it('leaves no partial record on a storage error and accepts the same submission after retry', async () => {
    storage.setFault(sql => { if (sql.includes('INSERT INTO study_sessions')) throw new Error('private write diagnostic') })
    const failed = await request('POST', entry, 'a')
    expect(failed.status).toBe(503)
    expect(await failed.json()).toMatchObject({ error: { code: 'STUDY_LOG_UNAVAILABLE' } })
    expect(await (await request('GET', undefined, 'a')).json()).toEqual({ sessions: [] })
    storage.setFault()
    expect((await request('POST', entry, 'a')).status).toBe(201)
  })
})

describe('study session deletion', () => {
  const path = '/' + id;

  it('retains the owned record and excludes it from history and delayed save retries', async () => {
    expect((await request('POST', entry, 'a')).status).toBe(201)
    expect((await request('POST', entry, 'b')).status).toBe(201)
    expect((await request('DELETE', undefined, 'a', path)).status).toBe(204)
    expect(await (await request('GET', undefined, 'a')).json()).toEqual({ sessions: [] })
    expect(await (await request('GET', undefined, 'b')).json()).toMatchObject({ sessions: [{ id }] })
    expect(storage.sqlite.prepare('SELECT method, total_ms, deleted_at FROM study_sessions WHERE owner_id = ?').get('a'))
      .toMatchObject({ method: 'Concept mapping', total_ms: entry.totalMs, deleted_at: expect.any(String) })
    expect((await request('POST', entry, 'a')).status).toBe(409)
    expect((await request('DELETE', undefined, 'a', path)).status).toBe(404)
  })

  it('requires sign-in and returns identical errors for foreign, invalid, and missing IDs', async () => {
    expect((await request('POST', entry, 'a')).status).toBe(201)
    expect((await request('DELETE', undefined, 'expired', path)).status).toBe(401)
    for (const resource of [path, '/wrong', '/00000000-0000-4000-8000-000000000002']) {
      const response = await request('DELETE', undefined, 'b', resource)
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ error: { code: 'STUDY_SESSION_NOT_FOUND', message: 'This study session is unavailable.' } })
    }
    expect(await (await request('GET', undefined, 'a')).json()).toMatchObject({ sessions: [{ id }] })
  })

  it('keeps a timer session visible after a failed write and hides it after retry', async () => {
    storage.sqlite.prepare(`INSERT INTO study_sessions
      (owner_id, id, source, method, started_at, total_ms, focus_ms, break_ms, created_at, updated_at)
      VALUES ('a', ?, 'timer', 'Flashcards', '2020-10-01T23:00:00.000Z', 120000, 90000, 30000, 'created', 'updated')`).run(id)
    storage.setFault(sql => { if (sql.includes('UPDATE study_sessions')) throw new Error('simulated write error') })
    expect((await request('DELETE', undefined, 'a', path)).status).toBe(503)
    expect(await (await request('GET', undefined, 'a')).json()).toMatchObject({ sessions: [{ id, focusMs: 90000, breakMs: 30000 }] })
    storage.setFault()
    expect((await request('DELETE', undefined, 'a', path)).status).toBe(204)
    expect(await (await request('GET', undefined, 'a')).json()).toEqual({ sessions: [] })
  })
})

describe('automatic timer history', () => {
  const timer = { ...entry, source: 'timer', method: 'Flashcards',
    startedAt: '2020-10-01T23:00:00.000Z', endedAt: '2020-10-01T23:03:15.000Z',
    totalMs: 180000, focusMs: 120000, breakMs: 60000, plannedMs: 180000,
    focusIntervalMs: 60000, breakIntervalMs: 60000, completed: true }
  it('stores exact start/end, schedule and completion once, with owner isolation', async () => {
    const first = await request('POST', timer, 'a')
    expect(first.status).toBe(201)
    const saved = await first.json()
    expect(saved).toMatchObject(timer)
    expect((await request('POST', timer, 'a')).status).toBe(200)
    expect((await request('POST', { ...timer, completed: false }, 'a')).status).toBe(400)
    expect(await (await request('GET', undefined, 'b')).json()).toEqual({ sessions: [] })
    expect((await request('POST', { ...timer, owner_id: 'a' }, 'b')).status).toBe(201)
    expect(storage.sqlite.prepare('SELECT COUNT(*) AS n FROM study_sessions').get()).toMatchObject({ n: 2 })
  })
  it('records an early end including a zero-duration attempt without marking it complete', async () => {
    const early = { ...timer, totalMs: 0, focusMs: 0, breakMs: 0, completed: false }
    expect((await request('POST', early, 'a')).status).toBe(201)
    expect(await (await request('GET', undefined, 'a')).json()).toMatchObject({
      sessions: [{ completed: false, totalMs: 0, endedAt: early.endedAt }]
    })
    expect((await request('POST', { ...early, endedAt: '2020-10-01T22:00:00Z' }, 'b')).status).toBe(400)
    expect((await request('POST', { ...timer, focusMs: 1 }, 'b')).status).toBe(400)
    expect((await request('POST', { ...timer, endedAt: new Date(Date.now() + 60000).toISOString() }, 'b')).status).toBe(400)
  })
})


describe('immediate timer saves with a slightly ahead browser clock', () => {
  const now = Date.parse('2026-12-01T23:00:00.000Z')
  function body(aheadMs: number, completed = false) {
    const totalMs = completed ? 60000 : 2500
    return { id, source: 'timer', method: 'Review notes', startedAt: new Date(now + aheadMs - totalMs).toISOString(),
      endedAt: new Date(now + aheadMs).toISOString(), totalMs, focusMs: totalMs, breakMs: 0,
      completed, plannedMs: 60000, focusIntervalMs: 60000, breakIntervalMs: 60000 }
  }
  it.each([[600, false], [600, true], [5000, false]] as const)('confirms the first save with %s ms clock skew (complete: %s), and deduplicates retry', async (ahead, completed) => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
    try {
      const input = body(ahead, completed)
      const first = await request('POST', input, 'a')
      expect(first.status).toBe(201)
      expect(await first.json()).toMatchObject(input)
      expect(await (await request('GET', undefined, 'a')).json()).toEqual({ sessions: [input] })
      expect((await request('POST', input, 'a')).status).toBe(200)
      expect(storage.sqlite.prepare('SELECT COUNT(*) AS n FROM study_sessions').get()).toMatchObject({ n: 1 })
    } finally { clock.mockRestore() }
  })
  it('rejects timer timestamps past the tolerance and keeps manual dates strict', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
    try {
      expect((await request('POST', body(5001), 'a')).status).toBe(400)
      expect((await request('POST', { ...entry, startedAt: new Date(now + 600 - 60000).toISOString(), totalMs: 60000 }, 'a')).status).toBe(400)
      expect(await (await request('GET', undefined, 'a')).json()).toEqual({ sessions: [] })
    } finally { clock.mockRestore() }
  })
})
