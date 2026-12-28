/**
 * api/_nan-fee-first.ts - NAN's fee on a payout in another currency (3%) or a naira payout paid from USDC held at Proxim (0.6%), taken BEFORE the request goes to Proxim.
 *
 * Proxim's own `markupBps` is only a hint to Proxim and can be refused by the key's settings. This takes NAN's 3% itself, first:
 *   1. work out   the fee from the USD value of the payout (the server's own quote, never a number from the browser)
 *   2. take       a transfer of that USDC from the person's account to NAN's developer account ("me"), with its own Idempotency-Key
 *   3. then       the payout is sent to Proxim with no markup (the fee is already paid, so it is never taken twice)
 *   4. if         Proxim plainly refuses the payout, the fee goes back as credit that the person's next payout uses first
 * One attempt id is one fee: a retry of the same attempt never pays twice, and a retry after a dropped answer finishes the same transfer.
 * Amounts are whole micro-USDC (1e-6) integers.
 */
import { createHash } from 'node:crypto'
import { recordFee, type FeeKind } from './_fee-ledger.js'
import { INTL_FEE_BPS, nairaFee } from './_nan-fees.js'
import { ProximError } from './_proxim.js'
import { feeWallet } from './_fee-config.js'

/** The slice of Redis this needs. */
export interface FeeFirstKv {
  get: <T = unknown>(k: string) => Promise<T | null>
  set: (k: string, v: unknown, o?: { nx?: boolean; ex?: number }) => Promise<unknown>
  del: (k: string) => Promise<unknown>
  incrby: (k: string, n: number) => Promise<number>
  decrby: (k: string, n: number) => Promise<number>
}

/** A fee below one cent is rounded up to one cent. */
export const MIN_FEE_MICRO = 10_000

/** NAN's fee on a payout worth `usd` dollars, in micro-USDC, rounded up so it is never short. Zero when the value is not known. */
export function intlFeeMicro(usd: number): number {
  if (!Number.isFinite(usd) || !(usd > 0)) return 0
  return Math.max(MIN_FEE_MICRO, Math.ceil((Math.round(usd * 1e6) * INTL_FEE_BPS) / 10_000))
}

/** NAN's fee on a naira payout of `amountNgn` (0.6%, at most N1,000), in micro-USDC at `rate` (naira per dollar), rounded up. Zero when the rate is not known. */
export function nairaFeeMicro(amountNgn: number, rate: number): number {
  const feeNgn = nairaFee(amountNgn)
  if (!(feeNgn > 0) || !Number.isFinite(rate) || !(rate > 0)) return 0
  return Math.max(MIN_FEE_MICRO, Math.ceil((feeNgn / rate) * 1e6))
}

/** The USD value of the payout from Proxim's quote reply (`{ quote: { transferAmountUsd, ... } }`, or the quote itself). 0 when it cannot be read. */
export function quoteAmountUsd(raw: unknown): number {
  const o = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const q = (o.quote && typeof o.quote === 'object' ? o.quote : o) as Record<string, unknown>
  const amount = Number(q.transferAmountUsd)
  if (Number.isFinite(amount) && amount > 0) return amount
  const total = Number(q.totalDebitUsd), fee = Number(q.transferFeeUsd)
  return Number.isFinite(total) && total > 0 ? Math.max(0, total - (Number.isFinite(fee) ? fee : 0)) : 0
}

/** A short fixed string for the parts of a request that decide what is paid and to whom. */
export function requestFingerprint(...parts: Array<string | number | undefined | null | Record<string, unknown>>): string {
  const flat = parts.map(p => (p && typeof p === 'object' ? JSON.stringify(Object.keys(p).sort().map(k => [k, (p as Record<string, unknown>)[k]])) : String(p ?? ''))).join('|')
  return createHash('sha256').update(flat).digest('hex').slice(0, 24)
}

const markKey = (gid: number | string, attempt: string) => `nanfee:first:${gid}:${attempt}`
const creditKey = (gid: number | string) => `nanfee:credit:${gid}`

type Mark = { state: 'pending' | 'paid'; fee: number; credit: number; kind?: FeeKind; fp?: string }

/** Sends a USDC transfer body to Proxim with an Idempotency-Key. */
export type FeeSender = (body: Record<string, unknown>, idempotencyKey: string) => Promise<unknown>

/** True when Proxim plainly refused a request, so nothing happened. A timeout or a server error is not: that may have gone through. */
const refusedByProxim = (e: unknown) => e instanceof ProximError && [400, 401, 402, 403, 404, 422].includes(e.status)

