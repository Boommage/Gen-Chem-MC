import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AuthContext, type AuthContextValue, type AuthState } from './AuthContext'
import { getAuthClient, type AuthClient, type SessionResult } from './authClient'
import { AuthInternalContext, type AuthInternalValue, type AuthNotice } from './authInternal'

export const SIGN_IN_UNAVAILABLE = 'Sign-in is unavailable right now. Please try again.'
export const SIGN_IN_NOT_CONFIGURED = 'Sign-in is not configured for this site.'
export const TOKEN_UNAVAILABLE = 'Sign-in could not be checked. Please retry.'

interface AuthProviderProps {
  children: ReactNode
  // Tests pass a fake; the app uses the configured Supabase client.
  client?: AuthClient | null
}

// The one source of session state (docs/design/acct.md, AuthProvider rules).
export default function AuthProvider({ children, client: suppliedClient }: AuthProviderProps) {
  const [client] = useState(() => (suppliedClient === undefined ? getAuthClient() : suppliedClient))
  const [state, setState] = useState<AuthState>(() => (client ? { status: 'loading' } : { status: 'error', message: SIGN_IN_NOT_CONFIGURED }))
  const [notice, setNotice] = useState<AuthNotice>(null)
  const [signingOut, setSigningOut] = useState(false)
  const stateRef = useRef(state)
  const signingOutRef = useRef(false)
  const signOutPromise = useRef<Promise<void> | null>(null)
  const restoreRun = useRef(0)

  const update = useCallback((next: AuthState) => {
    stateRef.current = next
    setState(next)
  }, [])

  const endSession = useCallback((reason: AuthNotice) => {
    // Entering anonymous drops the user's ID and email at once.
    update({ status: 'anonymous' })
    setNotice(reason)
  }, [update])

  const applyRestore = useCallback((result: SessionResult) => {
    if (result.kind === 'session') {
      setNotice(null)
      update({ status: 'authenticated', user: result.user })
    } else if (result.kind === 'none') update({ status: 'anonymous' })
    else if (result.kind === 'ended') endSession('session-ended')
    else update({ status: 'error', message: SIGN_IN_UNAVAILABLE })
  }, [endSession, update])

  // The state is already 'loading' on mount; retry sets it before calling this.
  const restore = useCallback(() => {
    if (!client) return
    const run = ++restoreRun.current
    void client.restoreSession().then((result) => {
      // Ignore a restore overtaken by a sign-in, sign-out, or later retry.
      if (run === restoreRun.current && stateRef.current.status === 'loading') applyRestore(result)
    })
  }, [applyRestore, client])

  useEffect(() => {
    if (!client) return
    // Subscribe first, then restore once (start-up rule).
    const unsubscribe = client.onChange((change) => {
      // While sign-out settles, no event may return the old session.
      if (signingOutRef.current) return
      const current = stateRef.current
      if (change.event === 'SIGNED_OUT') {
        // A sign-out this tab did not start: refresh refused or another tab.
        if (current.status === 'authenticated' || current.status === 'error') endSession('session-ended')
        return
      }
      if (current.status === 'loading') return
      // A late metadata update or refresh cannot restore a signed-out account
      // or replace a different student. Only SIGNED_IN changes identity.
      if (change.event !== 'SIGNED_IN' && (current.status !== 'authenticated' || current.user.id !== change.user.id)) return
      if (current.status === 'authenticated' && current.user.id === change.user.id && current.user.email === change.user.email
        && current.user.firstName === change.user.firstName && current.user.lastName === change.user.lastName) return
      restoreRun.current += 1
      setNotice(null)
      update({ status: 'authenticated', user: change.user })
    })
    restore()
    return () => {
      restoreRun.current += 1
      unsubscribe()
    }
  }, [client, endSession, restore, update])

  const getAccessToken = useCallback(async () => {
    const current = stateRef.current
    if (!client || current.status !== 'authenticated') return null
    const result = await client.getAccessToken()
    // Drop the result only if a different student, or nobody, is signed in now.
    // A same-student update (USER_UPDATED) during the call keeps the token.
    const now = stateRef.current
    if (signingOutRef.current || now.status !== 'authenticated' || now.user.id !== current.user.id) return null
    if (result.kind === 'unavailable') throw new Error(TOKEN_UNAVAILABLE)
    if (result.kind !== 'session') {
      endSession('session-ended')
      return null
    }
    if (result.user.id !== current.user.id) {
      // Another tab switched accounts. Never hand out a token for a different
      // student than the one on screen.
      update({ status: 'authenticated', user: result.user })
      return null
    }
    return result.accessToken
  }, [client, endSession, update])

  const signOut = useCallback(() => {
    if (signOutPromise.current) return signOutPromise.current
    // Already signed out (for example, the session ended before a 401 arrived):
    // keep the existing notice and leave the provider alone.
    if (stateRef.current.status === 'anonymous') return Promise.resolve()
    // Clear the screen first, then end the session (sign-out steps 2-4).
    signingOutRef.current = true
    setSigningOut(true)
    restoreRun.current += 1
    endSession('signed-out')
    const settle = async () => {
      try {
        await client?.signOutLocal()
      } finally {
        signingOutRef.current = false
        signOutPromise.current = null
        setSigningOut(false)
      }
    }
    signOutPromise.current = settle()
    return signOutPromise.current
  }, [client, endSession])

  const signIn = useCallback<AuthInternalValue['signIn']>(async (email, password) => {
    if (!client || signingOutRef.current) return { ok: false, reason: 'unavailable' }
    const result = await client.signInWithPassword(email, password)
    if (result.ok && !signingOutRef.current) {
      restoreRun.current += 1
      setNotice(null)
      update({ status: 'authenticated', user: result.user })
    }
    return result
  }, [client, update])

  // UC-ACCT-sign-up steps 6-8, mirroring signIn(). The SDK's SIGNED_IN for the
  // same session may arrive first; whichever comes second changes nothing.
  const signUp = useCallback<AuthInternalValue['signUp']>(async (email, password, names) => {
    if (!client || signingOutRef.current) return { ok: false, reason: 'unavailable' }
    const result = await client.signUp(email, password, names)
    if (result.ok && !signingOutRef.current) {
      window.history.replaceState({}, '', '/dashboard')
      window.dispatchEvent(new PopStateEvent('popstate'))
      const current = stateRef.current
      if (current.status !== 'authenticated' || current.user.id !== result.user.id || current.user.email !== result.user.email) {
        restoreRun.current += 1
        setNotice(null)
        update({ status: 'authenticated', user: result.user })
      }
    }
    return result
  }, [client, update])

  const completeProfile = useCallback<AuthInternalValue['completeProfile']>(async (firstName, lastName) => {
    const current = stateRef.current
    if (!client || signingOutRef.current || current.status !== 'authenticated') return { ok: false, reason: 'session-ended' }
    const result = await client.completeProfile(firstName, lastName)
    const now = stateRef.current
    if (signingOutRef.current || now.status !== 'authenticated' || now.user.id !== current.user.id) return { ok: false, reason: 'session-ended' }
    if (result.ok) {
      if (result.user.id !== current.user.id) return { ok: false, reason: 'session-ended' }
      update({ status: 'authenticated', user: result.user })
    } else if (result.reason === 'session-ended') endSession('session-ended')
    return result
  }, [client, endSession, update])

  // Try again after sign-in 1c (1c1).
  const retry = useCallback(() => {
    if (!client || stateRef.current.status !== 'error') return
    update({ status: 'loading' })
    restore()
  }, [client, restore, update])

  const value = useMemo<AuthContextValue>(() => ({ state, getAccessToken, signOut }), [getAccessToken, signOut, state])
  const internal = useMemo<AuthInternalValue>(() => ({ notice, signingOut, signIn, signUp, completeProfile, retry }), [notice, retry, signIn, signUp, completeProfile, signingOut])

  return (
    <AuthContext.Provider value={value}>
      <AuthInternalContext.Provider value={internal}>{children}</AuthInternalContext.Provider>
    </AuthContext.Provider>
  )
}
