import { STUDY_TIMER_MAX_MINUTES, type StudyPeriod } from './studySchedule'

const MINUTE_MS = 60_000

export const STUDY_METHODS = ['Timed practice problems', 'Flashcards', 'Review notes', 'Teach it back'] as const

export function readStudyMethod(value: unknown): string | null {
  const method = typeof value === 'string' ? value.trim() : ''
  return method || null
}

export type TimedStudyPeriod = { kind: StudyPeriod['kind']; durationMs: number }

export type StudyTimerSnapshot = {
  id: string
  ownerId?: string
  startedAt?: string
  endedAt?: string
  focusIntervalMs?: number
  breakIntervalMs?: number
  periods: TimedStudyPeriod[]
  elapsedMs: number
  ended: boolean
  method: string | null
  originalPeriods: TimedStudyPeriod[]
  runningSinceMs: number | null
}

export function createStudyTimer(id: string, plan: readonly StudyPeriod[], method: string | null = null): StudyTimerSnapshot {
  const periods = plan.map(({ kind, minutes }) => ({ kind, durationMs: minutes * MINUTE_MS }))
  return { id, periods, elapsedMs: 0, ended: false, method, originalPeriods: periods, runningSinceMs: null }
}

export function getStudyTimerProgress({ periods, elapsedMs }: StudyTimerSnapshot) {
  let totalMs = 0
  let focusMs = 0
  let breakMs = 0
  let current: { index: number; kind: TimedStudyPeriod['kind']; remainingMs: number } | undefined

  for (const [index, period] of periods.entries()) {
    const usedMs = Math.min(period.durationMs, Math.max(0, elapsedMs - totalMs))
    if (period.kind === 'focus') focusMs += usedMs
    else breakMs += usedMs

    totalMs += period.durationMs
    if (!current && totalMs > elapsedMs) {
      current = { index, kind: period.kind, remainingMs: totalMs - elapsedMs }
    }
  }

  return { current, focusMs, breakMs, remainingMs: Math.max(0, totalMs - elapsedMs) }
}

export function advanceStudyTimer(snapshot: StudyTimerSnapshot, additionalMs: number): StudyTimerSnapshot {
  if (snapshot.ended) return snapshot

  const { remainingMs } = getStudyTimerProgress(snapshot)
  const usedMs = Math.min(remainingMs, Math.max(0, Math.floor(additionalMs)))
  const ended = usedMs === remainingMs
  return { ...snapshot, elapsedMs: snapshot.elapsedMs + usedMs, ended, runningSinceMs: ended ? null : snapshot.runningSinceMs }
}

export function skipStudyBreak(snapshot: StudyTimerSnapshot): StudyTimerSnapshot {
  const { current } = getStudyTimerProgress(snapshot)
  if (snapshot.ended || current?.kind !== 'break') return snapshot

  const periods = snapshot.periods
  const spentMs = periods[current.index].durationMs - current.remainingMs
  const before = periods.slice(0, current.index)
  const nextFocus = { ...periods[current.index + 1] }
  nextFocus.durationMs += current.remainingMs

  if (spentMs > 0) {
    before.push({ kind: 'break', durationMs: spentMs })
  } else {
    // A skip at the break boundary joins the two adjacent focus periods.
    const previousFocus = before.pop()
    if (previousFocus) nextFocus.durationMs += previousFocus.durationMs
  }

  return { ...snapshot, periods: [...before, nextFocus, ...periods.slice(current.index + 2)] }
}

function validPeriods(value: unknown): value is TimedStudyPeriod[] {
  return Array.isArray(value) && value.length > 0 && value.length <= STUDY_TIMER_MAX_MINUTES
    && value.length % 2 === 1 && value.every((period, index) =>
      period && period.kind === (index % 2 === 0 ? 'focus' : 'break')
        && Number.isSafeInteger(period.durationMs) && period.durationMs > 0)
}

export function parseStudyTimerSnapshot(raw: string): StudyTimerSnapshot | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (value === null || typeof value !== 'object') return null

  const {
    id, periods, elapsedMs, ended, method, originalPeriods = periods, runningSinceMs = null,
  } = value as Partial<StudyTimerSnapshot>
  if (typeof id !== 'string' || !/^[\da-f-]{36}$/i.test(id)
    || typeof elapsedMs !== 'number' || !Number.isSafeInteger(elapsedMs) || elapsedMs < 0
    || typeof ended !== 'boolean' || !validPeriods(periods) || !validPeriods(originalPeriods)
    || (runningSinceMs !== null && (!Number.isSafeInteger(runningSinceMs) || runningSinceMs < 0))) return null

  const totalMs = periods.reduce((total, period) => total + period.durationMs, 0)
  const originalTotalMs = originalPeriods.reduce((total, period) => total + period.durationMs, 0)
  if (totalMs > STUDY_TIMER_MAX_MINUTES * MINUTE_MS || originalTotalMs !== totalMs
    || elapsedMs > totalMs || (!ended && elapsedMs === totalMs)) return null

  return { ...value as StudyTimerSnapshot, id, periods, elapsedMs, ended, method: readStudyMethod(method), originalPeriods, runningSinceMs: ended ? null : runningSinceMs }
}

export function formatStudyClock(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}
