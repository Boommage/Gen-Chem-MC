import { createContext, useContext } from 'react'
import type { SignInResult, SignUpResult } from './authClient'

// Auth-feature state that is not part of the frozen AuthContextValue: the
// sign-in page's notice, the sign-out-settling flag, and the sign-in and
// sign-up actions (docs/design/acct.md,
// "Sign-in notices live inside the auth feature"). Other features never read it.

export type AuthNotice = 'signed-out' | 'session-ended' | null

export interface AuthInternalValue {
  notice: AuthNotice
  signingOut: boolean
  signIn(email: string, password: string): Promise<SignInResult>
  signUp(email: string, password: string): Promise<SignUpResult>
  retry(): void
}

export const AuthInternalContext = createContext<AuthInternalValue | undefined>(undefined)

export function useAuthInternal() {
  const value = useContext(AuthInternalContext)
  if (!value) throw new Error('useAuthInternal must be used inside AuthProvider.')
  return value
}