export async function creditMicro(kv: FeeFirstKv, gid: number | string): Promise<number> {
  return Number(await kv.get(creditKey(gid)) ?? 0) || 0
}

/**
 * Takes `feeMicro` for one payout attempt. Credit from an earlier refused payout is used first; the rest is transferred to NAN's account.
 * Throws when the transfer fails (the payout must then not be sent). Safe to call again with the same attempt.
 */
export async function chargeFeeFirst(kv: FeeFirstKv, send: FeeSender, a: { gid: number | string; attempt: string; feeMicro: number; pin?: string; kind?: FeeKind; fingerprint?: string }): Promise<{ chargedMicro: number }> {
  const key = markKey(a.gid, a.attempt)
  const seen = await kv.get<Mark | string>(key)
  const prior = typeof seen === 'string' ? (JSON.parse(seen) as Mark) : seen
  // An attempt id pays for one request. Reusing a paid id for a different payout (another amount or recipient) is refused, so a fee cannot be skipped that way.
  if (prior?.fp && a.fingerprint && prior.fp !== a.fingerprint) throw new ProximError(409, 'attempt_reused', 'This payment changed. Please start it again.')
  if (prior?.state === 'paid') return { chargedMicro: prior.fee }

  let mark: Mark
  if (prior?.state === 'pending') mark = prior
  else {
    // First time for this attempt: claim it, then use any credit.
    const won = await kv.set(key, { state: 'pending', fee: a.feeMicro, credit: 0, kind: a.kind, fp: a.fingerprint } satisfies Mark, { nx: true, ex: 60 * 60 * 24 * 7 })
    if (!won) return chargeFeeFirst(kv, send, a)
    let use = Math.min(await creditMicro(kv, a.gid), a.feeMicro)
    if (use > 0) {
      const left = await kv.decrby(creditKey(a.gid), use)
      if (left < 0) { await kv.incrby(creditKey(a.gid), use); use = 0 }
    }
    mark = { state: 'pending', fee: a.feeMicro, credit: use, kind: a.kind, fp: a.fingerprint }
    await kv.set(key, mark, { ex: 60 * 60 * 24 * 7 })
  }

  const pay = mark.fee - mark.credit
  if (pay > 0) {
    try {
      const base = { fromUserId: a.gid, amountUsdc: pay / 1e6, autoConvert: true, ...(a.pin ? { pin: a.pin } : {}), narration: 'NAN fee' }
      const idem = `nanfee_${a.gid}_${a.attempt}`
      try {
        // The fee goes straight to Nαn's fee wallet on Arc.
        await send({ ...base, toAddress: feeWallet() }, idem)
      } catch (e) {
        // If Proxim will not make an external transfer of this size, it goes to Nαn's partner account instead and the nightly sweep moves it to the fee wallet.
        // A shortfall, a wrong PIN or a server error is never retried this way: those must stay what they are.
        const refusedForRoute = e instanceof ProximError && [400, 422].includes(e.status) && !/insufficient|balance|pin|fund|held/i.test(e.message)
        if (!refusedForRoute) throw e
        await send({ ...base, toUserId: 'me' }, `${idem}_me`)
      }
    } catch (e) {
      // Refused outright: nothing was taken, so the attempt is released and any credit returns. Anything else stays pending and a retry finishes it.
      if (refusedByProxim(e)) {
        if (mark.credit > 0) await kv.incrby(creditKey(a.gid), mark.credit)
        await kv.del(key)
      }
      throw e
    }
  }
  await kv.set(key, { ...mark, state: 'paid' } satisfies Mark, { ex: 60 * 60 * 24 * 7 })
  if (mark.kind ?? a.kind) await recordFee(kv, (mark.kind ?? a.kind) as FeeKind, mark.fee, a.attempt)
  return { chargedMicro: mark.fee }
}

/** Gives the fee back as credit after Proxim refused the payout outright, so a payout that did not happen never costs a fee. */
export async function creditFeeBack(kv: FeeFirstKv, gid: number | string, attempt: string): Promise<void> {
  const key = markKey(gid, attempt)
  const seen = await kv.get<Mark | string>(key)
  const m = typeof seen === 'string' ? (JSON.parse(seen) as Mark) : seen
  if (!m || m.state !== 'paid') return
  await kv.del(key)
  if (m.fee > 0) await kv.incrby(creditKey(gid), m.fee)
  if (m.kind) await recordFee(kv, m.kind, -m.fee, `refund ${attempt}`)
}
