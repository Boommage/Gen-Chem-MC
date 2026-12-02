import { formatStudyClock, getStudyTimerProgress } from '../lib/studyTimer'
import type { useStudyHistory } from '../lib/useStudyHistory'
import type { useStudyTimer } from '../lib/useStudyTimer'

export function StudyTimerSession({ timer, history }: { timer: ReturnType<typeof useStudyTimer>; history: ReturnType<typeof useStudyHistory> }) {
  const { view, storageError, pause, resume, restart, skipBreak, endSession, retryBrowserSave, newSession } = timer

  if (view.mode === 'waiting') {
    return <p role="status">Waiting for the timer to be available in this tab.</p>
  }
  if (view.mode === 'unavailable') {
    return <p role="alert">This browser couldn’t open the study timer. Check that browser storage is available.</p>
  }

  const snapshot = view.snapshot
  if (!snapshot) return null

  const progress = getStudyTimerProgress(snapshot)
  if (view.mode === 'ended') {
    const focusSeconds = Math.floor(progress.focusMs / 1000)
    const breakSeconds = Math.floor(progress.breakMs / 1000)
    return (
      <div className="study-timer-session">
        <h3>{progress.remainingMs === 0 ? 'Session complete' : 'Session ended'}</h3>
        {storageError ? (
          <p className="study-timer-error" role="alert">
            Browser save couldn’t finish. Keep this tab open and retry.
          </p>
        ) : (
          <p role="status">{history.sessions.some(session => session.id === snapshot.id) ? 'Saved to study history.' : history.saving ? 'Saving to study history…' : 'This result is pending in this browser until the history save is confirmed.'}</p>
        )}
        <dl className="study-timer-totals">
          <div><dt>Study method</dt><dd className="study-timer-method-value">{snapshot.method ?? 'Unspecified'}</dd></div>
          <div><dt>Total</dt><dd>{formatStudyClock(focusSeconds + breakSeconds)}</dd></div>
          <div><dt>Focus</dt><dd>{formatStudyClock(focusSeconds)}</dd></div>
          <div><dt>Break</dt><dd>{formatStudyClock(breakSeconds)}</dd></div>
        </dl>
        {storageError ? (
          <button className="study-timer-primary" type="button" onClick={retryBrowserSave}>Retry browser save</button>
        ) : (
          <button className="study-timer-primary" type="button" onClick={newSession}>New session</button>
        )}
      </div>
    )
  }

  const current = progress.current
  if (!current) return null

  const phase = current.kind === 'focus' ? 'Focus' : 'Break'
  const running = view.mode === 'running'

  return (
    <div className="study-timer-session">
      <h3 role="status">{running ? phase : `${phase} paused`}</h3>
      <p className="study-timer-clock" role="timer" aria-label={`${phase} remaining`}>
        {formatStudyClock(Math.ceil(current.remainingMs / 1000))}
      </p>
      <p>Session remaining: {formatStudyClock(Math.ceil(progress.remainingMs / 1000))}</p>
      <p className="study-timer-method-value">Study method: {snapshot.method ?? 'Unspecified'}</p>
      <div className="study-timer-actions">
        {running ? (
          <button className="study-timer-primary" type="button" onClick={pause}>Pause</button>
        ) : (
          <>
            <button className="study-timer-primary" type="button" onClick={resume}>Resume</button>
            <button type="button" onClick={restart}>Restart</button>
            <button type="button" onClick={endSession}>End session</button>
          </>
        )}
        {running && current.kind === 'break' && <button type="button" onClick={skipBreak}>Skip break</button>}

      </div>
    </div>
  )
}
