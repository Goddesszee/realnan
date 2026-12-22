/** Shown on a device that has not opened this wallet's cards and accounts yet: one tap to prove the wallet is yours. */
import { useState } from 'react'
import { useAccount, useSignMessage } from 'wagmi'
import { ShieldCheck } from 'lucide-react'
import { payerAddress } from '../../lib/ramp-fund'
import { unlockThisDevice } from '../../lib/proxim-customer'
import { signWithPasskeyWallet } from '../CirclePasskeyLogin'
import { getClientKey } from '../../lib/circle-session'
import { useAppStore } from '../../store/appStore'
import { Btn, Err, F, T2, TEXT, errText } from './ui'

/** A short name for this device, shown in the list of devices. */
function deviceLabel(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iOS/i.test(ua) ? 'iPhone' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : 'Device'
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
  return `${os}${br ? ` ${br}` : ''}`.slice(0, 40)
}

export function UnlockDevice({ onDone }: { onDone: () => Promise<void> | void }) {
  const { address: wagmiAddress } = useAccount()
  const { signMessageAsync } = useSignMessage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const go = async () => {
    setBusy(true); setError('')
    try {
      const address = payerAddress({ address: wagmiAddress })
      const auth = useAppStore.getState().auth
      await unlockThisDevice(address, async message => {
        // The same choice the app makes when it pays: a connected browser wallet first, then a passkey, then an email or Google wallet.
        if (wagmiAddress) return { type: 'signature', signature: await signMessageAsync({ message }) }
        if (auth?.isPasskeyUser) {
          const clientKey = getClientKey()
          if (!clientKey) throw new Error('Passkey sign-in is not set up on this app.')
          return { type: 'signature', signature: await signWithPasskeyWallet({ clientKey, message }) }
        }
        if (auth?.userToken) return { type: 'circle', userToken: auth.userToken }
        throw new Error('Please sign in again, then try once more.')
      }, deviceLabel())
      await onDone()
    } catch (e) { setError(errText(e)) }
    setBusy(false)
  }

  return (
    <div style={{ fontFamily: F }}>
      {error && <Err text={error} />}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <ShieldCheck size={22} color="var(--nan-blue)" />
        <div style={{ fontSize: 16, fontWeight: 700, color: TEXT }}>Use this device</div>
      </div>
      <div style={{ fontSize: 14, color: T2, marginBottom: 14, lineHeight: 1.45 }}>Your cards and accounts were opened on another device. Confirm it is you and this device can use them too.</div>
      <Btn onClick={() => void go()} disabled={busy}>{busy ? 'Confirming…' : 'Confirm it is me'}</Btn>
    </div>
  )
}
