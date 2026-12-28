/**
 * Remembers every bank deposit and payment this device has seen, per account, so History keeps past ones
 * even when the partner's list no longer returns them (it only reaches back so far). Newest first. Never throws.
 */
import type { BankTx } from '../hooks/useProximAccounts'

const MAX = 600
const key = (address: string, kind: string) => `nan_bank_ledger:${address.toLowerCase()}:${kind}`

const clean = (v: unknown): BankTx[] => (Array.isArray(v) ? v : []).filter((t): t is BankTx => !!t && typeof t === 'object' && typeof (t as BankTx).id === 'string' && typeof (t as BankTx).at === 'string' && Number.isFinite(Number((t as BankTx).amount)))

/** The same deposit can come under two ids, so a row with the same currency, direction, amount and minute counts once. */
const sig = (t: BankTx) => { const d = Date.parse(t.at); return `${t.code}|${t.kind}|${Number(t.amount).toFixed(2)}|${Number.isFinite(d) ? new Date(d).toISOString().slice(0, 16) : t.at}` }

/** Everything remembered for this account, plus any extra rows given (for example the short list saved with the last balance). */
export function readLedger(address: string, kind: string, extra: BankTx[] = []): BankTx[] {
  if (!address) return []
  try { return merge(clean(JSON.parse(localStorage.getItem(key(address, kind)) ?? '[]')), extra) } catch { return merge([], extra) }
}

function merge(known: BankTx[], fresh: BankTx[]): BankTx[] {
  const byId = new Map<string, BankTx>()
  const bySig = new Set<string>()
  // Fresh rows win over remembered ones with the same id (a pending deposit becomes completed).
  for (const t of [...clean(fresh), ...known]) {
    if (byId.has(t.id)) continue
    const s = sig(t)
    if (bySig.has(s)) continue
    byId.set(t.id, t); bySig.add(s)
  }
  return [...byId.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX)
}

/** Adds what was just read to what is remembered, saves it, and returns all of it. */
export function rememberBankTx(address: string, kind: string, fresh: BankTx[]): BankTx[] {
  if (!address) return clean(fresh)
  const all = readLedger(address, kind, fresh)
  try { localStorage.setItem(key(address, kind), JSON.stringify(all)) } catch { /* storage full or blocked */ }
  return all
}
