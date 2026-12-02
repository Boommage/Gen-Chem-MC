import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { studyTimerKey } from '../lib/studyTimerStorage'
const STUDY_TIMER_STORAGE_KEY = studyTimerKey('study-test-owner')
import Study from './Study'
vi.mock('../features/auth/useAuth', () => ({ useAuth: () => ({
  state: { status: 'authenticated', user: { id: 'study-test-owner', email: null } },
  getAccessToken: testToken, signOut: testSignOut,
}) }))
const { testToken, testSignOut } = vi.hoisted(() => ({ testToken: async () => null, testSignOut: async () => {} }))

function startShortSession() {
  fireEvent.change(screen.getByLabelText('Study method'), { target: { value: 'Flashcards' } })
  fireEvent.change(screen.getByLabelText('Total (minutes)'), { target: { value: '3' } })
  fireEvent.change(screen.getByLabelText('Focus (minutes)'), { target: { value: '1' } })
  fireEvent.change(screen.getByLabelText('Break (minutes)'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
}

function tick(ms: number) {
  act(() => { vi.advanceTimersByTime(ms) })
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('Study session countdown', () => {
  it('starts the previewed schedule and excludes time spent paused', () => {
    render(<Study />)
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', true)
    startShortSession()
    tick(15_000)
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    tick(30_000)
    expect(screen.getByRole('timer', { name: 'Focus remaining' }).textContent).toBe('00:45')
    expect(screen.getByText('Session remaining: 02:45')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    tick(45_000)
    expect(screen.getByRole('timer', { name: 'Break remaining' }).textContent).toBe('01:00')
  })

  it('pauses the skipped schedule across reload and preserves the finished result', () => {
    const initial = render(<Study />)
    startShortSession()
    tick(80_000)
    fireEvent.click(screen.getByRole('button', { name: 'Skip break' }))
    tick(10_000)
    initial.unmount()

    tick(20_000)
    const recovered = render(<Study />)
    expect(screen.getByRole('button', { name: 'Resume' })).toBeDefined()
    expect(screen.getByRole('timer', { name: 'Focus remaining' }).textContent).toBe('01:30')
    expect(screen.getByText('Study method: Flashcards')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    tick(90_000)
    expect(screen.getByRole('heading', { name: 'Session complete' })).toBeDefined()
    const finalized = localStorage.getItem(STUDY_TIMER_STORAGE_KEY)
    expect(finalized).not.toBeNull()
    if (finalized) expect(JSON.parse(finalized)).toMatchObject({ ended: true, elapsedMs: 180_000 })

    recovered.unmount()
    render(<Study />)
    expect(screen.getByRole('heading', { name: 'Session complete' })).toBeDefined()
    expect(localStorage.getItem(STUDY_TIMER_STORAGE_KEY)).toBe(finalized)
    fireEvent.click(screen.getByRole('button', { name: 'New session' }))
    expect(localStorage.getItem(STUDY_TIMER_STORAGE_KEY)).toBeNull()
    if (finalized) expect(localStorage.getItem(`${STUDY_TIMER_STORAGE_KEY}:pending:${JSON.parse(finalized).id}`)).toBe(finalized)
  })

  it('recovers paused without counting time while Study is closed', () => {
    const attempt = render(<Study />)
    startShortSession()
    tick(30_000)
    attempt.unmount()
    tick(200_000)
    render(<Study />)
    expect(screen.getByRole('button', { name: 'Resume' })).toBeDefined()
    expect(screen.getByText('Session remaining: 02:30')).toBeDefined()
  })

  it('pauses on connection loss and waits for explicit Resume', () => {
    render(<Study />)
    startShortSession()
    tick(65_000)
    fireEvent(window, new Event('offline'))
    tick(12_000)
    expect(screen.getByRole('timer', { name: 'Break remaining' }).textContent).toBe('00:55')
    expect(screen.getByRole('button', { name: 'End session' })).toBeDefined()
    fireEvent(window, new Event('online'))
    tick(43_000)
    expect(screen.getByRole('timer', { name: 'Break remaining' }).textContent).toBe('00:55')
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    tick(55_000)
    expect(screen.getByRole('timer', { name: 'Focus remaining' }).textContent).toBe('01:00')
  })

  it('requires a study method even when the schedule is valid', () => {
    render(<Study />)
    fireEvent.click(screen.getByRole('button', { name: '60 min' }))
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Study method'), { target: { value: 'Review notes' } })
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', false)
  })

  it('requires a custom method after selecting Other and preserves the entered value', () => {
    const initial = render(<Study />)
    fireEvent.click(screen.getByRole('button', { name: '60 min' }))
    const methods = screen.getByLabelText('Study method')
    expect(screen.queryByLabelText('Custom study method')).toBeNull()
    fireEvent.change(methods, { target: { value: 'other' } })
    const custom = screen.getByLabelText('Custom study method')
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', true)
    fireEvent.change(custom, { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', true)
    fireEvent.change(custom, { target: { value: '  Concept mapping  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByText('Study method: Concept mapping')).toBeDefined()
    initial.unmount()

    render(<Study />)
    expect(screen.getByText('Study method: Concept mapping')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'End session' }))
    expect(screen.getByText('Concept mapping')).toBeDefined()
    const frozen = JSON.parse(localStorage.getItem(STUDY_TIMER_STORAGE_KEY) ?? '{}')
    expect(frozen).toMatchObject({ method: 'Concept mapping', ended: true })
    expect(localStorage.getItem(`${STUDY_TIMER_STORAGE_KEY}:pending:${frozen.id}`)).toBe(JSON.stringify(frozen))
  })

  it('restarts the original plan with the same method after a skip', () => {
    render(<Study />)
    startShortSession()
    const previous = JSON.parse(localStorage.getItem(STUDY_TIMER_STORAGE_KEY) ?? '{}')
    tick(65_000)
    fireEvent.click(screen.getByRole('button', { name: 'Skip break' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(screen.getByRole('button', { name: 'Resume' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'End session' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }))
    expect(screen.getByText('Study method: Flashcards')).toBeDefined()
    expect(screen.getByText('Session remaining: 03:00')).toBeDefined()
    const restarted = JSON.parse(localStorage.getItem(STUDY_TIMER_STORAGE_KEY) ?? '{}')
    expect(restarted.id).not.toBe(previous.id)
    expect(restarted.periods).toEqual(previous.periods)
    expect(localStorage.getItem(`${STUDY_TIMER_STORAGE_KEY}:pending:${previous.id}`)).toBeNull()
    tick(60_000)
    expect(screen.getByRole('timer', { name: 'Break remaining' }).textContent).toBe('01:00')
  })
})

describe('ending a Study session early', () => {
  it.each([0, 15_000, 65_000])('ends a paused session and freezes the accrued time at %i ms', (elapsedMs) => {
    render(<Study />)
    startShortSession()
    tick(elapsedMs)
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    fireEvent.click(screen.getByRole('button', { name: 'End session' }))

    expect(screen.getByRole('heading', { name: 'Session ended' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Resume' })).toBeNull()
    const frozen = JSON.parse(localStorage.getItem(STUDY_TIMER_STORAGE_KEY) ?? '{}')
    expect(frozen).toMatchObject({ elapsedMs, ended: true, method: 'Flashcards' })
    expect(localStorage.getItem(`${STUDY_TIMER_STORAGE_KEY}:pending:${frozen.id}`)).toBe(JSON.stringify(frozen))
    tick(60_000)
    expect(JSON.parse(localStorage.getItem(STUDY_TIMER_STORAGE_KEY) ?? '{}')).toEqual(frozen)
  })

  it('ends a recovered session at its paused position and can return to setup', () => {
    const running = render(<Study />)
    startShortSession()
    tick(65_000)
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    tick(20_000)
    running.unmount()

    render(<Study />)
    tick(30_000)
    fireEvent.click(screen.getByRole('button', { name: 'End session' }))
    const frozen = JSON.parse(localStorage.getItem(STUDY_TIMER_STORAGE_KEY) ?? '{}')
    expect(frozen).toMatchObject({ elapsedMs: 65_000, ended: true })
    expect(screen.getByText('01:05')).toBeDefined()
    expect(screen.getByText('01:00')).toBeDefined()
    expect(screen.getByText('00:05')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Resume' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'New session' }))
    expect(screen.getByRole('heading', { name: 'Schedule preview' })).toBeDefined()
    expect(localStorage.getItem(`${STUDY_TIMER_STORAGE_KEY}:pending:${frozen.id}`)).toBe(JSON.stringify(frozen))
  })

  it('retries the frozen result after a storage failure and remount', () => {
    const realSetItem = Storage.prototype.setItem
    let blockPending = true
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (blockPending && key.startsWith(`${STUDY_TIMER_STORAGE_KEY}:pending:`)) {
        throw new Error('Browser storage unavailable')
      }
      realSetItem.call(this, key, value)
    })
    const running = render(<Study />)
    startShortSession()
    tick(15_000)
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
    fireEvent.click(screen.getByRole('button', { name: 'End session' }))
    const frozen = localStorage.getItem(STUDY_TIMER_STORAGE_KEY)
    expect(frozen).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Retry browser save' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'New session' })).toBeNull()
    running.unmount()

    render(<Study />)
    fireEvent.click(screen.getByRole('button', { name: 'Retry browser save' }))
    expect(screen.getByRole('alert')).toBeDefined()
    blockPending = false
    fireEvent.click(screen.getByRole('button', { name: 'Retry browser save' }))
    if (!frozen) throw new Error('Missing finalized checkpoint')
    const id = JSON.parse(frozen).id
    expect(localStorage.getItem(`${STUDY_TIMER_STORAGE_KEY}:pending:${id}`)).toBe(frozen)
    expect(screen.getByRole('button', { name: 'New session' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Resume' })).toBeNull()
  })
})
