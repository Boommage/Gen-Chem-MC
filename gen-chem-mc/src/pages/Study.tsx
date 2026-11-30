import { useState } from 'react'
import PageHeader from '../components/PageHeader'
import { buildStudySchedule, readStudyMinutes, STUDY_TIMER_MAX_MINUTES, STUDY_TIMER_PRESETS } from '../lib/studySchedule'
import './Study.css'

export default function Study() {
  const [total, setTotal] = useState('')
  const [focus, setFocus] = useState('25')
  const [breakLength, setBreakLength] = useState('5')
  const [totalTouched, setTotalTouched] = useState(false)

  const totalMinutes = readStudyMinutes(total, STUDY_TIMER_MAX_MINUTES)
  const focusMinutes = readStudyMinutes(focus)
  const breakMinutes = readStudyMinutes(breakLength)
  const hasTotalError = totalTouched && totalMinutes === null
  const schedule = totalMinutes !== null && focusMinutes !== null && breakMinutes !== null
    ? buildStudySchedule(totalMinutes, focusMinutes, breakMinutes)
    : null

  return (
    <>
      <PageHeader title="Plan a study session" subtitle="Choose an approach and set one clear intention before you begin." />
      <section className="study-timer" aria-labelledby="study-timer-heading">
        <h2 id="study-timer-heading">Study timer</h2>
        <div className="study-timer-preset-list" role="group" aria-label="Total duration presets">
          {STUDY_TIMER_PRESETS.map((minutes) => (
            <button key={minutes} type="button" aria-pressed={totalMinutes === minutes} onClick={() => {
              setTotal(String(minutes))
              setTotalTouched(true)
            }}>
              {minutes} min
            </button>
          ))}
        </div>
        <div className="study-timer-fields">
          <div>
            <label htmlFor="study-total">Total (minutes)</label>
            <input id="study-total" inputMode="numeric" value={total}
              onChange={(event) => {
                setTotal(event.target.value)
                setTotalTouched(true)
              }}
              aria-invalid={hasTotalError} aria-describedby="study-total-note" />
            <p id="study-total-note" className={hasTotalError ? 'study-timer-error' : undefined}>
              {hasTotalError ? 'Enter a whole number from 1 to 180.' : 'Includes scheduled breaks.'}
            </p>
          </div>
          <div>
            <label htmlFor="study-focus">Focus (minutes)</label>
            <input id="study-focus" inputMode="numeric" value={focus}
              onChange={(event) => setFocus(event.target.value)}
              aria-invalid={focusMinutes === null}
              aria-describedby={focusMinutes === null ? 'study-focus-error' : undefined} />
            {focusMinutes === null && (
              <p id="study-focus-error" className="study-timer-error">Enter a positive whole number.</p>
            )}
          </div>
          <div>
            <label htmlFor="study-break">Break (minutes)</label>
            <input id="study-break" inputMode="numeric" value={breakLength}
              onChange={(event) => setBreakLength(event.target.value)}
              aria-invalid={breakMinutes === null}
              aria-describedby={breakMinutes === null ? 'study-break-error' : undefined} />
            {breakMinutes === null && (
              <p id="study-break-error" className="study-timer-error">Enter a positive whole number.</p>
            )}
          </div>
        </div>
        <div className="study-timer-preview">
          <h3>Schedule preview</h3>
          <p role="status">
            {schedule ? `${totalMinutes} minutes total` : 'Choose valid durations to preview your schedule.'}
          </p>
          {schedule && (
            <ol aria-label="Scheduled periods">
              {schedule.map((period, index) => (
                <li key={index} className={`study-timer-period-${period.kind}`}>
                  <span>{period.kind === 'focus' ? 'Focus' : 'Break'}</span>
                  <span>{period.minutes} min</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </>
  )
}
