/**
 * Where a person's money is held at Proxim, pocket by pocket (`fiatBalances[]` of GET /wallets/:userId/balance).
 *
 * Proxim lists one pocket per currency AND rail AND account: `{ currency, available, pending, accountRail, accountType }`. The rail says which
 * account holds it (`global` for a USD, EUR, GBP... account; `naira_only` or `naira_va` for the dedicated naira account) and `accountType` says personal or business.
 * The dedicated naira account's balance is also reported on its own as `nairaVaBalanceNgn`. This module keeps all of that straight, in one place.
 */

export interface Pocket { currency: string; available: number; pending: number; accountRail?: string; accountType?: string; /** Proxim's own dollar value of `available`. */ usdEquivalent?: number }

const isNairaRail = (p: Pocket) => /naira|(^|_)va$/i.test(p.accountRail ?? '')

/**
 * What is held in naira in total: the dedicated naira account plus any global naira account, each counted once.
 *   - the dedicated naira account is a naira-rail pocket; `nairaVaBalanceNgn` is the same account's own figure, so the larger of the two stands for it
 *     (a pocket can lag, or be missing from the list);
 *   - any other naira pocket (a global naira account) is a different account and adds to it.
 */
export function ngnHeld(pockets: Pocket[], nairaVaNgn?: number): number {
  const ngn = pockets.filter(p => p.currency === 'NGN')
  const va = ngn.filter(isNairaRail).reduce((n, p) => n + p.available, 0)
  const other = ngn.filter(p => !isNairaRail(p)).reduce((n, p) => n + p.available, 0)
  const vaOwn = nairaVaNgn !== undefined && Number.isFinite(nairaVaNgn) && nairaVaNgn > 0 ? nairaVaNgn : 0
  return Math.round((other + Math.max(va, vaOwn)) * 1e8) / 1e8
}

export interface HeldLine { label: string; amount: number; pending: number }

/** A short name for the account a pocket belongs to. */
function pocketName(p: Pocket): string {
  const biz = /business/i.test(p.accountType ?? '') ? 'Business ' : ''
  if (isNairaRail(p)) return `${biz}Naira account`
  if (/global/i.test(p.accountRail ?? '')) return p.currency === 'NGN' ? `${biz}Global naira account` : `${biz}${p.currency} account`
  return `${biz}${p.currency} balance`.trim()
}

/** The pockets that make up one currency, for the "Where it is held" list: one line per account, the dedicated naira account added when Proxim reports it apart. */
export function heldLines(code: string, pockets: Pocket[], nairaVaNgn?: number): HeldLine[] {
  const lines: HeldLine[] = []
  for (const p of pockets) {
    if (p.currency !== code || !(p.available > 0 || p.pending > 0)) continue
    lines.push({ label: pocketName(p), amount: p.available, pending: p.pending })
  }
  if (code === 'NGN' && nairaVaNgn !== undefined && nairaVaNgn > 0) {
    const have = lines.find(l => l.label.endsWith('Naira account') && !l.label.includes('Global'))
    if (!have) lines.unshift({ label: 'Naira account', amount: nairaVaNgn, pending: 0 })
    else if (nairaVaNgn > have.amount) have.amount = nairaVaNgn
  }
  return lines
}

/**
 * The dollar value of what is held, with every currency that has no exchange rate named, so a balance is never left out of the total without saying so.
 * Naira falls back to Proxim's own `usdToNgnRate`.
 */
export function valueHeld(held: Record<string, number>, perUsd: Record<string, number | undefined>, proximNgnRate?: number): { usd: number; unpriced: string[] } {
  let usd = 0
  const unpriced: string[] = []
  for (const [code, amount] of Object.entries(held)) {
    if (!(amount > 0)) continue
    const rate = perUsd[code] ?? (code === 'NGN' || code === 'NGN2' ? proximNgnRate : undefined)
    if (rate && Number.isFinite(rate) && rate > 0) usd += amount / rate
    else unpriced.push(code === 'NGN2' ? 'NGN' : code)
  }
  return { usd, unpriced: [...new Set(unpriced)] }
}

/**
 * Proxim's own exchange rate for each held currency (units of the currency per US dollar), worked out from its pockets: what the pockets hold divided by the
 * dollar value Proxim puts on them (`usdEquivalent`). Using it makes Nαn's totals agree with Proxim's, instead of drifting by a few cents against another rate source.
 * A currency whose pockets carry no dollar value is left out, so the caller falls back to its own rate.
 */
export function proximRates(pockets: Pocket[]): Record<string, number> {
  const sum: Record<string, { amount: number; usd: number }> = {}
  for (const p of pockets) {
    if (!(p.available > 0) || p.usdEquivalent === undefined || !(p.usdEquivalent > 0)) continue
    const s = (sum[p.currency] ??= { amount: 0, usd: 0 })
    s.amount += p.available; s.usd += p.usdEquivalent
  }
  const out: Record<string, number> = {}
  for (const [code, s] of Object.entries(sum)) {
    const rate = s.amount / s.usd
    if (Number.isFinite(rate) && rate > 0) out[code] = rate
  }
  return out
}

/** The currencies Proxim funds a card from, by converting them to dollars itself. */
export const CARD_FUNDING_CURRENCIES = ['USD', 'NGN', 'GBP', 'EUR', 'CAD', 'AED'] as const

/**
 * What a card can be paid from out of held fiat: each global account's balance in the currencies Proxim funds cards from, in dollars.
 * The dedicated naira account is left out: it is moved to the wallet on its own rail, not used to load a card. A pocket is valued at Proxim's own
 * dollar figure when it gives one, else at `unitsPerUsd` (currency units per dollar); a currency with neither is left out, never guessed.
 * Returns the total in dollars (rounded down to the cent) and a short label for each part, largest first.
 */
export function cardFundingFromPockets(pockets: Pocket[], unitsPerUsd: Record<string, number>): { usd: number; parts: Array<{ code: string; amount: number; usd: number }> } {
  const byCode = new Map<string, { amount: number; usd: number }>()
  for (const p of pockets) {
    if (!(CARD_FUNDING_CURRENCIES as readonly string[]).includes(p.currency) || isNairaRail(p) || !(p.available > 0)) continue
    const rate = p.currency === 'USD' ? 1 : unitsPerUsd[p.currency]
    const usd = p.usdEquivalent !== undefined && Number.isFinite(p.usdEquivalent) && p.usdEquivalent >= 0 ? p.usdEquivalent : rate > 0 ? p.available / rate : NaN
    if (!Number.isFinite(usd)) continue
    const cur = byCode.get(p.currency) ?? { amount: 0, usd: 0 }
    byCode.set(p.currency, { amount: cur.amount + p.available, usd: cur.usd + usd })
  }
  const parts = [...byCode.entries()].map(([code, v]) => ({ code, amount: v.amount, usd: v.usd })).sort((a, b) => b.usd - a.usd)
  return { usd: Math.floor(parts.reduce((n, x) => n + x.usd, 0) * 100) / 100, parts }
}

/** The smallest amount the banking partner turns into USDC (the server's CONVERT_MIN_USD). Under it, money stays held in its own currency. */
export const CONVERT_MIN_USD = 5
/** What to tell the person about money too small to move yet, or '' when nothing needs saying. Naira is left out: it can also be paid straight to a bank. */
export const belowMinimumNote = (code: string, usd: number): string => (code !== 'NGN' && code !== 'NGN2' && usd > 0 && usd < CONVERT_MIN_USD ? `Under $${CONVERT_MIN_USD}: it moves to your wallet as USDC once it reaches $${CONVERT_MIN_USD}.` : '')
