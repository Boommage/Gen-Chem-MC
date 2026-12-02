import { parseStudyTimerSnapshot, type StudyTimerSnapshot } from './studyTimer'

export const STUDY_TIMER_STORAGE_KEY = 'gen-chem:study-timer:v1'
export function studyTimerKey(ownerId: string) {
  return `gen-chem:study-timer:v2:${encodeURIComponent(ownerId)}`
}
type TimerStorage = Pick<Storage, 'getItem' | 'setItem'>

export function discardLegacyTimers(storage: Storage) {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i))
  for (const key of keys) {
    if (key !== STUDY_TIMER_STORAGE_KEY && !key?.startsWith(`${STUDY_TIMER_STORAGE_KEY}:pending:`)) continue
    let owned = false
    try {
      const value = JSON.parse(storage.getItem(key!) ?? 'null') as { ownerId?: unknown } | null
      owned = typeof value?.ownerId === 'string' && value.ownerId.length > 0
    } catch { /* Corrupt legacy data is also unusable. */ }
    if (!owned) storage.removeItem(key!)
  }
}

export function readStudyTimerCheckpoint(storage: TimerStorage, ownerId: string): StudyTimerSnapshot | null {
  const key = studyTimerKey(ownerId)
  const raw = storage.getItem(key)
  const current = raw === null ? null : parseStudyTimerSnapshot(raw)
  if (!current || current.ownerId !== ownerId || !current.startedAt) return null
  const pending = storage.getItem(`${key}:pending:${current.id}`)
  const finalized = pending === null ? null : parseStudyTimerSnapshot(pending)
  return finalized?.ended && finalized.id === current.id && finalized.ownerId === ownerId ? finalized : current
}

export function writeStudyTimerCheckpoint(storage: TimerStorage, snapshot: StudyTimerSnapshot): boolean {
  if (!snapshot.ownerId || !snapshot.startedAt) return false
  const key = studyTimerKey(snapshot.ownerId)
  const serialized = JSON.stringify(snapshot)
  let pendingStored = false
  if (snapshot.ended) {
    try {
      const pending = `${key}:pending:${snapshot.id}`
      const confirmed = storage.getItem(`${key}:confirmed:${snapshot.id}`)
      if (confirmed !== null && confirmed !== serialized) return false
      const previous = storage.getItem(pending)
      if (previous !== null && previous !== serialized) return false
      if (previous === null && confirmed === null) storage.setItem(pending, serialized)
      pendingStored = true
    } catch { /* Preserve the frozen result in the current checkpoint if possible. */ }
  }
  try {
    storage.setItem(key, serialized)
    return !snapshot.ended || pendingStored
  } catch { return pendingStored }
}
