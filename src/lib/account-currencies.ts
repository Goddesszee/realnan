/**
 * Account currencies that cannot be opened for now. Every currency Proxim can provision as a receiving bank account is open: USD, GBP, EUR, CAD, AED, KES, GHS, TZS and MXN
 * (and NGN, which is the naira account and is opened through its own flow, or from the business workspace).
 * If the partner bank ever fails to open one, add its code here: it is then hidden from people and refused by the server before any fee is taken.
 * Accounts that already exist are still shown, and money in them is untouched.
 */
/**
 * TEMPORARY: NGN here is the global naira account (full verification, "NGN2" in the Accounts list). It is paused while its partner bank has a problem.
 * The dedicated naira account (BVN or NIN check) is a separate flow and is not affected. Remove 'NGN' from this list to open it again.
 */
export const UNAVAILABLE_ACCOUNT_CURRENCIES: string[] = ['NGN', 'KES', 'GHS']

/**
 * Proxim's own rules for who can open which account (webhooks guide, "Account Detail Availability"). A combination it does not offer fails for good, so it
 * is never shown or tried:
 *   - KES and GHS are paused for everyone (listed above).
 *   - MXN is for businesses only (SPEI and CLABE).
 *   - USD is for individuals only (ACH and wire); a business cannot open one.
 *   - EUR, GBP, CAD, NGN and TZS are open to both; AED once AED verification is done.
 */
export type AccountEntity = 'personal' | 'business'
const ONLY_FOR: Record<string, AccountEntity> = { MXN: 'business', USD: 'personal' }

/** True when this currency can be opened now, for this kind of account (when the kind is not given, only the pause list applies). */
export const accountCurrencyOpen = (code: string, entity?: AccountEntity): boolean => {
  const c = code.toUpperCase()
  if (UNAVAILABLE_ACCOUNT_CURRENCIES.includes(c)) return false
  const only = ONLY_FOR[c]
  return !(entity && only && only !== entity)
}

/** Why a currency cannot be opened, in plain words, for the screen and for the refusal. */
export const accountUnavailableText = (code: string, entity?: AccountEntity): string => {
  const c = code.toUpperCase()
  if (!UNAVAILABLE_ACCOUNT_CURRENCIES.includes(c) && entity && ONLY_FOR[c] && ONLY_FOR[c] !== entity) {
    return ONLY_FOR[c] === 'business' ? `${c} accounts are for businesses only.` : `${c} accounts are for individuals only. A business account cannot open one.`
  }
  return `${c} accounts are not available right now. Please check back soon.`
}

/** African accounts are free: no opening fee and no monthly fee. Every other account carries the opening fee and the monthly fee. */
export const FREE_ACCOUNT_CURRENCIES: readonly string[] = ['NGN', 'KES', 'GHS', 'TZS']

export const accountIsFree = (code: string): boolean => FREE_ACCOUNT_CURRENCIES.includes(code.toUpperCase())
