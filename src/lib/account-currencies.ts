/**
 * Account currencies that cannot be opened for now. Every currency Proxim can provision as a receiving bank account is open: USD, GBP, EUR, CAD, AED, KES, GHS, TZS and MXN
 * (and NGN, which is the naira account and is opened through its own flow, or from the business workspace).
 * If the partner bank ever fails to open one, add its code here: it is then hidden from people and refused by the server before any fee is taken.
 * Accounts that already exist are still shown, and money in them is untouched.
 */
export const UNAVAILABLE_ACCOUNT_CURRENCIES: readonly string[] = []

export const accountCurrencyOpen = (code: string): boolean => !UNAVAILABLE_ACCOUNT_CURRENCIES.includes(code.toUpperCase())
