import { createContext } from 'react'

// Pages can place controls in the shared sidebar without moving feature state
// into the shell or creating a second instance of their data hook.
export const SidebarContext = createContext<HTMLElement | null>(null)
