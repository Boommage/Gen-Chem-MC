import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AuthUser } from '../../../shared/auth'
import Dashboard from '../../pages/Dashboard'
import AuthProvider from './AuthProvider'
import RequireAuth from './RequireAuth'
import type { ProfileResult } from './authClient'
import { createTestAuthClient, deferred, session, STUDENT_A, STUDENT_B } from './testAuthClient'

const LEGACY_USER: AuthUser = { id: STUDENT_A.id, email: STUDENT_A.email }
beforeEach(() => window.history.replaceState({}, '', '/dashboard'))
afterEach(cleanup)

function mount(client = createTestAuthClient(session(LEGACY_USER))) {
  const view = render(<AuthProvider client={client}><RequireAuth><Dashboard /></RequireAuth></AuthProvider>)
  return { client, ...view }
}
async function fillNames() {
  await screen.findByRole('heading', { name: 'Tell us your name' })
  fireEvent.change(screen.getByLabelText('First name'), { target: { value: '  Jordan  ' } })
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: '  Student  ' } })
}
function save() { fireEvent.click(screen.getByRole('button', { name: 'Save and continue' })) }

describe('required profile completion for existing accounts', () => {
  it('keeps the app behind the name prompt, then saves trimmed names and greets the current student', async () => {
    const { client } = mount()
    await fillNames()
    expect(screen.queryByRole('heading', { name: /Good afternoon/ })).toBeNull()
    save()
    expect(await screen.findByRole('heading', { name: 'Good afternoon, Jordan' })).toBeTruthy()
    expect(client.completeProfile).toHaveBeenCalledExactlyOnceWith('Jordan', 'Student')
  })

  it('requires both names and preserves entered names when saving fails, allowing retry', async () => {
    const { client } = mount()
    await screen.findByRole('heading', { name: 'Tell us your name' })
    save()
    expect(screen.getByRole('alert').textContent).toContain('Enter your first and last name')
    expect(client.completeProfile).not.toHaveBeenCalled()
    client.profileResult = { ok: false, reason: 'unavailable' }
    await fillNames()
    save()
    expect((await screen.findByRole('alert')).textContent).toContain('Your name could not be saved')
    expect((screen.getByLabelText('First name') as HTMLInputElement).value).toBe('  Jordan  ')
    client.profileResult = null
    save()
    expect(await screen.findByRole('heading', { name: 'Good afternoon, Jordan' })).toBeTruthy()
  })

  it('does not ask again after a named account is restored, and uses its own name', async () => {
    mount(createTestAuthClient(session(STUDENT_B)))
    expect(await screen.findByRole('heading', { name: 'Good afternoon, Blair' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Tell us your name' })).toBeNull()
    expect(screen.queryByText('Good afternoon, Alex')).toBeNull()
  })

  it('returns to sign-in if the profile save reports an expired session', async () => {
    const { client } = mount()
    client.profileResult = { ok: false, reason: 'session-ended' }
    await fillNames()
    save()
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: /Good afternoon/ })).toBeNull()
  })

  it.each(['sign-out', 'account-switch'] as const)('ignores a late profile save and USER_UPDATED after %s', async (action) => {
    const { client } = mount()
    const pending = deferred<ProfileResult>()
    client.profileResult = pending
    await fillNames()
    save()
    expect(screen.getByRole('button', { name: 'Saving your name…' }).hasAttribute('disabled')).toBe(true)
    if (action === 'sign-out') {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
      await screen.findByRole('heading', { name: 'Sign in' })
    } else {
      act(() => client.emit({ event: 'SIGNED_IN', user: STUDENT_B }))
      await screen.findByRole('heading', { name: 'Good afternoon, Blair' })
    }
    await act(async () => pending.resolve({ ok: true, user: { ...LEGACY_USER, firstName: 'Jordan', lastName: 'Student' } }))
    act(() => client.emit({ event: 'TOKEN_REFRESHED', user: STUDENT_A }))
    expect(screen.queryByRole('heading', { name: 'Good afternoon, Jordan' })).toBeNull()
    if (action === 'sign-out') expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy()
    else expect(screen.getByRole('heading', { name: 'Good afternoon, Blair' })).toBeTruthy()
  })
})
