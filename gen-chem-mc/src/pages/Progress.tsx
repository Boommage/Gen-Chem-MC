import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { compareStudySessions, STUDY_METHODS, type ManualStudySession, type StudySession } from '../../shared/studySessions'
import PageHeader from '../components/PageHeader'
import { useAuth } from '../features/auth/useAuth'
import { ApiError, apiRequest } from '../lib/api'
import './Progress.css'

const endpoint = '/api/study-sessions'
const fields = { INVALID_STUDY_METHOD: 'method', INVALID_STUDY_START: 'start', INVALID_STUDY_DURATION: 'duration' } as const
type Field = (typeof fields)[keyof typeof fields]
type SaveError = { field?: Field; message: string }

function localStart(value: string) {
  const result = new Date(value)
  if (!Number.isFinite(result.getTime())) return null
  const localMinute = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
  const tomorrow = new Date(result.getTime() + 86_400_000)
  const offsetChange = tomorrow.getTimezoneOffset() - result.getTimezoneOffset()
  const duplicate = offsetChange > 0 && localMinute(new Date(result.getTime() + offsetChange * 60_000)) === value
  return localMinute(result) === value && !duplicate ? result.toISOString() : null
}

function isSession(value: unknown): value is StudySession {
  if (!value || typeof value !== 'object') return false
  const session = value as Partial<StudySession>
  return typeof session.id === 'string' && typeof session.method === 'string'
    && typeof session.startedAt === 'string' && Number.isFinite(Date.parse(session.startedAt))
    && typeof session.totalMs === 'number' && Number.isSafeInteger(session.totalMs) && session.totalMs >= 0
    && (session.source === 'manual' && session.focusMs === null && session.breakMs === null
      || session.source === 'timer' && typeof session.focusMs === 'number' && typeof session.breakMs === 'number'
        && Number.isSafeInteger(session.focusMs) && Number.isSafeInteger(session.breakMs)
        && session.focusMs >= 0 && session.breakMs >= 0 && session.focusMs + session.breakMs === session.totalMs)
}

function mergeSaved(sessions: StudySession[], saved: StudySession) {
  return [...sessions.filter(session => session.id !== saved.id), saved].sort(compareStudySessions)
}

