// @vitest-environment node
import { expect, it } from 'vitest'
import { isTcuEmail, normalizeEmail } from './tcuEmail'

// UC-ACCT-sign-in 5b: only @tcu.edu addresses can sign in.
it.each(['a@gmail.com', 'a@my.tcu.edu', 'a@tcu.edu.example', 'a@tcu.edu@tcu.edu', '@tcu.edu', 'a b@tcu.edu', 'tcu.edu', ''])(
  'rejects %j', (email) => {
    expect(isTcuEmail(email)).toBe(false)
  },
)

it.each(['a@tcu.edu', ' A@TCU.EDU ', 'first.last@tcu.edu'])('accepts %j', (email) => {
  expect(isTcuEmail(email)).toBe(true)
})

it('trims and lowercases the address sent to the identity provider', () => {
  expect(normalizeEmail(' A@TCU.EDU ')).toBe('a@tcu.edu')
})
