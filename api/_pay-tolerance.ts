/**
 * api/_pay-tolerance.ts - how much short of the amount due a payment may be and still settle an invoice.
 *
 * A card or a bank can take a small fee on the way, so the money that arrives can be a little under what was asked.
 * The pay page, the owner's app (src/lib/pay-match.ts) and the server all use the same 2%, so they never disagree about whether
 * something was paid. A payment above the amount due always counts.
 */
export const PAY_SHORT_BPS = 200

/** True when `paidRaw` is enough to settle `dueRaw` (both whole micro-USDC). */
export function payEnough(paidRaw: bigint, dueRaw: bigint): boolean {
  if (dueRaw <= 0n) return false
  return paidRaw * 10_000n >= dueRaw * BigInt(10_000 - PAY_SHORT_BPS)
}
