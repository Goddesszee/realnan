/** Settings > Security: how long a person can be away before Nαn asks them to sign in again. */
import { useEffect, useState } from 'react'
import { Check, Fingerprint, Lock } from 'lucide-react'
import { LOCK_OPTIONS, setLockChoice, useLockChoice } from '../lib/app-lock'
import { deviceUnlockSupported, disableDeviceUnlock, enableDeviceUnlock, hasDeviceKey } from '../lib/device-unlock'
import { useAppStore } from '../store/appStore'

const F = "'DM Sans', -apple-system, sans-serif"

/** Turn on opening the app with this phone's own lock. Passkey accounts already open with their passkey, so it is for the others. */
function PhoneUnlockRow() {
  const uid = useAppStore(s => s.auth?.uid)
  const isPasskey = useAppStore(s => !!s.auth?.isPasskeyUser)
  const [supported, setSupported] = useState<boolean | null>(null)
  const [on, setOn] = useState(() => hasDeviceKey(uid))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { let live = true; void deviceUnlockSupported().then(v => { if (live) setSupported(v) }); return () => { live = false } }, [])
  if (isPasskey || !uid) return null

  const toggle = async () => {
    setBusy(true); setError('')
    try {
      if (on) { await disableDeviceUnlock(); setOn(false) } else { await enableDeviceUnlock(); setOn(true) }
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      setError(/cancel|notallowed|not allowed|abort|timed out/i.test(msg) ? 'Cancelled. Nothing was changed.' : (msg || 'Could not change this. Please try again.').slice(0, 160))
    }
    setBusy(false)
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderTop: '1px solid var(--nan-bdr)' }}>
      <span aria-hidden style={{ width: 36, height: 36, borderRadius: 18, background: 'rgba(11,79,224,0.10)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Fingerprint size={18} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)' }}>Unlock with phone lock</div>
        <div style={{ fontSize: 12.5, color: error ? '#DC4652' : 'var(--nan-text3)', marginTop: 1, lineHeight: 1.4 }}>
          {error || (supported === false ? 'This phone has no fingerprint, face or screen lock set up.' : 'Open the app with your fingerprint, face, PIN or pattern instead of signing in again.')}
        </div>
      </div>
      <button onClick={() => void toggle()} disabled={busy || (supported === false && !on)} role="switch" aria-checked={on} aria-label="Unlock with phone lock"
        style={{ width: 46, height: 28, borderRadius: 14, border: 'none', padding: 0, position: 'relative', flexShrink: 0, cursor: busy ? 'default' : 'pointer', background: on ? 'var(--nan-blue)' : 'var(--nan-surface3, #D5DAE3)', opacity: busy || (supported === false && !on) ? 0.55 : 1, transition: 'background .2s' }}>
        <span style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 22, height: 22, borderRadius: 11, background: '#fff', transition: 'left .2s' }} />
      </button>
    </div>
  )
}

export function AppLockSetting() {
  const choice = useLockChoice()
  return (
    <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 14, overflow: 'hidden', fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderBottom: '1px solid var(--nan-bdr)' }}>
        <span aria-hidden style={{ width: 36, height: 36, borderRadius: 18, background: 'rgba(11,79,224,0.10)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Lock size={18} /></span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)' }}>Ask me to sign in again</div>
          <div style={{ fontSize: 12.5, color: 'var(--nan-text3)', marginTop: 1, lineHeight: 1.4 }}>When you leave the app and come back after this time, you sign in again.</div>
        </div>
      </div>
      <div role="radiogroup" aria-label="Ask me to sign in again">
        {LOCK_OPTIONS.map((o, i) => {
          const on = o.value === choice
          return (
            <button key={o.value} role="radio" aria-checked={on} onClick={() => setLockChoice(o.value)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', minHeight: 54, border: 'none', borderBottom: i < LOCK_OPTIONS.length - 1 ? '1px solid var(--nan-bdr)' : 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer', fontFamily: F, WebkitTapHighlightColor: 'transparent' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14.5, fontWeight: 500, color: 'var(--nan-text)' }}>{o.label}</span>
                <span style={{ display: 'block', fontSize: 12, color: 'var(--nan-text3)', marginTop: 1 }}>{o.sub}</span>
              </span>
              {on && <Check size={18} color="var(--nan-blue)" strokeWidth={2.4} aria-hidden />}
            </button>
          )
        })}
      </div>
      <PhoneUnlockRow />
    </div>
  )
}
