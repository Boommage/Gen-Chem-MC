import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AuthContext } from '../features/auth/AuthContext'
import Progress from './Progress'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

function renderProgress(signOut = vi.fn(async () => {})) {
  return render(<AuthContext.Provider value={{
    state: { status: 'authenticated', user: { id: 'student-a', email: null } },
    getAccessToken: async () => 'test-only-student',
    signOut,
  }}><Progress /></AuthContext.Provider>)
}

function fillForm() {
  fireEvent.click(screen.getByRole('button', { name: 'Log study session' }))
  fireEvent.change(screen.getByLabelText('Study method'), { target: { value: 'other' } })
  fireEvent.change(screen.getByLabelText('Custom study method'), { target: { value: '  Concept mapping  ' } })
  fireEvent.change(screen.getByLabelText('Study start'), { target: { value: '2020-10-01T12:00' } })
  fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '181' } })
}

it('holds the valid draft after a failed save and retries with the same ID', async () => {
  const requests: { id: string; method: string; totalMs: number }[] = []
  vi.stubGlobal('fetch', vi.fn(async (_path, init: RequestInit) => {
    if (init.method !== 'POST') return Response.json({ sessions: [] })
    const body = JSON.parse(String(init.body))
    requests.push(body)
    if (requests.length === 1) return Response.json({ error: { code: 'STUDY_LOG_UNAVAILABLE', message: 'Try again.' } }, { status: 503 })
    return Response.json({ ...body, focusMs: null, breakMs: null }, { status: 201 })
  }))
  renderProgress()
  expect(await screen.findByText('No study sessions yet.')).toBeDefined()
  fillForm()
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }))
  expect(await screen.findByText('Try again.')).toBeDefined()
  expect(screen.getByLabelText('Custom study method')).toHaveProperty('value', '  Concept mapping  ')
  fireEvent.click(screen.getByRole('button', { name: 'Retry save' }))
  expect(await screen.findByText('Study session saved.')).toBeDefined()
  expect(await screen.findByText('Concept mapping')).toBeDefined()
  expect(requests[1]).toEqual(requests[0])
  expect(requests[0]).toMatchObject({ method: 'Concept mapping', totalMs: 181 * 60_000 })
})

it('flags a missing custom method and lets the student cancel without saving', async () => {
  const fetchCheck = vi.fn(async () => Response.json({ sessions: [] }))
  vi.stubGlobal('fetch', fetchCheck)
  renderProgress()
  await screen.findByText('No study sessions yet.')
  fillForm()
  fireEvent.change(screen.getByLabelText('Custom study method'), { target: { value: '  ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }))
  expect(screen.getByRole('alert').textContent).toBe('Enter a study method.')
  expect(screen.getByLabelText('Custom study method').getAttribute('aria-invalid')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByLabelText('Custom study method')).toBeNull()
  expect(fetchCheck).toHaveBeenCalledTimes(1)
})

it('keeps the saved row when a pre-save history request returns late', async () => {
  let resolveStale!: (value: Response) => void
  const stale = new Promise<Response>(resolve => { resolveStale = resolve })
  let reads = 0
  vi.stubGlobal('fetch', vi.fn(async (_path, init: RequestInit) => {
    if (init.method === 'POST') return Response.json({ ...JSON.parse(String(init.body)), focusMs: null, breakMs: null })
    return ++reads === 1 ? stale : Response.json({ sessions: [] })
  }))
  renderProgress()
  fillForm()
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }))
  expect(await screen.findByText('Concept mapping')).toBeDefined()
  await act(async () => { resolveStale(Response.json({ sessions: [] })) })
  expect(screen.getByText('Concept mapping')).toBeDefined()
})

it('signs out when the history request says sign-in expired', async () => {
  const signOut = vi.fn(async () => {})
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 'UNAUTHORIZED', message: 'Sign in.' } }, { status: 401 })))
  renderProgress(signOut)
  await screen.findByText('No study sessions yet.')
  expect(signOut).toHaveBeenCalledTimes(1)
})
