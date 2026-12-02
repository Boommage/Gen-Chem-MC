import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SignUpResult } from '../features/auth/authClient'
import AuthProvider from '../features/auth/AuthProvider'
import { createTestAuthClient, deferred, STUDENT_A, type TestAuthClient } from '../features/auth/testAuthClient'
import SignUp from './SignUp'

// UC-ACCT-sign-up steps 2-7 and extensions 5a-5d, 7a-7e, at the page level.
// The view switch, step 8, and settling are in RequireAuth.test.tsx.

afterEach(cleanup)

async function signUpPage(client: TestAuthClient = createTestAuthClient({ kind: 'none' })) {
  const onSignIn = vi.fn()
  render(<AuthProvider client={client}><SignUp onSignIn={onSignIn} /></AuthProvider>)
  await screen.findByRole('heading', { name: 'Create an account' })
  await waitFor(() => expect(client.restoreSession).toHaveBeenCalled())
  fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Alex' } })
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Student' } })
  return { client, onSignIn }
}

const emailField = () => screen.getByLabelText('Email') as HTMLInputElement
const passwordField = () => screen.getByLabelText('Password') as HTMLInputElement
const confirmField = () => screen.getByLabelText('Confirm password') as HTMLInputElement
const submitButton = () => screen.getByRole('button', { name: /create account|creating your account/i }) as HTMLButtonElement
const alertText = () => screen.getByRole('alert').textContent

function fillAndSubmit(email: string, password: string, confirm = password) {
  fireEvent.change(emailField(), { target: { value: email } })
  fireEvent.change(passwordField(), { target: { value: password } })
  fireEvent.change(confirmField(), { target: { value: confirm } })
  fireEvent.click(submitButton())
}

async function failWith(result: SignUpResult) {
  const page = await signUpPage()
  page.client.signUpResult = result
  await act(async () => fillAndSubmit('Student.A@tcu.edu', 'test-only-password')) // ggignore: fabricated auth fixture; mocked transport, no live credentials
  return page
}

