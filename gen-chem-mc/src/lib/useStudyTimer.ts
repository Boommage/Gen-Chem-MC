import { useCallback, useEffect, useRef, useState } from 'react'
import type { StudyPeriod } from './studySchedule'
import { advanceStudyTimer, createStudyTimer, readStudyMethod, skipStudyBreak, type StudyTimerSnapshot } from './studyTimer'
import { readStudyTimerCheckpoint, STUDY_TIMER_STORAGE_KEY, writeStudyTimerCheckpoint } from './studyTimerStorage'

export { STUDY_TIMER_STORAGE_KEY } from './studyTimerStorage'

const POLL_MS = 250

type TimerView =
  | { mode: 'waiting' | 'setup' | 'unavailable'; snapshot: null }
  | { mode: 'running' | 'paused' | 'ended'; snapshot: StudyTimerSnapshot }

function readCurrentTimer(snapshot: StudyTimerSnapshot): StudyTimerSnapshot {
  if (snapshot.runningSinceMs === null) return snapshot
  return advanceStudyTimer(snapshot, Date.now() - snapshot.runningSinceMs)
}

function timerView(snapshot: StudyTimerSnapshot): TimerView {
  const mode = snapshot.ended ? 'ended' : snapshot.runningSinceMs === null ? 'paused' : 'running'
  return { mode, snapshot }
}

export function useStudyTimer() {
  const live = useRef<StudyTimerSnapshot | null>(null)
  const [view, setView] = useState<TimerView>({ mode: 'waiting', snapshot: null })
  const [storageError, setStorageError] = useState(false)

  const checkpoint = useCallback((snapshot: StudyTimerSnapshot) => {
    try {
      return writeStudyTimerCheckpoint(localStorage, snapshot)
    } catch {
      return false
    }
  }, [])

  const publish = useCallback((snapshot: StudyTimerSnapshot) => {
    live.current = snapshot
    setStorageError(!checkpoint(snapshot))
    setView(timerView(snapshot))
  }, [checkpoint])

  useEffect(() => {
    let interval: number | undefined
    let release: (() => void) | undefined
    const abort = new AbortController()

    function openTimer() {
      try {
        const saved = readStudyTimerCheckpoint(localStorage)
        if (saved) {
          const current = readCurrentTimer(saved)
          if (current.ended) publish(current)
          else {
            // Keep the saved elapsed time and its timestamp together until the next action.
            live.current = saved
            setView(timerView(current))
          }
        } else {
          setView({ mode: 'setup', snapshot: null })
        }
      } catch {
        setView({ mode: 'unavailable', snapshot: null })
        return
      }

      interval = window.setInterval(() => {
        const saved = live.current
        if (!saved || saved.runningSinceMs === null) return

        const current = readCurrentTimer(saved)
        if (current.ended) publish(current)
        else setView(timerView(current))
      }, POLL_MS)
    }

    if (navigator.locks) {
      // One Study tab can update the browser checkpoint at a time.
      void navigator.locks.request(STUDY_TIMER_STORAGE_KEY, { signal: abort.signal }, () => {
        if (abort.signal.aborted) return
        return new Promise<void>((resolve) => {
          release = resolve
          openTimer()
        })
      }).catch(() => {
        if (!abort.signal.aborted) setView({ mode: 'unavailable', snapshot: null })
      })
    } else {
      openTimer()
    }

    return () => {
      abort.abort()
      window.clearInterval(interval)
      live.current = null
      release?.()
    }
  }, [publish])

  function begin(snapshot: StudyTimerSnapshot) {
    const running = { ...snapshot, runningSinceMs: Date.now() }
    if (!checkpoint(running)) {
      setStorageError(true)
      return false
    }
    live.current = running
    setStorageError(false)
    setView(timerView(running))
    return true
  }

  function start(plan: readonly StudyPeriod[], method: string) {
    const selectedMethod = readStudyMethod(method)
    if (view.mode !== 'setup' || live.current || !selectedMethod) return false
    return begin(createStudyTimer(crypto.randomUUID(), plan, selectedMethod))
  }

  function pause() {
    const saved = live.current
    if (saved && saved.runningSinceMs !== null) publish({ ...readCurrentTimer(saved), runningSinceMs: null })
  }

  function resume() {
    const saved = live.current
    if (saved && saved.runningSinceMs === null && !saved.ended) begin(saved)
  }

  function restart() {
    const saved = live.current
    if (saved && saved.runningSinceMs === null && !saved.ended) {
      begin({ ...saved, id: crypto.randomUUID(), periods: saved.originalPeriods, elapsedMs: 0 })
    }
  }

  function skipBreak() {
    const saved = live.current
    if (saved && saved.runningSinceMs !== null) {
      const now = Date.now()
      const current = advanceStudyTimer(saved, now - saved.runningSinceMs)
      publish(current.ended ? current : { ...skipStudyBreak(current), runningSinceMs: now })
    }
  }

  function endSession() {
    const saved = live.current
    if (saved && saved.runningSinceMs === null && !saved.ended) publish({ ...saved, ended: true })
  }

  function retryBrowserSave() {
    const saved = live.current
    if (saved?.ended) setStorageError(!checkpoint(saved))
  }

  function newSession() {
    const saved = live.current
    if (!saved?.ended) return
    if (!checkpoint(saved)) {
      setStorageError(true)
      return
    }

    try {
      localStorage.removeItem(STUDY_TIMER_STORAGE_KEY)
    } catch {
      setStorageError(true)
      return
    }

    live.current = null
    setStorageError(false)
    setView({ mode: 'setup', snapshot: null })
  }

  return { view, storageError, start, pause, resume, restart, skipBreak, endSession, retryBrowserSave, newSession }
}
