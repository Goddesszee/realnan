/**
 * api/_nan-fees.ts - what NAN earns on money coming in and going out through Proxim.
 *
 *   Naira (deposit and payout)        0.6% of the naira amount, never more than N15,000
 *   Other currencies (USD, EUR, ...)  3%
 *
 * Proxim lets a developer add a markup of 0 to 500 basis points to a request (`markupBps`); Proxim settles it into the developer account.
 * Because Proxim takes a percentage, the naira cap is met by lowering the percentage for large amounts.
 *
 * The fee is part of the request NAN sends, so it is worked out before Proxim is called and Proxim never sees the request without it.
 * There is no switch to turn it off, and a request Proxim will not accept with the fee is not sent without it (see `withMarkup`).
 */
import { ProximError, proximRequest } from './_proxim.js'
import { getRedis } from './_redis.js'

export const NAIRA_FEE_BPS = 60
export const NAIRA_FEE_CAP_NGN = 15_000
export const INTL_FEE_BPS = 300
/** NAN's own fee on a cross-chain withdrawal through Proxim's bridge (Proxim itself charges $0.35 + 0.15%): 0.5%, the same as NAN's own bridge, taken first. */
export const NETWORK_FEE_BPS = 50
const MAX_BPS = 500

/** NAN's fee on a naira amount, in naira (whole), capped. */
export function nairaFee(amountNgn: number): number {
  if (!Number.isFinite(amountNgn) || amountNgn <= 0) return 0
  return Math.min(NAIRA_FEE_CAP_NGN, Math.round((amountNgn * NAIRA_FEE_BPS) / 10_000))
}

/** NAN's fee on an amount in another currency, in that currency (two decimals). */
export function intlFee(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0
  return Math.round((amount * INTL_FEE_BPS) / 100) / 100
}

/** The markup to send on a naira request: 0.6%, lowered for big amounts so the fee never passes the cap. */
export function nairaMarkupBps(amountNgn: number): number {
  if (!(amountNgn > 0) || !Number.isFinite(amountNgn)) return 0
  return Math.max(0, Math.min(NAIRA_FEE_BPS, MAX_BPS, Math.floor((NAIRA_FEE_CAP_NGN / amountNgn) * 10_000)))
}

/**
 * NAN's fee on a cross-chain withdrawal of `amountUsdc`, in micro-USDC, rounded up, at least one cent. It is taken FIRST (see api/_nan-fee-first.ts) and the
 * rest is bridged, because Proxim's OpenAPI does not declare `markupBps` on /bridge/transfer, so a markup there could be ignored without any error.
 */
export function networkFeeMicro(amountUsdc: number): number {
  if (!Number.isFinite(amountUsdc) || !(amountUsdc > 0)) return 0
  return Math.max(10_000, Math.ceil((Math.round(amountUsdc * 1e6) * NETWORK_FEE_BPS) / 10_000))
}

/** The markup to send on a request in another currency. */
export const intlMarkupBps = () => Math.min(INTL_FEE_BPS, MAX_BPS)

/** Naira per US dollar as the partner prices it right now (for reports). Null when it cannot be read. Kept for a minute. */
let rateAt = 0
let rateVal: number | null = null
export async function ngnPerUsd(): Promise<number | null> {
  if (Date.now() - rateAt < 60_000) return rateVal
  try {
    const r = await proximRequest<{ offRampRate?: number; ngnPerUsdc?: number }>('/offramp/rates')
    const n = Number(r.data.offRampRate ?? r.data.ngnPerUsdc)
    rateVal = Number.isFinite(n) && n > 0 ? n : null
  } catch { rateVal = null }
  rateAt = Date.now()
  return rateVal
}

/** What the person is told when NAN's fee could not be applied. Nothing was sent, so trying again later is safe. */
export const FEE_UNAVAILABLE_MESSAGE = 'We could not apply the Nαn fee to this payment, so nothing was sent. Please try again later.'

/**
 * Runs a Proxim request with NAN's markup. If Proxim refuses the request because of the markup field (any 4xx but 429), nothing happened yet,
 * and the request is NOT sent again without the fee: everyone pays NAN's fee, so the payment stops here with a clear message and the refusal is
 * logged loudly and counted per day so the key's markup permission can be fixed in the Proxim portal. Every other failure passes through unchanged.
 * `run` gets the markup and a suffix for its Idempotency-Key (always empty now; kept so callers need no change).
 */
export async function withMarkup<T>(bps: number, run: (markupBps: number | undefined, keySuffix: string) => Promise<T>): Promise<T> {
  if (!(bps > 0)) return run(undefined, '')
  try { return await run(bps, '') } catch (e) {
    if (e instanceof ProximError && e.status >= 400 && e.status < 500 && e.status !== 429 && /markup/i.test(`${e.code} ${e.message} ${(e.fields ?? []).join(' ')}`)) {
      console.error('[nan-fees] FEE NOT APPLIED, payment stopped: Proxim refused markupBps:', e.status, e.code, e.message)
      const kv = getRedis()
      if (kv) { const day = new Date().toISOString().slice(0, 10); await kv.incr(`nan:fees:markup_refused:${day}`).catch(() => undefined) }
      throw new ProximError(400, 'nan_fee_unavailable', FEE_UNAVAILABLE_MESSAGE)
    }
    throw e
  }
}
