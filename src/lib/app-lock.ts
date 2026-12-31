/**
 * app-lock.ts - "ask me to sign in again when I come back".
 *
 * The person chooses how long they can be away (Settings > Security). Past that time the session ends on the server too, not
 * only on screen: locking signs the session out, so a copied or left-open page has nothing to call the server with. Unlocking is a
 * fresh sign-in (a passkey or fingerprint for passkey accounts, the normal sign-in screen for the others).
 *
 * Nothing secret is kept here: only the chosen time and the time the app was last in use, both in localStorage.
 */
import { useSyncExternalStore } from 'react'
import { AuthError, lockSessionServer, saveLockChoice, signOutServer } from './auth-client'
import { forgetDeviceKey, hasDeviceKey } from './device-unlock'
import { useAppStore } from '../store/appStore'

/** Seconds. 1 = as soon as the person leaves, 0 = never (the 180-day session limit still applies). */
export const LOCK_OPTIONS: { value: number; label: string; sub: string }[] = [
  { value: 1, label: 'As soon as I leave', sub: 'Sign in every time you come back' },
  { value: 60, label: 'After 1 minute', sub: 'Away for more than a minute' },
  { value: 300, label: 'After 5 minutes', sub: 'Recommended' },
  { value: 900, label: 'After 15 minutes', sub: 'Away for more than 15 minutes' },
  { value: 3600, label: 'After 1 hour', sub: 'Away for more than an hour' },
  { value: 0, label: 'Never', sub: 'Stay signed in while you keep using the app' },
]
export const DEFAULT_LOCK = 300

const CHOICE_KEY = 'nan_lock_after'
const SEEN_KEY = 'nan_last_active'
/** A short step away (a camera, a system prompt, a quick app switch) does not count as leaving. */
const LEAVE_GRACE_MS = 5_000
/** Someone looking at the screen without touching it is "away" after this long at the least. */
const MIN_IDLE_VIEW_MS = 120_000

const isChoice = (n: number) => LOCK_OPTIONS.some(o => o.value === n)

export function getLockChoice(): number {
  try { const n = Number(localStorage.getItem(CHOICE_KEY)); return localStorage.getItem(CHOICE_KEY) !== null && isChoice(n) ? n : DEFAULT_LOCK } catch { return DEFAULT_LOCK }
}

/** How long a person can be away before the app locks, in ms. Infinity means never. */
export const awayLimitMs = (choice: number): number => (choice === 0 ? Infinity : choice === 1 ? LEAVE_GRACE_MS : choice * 1000)
/** How long a screen can sit untouched while still open before it locks, in ms. */
export const idleViewLimitMs = (choice: number): number => (choice === 0 ? Infinity : Math.max(awayLimitMs(choice), MIN_IDLE_VIEW_MS))

// ── small shared store (choice and locked flag) ──────────────────────────────
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

let choiceNow = getLockChoice()
let locked = false

export const useLockChoice = (): number => useSyncExternalStore(subscribe, () => choiceNow, () => DEFAULT_LOCK)
export const useAppLocked = (): boolean => useSyncExternalStore(subscribe, () => locked, () => false)
export const isAppLocked = () => locked

/** Saves the choice here and, unless it came from the server, on the server too (so the session itself follows it). */
export function setLockChoice(choice: number, opts: { push?: boolean } = {}): void {
  if (!isChoice(choice)) return
  choiceNow = choice
  try { localStorage.setItem(CHOICE_KEY, String(choice)) } catch { /* storage blocked: the choice lasts until the page closes */ }
  emit()
  if (opts.push !== false) void saveLockChoice(choice).catch(() => undefined)
}

/** Called when the server says what it has saved: a saved choice wins; with none saved, this device's choice is sent up. */
export function applyServerLock(saved: number | null | undefined): void {
  if (typeof saved === 'number' && isChoice(saved)) setLockChoice(saved, { push: false })
  else if (saved === null) void saveLockChoice(choiceNow).catch(() => undefined)
}

export function markActive(): void {
  try { localStorage.setItem(SEEN_KEY, String(Date.now())) } catch { /* storage blocked */ }
}
const lastActive = (): number => { try { return Number(localStorage.getItem(SEEN_KEY)) || 0 } catch { return 0 } }

/** True when the app was last in use longer ago than the chosen time. */
export const awayTooLong = (): boolean => { const t = lastActive(); return t > 0 && Date.now() - t > awayLimitMs(choiceNow) }

export const hasAccount = (): boolean => !!useAppStore.getState().auth?.uid

/**
 * Locks the app: covers it, locks (phone unlock) or ends the session on the server (skipped when the server already did) and drops the
 * wallet keys held in memory. The person's own data on this device is kept.
 */
export function lockNow(opts: { serverAlready?: boolean } = {}): void {
  if (locked || !hasAccount()) return
  locked = true
  emit()
  const st = useAppStore.getState()
  if (!opts.serverAlready) {
    const uid = st.auth?.uid
    // With phone unlock on, the session is locked and waits for the phone's lock. Without it, the only way back is to sign in, so the session ends.
    if (hasDeviceKey(uid)) {
      void lockSessionServer().catch(e => {
        if (e instanceof AuthError && e.code === 'no_device_key') forgetDeviceKey(uid)
        void signOutServer()
      })
    } else void signOutServer()
  }
  if (st.auth) st.setAuth({ ...st.auth, encryptionKey: undefined, userToken: undefined })
}

export function unlockApp(): void {
  locked = false
  markActive()
  emit()
}
