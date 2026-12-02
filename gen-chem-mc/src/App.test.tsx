import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import AuthProvider from './features/auth/AuthProvider'
import { createTestAuthClient, deferred, session, STUDENT_A, STUDENT_B } from './features/auth/testAuthClient'

const conversationId = '00000000-0000-4000-8000-000000000001'
const time = '2026-11-30T12:00:00.000Z'
const summary = { id: conversationId, title: 'Private study chat', createdAt: time, updatedAt: time }
const savedMessage = {
  id: '00000000-0000-4000-8000-000000000002', conversationId,
  turnId: '00000000-0000-4000-8000-000000000003', role: 'user',
  content: 'Private saved question', createdAt: time, turnStatus: 'completed',
}
const unavailable = (status: number) => Response.json({ error: { code: status === 401 ? 'UNAUTHORIZED' : 'AUTH_UNAVAILABLE', message: 'Please retry.' } }, { status })
const expandSidebar = async () => fireEvent.click(await screen.findByRole('button', { name: 'Expand sidebar' }))
let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  window.history.replaceState({}, '', '/coach')
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  fetchMock = vi.fn(async (path: string) => path === '/api/study-sessions' ? Response.json({ sessions: [] }) : path.endsWith('/messages')
    ? Response.json({ messages: [savedMessage], nextCursor: null })
    : Response.json({ conversations: [summary], nextCursor: null }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('keeps the requested route through sign-in and loads saved chats using the student bearer', async () => {
  const client = createTestAuthClient()
  client.signInResult = { ok: true, user: STUDENT_A }
  client.tokenResult = session(STUDENT_A)
  render(<AuthProvider client={client}><App /></AuthProvider>)
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: STUDENT_A.email } })
  // Fabricated input, used only by the fake client; no live Auth request.
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-only-' + crypto.randomUUID() } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  await expandSidebar()
  await screen.findByRole('button', { name: /Private study chat/ })
  expect(window.location.pathname).toBe('/coach')
  expect(new Headers(fetchMock.mock.calls[0][1].headers).get('Authorization')).toBe('Bearer test-only-token-' + STUDENT_A.id)
  expect(screen.getByRole('button', { name: /Account menu for/ }).closest('.sidebar-footer')?.classList.contains('has-account')).toBe(true)
})

