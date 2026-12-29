/**
 * api/_fee-ledger.ts - a running tally of the fees NAN earns on fiat, cards and international payouts, for the admin Fees tab.
 * Each fee is added to a daily counter (millionths of a dollar and a count) when it is taken. A refunded fee is taken off again.
 * Counting never blocks or fails a payment.
 */
/**
 * What each fee is for. `acct` is the old combined tally for accounts outside Africa (opening and monthly together); new fees go to `acct_open` and `acct_monthly`,
 * and `naira_deposit` is split from `naira_markup` (payouts paid from the wallet), so each shows on its own. Older totals stay where they were counted.
 */
export type FeeKind = 'naira_first' | 'naira_markup' | 'naira_deposit' | 'intl' | 'card' | 'buy' | 'acct' | 'acct_open' | 'acct_monthly' | 'receive' | 'network'
export const FEE_KINDS: FeeKind[] = ['naira_first', 'naira_markup', 'naira_deposit', 'intl', 'card', 'buy', 'acct', 'acct_open', 'acct_monthly', 'receive', 'network']

interface LedgerKv {
  incrby: (k: string, n: number) => Promise<number>
  mget?: <T = unknown>(...keys: string[]) => Promise<T[]>
  lpush?: (k: string, ...v: string[]) => Promise<number>
  ltrim?: (k: string, a: number, b: number) => Promise<unknown>
  lrange?: <T = unknown>(k: string, a: number, b: number) => Promise<T[]>
  sadd?: (k: string, ...v: string[]) => Promise<number>
}
const LOG_KEY = 'nan:feeled:log'

/** Days are Nigerian days (UTC+1, no daylight saving), so "today" matches the clock of the people paying the fees. */
const day = (d = new Date()) => new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10)
const key = (kind: FeeKind, d: string, f: 'micro' | 'n') => `nan:feeled:${kind}:${d}:${f}`

/** Adds (or, when negative, takes off) a fee, in millionths of a dollar. `ref` is the payout or payment it came from, kept in the recent list. */
export async function recordFee(kv: LedgerKv | null | undefined, kind: FeeKind, micro: number, ref?: string, ngn?: number, at: number = Date.now()): Promise<void> {
  if (!kv || !Number.isFinite(micro) || micro === 0) return
  try {
    const d = day(new Date(at))
    await kv.incrby(key(kind, d, 'micro'), Math.round(micro))
    await kv.incrby(key(kind, d, 'n'), micro > 0 ? 1 : -1)
    if (kv.lpush) {
      await kv.lpush(LOG_KEY, JSON.stringify({ at, kind, micro: Math.round(micro), ref: ref ? String(ref).slice(0, 80) : undefined, ...(ngn ? { ngn: Math.round(ngn * 100) / 100 } : {}) }))
      await kv.ltrim?.(LOG_KEY, 0, 499)
    }
  } catch { /* the tally is for reporting only */ }
}

/**
 * Writes down a payment that carried no Nαn fee on purpose (the owner's own account pays none), so it still shows in the admin list instead of looking lost.
 * It is only a list entry: it never changes a total.
 */
export async function recordWaived(kv: LedgerKv | null | undefined, kind: FeeKind, ref: string, note: string, ngn?: number, at: number = Date.now()): Promise<void> {
  if (!kv?.lpush) return
  try {
    await kv.lpush(LOG_KEY, JSON.stringify({ at, kind, micro: 0, waived: true, ref: String(ref).slice(0, 80), note: note.slice(0, 120), ...(ngn ? { ngn: Math.round(ngn * 100) / 100 } : {}) }))
    await kv.ltrim?.(LOG_KEY, 0, 499)
  } catch { /* the list is for reporting only */ }
}

/**
 * Counts a fee once per payment, however many times the payment is seen (every status check, every webhook, a later backfill).
 * Returns true when this call counted it.
 */
export async function recordFeeOnce(kv: LedgerKv | null | undefined, kind: FeeKind, ref: string, micro: number, ngn?: number, at?: number): Promise<boolean> {
  if (!kv?.sadd || !ref) return false
  try {
    if (!(await kv.sadd('nan:feeled:seen', `${kind}:${ref}`))) return false
    await recordFee(kv, kind, micro, ref, ngn, at)
    return true
  } catch { return false }
}

