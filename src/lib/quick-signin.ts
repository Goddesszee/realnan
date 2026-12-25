/**
 * quick-signin.ts - a returning person opens Nαn again with this phone's own lock or a PIN, not the whole sign-in.
 *
 * What the phone remembers is only a "this phone is set up" flag per account (not a secret). The real proof is on the server:
 * the PIN trust is an HttpOnly cookie the page cannot read (api/_quick-signin.ts), and the phone lock is a key in the phone's secure
 * hardware (api/_device-key.ts). Logging out removes both. Set VITE_QUICK_SIGNIN=off to hide it (the server has AUTH_QUICK_SIGNIN=off).
 */
import { quickDeviceOptions, quickDeviceSignIn, quickPinSignIn, trustPhone, untrustPhone } from './auth-client'
import { deviceKeyId, forgetDeviceKey, hasDeviceKey } from './device-unlock'

export const quickEnabled = (): boolean => (import.meta.env.VITE_QUICK_SIGNIN as string | undefined) !== 'off'

const pinKey = (uid: string) => `nan_pin:${uid}`
const skipKey = (uid: string) => `nan_quick_skip:${uid}`
const SKIP_MS = 14 * 24 * 60 * 60 * 1000

export function hasPinTrust(uid: string | undefined): boolean {
  if (!uid) return false
  try { return localStorage.getItem(pinKey(uid)) === '1' } catch { return false }
}
export function forgetPinTrust(uid: string | undefined): void {
  if (!uid) return
  try { localStorage.removeItem(pinKey(uid)) } catch { /* storage blocked */ }
}

/** True when this phone can open the app for this account without the full sign-in. */
export const canQuickSignIn = (uid: string | undefined): boolean => quickEnabled() && !!uid && (hasPinTrust(uid) || hasDeviceKey(uid))

/** Trusts this phone with a PIN (the person is signed in right now). */
export async function setUpPin(uid: string, pin: string): Promise<void> {
  await trustPhone(pin)
  try { localStorage.setItem(pinKey(uid), '1') } catch { /* the PIN works for this visit; it is forgotten after */ }
}

/** Turns the PIN off for this phone. */
export async function removePin(uid: string): Promise<void> {
  await untrustPhone().catch(() => undefined)
  forgetPinTrust(uid)
}

/** Opens a fresh session with the PIN. Throws AuthError with plain words (and `trust_locked` / `no_trust` when this phone is no longer trusted). */
export const signInWithPin = async (pin: string): Promise<void> => { await quickPinSignIn(pin) }

/** Opens a fresh session with this phone's lock, whether or not the old session is still alive. */
export async function signInWithPhoneLock(uid: string): Promise<void> {
  const id = deviceKeyId(uid)
  if (!id) throw new Error('Phone unlock is not set up on this phone.')
  const { startAuthentication } = await import('@simplewebauthn/browser')
  const { options } = await quickDeviceOptions(id)
  const response = await startAuthentication({ optionsJSON: options as Parameters<typeof startAuthentication>[0]['optionsJSON'] })
  await quickDeviceSignIn(response)
}

/** The person pressed Log out: this phone forgets its PIN and its phone lock for the account. (The server forgets them in the same call.) */
export function forgetThisPhone(uid: string | undefined): void {
  forgetPinTrust(uid); forgetDeviceKey(uid)
  if (uid) { try { localStorage.removeItem(skipKey(uid)) } catch { /* storage blocked */ } }
}

/** "Not now" on the setup offer is respected for two weeks. */
export function skipOffer(uid: string): void { try { localStorage.setItem(skipKey(uid), String(Date.now())) } catch { /* storage blocked */ } }
export function offerSkipped(uid: string): boolean {
  try { const t = Number(localStorage.getItem(skipKey(uid))); return t > 0 && Date.now() - t < SKIP_MS } catch { return false }
}
