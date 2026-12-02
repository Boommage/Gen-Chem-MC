import { describe, expect, it } from 'vitest'
import { buildStudySchedule } from './studySchedule'
import {
  advanceStudyTimer, createStudyTimer, getStudyTimerProgress,
  parseStudyTimerSnapshot, skipStudyBreak,
} from './studyTimer'

const minute = 60_000
const id = 'd6cf32cf-4839-44b4-8a49-b6e4655d9793'
const session = () => createStudyTimer(id, buildStudySchedule(61, 25, 5))

describe('running a study timer', () => {
  it('uses elapsed time to advance through phases and stop at the planned total', () => {
    const firstBreak = advanceStudyTimer(session(), 25 * minute)
    expect(getStudyTimerProgress(firstBreak).current?.kind).toBe('break')
    const secondFocus = advanceStudyTimer(firstBreak, 5 * minute)
    expect(getStudyTimerProgress(secondFocus).current?.kind).toBe('focus')
    const finished = advanceStudyTimer(secondFocus, 65 * minute)
    expect(finished.ended).toBe(true)
    expect(finished.elapsedMs).toBe(61 * minute)
    expect(getStudyTimerProgress(finished)).toMatchObject({ focusMs: 51 * minute, breakMs: 10 * minute, remainingMs: 0 })
    expect(advanceStudyTimer(finished, minute)).toBe(finished)
  })

  it('keeps accrued break time and transfers the remaining break to focus', () => {
    const skipped = skipStudyBreak(advanceStudyTimer(session(), 27 * minute))
    expect(getStudyTimerProgress(skipped)).toMatchObject({
      current: { kind: 'focus', remainingMs: 28 * minute },
      focusMs: 25 * minute,
      breakMs: 2 * minute,
      remainingMs: 34 * minute,
    })
    expect(getStudyTimerProgress(advanceStudyTimer(skipped, 28 * minute)).current?.kind).toBe('break')
    expect(parseStudyTimerSnapshot(JSON.stringify(skipped))).toEqual(skipped)
  })

  it('merges adjacent focus when a break is skipped before any time accrues', () => {
    const skipped = skipStudyBreak(advanceStudyTimer(session(), 25 * minute))
    expect(skipped.periods[0]).toEqual({ kind: 'focus', durationMs: 55 * minute })
    expect(getStudyTimerProgress(skipped).breakMs).toBe(0)
    expect(parseStudyTimerSnapshot(JSON.stringify(skipped))).toEqual(skipped)
  })

  it('rejects invalid browser checkpoints', () => {
    expect(parseStudyTimerSnapshot('invalid JSON')).toBeNull()
    expect(parseStudyTimerSnapshot(JSON.stringify({ ...session(), elapsedMs: 62 * minute }))).toBeNull()
    expect(parseStudyTimerSnapshot(JSON.stringify({ ...session(), periods: [{ kind: 'break', durationMs: minute }] }))).toBeNull()
  })

  it('restores a finalized result without advancing it again', () => {
    const finalized = advanceStudyTimer(session(), 61 * minute)
    const restored = parseStudyTimerSnapshot(JSON.stringify(finalized))
    expect(restored).toEqual(finalized)
    if (restored) expect(advanceStudyTimer(restored, minute)).toEqual(finalized)
  })
})
