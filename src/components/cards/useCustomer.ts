/** Where the person is with their wallet: not signed in, not set up, waiting to be let in on this device ('locked'), or ready. Shared by Cards and Accounts. */
import { useCallback, useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { payerAddress } from '../../lib/ramp-fund'
import { useAppStore } from '../../store/appStore'
import { useAccountKind } from '../../hooks/useAccountKind'
import { callCustomer, CustomerError, fetchCustomerStatus, getToken, setToken } from '../../lib/proxim-customer'
import { errText } from './ui'

/** 'business-setup': the personal account is ready but the business account has not been opened yet. */
export type CustomerState = 'loading' | 'off' | 'setup' | 'ready' | 'locked' | 'business-setup'

export function useCustomer() {
  const { address: wagmiAddress } = useAccount()
  // Read so this screen re-draws once a passkey or email session has been restored after a reload; the address below comes from it.
  useAppStore(s => s.auth?.walletAddress ?? s.auth?.circleWalletAddress ?? '')
  const [state, setState] = useState<CustomerState>('loading')
  const [arc, setArc] = useState('')
  const [error, setError] = useState('')
  /** Why the features are off, when the server says (a missing key or storage on the server). */
  const [offReason, setOffReason] = useState('')

  let address = ''
  try { address = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const [kind, setKind] = useAccountKind(address)

  const load = useCallback(async () => {
    if (!address) { setState('setup'); return }
    setState('loading')
    const s = await fetchCustomerStatus()
    if (!s.configured) { setOffReason(s.reason ?? ''); setState('off'); return }
    if (!getToken(address)) {
      // No code on this device. If the wallet is already set up elsewhere, this device can be let in; otherwise it is a fresh setup.
      try { await callCustomer(address, 'device-challenge'); setState('locked') } catch (e) {
        if (e instanceof CustomerError && e.code === 'not_set_up') setState('setup')
        // A busy or unreachable server says nothing about whether the wallet is set up, so never ask an existing person to create a PIN.
        else { setError(errText(e)); setOffReason('busy'); setState('off') }
      }
      return
    }
    try {
      const me = await callCustomer<{ arcAddress: string }>(address, 'me', { accountKind: kind })
      setArc(me.arcAddress); setState('ready')
    } catch (e) {
      if (e instanceof CustomerError && e.code === 'business_not_set_up') { setArc(''); setState('business-setup') }
      else if (e instanceof CustomerError && e.code === 'not_set_up') { setToken(address, ''); setState('setup') }
      else if (e instanceof CustomerError && e.code === 'not_signed_in') setState('locked')
      else { setError(errText(e)); setOffReason('busy'); setState('off') }
    }
  }, [address, kind])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  return { address, kind, setKind, state, offReason, arc, error, reload: load, ready: (a: string) => { setArc(a); setState('ready') } }
}
