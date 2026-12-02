import { createElement, type ReactNode } from 'react'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextValue } from '../auth/AuthContext'
import { useConversations } from './useConversations'
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
it.each([401, 503])('ends the actual auth session only for saved-data 401, not %i', async status => {
  const signOut = vi.fn(async () => {})
  const value: AuthContextValue = { state: { status: 'authenticated', user: { id: 'test-student', email: null } },
    getAccessToken: async () => 'test-only-token', signOut }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 'UNAVAILABLE', message: 'Test refusal' } }, { status })))
  const { result } = renderHook(() => useConversations(), { wrapper: ({ children }: { children: ReactNode }) => createElement(AuthContext.Provider, { value }, children) })
  await waitFor(() => expect(result.current.listError).not.toBeNull())
  expect(signOut).toHaveBeenCalledTimes(status === 401 ? 1 : 0)
})
