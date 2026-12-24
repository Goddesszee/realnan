/**
 * device-unlock.ts - open the app with this phone's own lock (fingerprint, face, PIN or pattern) instead of signing in again.
 * For accounts that sign in with email or Google. It is a key kept in the phone's secure hardware (WebAuthn); the server keeps
 * only its public half and checks a fresh signature every time. See api/_device-key.ts.
 *
 * Which key belongs to this phone is remembered in localStorage (a public id, not a secret).
 */
import { deviceRegister, deviceRegisterOptions, deviceRemove, deviceUnlock, deviceUnlockOptions } from './auth-client'
import { useAppStore } from '../store/appStore'

const flagKey = (uid: string) => `nan_devkey:${uid}`

export function deviceKeyId(uid: string | undefined): string {
  if (!uid) return ''
  try { return localStorage.getItem(flagKey(uid)) ?? '' } catch { return '' }
}
export const hasDeviceKey = (uid: string | undefined): boolean => !!deviceKeyId(uid)
export function forgetDeviceKey(uid: string | undefined): void {
  if (!uid) return
  try { localStorage.removeItem(flagKey(uid)) } catch { /* storage blocked */ }
}

/** True when this phone can check its own lock (almost every phone made in the last few years). */
export async function deviceUnlockSupported(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential) return false
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch { return false }
}

const uidNow = () => useAppStore.getState().auth?.uid

/** Turns phone unlock on for this phone: one prompt with the phone's lock. */
export async function enableDeviceUnlock(): Promise<void> {
  const uid = uidNow()
  if (!uid) throw new Error('Sign in first.')
  const { startRegistration } = await import('@simplewebauthn/browser')
  const { options } = await deviceRegisterOptions()
  let id: string
  try {
    const response = await startRegistration({ optionsJSON: options as Parameters<typeof startRegistration>[0]['optionsJSON'] })
    id = (await deviceRegister(response)).id
  } catch (e) {
    // This phone already has a key for the account (set up earlier, then this browser's storage was cleared or it is another
    // browser on the same phone). Prove it with the phone's lock and adopt that key instead of failing.
    if (errCode(e) !== 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') throw new Error(explainDeviceError(e))
    id = await adoptExistingKey()
  }
  try { localStorage.setItem(flagKey(uid), id) } catch { /* the key works for this visit; it is forgotten after */ }
}

const asText = (v: unknown): string => (typeof v === 'string' ? v : '')
const errCode = (e: unknown): string => asText((e as { code?: unknown } | null)?.code)
const errName = (e: unknown): string =>
  asText((e as { cause?: { name?: unknown } } | null)?.cause?.name) || asText((e as { name?: unknown } | null)?.name)

/** Signs in with the key this phone already has and returns its id. */
async function adoptExistingKey(): Promise<string> {
  const { startAuthentication } = await import('@simplewebauthn/browser')
  const { options } = await deviceUnlockOptions()
  const response = await startAuthentication({ optionsJSON: options as Parameters<typeof startAuthentication>[0]['optionsJSON'] })
  await deviceUnlock(response)
  return response.id
}

/** Plain words for why the phone refused, so a failure is never reported as a cancel. */
export function explainDeviceError(e: unknown): string {
  const name = errName(e)
  const code = errCode(e)
  const msg = e instanceof Error ? e.message : ''
  if (name === 'NotAllowedError' && /cancel|abort|dismiss/i.test(msg) === false && code !== 'ERROR_CEREMONY_ABORTED') {
    return 'Your phone did not accept the request. Make sure a screen lock (fingerprint, face, PIN or pattern) is set up, then try again in Chrome.'
  }
  if (code === 'ERROR_CEREMONY_ABORTED') return 'Cancelled. Nothing was changed.'
  if (name === 'SecurityError' || code === 'ERROR_INVALID_DOMAIN' || code === 'ERROR_INVALID_RP_ID') return 'This browser does not allow phone unlock here. Open nanarc.xyz in Chrome and try again.'
  if (name === 'NotSupportedError') return 'This browser does not support phone unlock. Open the app in Chrome and try again.'
  return msg || 'Could not change this. Please try again.'
}

/** Turns phone unlock off for this phone and removes its key on the server. */
export async function disableDeviceUnlock(): Promise<void> {
  const uid = uidNow()
  const id = deviceKeyId(uid)
  if (id) await deviceRemove(id).catch(() => undefined)
  forgetDeviceKey(uid)
}

/** Asks for the phone's lock and unlocks the session when the server accepts the signature. */
export async function unlockWithDevice(): Promise<void> {
  const { startAuthentication } = await import('@simplewebauthn/browser')
  const { options } = await deviceUnlockOptions()
  const response = await startAuthentication({ optionsJSON: options as Parameters<typeof startAuthentication>[0]['optionsJSON'] })
  await deviceUnlock(response)
}
