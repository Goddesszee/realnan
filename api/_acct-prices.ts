/**
 * api/_acct-prices.ts - what a non-naira account costs each month: Proxim's own monthly charge for that currency plus Nαn's $0.50.
 *
 * Proxim bills Nαn's partner account for every active non-naira account (its public fee schedule, /api/v1/fees, lists the rate per currency,
 * for example USD $2, GBP £2, AED 10, GHS 5, MXN 35). The person pays that same amount in dollars plus $0.50 to Nαn. The schedule is read live
 * and kept for six hours; if it cannot be read, the last good one is used, then the table below.
 * Amounts are whole micro-USDC (1e-6) integers, rounded up to the cent so the charge is never short of what Proxim bills.
 */
export const NAN_MONTHLY_MARGIN_MICRO = 500_000

interface Rate { amount: number; currency: string; approxUsd?: number }
/** Proxim's schedule as last published (amount in each account's own currency). Used only when the live one cannot be read. */
const FALLBACK: Record<string, Rate> = {
  USD: { amount: 2, currency: 'USD' }, EUR: { amount: 2, currency: 'EUR' }, GBP: { amount: 2, currency: 'GBP', approxUsd: 2.55 },
  CAD: { amount: 2, currency: 'CAD', approxUsd: 1.45 }, AED: { amount: 10, currency: 'AED', approxUsd: 2.72 },
  GHS: { amount: 5, currency: 'GHS' }, MXN: { amount: 35, currency: 'MXN' },
}
/** Used for a currency the schedule does not list (Proxim bills the standard rate): the same as USD. */
const DEFAULT_USD = 2

let feeAt = 0
let feeRates: Record<string, Rate> | null = null
let fxAt = 0
let fx: Record<string, number> | null = null

async function schedule(): Promise<Record<string, Rate>> {
  if (feeRates && Date.now() - feeAt < 6 * 3_600_000) return feeRates
  try {
    const r = await fetch('https://proximfi.xyz/api/v1/fees', { signal: AbortSignal.timeout(6000) })
    const j = await r.json() as { schedule?: { monthlyGlobalVaBilling?: { rates?: Record<string, Rate> } } }
    const rates = j.schedule?.monthlyGlobalVaBilling?.rates
    if (rates && typeof rates === 'object' && Object.keys(rates).length) { feeRates = rates; feeAt = Date.now() }
  } catch { /* the last good schedule, or the table */ }
  return feeRates ?? FALLBACK
}
async function perUsd(code: string): Promise<number | null> {
  if (code === 'USD') return 1
  if (!fx || Date.now() - fxAt > 3_600_000) {
    try {
      const r = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(6000) })
      const j = await r.json() as { rates?: Record<string, number> }
      if (j.rates) { fx = j.rates; fxAt = Date.now() }
    } catch { /* old rates, if any */ }
  }
  const n = fx?.[code]
  return typeof n === 'number' && n > 0 ? n : null
}

/** The currencies Proxim's public schedule has listed a price for. Used when the live schedule cannot be read. */
const PUBLISHED = ['USD', 'EUR', 'GBP', 'CAD', 'AED', 'NGN']

/**
 * What Proxim bills Nαn each month for one account in `currency`, in dollars.
 * A currency Proxim has not published a price for (today MXN and GHS) is billed at least the standard rate ($2, the same as USD): its older published figure
 * may be out of date, and the person must never pay less than Nαn is billed. Confirm the real figure with Proxim.
 */
export async function proximMonthlyUsd(currency: string): Promise<number> {
  const code = currency.toUpperCase()
  const sched = await schedule()
  const rate = sched[code] ?? FALLBACK[code]
  if (!rate) return DEFAULT_USD
  const published = feeRates ? code in feeRates : PUBLISHED.includes(code)
  let usd: number
  if (code === 'USD') usd = rate.amount
  else if (typeof rate.approxUsd === 'number' && rate.approxUsd > 0) usd = rate.approxUsd
  else {
    const u = await perUsd(String(rate.currency || code).toUpperCase())
    usd = u ? rate.amount / u : DEFAULT_USD
  }
  return published ? usd : Math.max(usd, DEFAULT_USD)
}

/** What the person pays each month for an account in `currency`: Proxim's charge plus Nαn's $0.50, rounded up to the cent. */
export async function monthlyFeeMicro(currency: string): Promise<{ micro: number; proximMicro: number }> {
  const proxim = await proximMonthlyUsd(currency)
  const proximMicro = Math.round(proxim * 1e6)
  const total = Math.ceil((proximMicro + NAN_MONTHLY_MARGIN_MICRO) / 10_000) * 10_000
  return { micro: total, proximMicro }
}

/** The monthly price for each currency that can be opened, for the screens. */
export async function monthlyPrices(currencies: string[]): Promise<Record<string, { usd: number; proximUsd: number }>> {
  const out: Record<string, { usd: number; proximUsd: number }> = {}
  for (const c of currencies) { const m = await monthlyFeeMicro(c); out[c] = { usd: m.micro / 1e6, proximUsd: Math.round(m.proximMicro / 1e4) / 100 } }
  return out
}
