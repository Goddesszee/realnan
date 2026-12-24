/**
 * AppLock - the "Welcome back" screen that covers the app when the person has been away longer than the time they chose in
 * Settings, plus the watcher that decides when that is. See lib/app-lock.ts for what locking does.
 */
import { useEffect, useRef, useState } from 'react'
import { Fingerprint, Loader2 } from 'lucide-react'
import { forgetDeviceKey, hasDeviceKey, unlockWithDevice } from '../lib/device-unlock'
import { useAppStore } from '../store/appStore'
import { AuthError, passkeyAuth, pingSession, signWithNonce } from '../lib/auth-client'
import { restoreSession } from '../lib/session-restore'
import { clientKeyProblem, getClientKey } from '../lib/circle-session'
import {
  awayLimitMs, awayTooLong, getLockChoice, hasAccount, idleViewLimitMs, isAppLocked, lockNow, markActive, unlockApp, useAppLocked,
} from '../lib/app-lock'
import { LogoMark } from './auth/AuthFrame'

const F = "'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif"
const HEARTBEAT_MS = 45_000
const TICK_MS = 15_000

/** Watches for the person leaving or going idle, and locks when the chosen time has passed. Renders nothing. */
function useLockWatcher() {
  const bootChecked = useRef(false)
  // Opening the app after being away: decided before anything is written to "last active".
  useEffect(() => {
    if (bootChecked.current) return
    bootChecked.current = true
    if (hasAccount() && awayTooLong()) lockNow()
  }, [])

  useEffect(() => {
    let hiddenAt: number | null = document.visibilityState === 'hidden' ? Date.now() : null
    let lastTouch = Date.now()
    const onTouch = () => { lastTouch = Date.now() }
    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const
    for (const e of events) window.addEventListener(e, onTouch, { passive: true, capture: true })

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); markActive(); return }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt
      hiddenAt = null
      if (hasAccount() && !isAppLocked() && away > awayLimitMs(getLockChoice())) lockNow()
      else markActive()
      lastTouch = Date.now()
    }
    const onHide = () => markActive()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onHide)

    const tick = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      // Open but untouched for too long counts as away.
      if (hasAccount() && !isAppLocked() && Date.now() - lastTouch > idleViewLimitMs(getLockChoice())) { lockNow(); return }
      if (!isAppLocked()) markActive()
    }, TICK_MS)

    // While the person is using the app, tell the server so their session stays open. If the server says it has ended, lock.
    const beat = setInterval(() => {
      if (document.visibilityState !== 'visible' || !hasAccount() || isAppLocked()) return
      if (Date.now() - lastTouch > idleViewLimitMs(getLockChoice())) return
      pingSession().catch(e => { if (e instanceof AuthError && e.status === 401) lockNow({ serverAlready: true }) })
    }, HEARTBEAT_MS)

    return () => {
      for (const e of events) window.removeEventListener(e, onTouch, { capture: true })
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onHide)
      clearInterval(tick); clearInterval(beat)
    }
  }, [])
}

/** One passkey prompt that proves it is the same person again and opens a fresh session. */
async function unlockWithPasskey(): Promise<void> {
  const clientKey = getClientKey()
  const problem = clientKeyProblem(clientKey)
  if (problem || !clientKey) throw new AuthError(problem ?? 'Passkeys are not set up on this app yet.', 400)
  const pass = await import('./CirclePasskeyLogin')
  const auth = useAppStore.getState().auth
  const expected = (auth?.walletAddress ?? auth?.circleWalletAddress ?? '').toLowerCase()
  let address = await pass.storedPasskeyAddress({ clientKey })
  if (!address || address.toLowerCase() !== expected) address = await pass.loginWithPasskey({ clientKey })
  if (address.toLowerCase() !== expected) throw new AuthError('That passkey belongs to a different account. Choose the passkey for this account.', 400)
  const proof = await signWithNonce('passkey', address, message => pass.signWithPasskeyWallet({ clientKey, message }))
  await passkeyAuth({ mode: 'login', ...proof })
  await restoreSession()
}

