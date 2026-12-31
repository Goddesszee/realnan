/**
 * What a payer sees when paying by bank transfer: the recipient's accounts in a friendly order, and the exact amount to send in the account's own currency.
 * Rates are units of a currency per US dollar. A currency with no rate gets no conversion, never a guessed one.
 */
import type { PayAccount } from './pay-details'

const SYMBOL: Record<string, string> = { NGN: '₦', USD: '$', EUR: '€', GBP: '£', CAD: 'CA$', AUD: 'A$', KES: 'KSh ', GHS: 'GH₵', TZS: 'TSh ', MXN: 'MX$', AED: 'AED ' }
const ORDER = ['NGN', 'USD', 'EUR', 'GBP']
/** US dollars that count as one dollar. */
const DOLLARS = new Set(['USD', 'USDC'])

/** Naira first, then dollars, euros and pounds, then the rest by code. One account per currency. */
export function orderAccounts(list: PayAccount[]): PayAccount[] {
  const seen = new Set<string>()
  const one = list.filter(a => (seen.has(a.code) ? false : (seen.add(a.code), true)))
  const rank = (c: string) => { const i = ORDER.indexOf(c); return i < 0 ? ORDER.length : i }
  return one.sort((a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code))
}

/** The request's amount in US dollars, or null when its currency has no rate. */
export function toUsd(amount: number, currency: string, rates: Record<string, number>): number | null {
  if (!(amount > 0)) return null
  if (DOLLARS.has(currency)) return amount
  const fiat = currency === 'EURC' ? 'EUR' : currency
  const r = rates[fiat]
  return r > 0 ? amount / r : null
}

/** The amount to send into the account whose currency is `code`, rounded to the cent (whole naira), or null when there is no rate. */
export function amountIn(code: string, amount: number, currency: string, rates: Record<string, number>): number | null {
  const same = (currency === 'EURC' ? 'EUR' : DOLLARS.has(currency) ? 'USD' : currency) === code
  if (same) return Math.round(amount * 100) / 100
  const usd = toUsd(amount, currency, rates)
  if (usd === null) return null
  if (DOLLARS.has(code)) return Math.round(usd * 100) / 100
  const r = rates[code]
  if (!(r > 0)) return null
  const v = usd * r
  return code === 'NGN' ? Math.round(v) : Math.round(v * 100) / 100
}

/** "₦14,500", "$10.00", "€9.20". */
export function sendText(code: string, value: number): string {
  const sym = SYMBOL[code] ?? `${code} `
  return `${sym}${value.toLocaleString('en', { minimumFractionDigits: code === 'NGN' ? 0 : 2, maximumFractionDigits: code === 'NGN' ? 0 : 2 })}`
}

/** The banking partner keeps a small fee from each deposit into a dollar, euro or similar account, so a very small transfer can be swallowed. */
export function minNote(code: string, amount: number, currency: string, rates: Record<string, number>): string {
  if (code === 'NGN') return ''
  const usd = toUsd(amount, currency, rates)
  return usd !== null && usd < 5 ? 'This is a small amount. The receiving bank keeps a fee from transfers, so it may not arrive in full. Paying with your Nαn account or a card avoids that.' : ''
}
