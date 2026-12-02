import { useCallback, useEffect, useRef, useState } from 'react'
import type { StudyPeriod } from './studySchedule'
import { advanceStudyTimer, createStudyTimer, readStudyMethod, skipStudyBreak, type StudyTimerSnapshot } from './studyTimer'
import { discardLegacyTimers, readStudyTimerCheckpoint, studyTimerKey, writeStudyTimerCheckpoint } from './studyTimerStorage'
export { STUDY_TIMER_STORAGE_KEY } from './studyTimerStorage'

type TimerView =
  | { mode: 'waiting' | 'setup' | 'unavailable'; snapshot: null }
  | { mode: 'running' | 'paused' | 'ended'; snapshot: StudyTimerSnapshot }

function currentTimer(saved: StudyTimerSnapshot) {
  if (saved.runningSinceMs === null) return saved
  const now = Date.now()
  const next = advanceStudyTimer(saved, now - saved.runningSinceMs)
  return { ...next, runningSinceMs: next.ended ? null : now,
    ...(next.ended ? { endedAt: new Date(now - Math.max(0, now - saved.runningSinceMs - (next.elapsedMs - saved.elapsedMs))).toISOString() } : {}) }
}
function timerView(snapshot: StudyTimerSnapshot): TimerView {
  return { mode: snapshot.ended ? 'ended' : snapshot.runningSinceMs === null ? 'paused' : 'running', snapshot }
}
export function useStudyTimer(ownerId: string) {
  const live = useRef<StudyTimerSnapshot | null>(null)
  const [view, setView] = useState<TimerView>({ mode: 'waiting', snapshot: null })
  const [storageError, setStorageError] = useState(false)
  const checkpoint = useCallback((snapshot: StudyTimerSnapshot) => {
    if (snapshot.ownerId !== ownerId) return false
    try { return writeStudyTimerCheckpoint(localStorage, snapshot) } catch { return false }
  }, [ownerId])
  const publish = useCallback((snapshot: StudyTimerSnapshot) => {
    live.current = snapshot
    setStorageError(!checkpoint(snapshot))
    setView(timerView(snapshot))
  }, [checkpoint])

  useEffect(() => {
    let interval: number | undefined
    let release: (() => void) | undefined
    const abort = new AbortController()
    function freeze() {
      const saved = live.current
      if (!saved || saved.ended || saved.runningSinceMs === null) return
      publish({ ...currentTimer(saved), runningSinceMs: null })
    }
    function openTimer() {
      try {
        discardLegacyTimers(localStorage)
        const saved = readStudyTimerCheckpoint(localStorage, ownerId)
        if (saved) {
          // A recovered checkpoint never counts time while the page was away.
          const recovered = { ...saved, runningSinceMs: null }
          live.current = recovered
          if (!saved.ended) checkpoint(recovered)
          else setStorageError(!checkpoint(saved))
          setView(timerView(recovered))
        } else setView({ mode: 'setup', snapshot: null })
      } catch { setView({ mode: 'unavailable', snapshot: null }); return }
      interval = window.setInterval(() => {
        if (live.current?.runningSinceMs !== null && live.current) publish(currentTimer(live.current))
      }, 250)
    }
    window.addEventListener('offline', freeze)
    window.addEventListener('pagehide', freeze)
    if (!ownerId) return () => abort.abort()
    if (navigator.locks) {
      void navigator.locks.request(studyTimerKey(ownerId), { signal: abort.signal }, () => {
        if (abort.signal.aborted) return
        return new Promise<void>(resolve => { release = resolve; openTimer() })
      }).catch(() => { if (!abort.signal.aborted) setView({ mode: 'unavailable', snapshot: null }) })
    } else openTimer()
    return () => {
      abort.abort()
      window.clearInterval(interval)
      window.removeEventListener('offline', freeze)
      window.removeEventListener('pagehide', freeze)
      const saved = live.current
      if (saved && !saved.ended) checkpoint({ ...currentTimer(saved), runningSinceMs: null })
      live.current = null
      release?.()
    }
  }, [ownerId, checkpoint, publish])

  function begin(snapshot: StudyTimerSnapshot) {
    if (!ownerId || snapshot.ownerId !== ownerId) return false
    const running = { ...snapshot, runningSinceMs: Date.now() }
    if (!checkpoint(running)) { setStorageError(true); return false }
    live.current = running
    setStorageError(false)
    setView(timerView(running))
    return true
  }
  function start(plan: readonly StudyPeriod[], method: string, configuration?: { focusMinutes: number; breakMinutes: number }) {
    const selectedMethod = readStudyMethod(method)
    if (view.mode !== 'setup' || live.current || !selectedMethod) return false
    return begin({ ...createStudyTimer(crypto.randomUUID(), plan, selectedMethod), ownerId,
      startedAt: new Date().toISOString(), focusIntervalMs: (configuration?.focusMinutes ?? plan[0].minutes) * 60_000,
      breakIntervalMs: (configuration?.breakMinutes ?? plan.find(p => p.kind === 'break')?.minutes ?? 1) * 60_000 })
  }
  function pause() {
    const saved = live.current
    if (saved && saved.runningSinceMs !== null) publish({ ...currentTimer(saved), runningSinceMs: null })
  }
  function resume() {
    const saved = live.current
    if (saved && saved.runningSinceMs === null && !saved.ended) begin(saved)
  }
  function restart() {
    const saved = live.current
    if (saved && saved.runningSinceMs === null && !saved.ended) {
      begin({ ...saved, id: crypto.randomUUID(), startedAt: new Date().toISOString(), endedAt: undefined,
        periods: saved.originalPeriods, elapsedMs: 0 })
    }
  }
  function skipBreak() {
    const saved = live.current
    if (saved && saved.runningSinceMs !== null) {
      const current = currentTimer(saved)
      publish(current.ended ? current : skipStudyBreak(current))
    }
  }
  function endSession() {
    const saved = live.current
    if (saved && saved.runningSinceMs === null && !saved.ended) publish({ ...saved, ended: true, endedAt: new Date().toISOString() })
  }
  function retryBrowserSave() {
    if (live.current?.ended) setStorageError(!checkpoint(live.current))
  }
  function newSession() {
    if (!live.current?.ended || !checkpoint(live.current)) return
    try { localStorage.removeItem(studyTimerKey(ownerId)) } catch { setStorageError(true); return }
    live.current = null
    setView({ mode: 'setup', snapshot: null })
  }
  return { view, storageError, start, pause, resume, restart, skipBreak, endSession, retryBrowserSave, newSession }
}
