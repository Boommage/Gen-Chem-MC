import type { AuthUser } from '../shared/auth.ts'
import type { StudySession } from '../shared/studySessions.ts'
import type { WorkerEnv } from './env.ts'
import { failure, json } from './http.ts'

const fields = 'id, source, method, started_at AS startedAt, total_ms AS totalMs, focus_ms AS focusMs, break_ms AS breakMs'
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i
const timestamp = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/

function parseStart(value: unknown): number {
  if (typeof value !== 'string') return NaN
  const date = timestamp.exec(value)?.[1]
  if (!date) return NaN
  const midnight = new Date(date + 'T00:00:00Z')
  if (!Number.isFinite(midnight.getTime()) || midnight.toISOString().slice(0, 10) !== date) return NaN
  return Date.parse(value)
}

export async function handleStudySessions(request: Request, env: WorkerEnv, user: AuthUser, sessionId?: string): Promise<Response> {
  const db = env.DB
  if (!db) return failure('STUDY_LOG_UNAVAILABLE', 'The study log is unavailable. Please retry.', 503)

  if (sessionId !== undefined) {
    if (request.method !== 'DELETE') return failure('METHOD_NOT_ALLOWED', 'This operation is not available.', 405)
    if (uuid.test(sessionId)) {
      const deletedAt = new Date().toISOString()
      const deleted = await db.prepare(`UPDATE study_sessions SET deleted_at = ?, updated_at = ?
        WHERE owner_id = ? AND id = ? AND deleted_at IS NULL RETURNING id`)
        .bind(deletedAt, deletedAt, user.id, sessionId.toLowerCase()).first<{ id: string }>()
      if (deleted) return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
    }
    return failure('STUDY_SESSION_NOT_FOUND', 'This study session is unavailable.', 404)
  }

  if (request.method === 'GET') {
    const { results } = await db.prepare(`SELECT ${fields} FROM study_sessions
      WHERE owner_id = ? AND deleted_at IS NULL ORDER BY started_at DESC, id DESC`).bind(user.id).all<StudySession>()
    return json({ sessions: results })
  }
  if (request.method !== 'POST') return failure('METHOD_NOT_ALLOWED', 'This operation is not available.', 405)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return failure('INVALID_BODY', 'Send a study session as JSON.', 400)
  }
  if (!body || typeof body !== 'object' || !('source' in body) || body.source !== 'manual'
    || !('id' in body) || typeof body.id !== 'string' || !uuid.test(body.id)) {
    return failure('INVALID_BODY', 'Send a valid manual study session.', 400)
  }
  const method = 'method' in body && typeof body.method === 'string' ? body.method.trim() : ''
  if (!method) return failure('INVALID_STUDY_METHOD', 'Enter a study method.', 400)
  const start = parseStart('startedAt' in body ? body.startedAt : undefined)
  if (!Number.isFinite(start)) return failure('INVALID_STUDY_START', 'Enter a valid start date and time.', 400)
  const total = 'totalMs' in body ? body.totalMs : undefined
  if (typeof total !== 'number' || !Number.isSafeInteger(total) || total <= 0 || total % 60_000 !== 0) {
    return failure('INVALID_STUDY_DURATION', 'Enter a positive whole number of minutes.', 400)
  }
  const now = Date.now()
  if (start > now || total > now - start) {
    return failure('INVALID_STUDY_START', 'The session must finish before or at the current time.', 400)
  }
  const startedAt = new Date(start).toISOString()
  const savedAt = new Date(now).toISOString()
  const id = body.id.toLowerCase()

  const inserted = await db.prepare(`INSERT INTO study_sessions
    (owner_id, id, source, method, started_at, total_ms, created_at, updated_at)
    VALUES (?, ?, 'manual', ?, ?, ?, ?, ?)
    ON CONFLICT (owner_id, id) DO NOTHING RETURNING ${fields}`)
    .bind(user.id, id, method, startedAt, total, savedAt, savedAt).first<StudySession>()
  if (inserted) return json(inserted, 201)

  const previous = await db.prepare(`SELECT ${fields} FROM study_sessions WHERE owner_id = ? AND id = ? AND deleted_at IS NULL`)
    .bind(user.id, id).first<StudySession>()
  if (previous?.source === 'manual' && previous.method === method
    && previous.startedAt === startedAt && previous.totalMs === total) {
    return json(previous)
  }
  return failure('STUDY_SESSION_CONFLICT', 'That session ID is already in use or was deleted.', 409)
}
