/**
 * api/_nan-fees.ts - what NAN earns on money coming in and going out through Proxim.
 *
 *   Naira (deposit and payout)        0.6% of the naira amount, never more than N1,000
 *   Other currencies (USD, EUR, ...)  3%
 *
 * Proxim lets a developer add a markup of 0 to 500 basis points to a request (`markupBps`); Proxim settles it into the developer account.
 * Because Proxim takes a percentage, the naira cap is met by lowering the percentage for large amounts.
 * Set NAN_FEES=off on the server to send no markup at all.
 */
import { ProximError } from './_proxim.js'
import { getRedis } from './_redis.js'

export const NAIRA_FEE_BPS = 60
export const NAIRA_FEE_CAP_NGN = 1000
export const INTL_FEE_BPS = 300
const MAX_BPS = 500

export const feesOn = () => (process.env.NAN_FEES ?? '').trim().toLowerCase() !== 'off'

/** NAN's fee on a naira amount, in naira (whole), capped. */
export function nairaFee(amountNgn: number): number {
  if (!feesOn() || !Number.isFinite(amountNgn) || amountNgn <= 0) return 0
  return Math.min(NAIRA_FEE_CAP_NGN, Math.round((amountNgn * NAIRA_FEE_BPS) / 10_000))
}

/** NAN's fee on an amount in another currency, in that currency (two decimals). */
export function intlFee(amount: number): number {
  if (!feesOn() || !Number.isFinite(amount) || amount <= 0) return 0
  return Math.round((amount * INTL_FEE_BPS) / 100) / 100
}

/** The markup to send on a naira request: 0.6%, lowered for big amounts so the fee never passes the cap. 0 when fees are off. */
export function nairaMarkupBps(amountNgn: number): number {
  if (!feesOn() || !(amountNgn > 0)) return 0
  return Math.max(0, Math.min(NAIRA_FEE_BPS, MAX_BPS, Math.floor((NAIRA_FEE_CAP_NGN / amountNgn) * 10_000)))
}

/** The markup to send on a request in another currency. 0 when fees are off. */
export const intlMarkupBps = () => (feesOn() ? Math.min(INTL_FEE_BPS, MAX_BPS) : 0)

/**
 * Runs a Proxim request with the markup. If Proxim refuses the request (any 4xx but 429) and names the markup, nothing happened yet,
 * so it is sent once more without it under a different Idempotency-Key suffix, and the person's payment is never blocked by fee setup.
 * `run` gets the markup (or undefined) and a suffix to add to its Idempotency-Key.
 */
export async function withMarkup<T>(bps: number, run: (markupBps: number | undefined, keySuffix: string) => Promise<T>): Promise<T> {
  if (!(bps > 0)) return run(undefined, '')
  try { return await run(bps, '') } catch (e) {
    if (e instanceof ProximError && e.status >= 400 && e.status < 500 && e.status !== 429 && /markup/i.test(`${e.code} ${e.message} ${(e.fields ?? []).join(' ')}`)) {
      // Never silent: the payment still goes through, but the missed fee is logged loudly and counted per day so it shows up in an audit.
      console.error('[nan-fees] FEE NOT COLLECTED: Proxim refused markupBps, retrying without it:', e.message)
      const kv = getRedis()
      if (kv) { const day = new Date().toISOString().slice(0, 10); await kv.incr(`nan:fees:markup_dropped:${day}`).catch(() => undefined) }
      return run(undefined, '_nm')
    }
    throw e
  }
}
