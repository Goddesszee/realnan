/** Whether this person has passed the identity check that cards, other-currency accounts and payouts abroad need. */
import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { callCustomer } from '../lib/proxim-customer'
import { payerAddress } from '../lib/ramp-fund'

export type IdentityStatus = 'loading' | 'verified' | 'pending' | 'none'

export function useIdentityStatus(): IdentityStatus {
  const { address: wagmiAddress } = useAccount()
  const [status, setStatus] = useState<IdentityStatus>('loading')
  useEffect(() => {
    let live = true
    let address = ''
    try { address = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
    const done = (s: IdentityStatus) => { if (live) setStatus(s) }
    if (!address) { const t = setTimeout(() => done('none'), 0); return () => { live = false; clearTimeout(t) } }
    callCustomer<{ kyc?: { status?: string }; accounts?: unknown[] }>(address, 'global-status')
      .then(r => {
        const s = String(r.kyc?.status ?? 'none').toLowerCase()
        done(/approved|verified|active/.test(s) || (r.accounts ?? []).length > 0 ? 'verified' : /pending|review|submitted|progress/.test(s) ? 'pending' : 'none')
      })
      .catch(() => done('none'))
    return () => { live = false }
  }, [wagmiAddress])
  return status
}
