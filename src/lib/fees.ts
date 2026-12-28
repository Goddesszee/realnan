/**
 * NAN platform fee configuration.
 *
 * All values read from VITE_ env vars so they can be changed without code edits.
 * Fee wallet and percentages are public config — not secrets.
 *
 * Fee schedule:
 *   Onramp (buy USDC)   1%   (VITE_FEE_ONRAMP_BPS = 100)
 *   Card load / top-up  3%   (VITE_FEE_CARD_BPS = 300)
 *   Marketplace sale    1%   (fixed by the deployed escrow contract, FEE_BPS = 100)
 *   Swap                0.3% (VITE_FEE_SWAP_BPS = 30)
 *   Bridge              0.5% (VITE_FEE_BRIDGE_BPS = 50, min VITE_FEE_BRIDGE_MIN_USDC)
 *   Send / receive      Free
 *
 * Industry reference (Oct 2026):
 *   Coinbase onramp 1.49–3.99% · Uniswap swap 0.3% · Across bridge 0.04–0.12% base
 *   Rainbow/Zerion wallet apps charge 0.85–1% bridge, 0.875% swap
 */

import { NAN_FEE_WALLET, cleanAddress } from './nan-wallet'

/** A rate in basis points from an env value. Empty, zero, negative or invalid values never switch a fee off: they give the default. */
function bpsOr(raw: unknown, fallback: number): number {
  const text = typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim() : ''
  const v = Number(text)
  return text !== '' && Number.isInteger(v) && v > 0 && v <= 2000 ? v : fallback
}

/** Platform fee wallet: receives all USDC fees. VITE_FEE_WALLET overrides it; otherwise it is NAN's own wallet. */
export const FEE_WALLET: `0x${string}` =
  (cleanAddress(import.meta.env.VITE_FEE_WALLET as string | undefined) ?? NAN_FEE_WALLET) as `0x${string}`

/** Card platform fee in basis points (300 = 3%), charged on every card load and top-up. */
export const CARD_FEE_BPS: number =
  bpsOr(import.meta.env.VITE_FEE_CARD_BPS, 300)

/** Onramp (buy USDC) platform fee in basis points (100 = 1%). */
export const ONRAMP_FEE_BPS: number =
  bpsOr(import.meta.env.VITE_FEE_ONRAMP_BPS, 100)

/**
 * Marketplace escrow fee in basis points (100 = 1%). Fixed on purpose: the deployed escrow
 * contract takes exactly this from the seller's payout and cannot be changed, so an env
 * override would only make the app show a number the contract does not charge.
 */
export const MARKETPLACE_FEE_BPS = 100

/** Swap platform fee in basis points (30 = 0.3%). */
export const SWAP_FEE_BPS: number =
  bpsOr(import.meta.env.VITE_FEE_SWAP_BPS, 30)

/** Bridge platform fee in basis points (50 = 0.5%). */
export const BRIDGE_FEE_BPS: number =
  bpsOr(import.meta.env.VITE_FEE_BRIDGE_BPS, 50)

/** Minimum bridge fee in USDC (protects against dust). */
export const BRIDGE_FEE_MIN_USDC: number = (() => {
  const v = Number(String(import.meta.env.VITE_FEE_BRIDGE_MIN_USDC ?? '').trim())
  return Number.isFinite(v) && v > 0 ? v : 0
})()

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Returns the fee amount in USDC for a given amount and bps. */
export function calcFee(amountUsdc: number, bps: number): number {
  return Math.round(amountUsdc * bps) / 10000
}

/** What Nαn adds to the partner's card creation cost: every new card (reusable or single use) shows the partner's creation cost plus this $0.25, and the $0.25 goes to Nαn with the 3%. */
export const CARD_CREATE_MARKUP_USD = 0.25

/** What Nαn charges to make a single-use card (Proxim charges nothing for one). It replaces the $0.25 and goes to the Nαn fee wallet with the percentage. */
export const CARD_CREATE_SINGLE_USE_USD = 1

/** Nαn's creation charge for a new card: $0.25 for a reusable one, $1 for a single-use one. */
export const cardCreateMarkup = (singleUse = false): number => (singleUse ? CARD_CREATE_SINGLE_USE_USD : CARD_CREATE_MARKUP_USD)

/** The least and most Nαn takes as the percentage part of a card load, in USDC. Small loads pay $0.10, very large ones stop at $50. */
export const CARD_FEE_MIN_USD = 0.1
export const CARD_FEE_MAX_USD = 50

/**
 * Returns the Nαn card fee in USDC for an amount loaded on a card: 3% of the load, never less than $0.10 and never more than $50,
 * plus the creation charge when a new card is being made ($0.25 reusable, $1 single use). Top-ups pay only the percentage part.
 */
export function cardFee(amountUsd: number, creation = false, singleUse = false): number {
  if (!(amountUsd > 0)) return 0
  const share = Math.min(CARD_FEE_MAX_USD, Math.max(CARD_FEE_MIN_USD, calcFee(amountUsd, CARD_FEE_BPS)))
  return Math.round((share + (creation ? cardCreateMarkup(singleUse) : 0)) * 1e6) / 1e6
}

/** Returns the onramp fee amount in USDC (1% of purchase). */
export function onrampFee(amountUsdc: number): number {
  return calcFee(amountUsdc, ONRAMP_FEE_BPS)
}

/** Returns the marketplace fee amount in USDC. */
export function marketplaceFee(amountUsdc: number): number {
  return calcFee(amountUsdc, MARKETPLACE_FEE_BPS)
}

/** Returns the swap fee amount in USDC. */
export function swapFee(amountUsdc: number): number {
  return calcFee(amountUsdc, SWAP_FEE_BPS)
}

/** Returns the bridge fee in USDC (min floor applied). */
export function bridgeFee(amountUsdc: number): number {
  const fee = calcFee(amountUsdc, BRIDGE_FEE_BPS)
  return Math.max(fee, BRIDGE_FEE_MIN_USDC, 0.000001)
}

/** Returns the net amount a seller receives after marketplace fee. */
export function sellerNetAmount(grossUsdc: number): number {
  return grossUsdc - marketplaceFee(grossUsdc)
}

/** Human-readable percentage string. */
export function bpsToPercent(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`
}
