import { useEffect, useState, type ComponentPropsWithRef } from 'react'

type Props = Omit<ComponentPropsWithRef<'input'>, 'type'> & { label: string }

export default function PasswordInput({ label, value, ...input }: Props) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    let cancelled = false
    if (!value) queueMicrotask(() => { if (!cancelled) setVisible(false) })
    return () => { cancelled = true }
  }, [value])
  return <div className="auth-password-input">
    <input {...input} value={value} type={visible ? 'text' : 'password'} />
    <button type="button" className="auth-password-toggle" aria-controls={input.id}
      aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} aria-pressed={visible}
      onClick={() => setVisible(current => !current)}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
        {visible && <path d="m3 3 18 18" />}
      </svg>
    </button>
  </div>
}
