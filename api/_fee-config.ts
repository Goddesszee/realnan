/**
 * api/_fee-config.ts - the platform fee on swaps and bridges made on the server, and the one wallet every NAN fee goes to.
 *
 * Swap 0.3% and bridge 0.5% are attached to the Circle App Kit call as `customFee`, so the fee is taken in the same transaction.
 * The wallet is FEE_WALLET (or VITE_FEE_WALLET) when it is a valid address, otherwise NAN's own wallet (src/lib/nan-wallet.ts),
 * so a fee is never skipped and never sent to an invalid address. Nothing the browser sends can change the rate or the wallet.
 */
import { NAN_FEE_WALLET, cleanAddress } from '../src/lib/nan-wallet.js'

/** The wallet that receives every NAN fee. */
export const feeWallet = (): string => cleanAddress(process.env.FEE_WALLET ?? process.env.VITE_FEE_WALLET) ?? NAN_FEE_WALLET

const bpsFrom = (names: string[], fallback: number): number => {
  for (const n of names) {
    const raw = (process.env[n] ?? '').toString().trim()
    if (raw !== '' && Number.isFinite(Number(raw)) && Number(raw) >= 0) return Number(raw)
  }
  return fallback
}

/** Swap fee: 0.3% unless FEE_SWAP_BPS says otherwise. */
export function swapFeeConfig(): { customFee: { percentageBps: number; recipientAddress: string } } | Record<string, never> {
  const bps = bpsFrom(['FEE_SWAP_BPS', 'VITE_FEE_SWAP_BPS'], 30)
  return bps > 0 ? { customFee: { percentageBps: bps, recipientAddress: feeWallet() } } : {}
}

/** Bridge fee: 0.5% of the amount, never below FEE_BRIDGE_MIN_USDC, added on top. App Kit's bridge takes an absolute amount. */
export function bridgeFeeConfig(amount: string | number): { customFee: { value: string; recipientAddress: string } } | Record<string, never> {
  const a = typeof amount === 'number' ? amount : parseFloat(amount)
  if (!(a > 0)) return {}
  const bps = bpsFrom(['FEE_BRIDGE_BPS', 'VITE_FEE_BRIDGE_BPS'], 50)
  if (!(bps > 0)) return {}
  const minFee = bpsFrom(['FEE_BRIDGE_MIN_USDC', 'VITE_FEE_BRIDGE_MIN_USDC'], 0)
  return { customFee: { value: Math.max((a * bps) / 10_000, minFee).toFixed(6), recipientAddress: feeWallet() } }
}