function durationText(ms: number) {
  if (ms % 60_000 === 0) return `${ms / 60_000} min`
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)} min ${seconds % 60} sec`
}

export default function Progress() {
  const { getAccessToken, signOut } = useAuth()
  const [sessions, setSessions] = useState<StudySession[]>([])
  const [loading, setLoading] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [method, setMethod] = useState('')
  const [other, setOther] = useState('')
  const [start, setStart] = useState('')
  const [duration, setDuration] = useState('')
  const [saveError, setSaveError] = useState<SaveError | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<StudySession | null>(null)
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const focusCancel = useCallback((button: HTMLButtonElement | null) => { button?.focus() }, [])
  const deleteRequest = useRef<AbortController | null>(null)
  const historyRequest = useRef<AbortController | null>(null)
  const saveRequest = useRef<AbortController | null>(null)
  const submission = useRef<{ key: string; id: string } | null>(null)

  const request = useCallback(async (init: RequestInit, path = endpoint) => {
    const token = await getAccessToken()
    if (init.signal?.aborted) throw init.signal.reason
    if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'Sign in to access your study log.')
    return apiRequest<unknown>(path, token, init)
  }, [getAccessToken])

  const loadHistory = useCallback(async (saved?: StudySession) => {
    historyRequest.current?.abort()
    const controller = new AbortController()
    historyRequest.current = controller
    try {
      const value = await request({ signal: controller.signal })
      if (controller.signal.aborted) return
      if (!value || typeof value !== 'object' || !('sessions' in value)
        || !Array.isArray(value.sessions) || !value.sessions.every(isSession)) {
        throw new Error('The server returned an unreadable study history.')
      }
      setSessions(saved ? mergeSaved(value.sessions, saved) : [...value.sessions].sort(compareStudySessions))
      return value.sessions
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.status === 401) {
        setSessions([])
        setFormOpen(false)
        submission.current = null
        saveRequest.current?.abort()
        deleteRequest.current?.abort()
        setDeleteTarget(null)
        void signOut()
      } else {
        setHistoryError('Study history could not be loaded. Please retry.')
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [request, signOut])

  useEffect(() => {
    let disposed = false
    void Promise.resolve().then(() => { if (!disposed) void loadHistory() })
    return () => {
      disposed = true
      historyRequest.current?.abort()
      saveRequest.current?.abort()
      deleteRequest.current?.abort()
    }
  }, [loadHistory])

  function refreshHistory(saved?: StudySession) {
    setLoading(true)
    setHistoryError('')
    return loadHistory(saved)
  }

  function clearForm() {
    setFormOpen(false)
    setMethod('')
    setOther('')
    setStart('')
    setDuration('')
    setSaveError(null)
    submission.current = null
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saveRequest.current || deleteTarget) return
    setSaveError(null)
    setConfirmation('')
    const label = (method === 'other' ? other : method).trim()
    if (!label) return setSaveError({ field: 'method', message: 'Enter a study method.' })
    const startedAt = localStart(start)
    if (!startedAt) return setSaveError({ field: 'start', message: 'Choose a valid, unambiguous start date and time.' })
    const totalMs = /^\d+$/.test(duration) ? Number(duration) * 60_000 : NaN
    if (!Number.isSafeInteger(totalMs) || totalMs <= 0) {
      return setSaveError({ field: 'duration', message: 'Enter a positive whole number of minutes.' })
    }
    const values = { source: 'manual', method: label, startedAt, totalMs } as const
    const key = JSON.stringify(values)
    if (submission.current?.key !== key) submission.current = { key, id: crypto.randomUUID() }
    const payload: ManualStudySession = { id: submission.current.id, ...values }
    const controller = new AbortController()
    saveRequest.current = controller
    setSaving(true)
    try {
      const saved = await request({ method: 'POST', body: JSON.stringify(payload), signal: controller.signal })
      if (controller.signal.aborted) return
      if (!isSession(saved) || saved.id !== payload.id || saved.source !== 'manual') {
        throw new Error('The saved session could not be confirmed.')
      }
      setSessions(previous => mergeSaved(previous, saved))
      clearForm()
      setConfirmation('Study session saved.')
      void refreshHistory(saved)
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.status === 401) {
        clearForm()
        setSessions([])
        historyRequest.current?.abort()
        void signOut()
        return
      }
      const field = error instanceof ApiError && Object.hasOwn(fields, error.code)
        ? fields[error.code as keyof typeof fields] : undefined
      setSaveError({ field, message: error instanceof ApiError ? error.message : 'The save could not be confirmed. Please retry.' })
    } finally {
      saveRequest.current = null
      if (!controller.signal.aborted) setSaving(false)
    }
  }

  function finishDeletion() {
    setDeleteTarget(null)
    setDeleteError('')
    setConfirmation('Study session deleted.')
  }

  async function checkDeletion(target: StudySession) {
    const current = await refreshHistory()
    if (current && !current.some(session => session.id === target.id)) finishDeletion()
  }

  async function confirmDeletion() {
    if (!deleteTarget || deleteRequest.current || saveRequest.current) return
    const target = deleteTarget
    const retrying = Boolean(deleteError)
    const controller = new AbortController()
    deleteRequest.current = controller
    setDeleting(true)
    try {
      const result = await request({ method: 'DELETE', signal: controller.signal }, endpoint + '/' + encodeURIComponent(target.id))
      if (controller.signal.aborted) return
      if (result !== undefined) throw new Error('Deletion could not be confirmed.')
      setSessions(previous => previous.filter(session => session.id !== target.id))
      finishDeletion()
      void refreshHistory()
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.status === 401) {
        historyRequest.current?.abort()
        setSessions([])
        setDeleteTarget(null)
        void signOut()
      } else if (error instanceof ApiError && error.status === 404) {
        if (retrying) {
          await checkDeletion(target)
        } else {
          setDeleteTarget(null)
          setConfirmation('This study session is unavailable.')
          void refreshHistory()
        }
      } else {
        setDeleteError('The deletion could not be confirmed. Retry or refresh history to check.')
      }
    } finally {
      deleteRequest.current = null
      if (!controller.signal.aborted) setDeleting(false)
    }
  }

  return (
    <>
      <PageHeader title="Progress" subtitle="Notice patterns over time without turning every study session into a score." />
      <section className="study-log-card" aria-labelledby="study-history-heading">
        <div className="study-log-header">
          <h2 id="study-history-heading">Study history</h2>
          {!formOpen && <button className="study-log-primary" type="button" disabled={!!deleteTarget || deleting} onClick={() => { setConfirmation(''); setFormOpen(true) }}>Log study session</button>}
        </div>
        {confirmation && <p role="status">{confirmation}</p>}
        {formOpen && (
          <form className="study-log-form" onSubmit={save} noValidate>
            <fieldset disabled={saving}>
              <legend>Log a session done outside the app</legend>
              <label>Study method
                <select required value={method} onChange={event => setMethod(event.target.value)}
                  aria-invalid={saveError?.field === 'method' && method !== 'other'}>
                  <option value="">Select a study method</option>
                  {STUDY_METHODS.map(option => <option key={option}>{option}</option>)}
                  <option value="other">Other</option>
                </select>
              </label>
              {method === 'other' && (
                <label>Custom study method
                  <input required value={other} onChange={event => setOther(event.target.value)}
                    aria-invalid={saveError?.field === 'method'} />
                </label>
              )}
              <div className="study-log-fields">
                <label>Study start
                  <input required type="datetime-local" value={start} onChange={event => setStart(event.target.value)}
                    aria-invalid={saveError?.field === 'start'} />
                </label>
                <label>Duration (minutes)
                  <input required inputMode="numeric" value={duration} onChange={event => setDuration(event.target.value)}
                    aria-invalid={saveError?.field === 'duration'} />
                </label>
              </div>
              {saveError && <p className="study-log-error" role="alert">{saveError.message}</p>}
              <div className="study-log-actions">
                <button className="study-log-primary" type="submit">{saving ? 'Saving…' : saveError && !saveError.field ? 'Retry save' : 'Save session'}</button>
                <button type="button" onClick={clearForm}>Cancel</button>
              </div>
            </fieldset>
          </form>
        )}
        {loading && <p role="status">Loading study history…</p>}
        {historyError && <div role="alert" className="study-log-error">{historyError}{' '}
          <button type="button" onClick={() => {
            if (deleteTarget && deleteError) void checkDeletion(deleteTarget)
            else void refreshHistory()
          }}>Retry history</button>
        </div>}
        {!loading && !historyError && sessions.length === 0 && <p>No study sessions yet.</p>}
        {sessions.length > 0 && <ul className="study-log-history" aria-label="Saved study sessions">
          {sessions.map(session => (
            <li key={session.id}>
              <div>
                <strong>{session.method}</strong>
                <span>{session.source === 'manual' ? 'Manual' : 'Timer'} · <time dateTime={session.startedAt}>{new Date(session.startedAt).toLocaleString()}</time></span>
              </div>
              <div>
                <strong>{durationText(session.totalMs)}</strong>
                {session.focusMs !== null && session.breakMs !== null && (
                  <span>{durationText(session.focusMs)} focus · {durationText(session.breakMs)} break</span>
                )}
              </div>
              {deleteTarget?.id === session.id
                ? <div className="study-log-delete-confirmation" role="group" aria-label="Confirm deletion" aria-describedby="study-log-delete-warning">
                    <strong>Delete {session.method}?</strong>
                    <p id="study-log-delete-warning">Deleted entries cannot be retrieved.</p>
                    {deleteError && <p className="study-log-error" role="alert">{deleteError}</p>}
                    <div className="study-log-actions">
                      <button ref={focusCancel} type="button" disabled={deleting || (!!deleteError && loading)} onClick={() => {
                        setDeleteTarget(null)
                        setDeleteError('')
                        if (deleteError) void refreshHistory()
                      }}>Cancel</button>
                      <button className="study-log-delete" type="button" disabled={deleting || (!!deleteError && loading)}
                        onClick={() => { void confirmDeletion() }}>
                        {deleting ? 'Deleting…' : deleteError ? 'Retry deletion' : 'Delete session'}
                      </button>
                      {deleteError && <button type="button" disabled={deleting || loading}
                        onClick={() => { void checkDeletion(session) }}>Refresh history</button>}
                    </div>
                  </div>
                : <button type="button" className="study-log-delete" disabled={formOpen || !!deleteTarget || deleting}
                    aria-label={'Delete ' + session.method + ' session on ' + new Date(session.startedAt).toLocaleString()}
                    onClick={() => {
                      setConfirmation('')
                      setDeleteError('')
                      setDeleteTarget(session)
                    }}>Delete</button>}
            </li>
          ))}
        </ul>}
      </section>
    </>
  )
}
