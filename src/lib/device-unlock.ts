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
  const response = await startRegistration({ optionsJSON: options as Parameters<typeof startRegistration>[0]['optionsJSON'] })
  const { id } = await deviceRegister(response)
  try { localStorage.setItem(flagKey(uid), id) } catch { /* the key works for this visit; it is forgotten after */ }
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