describe('creating an account (main scenario)', () => {
  it('shows the password rule, announces progress, and sends the registration (steps 2-7)', async () => {
    const { client } = await signUpPage()
    expect(screen.getByText('At least 8 characters.')).toBeTruthy()
    const pending = deferred<SignUpResult>()
    client.signUpResult = pending
    fillAndSubmit('student.a@tcu.edu', 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials

    expect(client.signUp).toHaveBeenCalledExactlyOnceWith('student.a@tcu.edu', 'test-only-password', { firstName: 'Alex', lastName: 'Student' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(submitButton().disabled).toBe(true)
    expect(submitButton().textContent).toBe('Creating your account…')
    expect(screen.getAllByRole('status').some((node) => node.textContent === 'Creating your account…')).toBe(true)
    expect(document.querySelector('form')?.getAttribute('aria-busy')).toBe('true')
    // While registering, "Sign in instead" cannot switch pages (1a).
    expect((screen.getByRole('button', { name: 'Sign in instead' }) as HTMLButtonElement).disabled).toBe(true)

    await act(async () => pending.resolve({ ok: true, user: STUDENT_A }))
    expect(client.stored).toBe(true)
  })

  it('sends the normalized address to the identity provider (5b)', async () => {
    const { client } = await signUpPage()
    fillAndSubmit(' A@TCU.EDU ', 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(client.signUp).toHaveBeenCalledWith('a@tcu.edu', 'test-only-password', { firstName: 'Alex', lastName: 'Student' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it('offers Sign in instead without contacting the identity provider (1a)', async () => {
    const { client, onSignIn } = await signUpPage()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in instead' }))
    expect(onSignIn).toHaveBeenCalledExactlyOnceWith()
    expect(client.signUp).not.toHaveBeenCalled()
  })
})

describe('checking the form (step 5)', () => {
  it.each([
    ['email', '', 'test-only-password', 'test-only-password', 'Email is required.', emailField], // ggignore: fabricated auth fixture; mocked transport, no live credentials
    ['whitespace-only email', '   ', 'test-only-password', 'test-only-password', 'Email is required.', emailField], // ggignore: fabricated auth fixture; mocked transport, no live credentials
    ['password', 'student.a@tcu.edu', '', 'test-only-password', 'Password is required.', passwordField], // ggignore: fabricated auth fixture; mocked transport, no live credentials
    ['confirmation', 'student.a@tcu.edu', 'test-only-password', '', 'Confirm your password.', confirmField], // ggignore: fabricated auth fixture; mocked transport, no live credentials
  ])('marks an empty %s as required and does not contact the provider (5a)', async (_, email, password, confirm, message, field) => {
    const { client } = await signUpPage()
    fillAndSubmit(email, password, confirm)
    expect(field().getAttribute('aria-invalid')).toBe('true')
    expect(screen.getAllByText(message).length).toBeGreaterThan(0)
    expect(document.activeElement).toBe(field())
    expect(client.signUp).not.toHaveBeenCalled()
  })

  it('shows every field’s error at once and focuses the first invalid field (5a)', async () => {
    const { client } = await signUpPage()
    fillAndSubmit('', '', '')
    expect(emailField().getAttribute('aria-invalid')).toBe('true')
    expect(passwordField().getAttribute('aria-invalid')).toBe('true')
    expect(confirmField().getAttribute('aria-invalid')).toBe('true')
    expect(alertText()).toBe('Email is required. Password is required. Confirm your password.')
    expect(document.activeElement).toBe(emailField())
    expect(client.signUp).not.toHaveBeenCalled()
  })

  it.each(['a@gmail.com', 'a@my.tcu.edu', 'a@tcu.edu.example'])('rejects %s with the create-account message (5b)', async (email) => {
    const { client } = await signUpPage()
    fillAndSubmit(email, 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(screen.getAllByText('Only TCU email addresses (@tcu.edu) can create an account.').length).toBeGreaterThan(0)
    expect(document.activeElement).toBe(emailField())
    expect(client.signUp).not.toHaveBeenCalled()
  })

  it('shows the unmet rule for a 7-character password and keeps both passwords (5c)', async () => {
    const { client } = await signUpPage()
    fillAndSubmit('student.a@tcu.edu', 'seven77') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(screen.getAllByText('Password must be at least 8 characters.').length).toBeGreaterThan(0)
    expect(passwordField().value).toBe('seven77')
    expect(confirmField().value).toBe('seven77')
    expect(document.activeElement).toBe(passwordField())
    expect(client.signUp).not.toHaveBeenCalled()
  })

  it('accepts an 8-character password, counting spaces (5c)', async () => {
    const { client } = await signUpPage()
    fillAndSubmit('student.a@tcu.edu', ' eight8 ') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(client.signUp).toHaveBeenCalledWith('student.a@tcu.edu', ' eight8 ', { firstName: 'Alex', lastName: 'Student' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it('says the passwords don’t match and clears both (5d)', async () => {
    const { client } = await signUpPage()
    fillAndSubmit('student.a@tcu.edu', 'test-only-password', 'test-only-passwort') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(screen.getAllByText('Passwords don’t match.').length).toBeGreaterThan(0)
    expect(confirmField().getAttribute('aria-invalid')).toBe('true')
    expect(passwordField().value).toBe('')
    expect(confirmField().value).toBe('')
    expect(emailField().value).toBe('student.a@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(document.activeElement).toBe(passwordField())
    expect(client.signUp).not.toHaveBeenCalled()
  })

  it('clears both passwords when they differ even if the first is also too short (5c and 5d)', async () => {
    const { client } = await signUpPage()
    fillAndSubmit('student.a@tcu.edu', 'short', 'shorter') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(screen.getAllByText('Password must be at least 8 characters.').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Passwords don’t match.').length).toBeGreaterThan(0)
    expect(passwordField().value).toBe('')
    expect(confirmField().value).toBe('')
    expect(client.signUp).not.toHaveBeenCalled()
  })
})

describe('identity provider outcomes (step 7)', () => {
  it('says the account could not be created and offers Sign in with the email (7a)', async () => {
    const { onSignIn } = await failWith({ ok: false, reason: 'already-registered' })
    expect(alertText()).toContain('An account couldn’t be created with this email address.')
    expect(emailField().value).toBe('Student.A@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(passwordField().value).toBe('')
    expect(confirmField().value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(onSignIn).toHaveBeenCalledExactlyOnceWith({ email: 'student.a@tcu.edu', notice: 'account-exists' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it.each([
    [['length'], 'Use at least 8 characters.'],
    [['characters'], 'Use a mix of letters, numbers, and symbols.'],
    [['pwned'], 'This password has appeared in a data leak; choose another.'],
    [['something-new'], 'Choose a password of at least 8 characters that is hard to guess.'],
    [[], 'Choose a password of at least 8 characters that is hard to guess.'],
  ])('explains the weak-password reasons %j and clears both passwords (7b)', async (weakReasons, explanation) => {
    await failWith({ ok: false, reason: 'weak-password', weakReasons })
    expect(alertText()).toContain('That password isn’t strong enough.')
    expect(alertText()).toContain(explanation)
    expect(passwordField().value).toBe('')
    expect(confirmField().value).toBe('')
  })

  it('explains every reason when the provider gives several (7b)', async () => {
    await failWith({ ok: false, reason: 'weak-password', weakReasons: ['characters', 'pwned'] })
    expect(alertText()).toContain('Use a mix of letters, numbers, and symbols.')
    expect(alertText()).toContain('This password has appeared in a data leak; choose another.')
  })

  it('says account creation is unavailable, keeps the email, and Try again moves to the password (7c)', async () => {
    const { client } = await failWith({ ok: false, reason: 'unavailable' })
    expect(alertText()).toContain('Account creation is unavailable right now. Please try again.')
    expect(emailField().value).toBe('Student.A@tcu.edu') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(passwordField().value).toBe('')
    expect(confirmField().value).toBe('')
    expect(client.stored).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(document.activeElement).toBe(passwordField())
  })

  it('asks the student to wait after too many attempts (7d)', async () => {
    await failWith({ ok: false, reason: 'rate-limited' })
    expect(alertText()).toBe('There have been too many attempts. Please wait a few minutes before trying again.')
    expect(passwordField().value).toBe('')
  })

  it('hands off to sign-in with the email when the account has no session (7e)', async () => {
    const { client, onSignIn } = await failWith({ ok: false, reason: 'no-session' })
    expect(onSignIn).toHaveBeenCalledExactlyOnceWith({ email: 'student.a@tcu.edu', notice: 'account-created' }) // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(client.stored).toBe(false)
  })
})

describe('accessibility', () => {
  it('labels inputs, links the password rule, and uses new-password autocomplete', async () => {
    await signUpPage()
    expect(emailField().getAttribute('autocomplete')).toBe('email')
    expect(passwordField().getAttribute('autocomplete')).toBe('new-password')
    expect(confirmField().getAttribute('autocomplete')).toBe('new-password')
    const rule = screen.getByText('At least 8 characters.')
    expect(passwordField().getAttribute('aria-describedby')?.split(' ')).toContain(rule.id)
  })

  it('keeps the rule linked alongside a field error, and announces errors', async () => {
    await signUpPage()
    fillAndSubmit('student.a@tcu.edu', 'short') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(passwordField().getAttribute('aria-describedby')).toBe('auth-signup-password-rule auth-signup-password-error')
    expect(screen.getByRole('alert').textContent).toContain('Password must be at least 8 characters.')
  })
})

it('toggles password and confirmation independently without changing their values or submitting', async () => {
  const { client } = await signUpPage()
  const fabricated = 'test-only-' + crypto.randomUUID()
  fireEvent.change(passwordField(), { target: { value: fabricated } })
  fireEvent.change(confirmField(), { target: { value: fabricated } })
  expect(passwordField().type).toBe('password')
  expect(confirmField().type).toBe('password')
  fireEvent.click(screen.getByRole('button', { name: 'Show password', exact: true }))
  expect(passwordField().type).toBe('text')
  expect(confirmField().type).toBe('password')
  fireEvent.click(screen.getByRole('button', { name: 'Show confirm password', exact: true }))
  expect(confirmField().type).toBe('text')
  fireEvent.click(screen.getByRole('button', { name: 'Hide password', exact: true }))
  fireEvent.click(screen.getByRole('button', { name: 'Hide confirm password', exact: true }))
  expect(passwordField().type).toBe('password')
  expect(confirmField().type).toBe('password')
  expect(passwordField().value).toBe(fabricated)
  expect(confirmField().value).toBe(fabricated)
  expect(client.signUp).not.toHaveBeenCalled()
})

it('requires first and last names and trims them before creating the account', async () => {
  const { client } = await signUpPage()
  fireEvent.change(screen.getByLabelText('First name'), { target: { value: ' ' } })
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: '' } })
  const fabricated = 'test-only-' + crypto.randomUUID()
  fillAndSubmit(STUDENT_A.email!, fabricated)
  expect(screen.getByText('Enter your first name (up to 100 characters).')).toBeTruthy()
  expect(screen.getByText('Enter your last name (up to 100 characters).')).toBeTruthy()
  expect(client.signUp).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('First name'), { target: { value: '  Victor  ' } })
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: ' Pérez ' } })
  fireEvent.click(submitButton())
  expect(client.signUp).toHaveBeenCalledWith(STUDENT_A.email, fabricated, { firstName: 'Victor', lastName: 'Pérez' })
})
