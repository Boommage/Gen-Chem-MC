import { describe, expect, it } from 'vitest'
import { buildStudySchedule } from './studySchedule'
import { advanceStudyTimer, createStudyTimer, getStudyTimerProgress } from './studyTimer'
import { readStudyTimerCheckpoint, STUDY_TIMER_STORAGE_KEY, writeStudyTimerCheckpoint } from './studyTimerStorage'

const id = '84dc8c46-da6a-4a08-a483-bcefa2533006'
const pendingKey = `${STUDY_TIMER_STORAGE_KEY}:pending:${id}`
const active = createStudyTimer(id, buildStudySchedule(3, 1, 1))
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
  it('recognizes a finalized result from the previous checkpoint format', () => {
    const storage = makeStorage()
    const legacy = { id, periods: ended.periods, elapsedMs: ended.elapsedMs, ended: true }
    const raw = JSON.stringify(legacy)
    storage.setItem(STUDY_TIMER_STORAGE_KEY, raw)
    storage.setItem(pendingKey, raw)
    expect(readStudyTimerCheckpoint(storage)).toEqual(ended)
    expect(writeStudyTimerCheckpoint(storage, ended)).toBe(true)
    expect(storage.values.get(pendingKey)).toBe(raw)
  })

  it('keeps one immutable pending result for the same session', () => {
    const storage = makeStorage()
    expect(writeStudyTimerCheckpoint(storage, active)).toBe(true)
    expect(writeStudyTimerCheckpoint(storage, ended)).toBe(true)
    expect(writeStudyTimerCheckpoint(storage, ended)).toBe(true)
    expect(writeStudyTimerCheckpoint(storage, { ...ended, elapsedMs: 70_000 })).toBe(false)
    expect(storage.values.size).toBe(2)
    expect(storage.values.get(pendingKey)).toBe(JSON.stringify(ended))
    expect(readStudyTimerCheckpoint(storage)).toEqual(ended)
    expect(getStudyTimerProgress(ended)).toMatchObject({ focusMs: 60_000, breakMs: 5_250 })
  })

  it('recovers the ended session when the current checkpoint fails to update', () => {
    const storage = makeStorage()
    expect(writeStudyTimerCheckpoint(storage, active)).toBe(true)
    storage.blockedKeys.add(STUDY_TIMER_STORAGE_KEY)
    expect(writeStudyTimerCheckpoint(storage, ended)).toBe(true)
    expect(storage.values.get(STUDY_TIMER_STORAGE_KEY)).toBe(JSON.stringify(active))
    expect(readStudyTimerCheckpoint(storage)).toEqual(ended)
  })

  it('keeps the frozen checkpoint available when pending storage fails and retries the original result', () => {
    const storage = makeStorage()
    storage.blockedKeys.add(pendingKey)
    expect(writeStudyTimerCheckpoint(storage, ended)).toBe(false)
    expect(storage.values.has(pendingKey)).toBe(false)
    const recovered = readStudyTimerCheckpoint(storage)
    expect(recovered).toEqual(ended)
    storage.blockedKeys.clear()
    if (recovered) expect(writeStudyTimerCheckpoint(storage, recovered)).toBe(true)
    expect(storage.values.get(pendingKey)).toBe(JSON.stringify(ended))
  })
})
