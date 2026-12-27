/** Settings > Security lock: how Nαn is opened on this phone, and how long you can be away before it asks you to sign in again. */
import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { LOCK_OPTIONS, setLockChoice, useLockChoice } from '../lib/app-lock'
import { deviceUnlockSupported, disableDeviceUnlock, enableDeviceUnlock, hasDeviceKey } from '../lib/device-unlock'
import { useAppStore } from '../store/appStore'
import { PinSetup } from './QuickSigninOffer'
import { hasPinTrust, quickEnabled, removePin } from '../lib/quick-signin'

const F = "'DM Sans', -apple-system, sans-serif"
const BLUE = 'var(--nan-blue)'
const TEXT = 'var(--nan-text)'
const T2 = 'var(--nan-text2)'
const T3 = 'var(--nan-text3)'
const BDR = 'var(--nan-bdr)'

/** A square tick box in the Nαn blue, like the rows of a checklist. */
function Tick({ on, disabled, busy, label, sub, error, onToggle }: { on: boolean; disabled?: boolean; busy?: boolean; label: string; sub?: string; error?: string; onToggle?: () => void }) {
  return (
    <button role="checkbox" aria-checked={on} aria-label={label} disabled={disabled || busy} onClick={onToggle}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: '8px 0', minHeight: 46, border: 'none', background: 'transparent', textAlign: 'left', cursor: disabled ? 'default' : 'pointer', fontFamily: F, opacity: busy ? 0.6 : 1, WebkitTapHighlightColor: 'transparent' }}>
      <span aria-hidden style={{ width: 24, height: 24, borderRadius: 8, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: on ? BLUE : 'transparent', border: `2px solid ${on ? BLUE : 'var(--nan-bdr2, #C9D1E0)'}`, opacity: disabled && on ? 0.55 : 1, transition: 'background .15s, border-color .15s' }}>
        {on && <Check size={15} color="#fff" strokeWidth={3} />}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15.5, fontWeight: 600, letterSpacing: '-0.01em', color: TEXT }}>{label}</span>
        {(error || sub) && <span style={{ display: 'block', fontSize: 12.5, lineHeight: 1.4, marginTop: 1, color: error ? '#EF4444' : T3 }}>{error || sub}</span>}
      </span>
    </button>
  )
}

export function AppLockSetting() {
  const choice = useLockChoice()
  const uid = useAppStore(s => s.auth?.uid)
  const isPasskey = useAppStore(s => !!s.auth?.isPasskeyUser)

  // Opening with the phone's own lock (fingerprint, face or screen lock). A passkey account always opens that way.
  const [supported, setSupported] = useState<boolean | null>(null)
  const [phoneOn, setPhoneOn] = useState(() => hasDeviceKey(uid))
  const [phoneBusy, setPhoneBusy] = useState(false)
  const [phoneErr, setPhoneErr] = useState('')
  useEffect(() => { let live = true; void deviceUnlockSupported().then(v => { if (live) setSupported(v) }); return () => { live = false } }, [])

  // Opening with a 4-digit PIN on this phone.
  const [pinOn, setPinOn] = useState(() => hasPinTrust(uid))
  const [pinSetting, setPinSetting] = useState(false)
  const [pinBusy, setPinBusy] = useState(false)

  if (!uid) return null

  const togglePhone = async () => {
    setPhoneBusy(true); setPhoneErr('')
    try {
      if (phoneOn) { await disableDeviceUnlock(); setPhoneOn(false) } else { await enableDeviceUnlock(); setPhoneOn(true) }
    } catch (e) {
      const msg = e instanceof Error ? e.message : ''
      setPhoneErr((msg || 'Could not change this. Please try again.').slice(0, 160))
    }
    setPhoneBusy(false)
  }
  const togglePin = async () => {
    if (pinOn) { setPinBusy(true); await removePin(uid); setPinOn(false); setPinBusy(false) } else setPinSetting(true)
  }

  const showPin = !isPasskey && quickEnabled()
  const lockOn = isPasskey || phoneOn || pinOn
  const picked = LOCK_OPTIONS.find(o => o.value === choice)

  return (
    <div style={{ background: 'var(--nan-surface)', border: `1px solid ${BDR}`, borderRadius: 20, padding: '12px 16px 14px', fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ fontSize: 16, fontWeight: 700, letterSpacing: '-0.02em', color: TEXT }}>Security lock</div>
        <span aria-label={lockOn ? 'Security lock is on' : 'Security lock is off'}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 50, height: 28, padding: '0 12px', borderRadius: 15, boxSizing: 'border-box', fontSize: 13.5, fontWeight: 600, color: lockOn ? BLUE : T3, border: `1.5px solid ${lockOn ? BLUE : 'var(--nan-bdr2, #C9D1E0)'}` }}>
          {lockOn ? 'On' : 'Off'}
        </span>
      </div>
      <div style={{ fontSize: 13, color: T2, margin: '2px 0 0', lineHeight: 1.4 }}>Ask for your phone lock or a PIN to open Nαn:</div>

      <Tick on={isPasskey || phoneOn} disabled={isPasskey || (supported === false && !phoneOn)} busy={phoneBusy} onToggle={() => void togglePhone()}
        label="Unlock with phone lock"
        sub={isPasskey ? 'Always on for passkey accounts' : supported === false && !phoneOn ? 'No fingerprint, face or screen lock is set up on this phone' : undefined}
        error={phoneErr} />
      {showPin && (
        <>
          <div style={{ height: 1, background: BDR }} />
          <Tick on={pinOn} busy={pinBusy || pinSetting} onToggle={() => void togglePin()} label="Sign in with a 4-digit PIN" sub="Log out removes it" />
        </>
      )}
      {pinSetting && <div style={{ margin: '4px 0 8px' }}><PinSetup uid={uid} onDone={() => { setPinSetting(false); setPinOn(true) }} onCancel={() => setPinSetting(false)} /></div>}

      <div style={{ height: 1, background: BDR, margin: '2px 0 10px' }} />
      <div style={{ fontSize: 13, color: T2, marginBottom: 8 }}>Lock again after</div>
      <div role="radiogroup" aria-label="Lock again after" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {LOCK_OPTIONS.map(o => {
          const on = o.value === choice
          return (
            <button key={o.value} role="radio" aria-checked={on} onClick={() => setLockChoice(o.value)}
              style={{ minHeight: 36, padding: '0 12px', borderRadius: 18, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: on ? 600 : 500, border: `1.5px solid ${on ? BLUE : BDR}`, background: on ? BLUE : 'transparent', color: on ? '#fff' : TEXT, WebkitTapHighlightColor: 'transparent' }}>
              {o.value === 1 ? 'Right away' : o.label.replace(/^After /, '')}
            </button>
          )
        })}
      </div>
      {picked && <div style={{ fontSize: 12, color: T3, marginTop: 8 }}>{picked.sub}</div>}
    </div>
  )
}
