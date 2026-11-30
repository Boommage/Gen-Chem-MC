import { parseStudyTimerSnapshot, type StudyTimerSnapshot } from './studyTimer'

export const STUDY_TIMER_STORAGE_KEY = 'gen-chem:study-timer:v1'

type TimerStorage = Pick<Storage, 'getItem' | 'setItem'>

function pendingKey(id: string) {
  return `${STUDY_TIMER_STORAGE_KEY}:pending:${id}`
}

export function readStudyTimerCheckpoint(storage: TimerStorage): StudyTimerSnapshot | null {
  const raw = storage.getItem(STUDY_TIMER_STORAGE_KEY)
  const current = raw === null ? null : parseStudyTimerSnapshot(raw)
  if (!current) return null

  const pending = storage.getItem(pendingKey(current.id))
  const finalized = pending === null ? null : parseStudyTimerSnapshot(pending)
  return finalized?.ended && finalized.id === current.id ? finalized : current
}

export function writeStudyTimerCheckpoint(storage: TimerStorage, snapshot: StudyTimerSnapshot): boolean {
  const serialized = JSON.stringify(snapshot)
  let pendingStored = false

  if (snapshot.ended) {
    try {
      const key = pendingKey(snapshot.id)
      const previous = storage.getItem(key)
      if (previous !== null && previous !== serialized && JSON.stringify(parseStudyTimerSnapshot(previous)) !== serialized) return false
      if (previous === null) storage.setItem(key, serialized)
      pendingStored = true
    } catch {
      // Keep the frozen result in the current checkpoint if the pending record failed.
    }
  }

  try {
    storage.setItem(STUDY_TIMER_STORAGE_KEY, serialized)
    return !snapshot.ended || pendingStored
  } catch {
    // The pending result supersedes the current checkpoint on recovery.
    return pendingStored
  }
}
