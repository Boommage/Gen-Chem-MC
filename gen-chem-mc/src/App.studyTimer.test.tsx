import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import AuthProvider from './features/auth/AuthProvider'
import { createTestAuthClient, session, STUDENT_A } from './features/auth/testAuthClient'
import type { StudySession } from '../shared/studySessions'
import { studyTimerKey } from './lib/studyTimerStorage'

let records: StudySession[]
let writes: StudySession[]
beforeEach(() => {
  records = []; writes = []; localStorage.clear()
  window.history.replaceState({}, '', '/study')
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit = {}) => {
    if (path === '/api/study-sessions') {
      if (init.method === 'POST') {
        const saved = JSON.parse(String(init.body)) as StudySession
        writes.push(saved); records = [saved]
        return Response.json(saved, { status: 201 })
      }
      return Response.json({ sessions: records })
    }
    return Response.json({ conversations: [], nextCursor: null })
  }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
async function start() {
  const client = createTestAuthClient(session(STUDENT_A))
  const view = render(<AuthProvider client={client}><App /></AuthProvider>)
  fireEvent.change(await screen.findByLabelText('Study method'), { target: { value: 'Flashcards' } })
  fireEvent.change(screen.getByLabelText('Total (minutes)'), { target: { value: '3' } })
  fireEvent.change(screen.getByLabelText('Focus (minutes)'), { target: { value: '1' } })
  fireEvent.change(screen.getByLabelText('Break (minutes)'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  return { client, view }
}
it('keeps counting and changing phases on Coach, without showing Study history there', async () => {
  await start()
  act(() => { vi.advanceTimersByTime(15000) })
  fireEvent.click(screen.getByRole('button', { name: 'Coach', exact: true }))
  await screen.findByRole('textbox', { name: 'Message to coach' })
  expect(screen.queryByRole('region', { name: 'Study session history' })).toBeNull()
  expect(screen.getByRole('complementary', { name: 'Chat history' })).toBeTruthy()
  act(() => { vi.advanceTimersByTime(60000) })
  fireEvent.click(screen.getByRole('button', { name: 'Study', exact: true }))
  expect(screen.getByRole('timer', { name: 'Break remaining' }).textContent).toBe('00:45')
  expect(screen.getByRole('button', { name: 'Pause', exact: true })).toBeTruthy()
  expect(screen.queryByRole('complementary', { name: 'Chat history' })).toBeNull()
})
it('completes and saves once while Coach is open', async () => {
  await start()
  fireEvent.click(screen.getByRole('button', { name: 'Coach', exact: true }))
  act(() => { vi.advanceTimersByTime(180000) })
  await waitFor(() => expect(writes).toHaveLength(1))
  expect(writes[0]).toMatchObject({ completed: true, totalMs: 180000, focusMs: 120000, breakMs: 60000 })
  fireEvent.click(screen.getByRole('button', { name: 'Study', exact: true }))
  await screen.findByText('Saved to study history.')
  expect(writes).toHaveLength(1)
})
it('still pauses after a full reload and excludes time while away', async () => {
  const { view } = await start()
  fireEvent.click(screen.getByRole('button', { name: 'Coach', exact: true }))
  act(() => { vi.advanceTimersByTime(15000) })
  view.unmount()
  act(() => { vi.advanceTimersByTime(60000) })
  render(<AuthProvider client={createTestAuthClient(session(STUDENT_A))}><App /></AuthProvider>)
  await screen.findByRole('textbox', { name: 'Message to coach' })
  fireEvent.click(screen.getByRole('button', { name: 'Study', exact: true }))
  expect(screen.getByRole('button', { name: 'Resume', exact: true })).toBeTruthy()
  expect(screen.getByRole('timer', { name: 'Focus remaining' }).textContent).toBe('00:45')
})
it('pauses and retains the current account timer when signing out from Coach', async () => {
  const { client } = await start()
  fireEvent.click(screen.getByRole('button', { name: 'Coach', exact: true }))
  act(() => { vi.advanceTimersByTime(15000) })
  fireEvent.click(screen.getByRole('button', { name: /Account menu for/ }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
  await screen.findByLabelText('Email')
  await waitFor(() => expect(client.stored).toBe(false))
  act(() => { vi.advanceTimersByTime(60000) })
  const saved = JSON.parse(localStorage.getItem(studyTimerKey(STUDENT_A.id)) ?? '{}')
  expect(saved).toMatchObject({ ownerId: STUDENT_A.id, elapsedMs: 15000, runningSinceMs: null })
  expect(writes).toHaveLength(0)
})


it.each(['/dashboard', '/coach'])('leaves the timer lock available to other tabs before the first Study visit from %s', async initialRoute => {
  window.history.replaceState({}, '', initialRoute)
  const original = Object.getOwnPropertyDescriptor(navigator, 'locks')
  const acquire = vi.fn((_name, _options, callback: () => Promise<void>) => Promise.resolve().then(callback))
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: acquire } })
  try {
    render(<AuthProvider client={createTestAuthClient(session(STUDENT_A))}><App /></AuthProvider>)
    await screen.findByRole('button', { name: 'Study', exact: true })
    await act(async () => {})
    expect(acquire).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Study', exact: true }))
    await screen.findByLabelText('Study method')
    expect(acquire).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Coach', exact: true }))
    await screen.findByRole('textbox', { name: 'Message to coach' })
    fireEvent.click(screen.getByRole('button', { name: 'Study', exact: true }))
    await screen.findByLabelText('Study method')
    expect(acquire).toHaveBeenCalledTimes(1)
  } finally {
    cleanup()
    if (original) Object.defineProperty(navigator, 'locks', original)
    else Reflect.deleteProperty(navigator, 'locks')
  }
})
