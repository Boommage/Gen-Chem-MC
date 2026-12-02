import { useCallback, useEffect, useState } from 'react'
import type { StudySession } from '../../shared/studySessions'
import { compareStudySessions } from '../../shared/studySessions'
import { useAuth } from '../features/auth/useAuth'
import { ApiError, apiRequest } from './api'
import { getStudyTimerProgress, parseStudyTimerSnapshot, type StudyTimerSnapshot } from './studyTimer'
import { studyTimerKey } from './studyTimerStorage'

function isSession(value: unknown): value is StudySession {
  if (!value || typeof value !== 'object') return false
  const s = value as Partial<StudySession>
  return typeof s.id === 'string' && typeof s.method === 'string'
    && typeof s.startedAt === 'string' && Number.isFinite(Date.parse(s.startedAt))
    && (s.source === 'manual' || s.source === 'timer')
    && typeof s.totalMs === 'number' && Number.isSafeInteger(s.totalMs) && s.totalMs >= 0
    && (s.completed == null || typeof s.completed === 'boolean')
    && (s.endedAt == null || typeof s.endedAt === 'string' && Number.isFinite(Date.parse(s.endedAt)))
}
export function useStudyHistory(ownerId: string, finished: StudyTimerSnapshot | null) {
  const { getAccessToken, signOut } = useAuth()
  const [sessions, setSessions] = useState<StudySession[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [revision, setRevision] = useState(0)
  const retry = useCallback(() => setRevision(n => n + 1), [])
  const finishedId = finished?.ended ? finished.id : null
  useEffect(() => {
    const controller = new AbortController()
    if (!ownerId) return () => controller.abort()
    async function request(init: RequestInit = {}) {
      const token = await getAccessToken()
      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError')
      if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'Sign in to access study history.')
      return apiRequest<unknown>('/api/study-sessions', token, { ...init, signal: controller.signal })
    }
    async function sync() {
      await Promise.resolve()
      if (controller.signal.aborted) return
      setSessions([])
      setError('')
      setSaving(true)
      try {
        const prefix = studyTimerKey(ownerId) + ':pending:'
        const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
          .filter((key): key is string => key?.startsWith(prefix) ?? false)
        for (const key of keys) {
          const raw = localStorage.getItem(key)
          const snapshot = raw ? parseStudyTimerSnapshot(raw) : null
          if (!snapshot?.ended || snapshot.ownerId !== ownerId || !snapshot.startedAt || !snapshot.endedAt) continue
          const progress = getStudyTimerProgress(snapshot)
          const plannedMs = snapshot.originalPeriods.reduce((sum, p) => sum + p.durationMs, 0)
          const payload = { id: snapshot.id, source: 'timer', method: snapshot.method,
            startedAt: snapshot.startedAt, endedAt: snapshot.endedAt, totalMs: snapshot.elapsedMs,
            focusMs: progress.focusMs, breakMs: progress.breakMs, completed: progress.remainingMs === 0,
            plannedMs, focusIntervalMs: snapshot.focusIntervalMs, breakIntervalMs: snapshot.breakIntervalMs }
          const saved = await request({ method: 'POST', body: JSON.stringify(payload) })
          if (controller.signal.aborted) return
          if (!isSession(saved) || saved.id !== payload.id || saved.source !== 'timer'
            || saved.startedAt !== payload.startedAt || saved.endedAt !== payload.endedAt
            || saved.totalMs !== payload.totalMs || saved.completed !== payload.completed) {
            throw new Error('Study save could not be confirmed.')
          }
          // Clear only this owner's confirmed pending save; never overwrite another attempt.
          if (localStorage.getItem(key) === raw) {
            localStorage.setItem(studyTimerKey(ownerId) + ':confirmed:' + snapshot.id, raw!)
            localStorage.removeItem(key)
          }
        }
        const value = await request()
        if (controller.signal.aborted) return
        if (!value || typeof value !== 'object' || !('sessions' in value)
          || !Array.isArray(value.sessions) || !value.sessions.every(isSession)) throw new Error('Unreadable history.')
        setSessions([...value.sessions].sort(compareStudySessions))
      } catch (cause) {
        if (controller.signal.aborted) return
        if (cause instanceof ApiError && cause.status === 401) { setSessions([]); void signOut() }
        else setError('Study history could not be synced. Your result remains in this browser. Retry when connected.')
      } finally { if (!controller.signal.aborted) setSaving(false) }
    }
    void sync()
    window.addEventListener('online', retry)
    return () => { controller.abort(); window.removeEventListener('online', retry) }
  }, [ownerId, getAccessToken, signOut, finishedId, revision, retry])
  return { sessions, error, saving, retry }
}
