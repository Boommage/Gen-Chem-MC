export const STUDY_TIMER_PRESETS = [25, 45, 60, 90] as const
export const STUDY_TIMER_MAX_MINUTES = 180

export type StudyPeriod = {
  kind: 'focus' | 'break'
  minutes: number
}

export function readStudyMinutes(value: string, max = Number.MAX_SAFE_INTEGER): number | null {
  if (!/^\d+$/.test(value)) return null

  const minutes = Number(value)
  return Number.isSafeInteger(minutes) && minutes >= 1 && minutes <= max ? minutes : null
}

export function buildStudySchedule(total: number, focus: number, breakLength: number): StudyPeriod[] {
  if (readStudyMinutes(String(total), STUDY_TIMER_MAX_MINUTES) === null
    || readStudyMinutes(String(focus)) === null || readStudyMinutes(String(breakLength)) === null) {
    throw new RangeError('A study schedule requires valid whole-minute durations.')
  }

  const periods: StudyPeriod[] = []
  let remaining = total

  while (remaining > 0) {
    const focusMinutes = Math.min(focus, remaining)
    remaining -= focusMinutes

    // A session finishes in focus. Keep minutes that would form a final break in focus.
    if (remaining <= breakLength) {
      periods.push({ kind: 'focus', minutes: focusMinutes + remaining })
      break
    }

    periods.push({ kind: 'focus', minutes: focusMinutes })
    periods.push({ kind: 'break', minutes: breakLength })
    remaining -= breakLength
  }

  return periods
}
