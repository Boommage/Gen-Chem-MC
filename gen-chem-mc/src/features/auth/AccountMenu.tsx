import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useAuth } from './useAuth'
import './auth.css'

// The signed-in student's account menu, rendered in AppLayout's accountMenu
// slot (UC-ACCT-sign-in POST-2, UC-ACCT-sign-out step 1).
export default function AccountMenu() {
  const { state, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const firstItem = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    firstItem.current?.focus()
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  if (state.status !== 'authenticated') return null
  const email = state.user.email ?? 'Signed in'

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      trigger.current?.focus()
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div className="auth-menu" ref={root} onKeyDown={onMenuKeyDown}>
      <button
        ref={trigger}
        className="profile-row auth-menu-button"
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Account menu for ${email}`}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        <span className="avatar" aria-hidden="true" />
        <span className="auth-menu-email">{email}</span>
      </button>
      {open && (
        <div className="auth-menu-list" id={menuId} role="menu" aria-label="Account">
          <button
            ref={firstItem}
            className="auth-menu-item"
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              void signOut()
            }}
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}
