import { describe, expect, it } from 'vitest'
import { buildStudySchedule, readStudyMinutes, STUDY_TIMER_MAX_MINUTES } from './studySchedule'

describe('study schedule', () => {
  const boundaryCases: [number, number[]][] = [
    [25, [25]],
    [45, [25, 5, 15]],
    [56, [25, 5, 26]],
    [60, [25, 5, 30]],
    [61, [25, 5, 25, 5, 1]],
  ]

  it.each(boundaryCases)('fits the selected %i minutes and ends in focus', (total, minutes) => {
    expect(buildStudySchedule(total, 25, 5)).toEqual(minutes.map((duration, index) => ({
      kind: index % 2 ? 'break' : 'focus',
      minutes: duration,
    })))
  })

  it('combines a terminal break with the last focus period using custom lengths', () => {
    expect(buildStudySchedule(24, 10, 2)).toEqual([
      { kind: 'focus', minutes: 10 },
      { kind: 'break', minutes: 2 },
      { kind: 'focus', minutes: 12 },
    ])
  })

  it('accepts the 180-minute limit and rejects invalid minute inputs', () => {
    expect(readStudyMinutes('180', STUDY_TIMER_MAX_MINUTES)).toBe(180)
    for (const value of ['', '0', '-1', '3.5', '1e2', '181']) {
      expect(readStudyMinutes(value, STUDY_TIMER_MAX_MINUTES)).toBeNull()
    }
    expect(readStudyMinutes('15')).toBe(15)
  })

  it('rejects invalid schedules before calculating periods', () => {
    expect(() => buildStudySchedule(181, 25, 5)).toThrow(RangeError)
    expect(() => buildStudySchedule(25, 0, 0)).toThrow(RangeError)
  })
})
