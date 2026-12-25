/**
 * api/_fee-ledger.ts - a running tally of the fees NAN earns on fiat, cards and international payouts, for the admin Fees tab.
 * Each fee is added to a daily counter (millionths of a dollar and a count) when it is taken. A refunded fee is taken off again.
 * Counting never blocks or fails a payment.
 */
export type FeeKind = 'naira_first' | 'naira_markup' | 'intl' | 'card' | 'buy'
export const FEE_KINDS: FeeKind[] = ['naira_first', 'naira_markup', 'intl', 'card', 'buy']

interface LedgerKv { incrby: (k: string, n: number) => Promise<number>; mget?: <T = unknown>(...keys: string[]) => Promise<T[]> }

const day = (d = new Date()) => d.toISOString().slice(0, 10)
const key = (kind: FeeKind, d: string, f: 'micro' | 'n') => `nan:feeled:${kind}:${d}:${f}`

/** Adds (or, when negative, takes off) a fee, in millionths of a dollar. */
export async function recordFee(kv: LedgerKv | null | undefined, kind: FeeKind, micro: number): Promise<void> {
  if (!kv || !Number.isFinite(micro) || micro === 0) return
  try {
    const d = day()
    await kv.incrby(key(kind, d, 'micro'), Math.round(micro))
    await kv.incrby(key(kind, d, 'n'), micro > 0 ? 1 : -1)
  } catch { /* the tally is for reporting only */ }
}

export interface FeeTotals { today: number; d7: number; d30: number; count30: number }

/** Totals per kind, in dollars: today, the last 7 days and the last 30 days. */
export async function readFeeTotals(kv: LedgerKv): Promise<Record<FeeKind, FeeTotals>> {
  const days = Array.from({ length: 30 }, (_, i) => day(new Date(Date.now() - i * 86_400_000)))
  const out = {} as Record<FeeKind, FeeTotals>
  for (const kind of FEE_KINDS) {
    const keys = days.flatMap(d => [key(kind, d, 'micro'), key(kind, d, 'n')])
    let vals: unknown[] = []
    try { vals = kv.mget ? await kv.mget(...keys) : [] } catch { vals = [] }
    const t: FeeTotals = { today: 0, d7: 0, d30: 0, count30: 0 }
    days.forEach((_, i) => {
      const usd = (Number(vals[i * 2]) || 0) / 1e6
      t.d30 += usd; t.count30 += Number(vals[i * 2 + 1]) || 0
      if (i < 7) t.d7 += usd
      if (i === 0) t.today += usd
    })
    out[kind] = t
  }
  return out
}
