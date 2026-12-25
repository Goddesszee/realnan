/**
 * Bank details a person can be paid on (their naira account and their USD, EUR, GBP and other accounts), kept so the public pages can show them:
 * the invoice, the payment request, the Nαn link and the receipts. These are details meant to be shared to receive money, never balances.
 * The owner's app saves them against their wallet address; anyone can read them for that address.
 */
import { useEffect, useState } from 'react'

export interface PayAccount { code: string; title: string; rows: Array<[string, string]> }

const KEEP = /^(bank|name|account name|account number|routing number|sort code|iban|swift \/ bic|beneficiary|reference|memo|address|branch|bic|clabe|institution|transit)/i
const norm = (a: string) => a.trim().toLowerCase()

/** Only the lines a payer needs (no status lines), and only accounts that really have details. */
export function cleanAccounts(list: Array<{ code: string; title: string; rows: Array<[string, string]>; pending?: boolean }>): PayAccount[] {
  const out: PayAccount[] = []
  for (const a of list) {
    if (a.pending) continue
    const rows = a.rows.filter(([k, v]) => !!v && k !== 'Status' && KEEP.test(k)).slice(0, 12).map(([k, v]): [string, string] => [k.slice(0, 40), String(v).slice(0, 160)])
    if (!rows.some(([k]) => /account number|iban/i.test(k))) continue
    out.push({ code: a.code.slice(0, 6), title: a.title.slice(0, 40), rows })
  }
  return out.slice(0, 10)
}

const sentKey = (address: string) => `nan_paydetails_sent:${norm(address)}`

/** Saves the person's bank details for their wallet so pay pages can show them. Skipped when nothing changed since the last save. */
export async function publishPayDetails(address: string, accounts: PayAccount[]): Promise<void> {
  if (!address) return
  const body = JSON.stringify({ accounts })
  try { if (localStorage.getItem(sentKey(address)) === body) return } catch { /* storage blocked: save anyway */ }
  try {
    const r = await fetch('/api/pay-details', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'x-wallet-address': address }, body })
    if (r.ok) { try { localStorage.setItem(sentKey(address), body) } catch { /* ignore */ } }
  } catch { /* offline: the next load tries again */ }
}

const cache = new Map<string, Promise<PayAccount[]>>()

/** The details saved for a wallet. Always resolves (an empty list when there are none or the server is slow). */
export function fetchPayDetails(address: string | undefined | null): Promise<PayAccount[]> {
  if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) return Promise.resolve([])
  const key = norm(address)
  const hit = cache.get(key)
  if (hit) return hit
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 4000)
  const p = fetch(`/api/pay-details/${key}`, { signal: ctl.signal })
    .then(r => (r.ok ? r.json() : { accounts: [] }) as Promise<{ accounts?: PayAccount[] }>)
    .then(j => (Array.isArray(j.accounts) ? j.accounts : []))
    .catch((): PayAccount[] => { cache.delete(key); return [] })
    .finally(() => clearTimeout(timer))
  cache.set(key, p)
  return p
}

/** The saved details for a wallet, for a screen. `null` while they are loading. */
export function usePayDetails(address: string | undefined | null): PayAccount[] | null {
  const [state, setState] = useState<{ key: string; list: PayAccount[] } | null>(null)
  useEffect(() => {
    if (!address) return
    let on = true
    void fetchPayDetails(address).then(list => { if (on) setState({ key: address, list }) })
    return () => { on = false }
  }, [address])
  if (!address) return []
  return state && state.key === address ? state.list : null
}

export const isNaira = (a: PayAccount) => a.code === 'NGN'
