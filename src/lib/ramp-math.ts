/**
 * ramp-math.ts - how much USDC to bridge so that exactly the amount a payout order asks for arrives.
 */

export interface BridgeCost { bps: number; forwardFee: number }

/** Amount to bridge so that `net` USDC is left after Circle's transfer fee (bps of the amount) and forwarding fee. */
export function grossForNet(net: number, cost: BridgeCost): number {
  const g = (net + cost.forwardFee) / (1 - cost.bps / 10_000)
  // Round up to 6 decimals and add one hair of margin so rounding can never leave the deposit short.
  return Math.ceil(g * 1e6) / 1e6 + 0.00001
}

export const formatUsdc = (n: number): string => n.toFixed(6)
