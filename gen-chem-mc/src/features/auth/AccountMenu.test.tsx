import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import AppLayout from '../../components/AppLayout'
import AccountMenu from './AccountMenu'
import AuthProvider from './AuthProvider'
import RequireAuth from './RequireAuth'
import { createTestAuthClient, session, STUDENT_A, type TestAuthClient } from './testAuthClient'

afterEach(cleanup)

// The shell as the coordinator patch composes it: RequireAuth around
// AppLayout, with AccountMenu in the accountMenu slot.
function mountShell(client: TestAuthClient) {
  render(
    <AuthProvider client={client}>
      <RequireAuth>
        <AppLayout activeRoute="/coach" onNavigate={() => {}} accountMenu={<AccountMenu />}>
          <p>Private study content</p>
        </AppLayout>
      </RequireAuth>
    </AuthProvider>,
  )
}

const menuButton = () => screen.getByRole('button', { name: `Account menu for ${STUDENT_A.email}` })

describe('account menu', () => {
  it('shows the signed-in student’s email after signing in (sign-in main, POST-2)', async () => {
    const client = createTestAuthClient({ kind: 'none' })
    client.signInResult = { ok: true, user: STUDENT_A }
    mountShell(client)
    await screen.findByRole('heading', { name: 'Sign in' })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: STUDENT_A.email } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-only-password' } }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Expand sidebar' }))
    expect((await screen.findByText(STUDENT_A.email!)).closest('button')).toBe(menuButton())
    expect(screen.queryByText('Profile / Settings')).toBeNull()
  })

  it('opens from the keyboard, announces its state, and closes with Escape (accessibility)', async () => {
    mountShell(createTestAuthClient(session(STUDENT_A)))
    await screen.findByText('Private study content')
    expect(menuButton().getAttribute('aria-haspopup')).toBe('menu')
    expect(menuButton().getAttribute('aria-expanded')).toBe('false')

    fireEvent.keyDown(menuButton(), { key: 'ArrowDown' })
    expect(menuButton().getAttribute('aria-expanded')).toBe('true')
    const signOutItem = screen.getByRole('menuitem', { name: 'Sign out' })
    expect(document.activeElement).toBe(signOutItem)
    expect(menuButton().getAttribute('aria-controls')).toBe(screen.getByRole('menu').id)

    fireEvent.keyDown(signOutItem, { key: 'Escape' })
    expect(menuButton().getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(menuButton())
  })

  it('closes when the student clicks elsewhere', async () => {
    mountShell(createTestAuthClient(session(STUDENT_A)))
    await screen.findByText('Private study content')
    fireEvent.click(menuButton())
    expect(screen.getByRole('menu')).toBeTruthy()
    fireEvent.pointerDown(screen.getByText('Private study content'))
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('signs the student out from the menu (sign-out steps 1-5)', async () => {
    const client = createTestAuthClient(session(STUDENT_A))
    mountShell(client)
    await screen.findByText('Private study content')
    fireEvent.click(menuButton())
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out' })) })
    expect(client.signOutLocal).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('Private study content')).toBeNull()
    expect(screen.queryByText(STUDENT_A.email!)).toBeNull()
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy()
    expect(screen.getByText('You are signed out. Sign in to continue.')).toBeTruthy()
  })

  it('renders nothing when no student is signed in', () => {
    render(<AuthProvider client={createTestAuthClient({ kind: 'none' })}><AccountMenu /></AuthProvider>)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
