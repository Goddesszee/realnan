/**
 * unified-balance.ts - what the Unified balance is made of, in one place, so the parts always add up to the total shown on Home.
 * USDC and EURC are the person's own Nαn wallet (Proxim holds bank money in every other currency and no coins), so they are listed apart from
 * the held currencies. Anything else the total counts (other networks, other tokens) is named, never left out.
 */
export interface UnifiedInput {
  /** Whether the business workspace is open: its total has no "other networks" line (the business wallet is USDC and EURC). */
  business: boolean
  walletUsdc: number
  /** The wallet's EURC, in dollars. */
  walletEurcUsd: number
  /** The wallet side of the personal total: USDC, EURC, other tokens and other networks, as the wallet reports it. Ignored for a business. */
  portfolioTotalUsd: number
  /** Proxim-side USDC on its way to the wallet (moves by itself). */
  movingUsd: number
  /** Money still arriving: conversions under way, bank deposits clearing, Solana or bridged USDC. */
  arrivingUsd: number
  /** Held bank money in every other currency, in dollars. */
  heldCurrenciesUsd: number
  /** Names of currencies held, for the hint. */
  heldCodes?: string[]
}

export interface UnifiedPart { label: string; hint: string; usd: number }

const cents = (n: number) => Math.round(Math.max(0, Number.isFinite(n) ? n : 0) * 100) / 100

/** The parts of the Unified balance and their total. The total is the sum of the parts, each rounded to the cent. */
export function unifiedParts(i: UnifiedInput): { total: number; parts: UnifiedPart[] } {
  const usdc = Math.max(0, i.walletUsdc), eurc = Math.max(0, i.walletEurcUsd)
  const other = i.business ? 0 : Math.max(0, i.portfolioTotalUsd - usdc - eurc)
  const parts: UnifiedPart[] = [
    { label: 'USDC', hint: 'In your Nαn wallet', usd: cents(usdc) },
    { label: 'EURC', hint: 'In your Nαn wallet, at today\'s euro rate', usd: cents(eurc) },
    { label: 'Other networks and tokens', hint: 'In your wallet, on other networks', usd: cents(other) },
    { label: 'Held in other currencies', hint: i.heldCodes?.length ? i.heldCodes.join(', ') : 'Bank money in other currencies', usd: cents(i.heldCurrenciesUsd) },
    { label: 'Moving to your wallet', hint: 'On its way from the bank side', usd: cents(i.movingUsd) },
    { label: 'Arriving', hint: 'Deposits and conversions under way', usd: cents(i.arrivingUsd) },
  ]
  return { total: cents(parts.reduce((n, p) => n + p.usd, 0)), parts }
}
