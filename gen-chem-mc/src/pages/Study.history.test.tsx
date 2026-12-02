import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AuthProvider from '../features/auth/AuthProvider'
import RequireAuth from '../features/auth/RequireAuth'
import { createTestAuthClient, session, STUDENT_A, STUDENT_B } from '../features/auth/testAuthClient'
import { SidebarContext } from '../components/SidebarContext'
import type { StudySession } from '../../shared/studySessions'
import { studyTimerKey } from '../lib/studyTimerStorage'
import Study from './Study'
let entries: StudySession[]
let failSave: boolean
let writes: { body: StudySession; authorization: string | null }[]
beforeEach(() => {
  localStorage.clear(); entries = []; writes = []; failSave = false
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit = {}) => {
    if (init.method === 'POST') {
      const body = JSON.parse(String(init.body)) as StudySession
      writes.push({ body, authorization: new Headers(init.headers).get('Authorization') })
      if (failSave) return Response.json({ error: { code: 'STUDY_LOG_UNAVAILABLE', message: 'Retry.' } }, { status: 503 })
      entries = [...entries.filter(s => s.id !== body.id), body]
      return Response.json(body, { status: 201 })
    }
    return Response.json({ sessions: entries })
  }))
})
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); vi.unstubAllGlobals() })
function start() {
  fireEvent.change(screen.getByLabelText('Study method'), { target: { value: 'Flashcards' } })
  fireEvent.change(screen.getByLabelText('Total (minutes)'), { target: { value: '3' } })
  fireEvent.change(screen.getByLabelText('Focus (minutes)'), { target: { value: '1' } })
  fireEvent.change(screen.getByLabelText('Break (minutes)'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
}
async function mount(expectSetup = true) {
  const client = createTestAuthClient(session(STUDENT_A))
  const panel = document.createElement('aside')
  document.body.appendChild(panel)
  const view = render(<AuthProvider client={client}><RequireAuth><SidebarContext.Provider value={panel}><Study /></SidebarContext.Provider></RequireAuth></AuthProvider>)
  if (expectSetup) await screen.findByLabelText('Study method')
  else await screen.findByRole('heading', { name: 'Session ended' })
  return { client, panel, close() { view.unmount(); panel.remove() } }
}
it('automatically saves completion with exact schedule, start/end and one sidebar entry', async () => {
  const view = await mount()
  start()
  act(() => { vi.advanceTimersByTime(180000) })
  await waitFor(() => expect(writes).toHaveLength(1))
  expect(writes[0].body).toMatchObject({ source: 'timer', method: 'Flashcards', totalMs: 180000,
    focusMs: 120000, breakMs: 60000, plannedMs: 180000, focusIntervalMs: 60000, breakIntervalMs: 60000, completed: true })
  expect(Date.parse(writes[0].body.endedAt!) - Date.parse(writes[0].body.startedAt)).toBe(180000)
  await within(view.panel).findByText('Completed')
  expect(within(view.panel).getAllByRole('listitem')).toHaveLength(1)
  await screen.findByText('Saved to study history.')
  view.close()
})
it('keeps a failed early-end save for a same-ID retry and restores its saved history', async () => {
  const view = await mount()
  start()
  act(() => { vi.advanceTimersByTime(15000) })
  failSave = true
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  fireEvent.click(screen.getByRole('button', { name: 'End session' }))
  await within(view.panel).findByRole('button', { name: 'Retry study history' })
  const first = writes[0].body
  expect(first).toMatchObject({ completed: false, totalMs: 15000, focusMs: 15000, breakMs: 0 })
  expect(localStorage.getItem(studyTimerKey(STUDENT_A.id) + ':pending:' + first.id)).not.toBeNull()
  failSave = false
  fireEvent.click(within(view.panel).getByRole('button', { name: 'Retry study history' }))
  await within(view.panel).findByText('Ended early')
  expect(writes).toHaveLength(2)
  expect(writes[1].body).toEqual(first)
  expect(entries).toHaveLength(1)
  expect(localStorage.getItem(studyTimerKey(STUDENT_A.id) + ':pending:' + first.id)).toBeNull()
  view.close()
  const reopened = await mount(false)
  await within(reopened.panel).findByText('Ended early')
  expect(writes).toHaveLength(2)
  reopened.close()
})
it('retains separate paused timers and never shows A timer to B on account switch', async () => {
  const view = await mount()
  start()
  act(() => { vi.advanceTimersByTime(15000) })
  view.client.tokenResult = session(STUDENT_B)
  entries = []
  await act(async () => { view.client.emit({ event: 'SIGNED_IN', user: STUDENT_B }) })
  await screen.findByLabelText('Study method')
  expect(screen.queryByText('Study method: Flashcards')).toBeNull()
  expect(localStorage.getItem(studyTimerKey(STUDENT_A.id))).not.toBeNull()
  fireEvent.change(screen.getByLabelText('Study method'), { target: { value: 'Review notes' } })
  fireEvent.change(screen.getByLabelText('Total (minutes)'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  expect(screen.getByText('Study method: Review notes')).toBeTruthy()
  view.client.tokenResult = session(STUDENT_A)
  await act(async () => { view.client.emit({ event: 'SIGNED_IN', user: STUDENT_A }) })
  await screen.findByRole('button', { name: 'Resume' })
  expect(screen.getByText('Study method: Flashcards')).toBeTruthy()
  expect(screen.queryByText('Study method: Review notes')).toBeNull()
  expect(screen.getByText('Session remaining: 02:45')).toBeTruthy()
  view.close()
})


it('updates the sidebar and confirms an early-ended session immediately without Retry', async () => {
  const view = await mount()
  start()
  act(() => { vi.advanceTimersByTime(2500) })
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }))
  fireEvent.click(screen.getByRole('button', { name: 'End session' }))
  await within(view.panel).findByText('Ended early')
  await screen.findByText('Saved to study history.')
  expect(within(view.panel).queryByRole('button', { name: 'Retry study history' })).toBeNull()
  expect(writes).toHaveLength(1)
  expect(writes[0].body).toMatchObject({ completed: false, totalMs: 2500 })
  expect(localStorage.getItem(studyTimerKey(STUDENT_A.id) + ':pending:' + writes[0].body.id)).toBeNull()
  view.close()
})
