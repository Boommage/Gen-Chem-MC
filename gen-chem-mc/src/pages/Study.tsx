import { useContext, useState } from 'react'
import { createPortal } from 'react-dom'
import { SidebarContext } from '../components/SidebarContext'
import StudyHistory from '../components/StudyHistory'
import { useAuth } from '../features/auth/useAuth'
import { useStudyHistory } from '../lib/useStudyHistory'
import PageHeader from '../components/PageHeader'
import { StudyTimerSession } from '../components/StudyTimerSession'
import { buildStudySchedule, readStudyMinutes, STUDY_TIMER_MAX_MINUTES, STUDY_TIMER_PRESETS } from '../lib/studySchedule'
import { readStudyMethod, STUDY_METHODS } from '../lib/studyTimer'
import { useStudyTimer } from '../lib/useStudyTimer'
import './Study.css'

export default function Study({ active = true }: { active?: boolean }) {
  const [total, setTotal] = useState('')
  const [focus, setFocus] = useState('25')
  const [breakLength, setBreakLength] = useState('5')
  const [totalTouched, setTotalTouched] = useState(false)
  const [methodChoice, setMethodChoice] = useState('')
  const [customMethod, setCustomMethod] = useState('')
  const { state } = useAuth()
  const ownerId = state.status === 'authenticated' ? state.user.id : ''
  const timer = useStudyTimer(ownerId)
  const history = useStudyHistory(ownerId, timer.view.snapshot)
  const sidebar = useContext(SidebarContext)
  const historyView = <StudyHistory {...history} />

  const usesCustomMethod = methodChoice === 'other'
  const method = readStudyMethod(usesCustomMethod ? customMethod : methodChoice)
  const totalMinutes = readStudyMinutes(total, STUDY_TIMER_MAX_MINUTES)
  const focusMinutes = readStudyMinutes(focus)
  const breakMinutes = readStudyMinutes(breakLength)
  const hasTotalError = totalTouched && totalMinutes === null
  const schedule = timer.view.mode === 'setup' && totalMinutes !== null && focusMinutes !== null && breakMinutes !== null
    ? buildStudySchedule(totalMinutes, focusMinutes, breakMinutes)
    : null

  return (
    <>
      {active && (sidebar ? createPortal(historyView, sidebar) : historyView)}
      <PageHeader title="Plan a study session" subtitle="Choose an approach and set one clear intention before you begin." />
      <section className="study-timer" aria-labelledby="study-timer-heading">
        <h2 id="study-timer-heading">Study timer</h2>
        {timer.storageError && timer.view.mode !== 'ended' && (
          <p className="study-timer-error" role="alert">The timer couldn’t update browser storage. Keep this tab open to preserve the current result.</p>
        )}
        {timer.view.mode === 'setup' ? (
          <>
            <div className="study-timer-method">
              <label htmlFor="study-method">Study method</label>
              <select id="study-method" required value={methodChoice} onChange={(event) => setMethodChoice(event.target.value)}>
                <option value="">Select a study method</option>
                {STUDY_METHODS.map((option) => <option key={option}>{option}</option>)}
                <option value="other">Other</option>
              </select>
              {usesCustomMethod && (
                <>
                  <label htmlFor="study-custom-method">Custom study method</label>
                  <input id="study-custom-method" type="text" required value={customMethod}
                    onChange={(event) => setCustomMethod(event.target.value)} />
                </>
              )}
            </div>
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
              <button className="study-timer-primary" type="button" disabled={!schedule || !method}
                onClick={() => {
                  if (schedule && method && timer.start(schedule, method, { focusMinutes: focusMinutes!, breakMinutes: breakMinutes! })) {
                    setMethodChoice('')
                    setCustomMethod('')
                  }
                }}>
                Start
              </button>
              {schedule && !method && <p>{usesCustomMethod ? 'Enter your study method to start.' : 'Select a study method to start.'}</p>}
            </div>
          </>
        ) : (
          <StudyTimerSession timer={timer} history={history} />
        )}
      </section>
    </>
  )
}