it('a saved-data 401 ends the real provider session and removes private content', async () => {
  const client = createTestAuthClient(session(STUDENT_A))
  render(<AuthProvider client={client}><App /></AuthProvider>)
  await expandSidebar()
  fireEvent.click(await screen.findByRole('button', { name: /Private study chat/ }))
  await screen.findByText('Private saved question')
  fetchMock.mockResolvedValue(unavailable(401))
  fireEvent.change(screen.getByRole('textbox', { name: 'Message to coach' }), { target: { value: 'Follow-up question' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByLabelText('Email')
  expect(client.signOutLocal).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('Private saved question')).toBeNull()
  expect(screen.queryByText('Follow-up question')).toBeNull()
})

it('a signing-service 503 preserves the session and offers a history retry', async () => {
  const client = createTestAuthClient(session(STUDENT_A))
  fetchMock.mockImplementation(async (path: string) => path === '/api/study-sessions' ? Response.json({ sessions: [] }) : unavailable(503))
  render(<AuthProvider client={client}><App /></AuthProvider>)
  await expandSidebar()
  await screen.findByText('Please retry.')
  expect(screen.getByRole('button', { name: /Account menu for/ })).toBeTruthy()
  expect(client.signOutLocal).not.toHaveBeenCalled()
  fetchMock.mockResolvedValue(Response.json({ conversations: [summary], nextCursor: null }))
  fireEvent.click(screen.getByRole('button', { name: 'Retry history' }))
  await screen.findByRole('button', { name: /Private study chat/ })
})

it('sign-out aborts a pending response and prevents its late result entering another account', async () => {
  const client = createTestAuthClient(session(STUDENT_A))
  const gate = deferred<Response>()
  const normal = fetchMock.getMockImplementation()!
  let pendingSignal: AbortSignal | undefined
  fetchMock.mockImplementation(async (path: string, init: RequestInit = {}) => {
    if (init.method === 'POST') { pendingSignal = init.signal ?? undefined; return gate.promise }
    return normal(path, init)
  })
  render(<AuthProvider client={client}><App /></AuthProvider>)
  await screen.findByRole('textbox', { name: 'Message to coach' })
  fireEvent.change(screen.getByRole('textbox', { name: 'Message to coach' }), { target: { value: 'Private pending question' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByRole('status', { name: 'Coach is thinking' })
  fireEvent.click(screen.getByRole('button', { name: /Account menu for/ }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }))
  await screen.findByLabelText('Email')
  expect(pendingSignal?.aborted).toBe(true)
  await waitFor(() => expect(client.stored).toBe(false))
  client.tokenResult = session(STUDENT_B)
  await act(async () => { client.emit({ event: 'SIGNED_IN', user: STUDENT_B }) })
  await screen.findByRole('button', { name: 'Account menu for ' + STUDENT_B.email })
  await act(async () => { gate.resolve(unavailable(401)) })
  expect(screen.queryByText('Private pending question')).toBeNull()
  expect(client.signOutLocal).toHaveBeenCalledTimes(1)
  expect(screen.queryByLabelText('Email')).toBeNull()
})

it('a private-image 401 signs out instead of merely showing an image error', async () => {
  const client = createTestAuthClient(session(STUDENT_A))
  fetchMock.mockImplementation(async (path: string) => {
    if (path.includes('/attachments/')) return unavailable(401)
    if (path.endsWith('/messages')) return Response.json({ messages: [{
      ...savedMessage, attachment: { id: '00000000-0000-4000-8000-000000000004', mimeType: 'image/png', bytes: 100, width: 10, height: 10 },
    }], nextCursor: null })
    return Response.json({ conversations: [summary], nextCursor: null })
  })
  render(<AuthProvider client={client}><App /></AuthProvider>)
  await expandSidebar()
  fireEvent.click(await screen.findByRole('button', { name: /Private study chat/ }))
  await screen.findByLabelText('Email')
  expect(client.signOutLocal).toHaveBeenCalledTimes(1)
  expect(screen.queryByText('Private saved question')).toBeNull()
})

it('shows history in the shared sidebar and preserves a draft when the sidebar is collapsed', async () => {
  render(<AuthProvider client={createTestAuthClient(session(STUDENT_A))}><App /></AuthProvider>)
  const sidebar = await screen.findByRole('complementary', { name: 'App sidebar' })
  const toggle = within(sidebar).getByRole('button', { name: 'Expand sidebar' })
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(within(sidebar).queryByRole('complementary', { name: 'Chat history' })).toBeNull()
  fireEvent.click(within(sidebar).getByRole('button', { name: 'Coach' }))
  const panel = within(sidebar).getByRole('region', { name: 'Coach' })
  expect(toggle.getAttribute('aria-controls')).toBe(panel.id)
  expect(toggle.getAttribute('aria-expanded')).toBe('true')
  expect(within(panel).getByRole('heading', { name: 'Coach' })).toBeTruthy()
  const savedChat = await within(panel).findByRole('button', { name: /Private study chat/ })
  expect(within(panel).getByRole('button', { name: 'New chat' })).toBeTruthy()
  expect(within(screen.getByRole('main')).queryByRole('complementary', { name: 'Chat history' })).toBeNull()
  await screen.findByRole('heading', { name: 'What would you like to work on?' })
  const input = screen.getByRole('textbox', { name: 'Message to coach' })
  fireEvent.change(input, { target: { value: 'Keep this unsent draft' } })
  fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
  expect(screen.getByRole('button', { name: 'Expand sidebar' }).getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByRole('button', { name: /Private study chat/ })).toBeNull()
  expect((input as HTMLTextAreaElement).value).toBe('Keep this unsent draft')
  expect(screen.getByRole('button', { name: /Account menu for/ })).toBeTruthy()
  fireEvent.click(toggle)
  savedChat.focus()
  fireEvent.keyDown(savedChat, { key: 'Escape' })
  expect(toggle.getAttribute('aria-expanded')).toBe('false')
  expect(document.activeElement).toBe(toggle)
  fireEvent.click(toggle)
  fireEvent.click(savedChat)
  await screen.findByText('Private saved question')

  fireEvent.click(within(sidebar).getByRole('button', { name: 'Study' }))
  expect(window.location.pathname).toBe('/study')
  expect(within(sidebar).getByRole('region', { name: 'Study' })).toBeTruthy()
  expect(within(sidebar).queryByRole('complementary', { name: 'Chat history' })).toBeNull()
})

it('Enter submits the multiline composer while Shift+Enter does not submit', async () => {
  const gate = deferred<Response>()
  const normal = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation((path: string, init: RequestInit = {}) => init.method === 'POST' ? gate.promise : normal(path, init))
  render(<AuthProvider client={createTestAuthClient(session(STUDENT_A))}><App /></AuthProvider>)
  const input = await screen.findByRole('textbox', { name: 'Message to coach' })
  expect(input.tagName).toBe('TEXTAREA')
  fireEvent.change(input, { target: { value: 'First line\nSecond line' } })
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
  expect(fetchMock.mock.calls.some(call => call[1]?.method === 'POST')).toBe(false)
  fireEvent.keyDown(input, { key: 'Enter' })
  await screen.findByRole('status', { name: 'Coach is thinking' })
  const calls = fetchMock.mock.calls.filter(call => call[1]?.method === 'POST')
  expect(calls).toHaveLength(1)
  expect(JSON.parse(calls[0][1].body).firstTurn.content).toBe('First line\nSecond line')
})