export interface FeeTotals { today: number; d7: number; d30: number; d90: number; d365: number; count30: number; count365: number; countToday: number; /** Dollars for each of the last 14 days, oldest first. */ daily: number[] }
export interface FeeEvent { at: number; kind: FeeKind; micro: number; ref?: string; /** True when no fee was charged on purpose (the owner's own account). Shown in the list, never added to a total. */ waived?: boolean; /** What the payment was, for a waived entry. */ note?: string; /** The fee in naira when it was charged in naira (exact). */ ngn?: number }

/** The latest fees taken, newest first (up to 200). */
export async function readFeeLog(kv: LedgerKv): Promise<FeeEvent[]> {
  try {
    const raw = kv.lrange ? await kv.lrange<unknown>(LOG_KEY, 0, 199) : []
    return raw.map(r => (typeof r === 'string' ? JSON.parse(r) : r) as FeeEvent).filter(e => e && Number.isFinite(e.at))
  } catch { return [] }
}

/** Totals per kind, in dollars: today and the last 7, 30, 90 and 365 days. */
export async function readFeeTotals(kv: LedgerKv): Promise<Record<FeeKind, FeeTotals>> {
  const days = Array.from({ length: 365 }, (_, i) => day(new Date(Date.now() - i * 86_400_000)))
  const out = {} as Record<FeeKind, FeeTotals>
  for (const kind of FEE_KINDS) {
    const keys = days.flatMap(d => [key(kind, d, 'micro'), key(kind, d, 'n')])
    let vals: unknown[] = []
    try { vals = kv.mget ? await kv.mget(...keys) : [] } catch { vals = [] }
    const t: FeeTotals = { today: 0, d7: 0, d30: 0, d90: 0, d365: 0, count30: 0, count365: 0, countToday: 0, daily: Array.from({ length: 14 }, () => 0) }
    days.forEach((_, i) => {
      const usd = (Number(vals[i * 2]) || 0) / 1e6
      const n = Number(vals[i * 2 + 1]) || 0
      t.d365 += usd; t.count365 += n
      if (i < 90) t.d90 += usd
      if (i < 30) { t.d30 += usd; t.count30 += n }
      if (i < 7) t.d7 += usd
      if (i === 0) { t.today += usd; t.countToday += n }
      if (i < 14) t.daily[13 - i] = Math.round(usd * 1e6) / 1e6
    })
    out[kind] = t
  }
  return out
}

/** The fees that settle in the partner (Proxim) account. Card and buy-USDC fees are paid straight to the fee wallet on Arc, so they are not in it. */
export const PARTNER_KINDS: FeeKind[] = ['naira_first', 'naira_markup', 'naira_deposit', 'intl', 'acct', 'acct_monthly', 'receive', 'network']
const WITHDRAWN_KEY = 'nan:feeled:withdrawn:micro'

/** Writes down fees taken out of the partner account (to the fee wallet), so that money is no longer counted as waiting there. */
export async function addWithdrawn(kv: LedgerKv | null | undefined, usd: number): Promise<void> {
  if (!kv || !Number.isFinite(usd) || usd <= 0) return
  try { await kv.incrby(WITHDRAWN_KEY, Math.round(usd * 1e6)) } catch { /* reporting only */ }
}

/**
 * The fees counted as sitting in the partner account: what was earned there over the last year, less what was already withdrawn.
 * Everything else the partner account holds is not fees. An estimate: the tally starts when counting began, and naira fees are counted at Proxim's settled value.
 */
export async function partnerFeesUsd(kv: LedgerKv & { get?: <T = unknown>(k: string) => Promise<T | null> }): Promise<{ earned: number; withdrawn: number; remaining: number }> {
  const totals = await readFeeTotals(kv)
  const earned = PARTNER_KINDS.reduce((n, k) => n + (totals[k]?.d365 ?? 0), 0)
  let withdrawn = 0
  try { withdrawn = (Number(await kv.get?.(WITHDRAWN_KEY)) || 0) / 1e6 } catch { withdrawn = 0 }
  const r = (n: number) => Math.round(n * 100) / 100
  return { earned: r(earned), withdrawn: r(withdrawn), remaining: r(Math.max(0, earned - withdrawn)) }
}
