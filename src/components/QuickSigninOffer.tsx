/**
 * QuickSigninOffer - "Sign in faster next time". Shown once after a normal sign-in on a phone that has neither a PIN nor phone unlock yet.
 * The person picks the phone's own lock or a 4-digit PIN, or says "Not now" (asked again after two weeks). PinSetup is shared with Settings.
 */
import { useEffect, useState } from 'react'
import { Fingerprint, KeyRound } from 'lucide-react'
import { PinInput } from './cards/PinInput'
import { useAppStore } from '../store/appStore'
import { deviceUnlockSupported, enableDeviceUnlock, explainDeviceError, hasDeviceKey } from '../lib/device-unlock'
import { hasPinTrust, offerSkipped, quickEnabled, setUpPin, skipOffer } from '../lib/quick-signin'
import { useAppLocked } from '../lib/app-lock'

const F = "'DM Sans', -apple-system, sans-serif"

/** Choose a PIN and type it again. Calls onDone once the server has saved it. */
export function PinSetup({ uid, onDone, onCancel }: { uid: string; onDone: () => void; onCancel: () => void }) {
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = pin.length === 4 && again.length === 4
  const save = async () => {
    if (pin !== again) { setError('The two PINs are not the same.'); return }
    setBusy(true); setError('')
    try { await setUpPin(uid, pin); onDone() } catch (e) { setError((e instanceof Error ? e.message : 'Could not save your PIN.').slice(0, 160)) }
    setBusy(false)
  }
  return (
    <div>
      <PinInput value={pin} onChange={v => { setPin(v); setError('') }} label="Choose a 4-digit PIN" kind="new" exact autoFocus />
      <PinInput value={again} onChange={v => { setAgain(v); setError('') }} label="Type it again" kind="new" exact />
      <div style={{ fontSize: 12.5, color: 'var(--nan-text3, #8A92A3)', lineHeight: 1.5, margin: '0 0 12px' }}>
        This PIN only opens Nαn on this phone. It is not your payment PIN. Five wrong tries and you will need to sign in again.
      </div>
      {error && <div role="alert" style={{ fontSize: 13, color: '#EF4444', marginBottom: 10 }}>{error}</div>}
      <div style={{ display: 'flex', gap: 10 }}>
        <button onClick={onCancel} disabled={busy} style={{ flex: 1, minHeight: 50, borderRadius: 25, border: '1px solid var(--nan-bdr, #D9DEE8)', background: 'transparent', color: 'var(--nan-text, #1A1A2E)', fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>Back</button>
        <button onClick={() => void save()} disabled={!ready || busy} style={{ flex: 1, minHeight: 50, borderRadius: 25, border: 'none', background: '#1259F5', color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 600, cursor: ready && !busy ? 'pointer' : 'default', opacity: ready && !busy ? 1 : 0.5 }}>{busy ? 'Saving…' : 'Save PIN'}</button>
      </div>
    </div>
  )
}

export function QuickSigninOffer() {
  const auth = useAppStore(s => s.auth)
  const view = useAppStore(s => s.activeView)
  const locked = useAppLocked()
  const uid = auth?.uid
  const [supported, setSupported] = useState(false)
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'choose' | 'pin'>('choose')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { let live = true; void deviceUnlockSupported().then(v => { if (live) setSupported(v) }); return () => { live = false } }, [])

  // Only on a calm screen, a few seconds after signing in, once per phone.
  const eligible = !!uid && !auth?.isPasskeyUser && quickEnabled() && !locked && view === 'home' && !hasDeviceKey(uid) && !hasPinTrust(uid) && !offerSkipped(uid)
  useEffect(() => {
    if (!eligible) return
    const t = setTimeout(() => setOpen(true), 2500)
    return () => clearTimeout(t)
  }, [eligible])

  if (!open || !uid) return null
  const close = () => { setOpen(false); setMode('choose'); setError('') }
  const notNow = () => { skipOffer(uid); close() }
  const choosePhoneLock = async () => {
    setBusy(true); setError('')
    try { await enableDeviceUnlock(); close() } catch (e) { setError(explainDeviceError(e).slice(0, 200)) }
    setBusy(false)
  }
  const btn = (primary: boolean): React.CSSProperties => ({
    width: '100%', minHeight: 54, borderRadius: 27, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, cursor: busy ? 'default' : 'pointer', fontFamily: F, fontSize: 15.5, fontWeight: 600,
    border: primary ? 'none' : '1px solid var(--nan-bdr, #D9DEE8)', background: primary ? '#1259F5' : 'transparent', color: primary ? '#fff' : 'var(--nan-text, #1A1A2E)',
  })

  return (
    <div onClick={notNow} style={{ position: 'fixed', inset: 0, zIndex: 99990, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: F }}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-label="Sign in faster next time"
        style={{ width: '100%', maxWidth: 480, maxHeight: '92dvh', overflowY: 'auto', background: 'var(--nan-surface, #fff)', color: 'var(--nan-text, #1A1A2E)', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: '22px 20px calc(20px + env(safe-area-inset-bottom))', boxSizing: 'border-box' }}>
        <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em' }}>Sign in faster next time</div>
        {mode === 'choose' ? (
          <>
            <p style={{ margin: '8px 0 18px', fontSize: 14.5, color: 'var(--nan-text2, #5B6475)', lineHeight: 1.5 }}>
              Skip the email code. Open Nαn on this phone with your phone lock or a PIN, and stay signed in until you log out.
            </p>
            {supported && (
              <button onClick={() => void choosePhoneLock()} disabled={busy} style={{ ...btn(true), marginBottom: 10, opacity: busy ? 0.7 : 1 }}>
                <Fingerprint size={20} aria-hidden /> {busy ? 'Waiting for your phone…' : 'Use my phone lock'}
              </button>
            )}
            <button onClick={() => { setMode('pin'); setError('') }} disabled={busy} style={{ ...btn(!supported), marginBottom: 6 }}>
              <KeyRound size={20} aria-hidden /> Set a 4-digit PIN
            </button>
            {error && <div role="alert" style={{ fontSize: 13, color: '#EF4444', margin: '8px 0' }}>{error}</div>}
            <button onClick={notNow} disabled={busy} style={{ width: '100%', minHeight: 46, border: 'none', background: 'none', color: 'var(--nan-text2, #5B6475)', fontFamily: F, fontSize: 14.5, cursor: 'pointer' }}>Not now</button>
          </>
        ) : (
          <div style={{ marginTop: 14 }}><PinSetup uid={uid} onDone={close} onCancel={() => setMode('choose')} /></div>
        )}
      </div>
    </div>
  )
}
