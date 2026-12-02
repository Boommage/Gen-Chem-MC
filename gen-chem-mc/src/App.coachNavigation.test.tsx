import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'
import AuthProvider from './features/auth/AuthProvider'
import { createTestAuthClient, deferred, session, STUDENT_A } from './features/auth/testAuthClient'

afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
it.each([true, false])('finishes a response after immediate Dashboard navigation (return before completion: %s)', async returnFirst => {
  localStorage.clear()
  window.history.replaceState({}, '', '/coach')
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  const gate = deferred<Response>()
  let signal: AbortSignal | undefined
  let posts = 0
  let summary: unknown
  let result: unknown
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit = {}) => {
    if (path === '/api/study-sessions') return Response.json({ sessions: [] })
    if (init.method === 'POST') {
      posts++
      signal = init.signal ?? undefined
      const input = JSON.parse(String(init.body))
      const at = new Date().toISOString()
      summary = { id: input.id, title: 'Study check-in', createdAt: at, updatedAt: at }
      result = { conversation: summary, turn: { turnId: input.firstTurn.clientTurnId, status: 'completed', messages: [
        { id: crypto.randomUUID(), conversationId: input.id, turnId: input.firstTurn.clientTurnId,
          role: 'user', content: input.firstTurn.content, createdAt: at, turnStatus: 'completed' },
        { id: crypto.randomUUID(), conversationId: input.id, turnId: input.firstTurn.clientTurnId,
          role: 'assistant', content: 'What would you like to study?', createdAt: at, turnStatus: 'completed' },
      ] } }
      return gate.promise
    }
    return Response.json({ conversations: summary ? [summary] : [], nextCursor: null })
  }))
  render(<AuthProvider client={createTestAuthClient(session(STUDENT_A))}><App /></AuthProvider>)
  fireEvent.change(await screen.findByRole('textbox', { name: 'Message to coach' }), { target: { value: 'yo' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: 'Dashboard', exact: true }))
  await screen.findByRole('heading', { name: 'Good afternoon, Alex' })
  await waitFor(() => expect(posts).toBe(1))
  expect(signal?.aborted).toBe(false)
  if (returnFirst) {
    fireEvent.click(screen.getByRole('button', { name: 'Coach', exact: true }))
    expect(screen.getByRole('status', { name: 'Coach is thinking' })).toBeTruthy()
  }
  await act(async () => { gate.resolve(Response.json(result)) })
  if (!returnFirst) fireEvent.click(screen.getByRole('button', { name: 'Coach', exact: true }))
  await screen.findByText('What would you like to study?')
  expect(screen.queryByRole('status', { name: 'Coach is thinking' })).toBeNull()
  expect(screen.getAllByText('yo')).toHaveLength(1)
  expect(signal?.aborted).toBe(false)
  expect(posts).toBe(1)
})
