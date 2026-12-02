import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { SignInResult } from '../features/auth/authClient'
import AuthProvider from '../features/auth/AuthProvider'
import RequireAuth from '../features/auth/RequireAuth'
import { createTestAuthClient, deferred, STUDENT_A, type TestAuthClient } from '../features/auth/testAuthClient'

// UC-ACCT-sign-in steps 2-7 and extensions 1b, 5a, 5b, 7a-7d.

afterEach(cleanup)

async function signInPage(client: TestAuthClient = createTestAuthClient({ kind: 'none' })) {
  render(<AuthProvider client={client}><RequireAuth><p>Private study content</p></RequireAuth></AuthProvider>)
  await screen.findByRole('heading', { name: 'Sign in' })
  return client
}

const emailField = () => screen.getByLabelText('Email') as HTMLInputElement
const passwordField = () => screen.getByLabelText('Password') as HTMLInputElement
const submitButton = () => screen.getByRole('button', { name: /sign in|signing in/i })

function fillAndSubmit(email: string, password: string) {
  fireEvent.change(emailField(), { target: { value: email } })
  fireEvent.change(passwordField(), { target: { value: password } })
  fireEvent.click(submitButton())
}

describe('signing in (main scenario)', () => {
  it('announces progress, signs the student in, and leaves no password behind (steps 3-8)', async () => {
    const client = await signInPage()
    const pending = deferred<SignInResult>()
    client.signInResult = pending
    fillAndSubmit('student.a@tcu.edu', 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials

    expect(client.signInWithPassword).toHaveBeenCalledExactlyOnceWith('student.a@tcu.edu', 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect((submitButton() as HTMLButtonElement).disabled).toBe(true)
    expect(submitButton().textContent).toBe('Signing in…')
    expect(screen.getAllByRole('status').some((node) => node.textContent === 'Signing in…')).toBe(true)
    expect(document.querySelector('form')?.getAttribute('aria-busy')).toBe('true')

    await act(async () => pending.resolve({ ok: true, user: STUDENT_A }))
    expect(screen.getByText('Private study content')).toBeTruthy()
    expect(screen.queryByLabelText('Password')).toBeNull()
    expect(document.querySelector('input[type="password"]')).toBeNull()
  })

  it('sends the normalized address to the identity provider (step 5)', async () => {
    const client = await signInPage()
    fillAndSubmit(' Student.A@TCU.EDU ', 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(client.signInWithPassword).toHaveBeenCalledWith('student.a@tcu.edu', 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
  })

  it('explains that the student needs to sign in again after an ended session (1b)', async () => {
    await signInPage(createTestAuthClient({ kind: 'ended' }))
    expect(screen.getByText('Your session ended. Sign in again.').getAttribute('role')).toBe('status')
  })
})

describe('checking the form (step 5)', () => {
  it.each([
    ['both fields', '', '', ['Email is required.', 'Password is required.']],
    ['the email', '', 'test-only-password', ['Email is required.']], // ggignore: fabricated auth fixture; mocked transport, no live credentials
    ['the password', 'student.a@tcu.edu', '', ['Password is required.']], // ggignore: fabricated auth fixture; mocked transport, no live credentials
  ])('marks %s as required without contacting the provider (5a)', async (_, email, password, messages) => {
    const client = await signInPage()
    fillAndSubmit(email, password)
    for (const message of messages) expect(screen.getByText(message, { selector: '.auth-field-error' })).toBeTruthy()
    expect(emailField().getAttribute('aria-invalid')).toBe(email ? null : 'true')
    expect(passwordField().getAttribute('aria-invalid')).toBe(password ? null : 'true')
    expect(screen.getByRole('alert').textContent).toBe(messages.join(' '))
    expect(document.activeElement).toBe(email ? passwordField() : emailField())
    expect(client.signInWithPassword).not.toHaveBeenCalled()
  })

  it('links each field error to its field', async () => {
    await signInPage()
    fillAndSubmit('', '')
    expect(document.getElementById(emailField().getAttribute('aria-describedby')!)?.textContent).toBe('Email is required.')
    expect(document.getElementById(passwordField().getAttribute('aria-describedby')!)?.textContent).toBe('Password is required.')
  })

  it.each(['a@gmail.com', 'a@my.tcu.edu', 'a@tcu.edu.example'])('refuses %s without contacting the provider (5b)', async (email) => {
    const client = await signInPage()
    fillAndSubmit(email, 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(screen.getByText('Only TCU email addresses (@tcu.edu) can sign in.', { selector: '.auth-field-error' })).toBeTruthy()
    expect(emailField().getAttribute('aria-invalid')).toBe('true')
    expect(client.signInWithPassword).not.toHaveBeenCalled()
  })
})

describe('provider refusals (step 7)', () => {
  it.each<[string, string, SignInResult, string]>([
    ['a wrong password (7a)', 'student.a@tcu.edu', { ok: false, reason: 'invalid-credentials' }, 'Email or password is incorrect.'], // ggignore: fabricated auth fixture; mocked transport, no live credentials
    ['an unknown email (7a)', 'no.such.student@tcu.edu', { ok: false, reason: 'invalid-credentials' }, 'Email or password is incorrect.'], // ggignore: fabricated auth fixture; mocked transport, no live credentials
    ['an unconfirmed email (7b)', 'student.a@tcu.edu', { ok: false, reason: 'email-not-confirmed' }, 'Confirm your email address first, using the verification email sent when you signed up.'], // ggignore: fabricated auth fixture; mocked transport, no live credentials
    ['an unreachable provider (7c)', 'student.a@tcu.edu', { ok: false, reason: 'unavailable' }, 'Sign-in is unavailable right now. Please try again.'], // ggignore: fabricated auth fixture; mocked transport, no live credentials
    ['too many attempts (7d)', 'student.a@tcu.edu', { ok: false, reason: 'rate-limited' }, 'There have been too many sign-in attempts. Please wait a few minutes before trying again.'], // ggignore: fabricated auth fixture; mocked transport, no live credentials
  ])('handles %s: keeps the email, clears the password, stores nothing', async (_, email, result, message) => {
    const client = await signInPage()
    client.signInResult = result
    fillAndSubmit(email, 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(message))
    expect(emailField().value).toBe(email)
    expect(passwordField().value).toBe('')
    expect((submitButton() as HTMLButtonElement).disabled).toBe(false)
    expect(client.stored).toBe(false)
    expect(screen.queryByText('Private study content')).toBeNull()
  })

  it('offers to try again when the provider is unreachable (7c1)', async () => {
    const client = await signInPage()
    client.signInResult = { ok: false, reason: 'unavailable' }
    fillAndSubmit('student.a@tcu.edu', 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    const tryAgain = await screen.findByRole('button', { name: 'Try again' })
    fireEvent.click(tryAgain)
    expect(document.activeElement).toBe(passwordField())
    client.signInResult = { ok: true, user: STUDENT_A }
    fillAndSubmit('student.a@tcu.edu', 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    expect(await screen.findByText('Private study content')).toBeTruthy()
  })

  it('shows the application message, never the SDK message', async () => {
    const client = await signInPage()
    client.signInResult = { ok: false, reason: 'invalid-credentials' }
    fillAndSubmit('student.a@tcu.edu', 'test-only-password') // ggignore: fabricated auth fixture; mocked transport, no live credentials
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Email or password is incorrect.'))
    expect(document.body.textContent).not.toMatch(/invalid_credentials|test-only SDK/i)
  })
})

it('shows and hides the password without submitting, and masks it again after a failed sign-in', async () => {
  const client = await signInPage()
  const fabricated = 'test-only-' + crypto.randomUUID()
  fireEvent.change(emailField(), { target: { value: STUDENT_A.email } })
  fireEvent.change(passwordField(), { target: { value: fabricated } })
  expect(passwordField().type).toBe('password')
  fireEvent.click(screen.getByRole('button', { name: 'Show password', exact: true }))
  expect(passwordField().type).toBe('text')
  expect(passwordField().value).toBe(fabricated)
  expect(client.signInWithPassword).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Hide password', exact: true }))
  expect(passwordField().type).toBe('password')
  fireEvent.click(screen.getByRole('button', { name: 'Show password', exact: true }))
  fireEvent.click(submitButton())
  await screen.findByText('Email or password is incorrect.')
  await waitFor(() => expect(passwordField().type).toBe('password'))
  expect(passwordField().value).toBe('')
  expect(client.signInWithPassword).toHaveBeenCalledWith(STUDENT_A.email, fabricated)
})
