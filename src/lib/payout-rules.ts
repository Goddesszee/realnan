/**
 * Rules Proxim publishes for some payout rails (https://proximfi.xyz/developer/docs/full.md, global.md), checked before anything is priced or sent so a person
 * hears about a problem on the form, not after typing everything. Shared by the server and the Send abroad screen. Each function returns a plain message, or '' when fine.
 *   - KES and TZS mobile money take whole shillings (no cents).
 *   - US Zelle (`usd_zelle`): $1 to $100,000; the recipient is an email, or a phone as +1XXXXXXXXXX.
 *   - China Alipay (`cny_alipay`): at least 0.01 CNY; individuals only (a personal account to an individual recipient); phone +861XXXXXXXXXX; id_type N (national ID) or P (passport).
 * Anything else is left to Proxim's own checks.
 */

/** Currencies paid in whole units only. */
export const WHOLE_UNIT_CURRENCIES: readonly string[] = ['KES', 'TZS']

export const ZELLE_MIN_USD = 1
export const ZELLE_MAX_USD = 100_000
export const ALIPAY_MIN_CNY = 0.01

/** A message when the amount is not allowed for this currency and rail. `amount` is in the recipient's currency. */
export function amountRuleError(currency: string, railKey: string, amount: number): string {
  const code = currency.toUpperCase()
  if (!(amount > 0)) return ''
  if (WHOLE_UNIT_CURRENCIES.includes(code) && !Number.isInteger(amount)) return `${code} payouts must be whole shillings, with no cents (for example ${code} 1500).`
  if (railKey === 'usd_zelle' && (amount < ZELLE_MIN_USD || amount > ZELLE_MAX_USD)) return `Zelle payments are from $${ZELLE_MIN_USD} to $${ZELLE_MAX_USD.toLocaleString('en')}.`
  if (railKey === 'cny_alipay' && amount < ALIPAY_MIN_CNY) return `The smallest Alipay payment is CNY ${ALIPAY_MIN_CNY}.`
  return ''
}

const EMAIL = /^\S+@\S+\.\S+$/
/** A message when the recipient's details break a rail's published rules (only the fields that are filled in are checked). */
export function recipientRuleError(railKey: string, d: Record<string, string>): string {
  if (railKey === 'usd_zelle') {
    const type = (d.wallet_identifier_type ?? '').toLowerCase(), id = (d.wallet_identifier ?? '').trim()
    if (type === 'email' && id && !EMAIL.test(id)) return 'Enter the Zelle email address as name@example.com.'
    if (type === 'phone' && id && !/^\+1\d{10}$/.test(id)) return 'Enter the Zelle phone number as +1 followed by 10 digits (for example +12025550123).'
  }
  if (railKey === 'cny_alipay') {
    const phone = (d.phone_number ?? '').trim(), idType = (d.id_type ?? '').trim().toUpperCase()
    if (phone && !/^\+861\d{10}$/.test(phone)) return 'Enter the Alipay phone number as +861 followed by 10 digits.'
    if (idType && idType !== 'N' && idType !== 'P') return 'The ID type must be N (national ID) or P (passport).'
  }
  return ''
}

/** Alipay is for individuals only: a business workspace cannot use it. */
export const railNotForBusiness = (railKey: string): boolean => railKey === 'cny_alipay'
