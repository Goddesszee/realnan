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
export const UNAVAILABLE_ACCOUNT_CURRENCIES: string[] = ['NGN']

export const accountCurrencyOpen = (code: string): boolean => !UNAVAILABLE_ACCOUNT_CURRENCIES.includes(code.toUpperCase())

/** African accounts are free: no opening fee and no monthly fee. Every other account carries the opening fee and the monthly fee. */
export const FREE_ACCOUNT_CURRENCIES: readonly string[] = ['NGN', 'KES', 'GHS', 'TZS']

export const accountIsFree = (code: string): boolean => FREE_ACCOUNT_CURRENCIES.includes(code.toUpperCase())
