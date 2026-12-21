/** Your Proxim bank accounts for the Home page: naira plus USD, EUR, GBP, CAD and AED. Quiet when not set up. */
import { useEffect, useState } from 'react'
import { callCustomer, fetchCustomerStatus, getToken, type GlobalAccount, type NairaStatus } from '../lib/proxim-customer'
import { buildAccounts, type Acct } from '../components/cards/accounts-model'

/** Every currency the bank accounts support, in the order the strip shows them. */
export const BANK_CURRENCIES = ['NGN', 'USD', 'EUR', 'GBP', 'CAD', 'AED'] as const
export const BANK_TITLES: Record<string, string> = { NGN: 'Naira', USD: 'US dollar', EUR: 'Euro', GBP: 'Pound', CAD: 'Canadian dollar', AED: 'Dirham' }

export function useProximAccounts(address: string) {
  const [byCode, setByCode] = useState<Record<string, Acct>>({})
  const [live, setLive] = useState(false)

  useEffect(() => {
    if (!address) return
    let on = true
    const run = async () => {
      const s = await fetchCustomerStatus()
      if (!on || !s.configured || !getToken(address)) return
      const [n, g] = await Promise.all([
        callCustomer<NairaStatus>(address, 'naira-status').catch(() => null),
        callCustomer<{ accounts?: GlobalAccount[] }>(address, 'global-status').then(r => r.accounts ?? []).catch(() => [] as GlobalAccount[]),
      ])
      if (!on) return
      const map: Record<string, Acct> = {}
      for (const a of buildAccounts(n, g)) map[a.code] = a
      setByCode(map); setLive(true)
    }
    const t = setTimeout(() => { void run() }, 0)
    return () => { on = false; clearTimeout(t) }
  }, [address])

  return { byCode, live }
}
