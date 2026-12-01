// Sign-in is limited to exactly the tcu.edu domain (OI-ACCT-TCU-ONLY).
// The Worker's check in requireUser is the one that counts (8.2.5); the
// sign-in form uses the same rule as a convenience.
export const TCU_EMAIL_DOMAIN = 'tcu.edu'

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function isTcuEmail(email: string): boolean {
  const parts = normalizeEmail(email).split('@')
  if (parts.length !== 2) return false
  const [local, domain] = parts
  return local.length > 0 && !/\s/.test(local) && domain === TCU_EMAIL_DOMAIN
}
