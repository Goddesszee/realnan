/**
 * Account currencies that cannot be opened for now. Opening a USD account is failing at the partner bank, so it is hidden from people and refused by the server
 * before any fee is taken. Accounts that already exist are still shown, and money in them is untouched. Remove a code here to switch it back on.
 */
export const UNAVAILABLE_ACCOUNT_CURRENCIES: readonly string[] = ['USD']

export const accountCurrencyOpen = (code: string): boolean => !UNAVAILABLE_ACCOUNT_CURRENCIES.includes(code.toUpperCase())
