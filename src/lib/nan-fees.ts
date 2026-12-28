/** What NAN charges on money coming in and going out. The server applies the same rules (api/_nan-fees.ts); this only shows them. */
export const NAIRA_FEE_PERCENT = 0.6
export const NAIRA_FEE_CAP_NGN = 15_000
export const INTL_FEE_PERCENT = 3

/** NAN's fee on a naira amount, in naira. */
export function nairaFeeNgn(amountNgn: number): number {
  if (!Number.isFinite(amountNgn) || amountNgn <= 0) return 0
  return Math.min(NAIRA_FEE_CAP_NGN, Math.round((amountNgn * NAIRA_FEE_PERCENT) / 100))
}

/** NAN's fee on an amount in another currency, in that currency. */
export function intlFee(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  return Math.round(amount * INTL_FEE_PERCENT) / 100
}
