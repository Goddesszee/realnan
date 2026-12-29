/**
 * The card provider's own charge for loading money on a card, as Proxim publishes it (proximfi.xyz/api/v1/fees): 0.75% of the load, at least $0.25.
 * It is the provider's wholesale price, not Nαn's. The screens show Proxim's own quote as soon as it arrives and this estimate until then.
 */
import { useEffect, useState } from 'react'
import { callCustomer } from '../../lib/proxim-customer'
import { CARD_MIN_USD } from '../../lib/card-limits'
import { PARTNER_LOAD_BPS, PARTNER_LOAD_MIN_USD } from '../../lib/proxim-schedule'

export const PARTNER_LOAD_RATE = PARTNER_LOAD_BPS / 10_000
export { PARTNER_LOAD_MIN_USD }

const cents = (n: number) => Math.round(n * 100) / 100
const num = (...v: Array<number | string | undefined | null>): number | undefined => { for (const x of v) { if (x !== undefined && x !== null && x !== '' && Number.isFinite(Number(x))) return Number(x) } return undefined }

/** The provider's published load charge for `amountUsd`. */
export const partnerLoadFeeEstimate = (amountUsd: number): number => (amountUsd > 0 ? cents(Math.max(PARTNER_LOAD_MIN_USD, amountUsd * PARTNER_LOAD_RATE)) : 0)

interface TopUpQuote { creationFeeUsd?: number; feeUsd?: number; userTotalUsd?: number; totalDebitUsd?: number }

/** What the card provider charges to add `amountUsd` to a card: its own quote when there is one, else the published price. */
export function usePartnerTopUpFee(address: string, amountUsd: number): { loadFee: number; confirmed: boolean } {
  const [quote, setQuote] = useState<{ amount: number; q: TopUpQuote } | null>(null)
  useEffect(() => {
    let live = true
    if (!(amountUsd >= CARD_MIN_USD)) return
    const t = setTimeout(() => {
      callCustomer<{ quote?: TopUpQuote }>(address, 'card-quote', { amountUsd, kind: 'topup', cardType: 'virtual' })
        .then(r => { if (live && r.quote) setQuote({ amount: amountUsd, q: r.quote }) })
        .catch(() => { /* the published price below stands in */ })
    }, 400)
    return () => { live = false; clearTimeout(t) }
  }, [address, amountUsd])
  const total = quote && quote.amount === amountUsd ? num(quote.q.userTotalUsd, quote.q.totalDebitUsd) : undefined
  if (total !== undefined) return { loadFee: Math.max(0, cents(total - amountUsd - (num(quote?.q.creationFeeUsd) ?? 0))), confirmed: true }
  return { loadFee: partnerLoadFeeEstimate(amountUsd), confirmed: false }
}
