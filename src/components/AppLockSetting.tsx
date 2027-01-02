/** Settings > Security lock: how Nαn is opened on this phone, and how long you can be away before it asks you to sign in again. */
import { useEffect, useState, type ReactNode } from 'react'
import { Clock, Lock, RectangleEllipsis, Smartphone } from 'lucide-react'
import { SettingText, Switch, settingRow } from './ui/SettingRow'
import { LOCK_OPTIONS, setLockChoice, useLockChoice } from '../lib/app-lock'
import { deviceUnlockSupported, disableDeviceUnlock, enableDeviceUnlock, hasDeviceKey } from '../lib/device-unlock'
import { useAppStore } from '../store/appStore'
import { PinSetup } from './QuickSigninOffer'
import { hasPinTrust, quickEnabled, removePin } from '../lib/quick-signin'

function Toggle({ on, disabled, busy, icon, label, sub, error, onToggle }: { on: boolean; disabled?: boolean; busy?: boolean; icon: ReactNode; label: string; sub?: string; error?: string; onToggle?: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled || busy} onClick={onToggle}
      style={{ ...settingRow, cursor: disabled ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
      <SettingText icon={icon} label={label} sub={sub} error={error} />
      <Switch on={on} />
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

  const name = (o: { value: number; label: string }) => (o.value === 1 ? 'Right away' : o.label.replace(/^After /, ''))

  return (
    <div>
      <div style={settingRow}>
        <SettingText icon={<Lock size={20} />} label="Security lock" sub="Ask before opening Nαn" />
        <span aria-label={lockOn ? 'Security lock is on' : 'Security lock is off'} style={{ fontSize: 14, fontWeight: 600, color: lockOn ? 'var(--nan-blue)' : 'var(--nan-text2)' }}>{lockOn ? 'On' : 'Off'}</span>
      </div>
      <Toggle icon={<Smartphone size={20} />} on={isPasskey || phoneOn} disabled={isPasskey || (supported === false && !phoneOn)} busy={phoneBusy} onToggle={() => void togglePhone()}
        label="Phone lock"
        sub={isPasskey ? 'Always on for passkey accounts' : supported === false && !phoneOn ? 'No screen lock is set up on this phone' : undefined}
        error={phoneErr} />
      {showPin && <Toggle icon={<RectangleEllipsis size={20} />} on={pinOn} busy={pinBusy || pinSetting} onToggle={() => void togglePin()} label="4-digit PIN" sub="Removed when you log out" />}
      {pinSetting && <div style={{ margin: '4px 0 8px' }}><PinSetup uid={uid} onDone={() => { setPinSetting(false); setPinOn(true) }} onCancel={() => setPinSetting(false)} /></div>}
      <label style={{ ...settingRow, cursor: 'pointer' }}>
        <SettingText icon={<Clock size={20} />} label="Lock after" />
        <select value={choice} onChange={e => setLockChoice(Number(e.target.value))}
          style={{ width: 'auto', flex: '0 0 auto', border: 'none', background: 'var(--nan-bg)', padding: 0, color: 'var(--nan-text2)', fontFamily: 'inherit', fontSize: 15, textAlign: 'right', cursor: 'pointer', minHeight: 40 }}>
          {LOCK_OPTIONS.map(o => <option key={o.value} value={o.value}>{name(o)}</option>)}
        </select>
      </label>
    </div>
  )
}
