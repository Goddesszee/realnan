/** Whether this person has passed the identity check that cards, other-currency accounts and payouts abroad need. */
import { useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { callCustomer } from '../lib/proxim-customer'
import { payerAddress } from '../lib/ramp-fund'

/** `unknown` means the check could not be read right now. It is never shown as "Not verified". */
export type IdentityStatus = 'loading' | 'verified' | 'pending' | 'none' | 'unknown'

const cacheKey = (address: string) => `nan_identity:${address.toLowerCase()}`
const readCache = (address: string): IdentityStatus | null => {
  try { const v = localStorage.getItem(cacheKey(address)); return v === 'verified' || v === 'pending' ? v : null } catch { return null }
}
const writeCache = (address: string, s: IdentityStatus) => {
  try { if (s === 'verified' || s === 'pending') localStorage.setItem(cacheKey(address), s); else if (s === 'none') localStorage.removeItem(cacheKey(address)) } catch { /* private mode */ }
}
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

type Reply = { kyc?: { status?: string }; accounts?: unknown[]; kycUnavailable?: boolean }
/** The person's own status: always the personal check, even while a business is open (that one is a company check). */
const readStatus = async (address: string): Promise<IdentityStatus> => {
  // A Proxim profile linked to this Nαn account (the same email) counts on every wallet and sign-in, even one not set up yet.
  const linked = await callCustomer<{ verified?: boolean }>(address, 'linked-status', { accountKind: 'personal' }).catch(() => null)
  if (linked?.verified) return 'verified'
  const r = await callCustomer<Reply>(address, 'global-status', { accountKind: 'personal' })
  if (r.kycUnavailable) return 'unknown'
  const s = String(r.kyc?.status ?? 'none').toLowerCase()
  if (/^(approved|verified|active|completed)$/.test(s) || (r.accounts ?? []).length > 0) return 'verified'
  return /pending|review|submitted|progress/.test(s) ? 'pending' : 'none'
}

export function useIdentityStatus(): IdentityStatus {
  const { address: wagmiAddress } = useAccount()
  let first = ''
  try { first = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  // What was last known shows straight away, so a verified person never sees "Not verified" while the check runs.
  const [status, setStatus] = useState<IdentityStatus>(() => (first && readCache(first)) || 'loading')
  useEffect(() => {
    let live = true
    let address = ''
    try { address = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
    const done = (s: IdentityStatus) => { if (live) setStatus(s) }
    if (!address) { const t = setTimeout(() => done('none'), 0); return () => { live = false; clearTimeout(t) } }
    const known = readCache(address)
    void (async () => {
      let result: IdentityStatus = 'unknown'
      // A failed read is tried again; so is a "none" for someone who was verified before (a lookup that blipped must not undo that).
      for (let i = 0; i < 3 && live; i++) {
        try { result = await readStatus(address) } catch { result = 'unknown' }
        if (result === 'verified' || result === 'pending') break
        if (result === 'none' && known !== 'verified') break
        await sleep(1500)
      }
      if (!live) return
      if (result === 'none' || result === 'unknown') {
        // Still nothing clear: a person who was verified stays verified here; the screen is not told otherwise on a guess.
        done(known ?? result)
        return
      }
      writeCache(address, result)
      done(result)
    })()
    return () => { live = false }
  }, [wagmiAddress])
  return status
}
