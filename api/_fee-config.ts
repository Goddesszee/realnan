/**
 * api/_fee-config.ts - the platform fee on swaps and bridges made on the server, and the one wallet every NAN fee goes to.
 *
 * Swap 0.3% and bridge 0.5% are attached to the Circle App Kit call as `customFee`, so the fee is taken in the same transaction.
 * The wallet is FEE_WALLET (or VITE_FEE_WALLET) when it is a valid address, otherwise NAN's own wallet (src/lib/nan-wallet.ts),
 * so a fee is never skipped and never sent to an invalid address. Nothing the browser sends can change the rate or the wallet.
 * A missing, zero or invalid rate setting never switches a fee off: it falls back to the default (as the card and onramp fees do).
 */
import { NAN_FEE_WALLET, cleanAddress } from '../src/lib/nan-wallet.js'

export const DEFAULT_SWAP_FEE_BPS = 30
export const DEFAULT_BRIDGE_FEE_BPS = 50
const MAX_FEE_BPS = 2000

/** The wallet that receives every NAN fee. */
export const feeWallet = (): string => cleanAddress(process.env.FEE_WALLET ?? process.env.VITE_FEE_WALLET) ?? NAN_FEE_WALLET

/** A rate in basis points from the first setting that holds a whole number from 1 to 2000. Anything else (empty, 0, text) means the default. */
const bpsFrom = (names: string[], fallback: number): number => {
  for (const n of names) {
    const raw = (process.env[n] ?? '').toString().trim()
    const v = Number(raw)
    if (raw !== '' && Number.isInteger(v) && v > 0 && v <= MAX_FEE_BPS) return v
  }
  return fallback
}

/** Swap fee: 0.3% unless FEE_SWAP_BPS sets another rate (never zero). */
export function swapFeeConfig(): { customFee: { percentageBps: number; recipientAddress: string } } {
  return { customFee: { percentageBps: bpsFrom(['FEE_SWAP_BPS', 'VITE_FEE_SWAP_BPS'], DEFAULT_SWAP_FEE_BPS), recipientAddress: feeWallet() } }
}

/** Bridge fee: 0.5% of the amount, never below FEE_BRIDGE_MIN_USDC, added on top. App Kit's bridge takes an absolute amount. */
export function bridgeFeeConfig(amount: string | number): { customFee: { value: string; recipientAddress: string } } | Record<string, never> {
  const a = typeof amount === 'number' ? amount : parseFloat(amount)
  if (!(a > 0)) return {}
  const bps = bpsFrom(['FEE_BRIDGE_BPS', 'VITE_FEE_BRIDGE_BPS'], DEFAULT_BRIDGE_FEE_BPS)
  const rawMin = Number((process.env.FEE_BRIDGE_MIN_USDC ?? process.env.VITE_FEE_BRIDGE_MIN_USDC ?? '').toString().trim())
  const minFee = Number.isFinite(rawMin) && rawMin > 0 ? rawMin : 0
  return { customFee: { value: Math.max((a * bps) / 10_000, minFee, 0.000001).toFixed(6), recipientAddress: feeWallet() } }
}
