/** The admin sign-in token: signed with a server secret, never with the admin password, and valid for a few hours. */
import crypto from 'crypto'
import { circleKeyInfo } from './_circle-key.js'

export const ADMIN_TTL_MS = 8 * 60 * 60 * 1000

/** Trim whitespace and stray quotes: a pasted value often carries a trailing newline or wrapping quotes. */
export function cleanSecret(v: string | undefined): string { return (v ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim() }

export function adminSecret(): string {
  const own = cleanSecret(process.env.ADMIN_SESSION_SECRET)
  if (own) return own
  // Not set: derive one from the server's sign-in secret (never from the admin password), so tokens still cannot be forged.
  // Same source the sign-in uses (AUTH_SECRET, or the Circle key when that is unset), so admin keeps working on a deployment that already signs people in.
  const base = cleanSecret(process.env.AUTH_SECRET) || circleKeyInfo()?.key || ''
  return base ? crypto.createHmac('sha256', base).update('nan-admin-session').digest('hex') : ''
}

export function signAdminToken(): string {
  if (!adminSecret()) throw new Error('admin secret not set')
  const payload = Buffer.from(JSON.stringify({ exp: Date.now() + ADMIN_TTL_MS })).toString('base64url')
  const sig = crypto.createHmac('sha256', adminSecret()).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

export function verifyAdminToken(token: string): boolean {
  if (!adminSecret()) return false
  const [payload, sig] = token.split('.')
  if (!payload || !sig) return false
  const expected = crypto.createHmac('sha256', adminSecret()).update(payload).digest('base64url')
  const a = Buffer.from(sig), b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false
  try {
    const { exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { exp: number }
    return typeof exp === 'number' && exp > Date.now()
  } catch { return false }
}
