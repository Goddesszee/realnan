/** Shown on a device that has not opened this wallet's cards and accounts yet: one tap to prove the wallet is yours. */
import { useState } from 'react'
import { useAccount, useSignMessage } from 'wagmi'
import { useModal } from 'connectkit'
import { ShieldCheck } from 'lucide-react'
import { payerAddress } from '../../lib/ramp-fund'
import { unlockThisDevice } from '../../lib/proxim-customer'
import { signWithPasskeyWallet, storedPasskeyAddress } from '../CirclePasskeyLogin'
import { getSession } from '../../lib/auth-client'
import { getClientKey } from '../../lib/circle-session'
import { useAppStore } from '../../store/appStore'
import { Btn, Err, F, TEXT, errText } from './ui'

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
  const { setOpen } = useModal()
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
        const withPasskey = async (): Promise<Record<string, unknown>> => {
          const clientKey = getClientKey()
          if (!clientKey) throw new Error('Passkey sign-in is not set up on this app.')
          return { type: 'signature', signature: await signWithPasskeyWallet({ clientKey, message }) }
        }
        if (auth?.isPasskeyUser) return withPasskey()
        if (auth?.userToken) return { type: 'circle', userToken: auth.userToken }
        // The email or Google session key lives in memory only, so it is gone after a reload: ask for a fresh one. Only an account that has a Circle
        // wallet is asked, so nobody else triggers a "session cannot be renewed" report to the owner.
        const fresh = auth?.circleWalletAddress ? await useAppStore.getState().refreshCircleToken().catch(() => undefined) : undefined
        if (fresh) return { type: 'circle', userToken: fresh }
        // A passkey account whose saved profile lost its passkey flag (an older save, or a Google sign-in on the same account):
        // the passkey this phone holds for this very wallet, or the account's own sign-in methods, say it is a passkey account.
        const clientKey = getClientKey()
        if (clientKey) {
          const mine = await storedPasskeyAddress({ clientKey }).catch(() => null)
          if (mine && mine.toLowerCase() === address.toLowerCase()) return withPasskey()
        }
        const session = await getSession()
        const methods = session?.user?.methods ?? []
        if (methods.includes('passkey') && !session?.circle) return withPasskey()
        // A browser-wallet account: the wallet app is not connected on this visit (a reload or another browser drops it), so it cannot sign. Ask to connect it.
        if (methods.includes('wallet') || (!methods.includes('circle') && !session?.circle)) {
          setOpen(true)
          throw new Error('Connect your wallet, then tap Confirm it is me again.')
        }
        throw new Error('Please sign out, sign in again with your email code or Google, then try once more.')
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
        <div style={{ fontSize: 16, fontWeight: 600, color: TEXT }}>Use this device</div>
      </div>
      <Btn onClick={() => void go()} disabled={busy}>{busy ? 'Confirming…' : 'Confirm it is me'}</Btn>
    </div>
  )
}
