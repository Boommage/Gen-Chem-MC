import type { AuthUser } from '../shared/auth.ts'
import type { StudySession } from '../shared/studySessions.ts'
import type { WorkerEnv } from './env.ts'
import { failure, json } from './http.ts'
const fields = 'id, source, method, started_at AS startedAt, total_ms AS totalMs, focus_ms AS focusMs, break_ms AS breakMs, ended_at AS endedAt, completed, planned_ms AS plannedMs, focus_interval_ms AS focusIntervalMs, break_interval_ms AS breakIntervalMs'
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i
// Automatic saves arrive immediately after the browser records its end time.
// A small client/server clock difference must not make every first save fail.
const TIMER_CLOCK_SKEW_MS = 5_000
function parseTime(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return NaN
  const day = value.slice(0, 10)
  const date = new Date(day + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) return NaN
  return Date.parse(value)
}
function normalized(row: StudySession): StudySession {
  return { ...row, completed: row.completed == null ? null : Boolean(row.completed) }
}
const duration = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
export async function handleStudySessions(request: Request, env: WorkerEnv, user: AuthUser, sessionId?: string): Promise<Response> {
  const db = env.DB
  if (!db) return failure('STUDY_LOG_UNAVAILABLE', 'The study log is unavailable. Please retry.', 503)
  if (sessionId !== undefined) {
    if (request.method !== 'DELETE') return failure('METHOD_NOT_ALLOWED', 'This operation is not available.', 405)
    if (uuid.test(sessionId)) {
      const at = new Date().toISOString()
      const deleted = await db.prepare('UPDATE study_sessions SET deleted_at = ?, updated_at = ? WHERE owner_id = ? AND id = ? AND deleted_at IS NULL RETURNING id')
        .bind(at, at, user.id, sessionId.toLowerCase()).first<{ id: string }>()
      if (deleted) return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
    }
    return failure('STUDY_SESSION_NOT_FOUND', 'This study session is unavailable.', 404)
  }
  if (request.method === 'GET') {
    const { results } = await db.prepare(`SELECT ${fields} FROM study_sessions WHERE owner_id = ? AND deleted_at IS NULL ORDER BY started_at DESC, id DESC`).bind(user.id).all<StudySession>()
    return json({ sessions: results.map(normalized) })
  }
  if (request.method !== 'POST') return failure('METHOD_NOT_ALLOWED', 'This operation is not available.', 405)
  let input: unknown
  try { input = await request.json() } catch { return failure('INVALID_BODY', 'Send a study session as JSON.', 400) }
  if (!input || typeof input !== 'object') return failure('INVALID_BODY', 'Send a valid study session.', 400)
  const body = input as Record<string, unknown>
  if ((body.source !== 'manual' && body.source !== 'timer') || typeof body.id !== 'string' || !uuid.test(body.id)) {
    return failure('INVALID_BODY', 'Send a valid study session.', 400)
  }
  const method = typeof body.method === 'string' ? body.method.trim() : ''
  if (!method || method.length > 200) return failure('INVALID_STUDY_METHOD', 'Enter a study method of at most 200 characters.', 400)
  const start = parseTime(body.startedAt)
  if (!Number.isFinite(start)) return failure('INVALID_STUDY_START', 'Enter a valid start date and time.', 400)
  const total = body.totalMs
  if (!duration(total) || (body.source === 'manual' && (total === 0 || total % 60_000 !== 0))) {
    return failure('INVALID_STUDY_DURATION', 'Enter a valid study duration.', 400)
  }
  const now = Date.now()
  let end = start + total
  let completed: boolean | null = null
  let planned: number | null = null
  let focus: number | null = null
  let rest: number | null = null
  let focusInterval: number | null = null
  let breakInterval: number | null = null
  if (body.source === 'timer') {
    end = parseTime(body.endedAt)
    if (!duration(body.focusMs) || !duration(body.breakMs) || body.focusMs + body.breakMs !== total
      || !duration(body.plannedMs) || body.plannedMs === 0 || body.plannedMs > 180 * 60_000 || total > body.plannedMs
      || !duration(body.focusIntervalMs) || body.focusIntervalMs === 0 || body.focusIntervalMs > 180 * 60_000
      || !duration(body.breakIntervalMs) || body.breakIntervalMs === 0 || body.breakIntervalMs > 180 * 60_000
      || typeof body.completed !== 'boolean' || body.completed !== (total === body.plannedMs)) {
      return failure('INVALID_STUDY_DURATION', 'Send consistent timer totals and completion status.', 400)
    }
    completed = body.completed; planned = body.plannedMs; focus = body.focusMs; rest = body.breakMs
    focusInterval = body.focusIntervalMs; breakInterval = body.breakIntervalMs
  }
  const latest = now + (body.source === 'timer' ? TIMER_CLOCK_SKEW_MS : 0)
  if (!Number.isFinite(end) || start > latest || end > latest || end < start || total > end - start) {
    return failure('INVALID_STUDY_START', 'The session must finish before or at the current time.', 400)
  }
  const values = { id: body.id.toLowerCase(), source: body.source, method, startedAt: new Date(start).toISOString(),
    totalMs: total, focusMs: focus, breakMs: rest, endedAt: new Date(end).toISOString(), completed,
    plannedMs: planned, focusIntervalMs: focusInterval, breakIntervalMs: breakInterval } satisfies StudySession
  const savedAt = new Date(now).toISOString()
  const inserted = await db.prepare(`INSERT INTO study_sessions
    (owner_id, id, source, method, started_at, total_ms, focus_ms, break_ms, ended_at, completed, planned_ms, focus_interval_ms, break_interval_ms, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (owner_id, id) DO NOTHING RETURNING ${fields}`)
    .bind(user.id, values.id, values.source, method, values.startedAt, total, focus, rest, values.endedAt,
      completed === null ? null : Number(completed), planned, focusInterval, breakInterval, savedAt, savedAt).first<StudySession>()
  if (inserted) return json(normalized(inserted), 201)
  const previous = await db.prepare(`SELECT ${fields} FROM study_sessions WHERE owner_id = ? AND id = ? AND deleted_at IS NULL`)
    .bind(user.id, values.id).first<StudySession>()
  const existing = previous && normalized(previous)
  if (existing && Object.entries(values).every(([key, value]) => existing[key as keyof StudySession] === value)) return json(existing)
  return failure('STUDY_SESSION_CONFLICT', 'That session ID is already in use or was deleted.', 409)
}