function LockScreen() {
  const auth = useAppStore(s => s.auth)
  const isPasskey = !!auth?.isPasskeyUser
  // Email and Google accounts open with this phone's own lock once they have turned it on in Settings.
  const [phoneKey, setPhoneKey] = useState(() => !isPasskey && hasDeviceKey(auth?.uid))
  const canUnlock = isPasskey || phoneKey
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  /** After unlocking: the app picks up where it was, or opens Home if it was sitting on the first screen. */
  const opened = () => {
    unlockApp()
    const st = useAppStore.getState()
    if (st.activeView === 'landing' || st.activeView === 'login') st.setActiveView('home')
  }

  /** Other sign-in methods: the normal sign-in screen. The person's data on this device is kept. */
  const signInAgain = () => {
    const st = useAppStore.getState()
    st.setAuth(null)
    unlockApp()
    st.setActiveView('login')
  }

  const unlock = async () => {
    setBusy(true); setError('')
    try {
      if (isPasskey) await unlockWithPasskey()
      else { await unlockWithDevice(); await restoreSession() }
      opened()
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      if (e instanceof AuthError && e.code === 'no_device_key') { forgetDeviceKey(auth?.uid); setPhoneKey(false); setError('Phone unlock is no longer set up. Sign in to turn it on again.') }
      else if (e instanceof AuthError && (e.status === 401 && e.code !== 'unlock_failed')) { setPhoneKey(false); setError('Your session has ended. Sign in again.') }
      else setError(/cancel|notallowed|not allowed|abort|timed out/i.test(msg) ? 'The unlock was cancelled. Try again.' : (msg || 'Could not unlock. Please try again.').slice(0, 200))
    }
    setBusy(false)
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Welcome back"
      style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'var(--nan-bg, #F4F6FA)', color: 'var(--nan-text, #1A1A2E)', fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px 24px max(24px, env(safe-area-inset-bottom))', textAlign: 'center' }}>
      <div style={{ marginBottom: 24 }}><LogoMark size={72} /></div>
      <h1 style={{ margin: 0, fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em' }}>Welcome back</h1>
      <p style={{ margin: '8px 0 0', fontSize: 15, color: 'var(--nan-text2, #5B6475)', maxWidth: 300, lineHeight: 1.5 }}>
        {isPasskey ? 'Use your passkey or fingerprint to open Nαn.' : phoneKey ? 'Use your fingerprint, face or phone lock to open Nαn.' : 'For your safety, sign in again to open Nαn.'}
      </p>

      {canUnlock ? (
        <button onClick={() => void unlock()} disabled={busy} aria-label={isPasskey ? 'Unlock with passkey' : 'Unlock with phone lock'}
          style={{ marginTop: 40, width: 112, height: 112, borderRadius: '50%', border: '1px solid var(--nan-bdr, #D9DEE8)', background: 'var(--nan-surface, #fff)', boxShadow: '0 8px 28px rgba(11,79,224,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: busy ? 'default' : 'pointer', WebkitTapHighlightColor: 'transparent' }}>
          {busy ? <Loader2 size={40} color="var(--nan-blue, #0B4FE0)" style={{ animation: 'nan-spin 1s linear infinite' }} /> : <Fingerprint size={48} strokeWidth={1.6} color="var(--nan-blue, #0B4FE0)" />}
        </button>
      ) : null}

      {error && <div role="alert" style={{ marginTop: 18, maxWidth: 320, fontSize: 13.5, color: '#DC4652', lineHeight: 1.45 }}>{error}</div>}

      <div style={{ width: '100%', maxWidth: 340, marginTop: canUnlock ? 40 : 36 }}>
        {canUnlock ? (
          <button onClick={() => void unlock()} disabled={busy}
            style={{ width: '100%', height: 52, borderRadius: 26, border: 'none', background: '#0B0D12', color: '#fff', fontFamily: F, fontSize: 15.5, fontWeight: 600, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.7 : 1 }}>
            {busy ? 'Checking…' : isPasskey ? 'Unlock with passkey' : 'Unlock'}
          </button>
        ) : (
          <button onClick={signInAgain}
            style={{ width: '100%', height: 52, borderRadius: 26, border: 'none', background: '#0B0D12', color: '#fff', fontFamily: F, fontSize: 15.5, fontWeight: 600, cursor: 'pointer' }}>
            Sign in
          </button>
        )}
        {canUnlock && (
          <button onClick={signInAgain} style={{ marginTop: 16, background: 'none', border: 'none', padding: 8, color: 'var(--nan-text2, #5B6475)', fontFamily: F, fontSize: 14, cursor: 'pointer' }}>
            Use email, Google or another account instead
          </button>
        )}
        {!canUnlock && (
          <p style={{ margin: '16px 0 0', fontSize: 12.5, color: 'var(--nan-text3, #8A92A3)', lineHeight: 1.5 }}>Turn on phone unlock in Settings, App lock, to open Nαn with your fingerprint or phone lock next time.</p>
        )}
      </div>
    </div>
  )
}

/** Mount once at the top of the app. */
export function AppLock() {
  useLockWatcher()
  const locked = useAppLocked()
  const signedIn = useAppStore(s => !!s.auth?.uid)
  // Signed out some other way while locked (the server ended the session, or the person logged out): nothing is left to unlock.
  useEffect(() => { if (locked && !signedIn) unlockApp() }, [locked, signedIn])
  return locked && signedIn ? <LockScreen /> : null
}
