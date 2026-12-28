/**
 * useBusinessVerified - has the open business account passed its company check (KYB)?
 * Cards, bank accounts, bank top ups and payouts are run by the payments partner and need it. A person's own workspace is never held back
 * ('na'). When the answer cannot be read (offline, device locked) nothing is blocked: the screen shows its own message and the partner still checks.
 */
import { useEffect, useState } from 'react'
import { CustomerError, callCustomer } from '../lib/proxim-customer'
import { useAccountKind } from './useAccountKind'

export type BusinessCheck = 'na' | 'checking' | 'verified' | 'pending' | 'unverified'

/** Once a business is verified it stays so: remembered for this session so screens do not flash a gate. */
const verifiedFor = new Set<string>()

interface GlobalStatus { kyc?: { status?: string }; accounts?: unknown[] }

/** Turns the partner's check status into one of the screen states. Having any account already means the check passed. */
export function readBusinessCheck(s: GlobalStatus | null | undefined): Exclude<BusinessCheck, 'na' | 'checking'> {
  const status = String(s?.kyc?.status ?? 'none').toLowerCase()
  if (/approved|verified|active/.test(status) || (s?.accounts ?? []).length > 0) return 'verified'
  if (/^(none|not_started|)$/.test(status) || /reject|declin|fail/.test(status)) return 'unverified'
  return 'pending'
}

export function useBusinessVerified(address: string): BusinessCheck {
  const [kind] = useAccountKind(address)
  const key = address.toLowerCase()
  const [seen, setSeen] = useState<{ key: string; state: Exclude<BusinessCheck, 'na' | 'checking'> } | null>(null)
  const business = kind === 'business' && !!address

  useEffect(() => {
    if (!business || verifiedFor.has(key)) return
    let on = true
    const run = async () => {
      try {
        const s = await callCustomer<GlobalStatus>(address, 'global-status', { accountKind: 'business' })
        const next = readBusinessCheck(s)
        if (next === 'verified') verifiedFor.add(key)
        if (on) setSeen({ key, state: next })
      } catch (e) {
        // The business account is not opened yet: it has to be opened and checked first.
        if (on && e instanceof CustomerError && (e.code === 'business_not_set_up' || e.code === 'not_set_up')) setSeen({ key, state: 'unverified' })
        // Any other failure blocks nothing.
        else if (on) setSeen({ key, state: 'verified' })
      }
    }
    void run()
    // While the check is not approved, ask again now and then, so the screens open by themselves once it is.
    const t = setInterval(() => { if (!verifiedFor.has(key)) void run() }, 30_000)
    return () => { on = false; clearInterval(t) }
  }, [business, address, key])

  if (!business) return 'na'
  if (verifiedFor.has(key)) return 'verified'
  return seen && seen.key === key ? seen.state : 'checking'
}
