/** Where the person is with their Proxim wallet: not signed in, not set up, locked to another device, or ready. Shared by Cards and Accounts. */
import { useCallback, useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { payerAddress } from '../../lib/ramp-fund'
import { callCustomer, CustomerError, fetchCustomerStatus, getToken, setToken } from '../../lib/proxim-customer'
import { errText } from './ui'

export type CustomerState = 'loading' | 'off' | 'setup' | 'ready' | 'locked'

export function useCustomer() {
  const { address: wagmiAddress } = useAccount()
  const [state, setState] = useState<CustomerState>('loading')
  const [arc, setArc] = useState('')
  const [error, setError] = useState('')

  let address = ''
  try { address = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }

  const load = useCallback(async () => {
    if (!address) { setState('setup'); return }
    const s = await fetchCustomerStatus()
    if (!s.configured) { setState('off'); return }
    if (!getToken(address)) { setState('setup'); return }
    try {
      const me = await callCustomer<{ arcAddress: string }>(address, 'me')
      setArc(me.arcAddress); setState('ready')
    } catch (e) {
      if (e instanceof CustomerError && e.code === 'not_set_up') { setToken(address, ''); setState('setup') }
      else if (e instanceof CustomerError && e.code === 'not_signed_in') setState('locked')
      else { setError(errText(e)); setState('setup') }
    }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  return { address, state, arc, error, ready: (a: string) => { setArc(a); setState('ready') } }
}
