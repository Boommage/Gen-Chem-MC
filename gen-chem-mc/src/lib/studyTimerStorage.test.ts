import { describe, expect, it } from 'vitest'
import { buildStudySchedule } from './studySchedule'
import { advanceStudyTimer, createStudyTimer, getStudyTimerProgress } from './studyTimer'
import { readStudyTimerCheckpoint, studyTimerKey, discardLegacyTimers, writeStudyTimerCheckpoint } from './studyTimerStorage'

const STUDY_TIMER_STORAGE_KEY = studyTimerKey('owner-a')
const id = '84dc8c46-da6a-4a08-a483-bcefa2533006'
const pendingKey = `${STUDY_TIMER_STORAGE_KEY}:pending:${id}`
const active = { ...createStudyTimer(id, buildStudySchedule(3, 1, 1)), ownerId: 'owner-a', startedAt: '2026-01-01T00:00:00.000Z' }
const ended = { ...advanceStudyTimer(active, 65_250), ended: true }

function makeStorage() {
  const values = new Map<string, string>()
  const blockedKeys = new Set<string>()
  return {
    values,
    blockedKeys,
    getItem(key: string) {
      return values.get(key) ?? null
    },
    setItem(key: string, value: string) {
      if (blockedKeys.has(key)) throw new Error('Browser storage unavailable')
      values.set(key, value)
    },
  }
}

describe('finalized study timer storage', () => {
  it('discards ownerless legacy checkpoints and pending results without touching owned data', () => {
    localStorage.clear()
    localStorage.setItem('gen-chem:study-timer:v1', JSON.stringify({ ...active, ownerId: undefined }))
    localStorage.setItem('gen-chem:study-timer:v1:pending:legacy', '{}')
    localStorage.setItem(STUDY_TIMER_STORAGE_KEY, JSON.stringify(active))
    discardLegacyTimers(localStorage)
    expect(localStorage.getItem('gen-chem:study-timer:v1')).toBeNull()
    expect(localStorage.getItem('gen-chem:study-timer:v1:pending:legacy')).toBeNull()
    expect(readStudyTimerCheckpoint(localStorage, 'owner-a')).toEqual(active)
    expect(readStudyTimerCheckpoint(localStorage, 'owner-b')).toBeNull()
    expect(writeStudyTimerCheckpoint(localStorage, createStudyTimer(id, buildStudySchedule(3, 1, 1)))).toBe(false)
    localStorage.clear()
  })

  it('keeps one immutable pending result for the same session', () => {
    const storage = makeStorage()
    expect(writeStudyTimerCheckpoint(storage, active)).toBe(true)
    expect(writeStudyTimerCheckpoint(storage, ended)).toBe(true)
    expect(writeStudyTimerCheckpoint(storage, ended)).toBe(true)
    expect(writeStudyTimerCheckpoint(storage, { ...ended, elapsedMs: 70_000 })).toBe(false)
    expect(storage.values.size).toBe(2)
    expect(storage.values.get(pendingKey)).toBe(JSON.stringify(ended))
    expect(readStudyTimerCheckpoint(storage, 'owner-a')).toEqual(ended)
    expect(getStudyTimerProgress(ended)).toMatchObject({ focusMs: 60_000, breakMs: 5_250 })
  })

  it('recovers the ended session when the current checkpoint fails to update', () => {
    const storage = makeStorage()
    expect(writeStudyTimerCheckpoint(storage, active)).toBe(true)
    storage.blockedKeys.add(STUDY_TIMER_STORAGE_KEY)
    expect(writeStudyTimerCheckpoint(storage, ended)).toBe(true)
    expect(storage.values.get(STUDY_TIMER_STORAGE_KEY)).toBe(JSON.stringify(active))
    expect(readStudyTimerCheckpoint(storage, 'owner-a')).toEqual(ended)
  })

  it('keeps the frozen checkpoint available when pending storage fails and retries the original result', () => {
    const storage = makeStorage()
    storage.blockedKeys.add(pendingKey)
    expect(writeStudyTimerCheckpoint(storage, ended)).toBe(false)
    expect(storage.values.has(pendingKey)).toBe(false)
    const recovered = readStudyTimerCheckpoint(storage, 'owner-a')
    expect(recovered).toEqual(ended)
    storage.blockedKeys.clear()
    if (recovered) expect(writeStudyTimerCheckpoint(storage, recovered)).toBe(true)
    expect(storage.values.get(pendingKey)).toBe(JSON.stringify(ended))
  })
})
