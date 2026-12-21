/** Your Proxim bank accounts for the Home page: naira plus USD, EUR, GBP, CAD and AED. Quiet when not set up. */
import { useEffect, useState } from 'react'
import { callCustomer, fetchCustomerStatus, getToken, type GlobalAccount, type NairaStatus } from '../lib/proxim-customer'
import { buildAccounts, type Acct } from '../components/cards/accounts-model'

/** Every currency the bank accounts support, in the order the strip shows them. */
export const BANK_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AED', 'NGN'] as const
export const BANK_TITLES: Record<string, string> = { NGN: 'Naira', USD: 'US dollar', EUR: 'Euro', GBP: 'Pound', CAD: 'Canadian dollar', AED: 'Dirham' }

export function useProximAccounts(address: string) {
  const [byCode, setByCode] = useState<Record<string, Acct>>({})
  const [live, setLive] = useState(false)
  /** True once the person's identity check for the global accounts is approved. */
  const [verified, setVerified] = useState(false)
  /** Bumped by reload() so a freshly created account shows up without leaving the page. */
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!address) return
    let on = true
    const run = async () => {
      const s = await fetchCustomerStatus()
      if (!on || !s.configured || !getToken(address)) return
      const [n, g] = await Promise.all([
        callCustomer<NairaStatus>(address, 'naira-status').catch(() => null),
        callCustomer<{ accounts?: GlobalAccount[]; kyc?: { status?: string } }>(address, 'global-status').catch(() => ({ accounts: [] as GlobalAccount[], kyc: undefined })),
      ])
      if (!on) return
      const map: Record<string, Acct> = {}
      for (const a of buildAccounts(n, g.accounts ?? [])) map[a.code] = a
      setByCode(map); setLive(true)
      setVerified(/approved|verified|active/i.test(String(g.kyc?.status ?? '')) || (g.accounts ?? []).length > 0)
    }
    const t = setTimeout(() => { void run() }, 0)
    return () => { on = false; clearTimeout(t) }
  }, [address, tick])

  return { byCode, live, verified, reload: () => setTick(t => t + 1) }
}
