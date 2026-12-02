import { createContext, useContext } from 'react'
import type { SignInResult, SignUpResult, ProfileNames, ProfileResult } from './authClient'

// Auth-feature state that is not part of the frozen AuthContextValue: the
// sign-in page's notice, the sign-out-settling flag, and the sign-in and
// sign-up actions (docs/design/acct.md,
// "Sign-in notices live inside the auth feature"). Other features never read it.

export type AuthNotice = 'signed-out' | 'session-ended' | null

// What the create-account page hands to the sign-in page (sign-up 7a1, 7e1).
export interface SignInHandoff {
  email: string
  notice: 'account-exists' | 'account-created'
}

export interface AuthInternalValue {
  notice: AuthNotice
  signingOut: boolean
  signIn(email: string, password: string): Promise<SignInResult>
  signUp(email: string, password: string, names?: ProfileNames): Promise<SignUpResult>
  completeProfile(firstName: string, lastName: string): Promise<ProfileResult>
  retry(): void
}

export const AuthInternalContext = createContext<AuthInternalValue | undefined>(undefined)

export function useAuthInternal() {
  const value = useContext(AuthInternalContext)
  if (!value) throw new Error('useAuthInternal must be used inside AuthProvider.')
  return value
}
