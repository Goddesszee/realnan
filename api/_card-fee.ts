/**
 * api/_card-fee.ts - NAN's card fee, enforced on the server.
 *
 * The fee is 3% of every card load (creation and top-up), at least $0.10 and at most $50. The server will not call the card partner until the fee has been paid on chain:
 *   1. quote    the server says how much to pay and to which wallet (its own numbers, never the browser's)
 *   2. pay      the person sends that USDC on Arc to the fee wallet
 *   3. claim    the server reads the transaction on the chain: a USDC Transfer from the person's wallet to the fee wallet, made after the
 *               quote, for at least the quoted amount. Each transaction can be claimed once, ever. The amount paid becomes credit.
 *   4. spend    a card load takes its fee out of the credit before the partner is called. The same attempt id never takes it twice, and
 *               a load the partner refuses outright gives the credit back, so a failed load never costs a fee.
 * Credit and amounts are whole micro-USDC (1e-6) integers, so there is no rounding drift.
 */
import { recordFee } from './_fee-ledger.js'
import crypto from 'crypto'
import { NAN_FEE_WALLET, cleanAddress } from '../src/lib/nan-wallet.js'
import { verifyUsdcTransfer, type UsdcTransferVerification } from './_txverify.js'

/** The slice of Redis this needs. */
export interface FeeKv {
  get: <T = unknown>(k: string) => Promise<T | null>
  set: (k: string, v: unknown, o?: { nx?: boolean; ex?: number }) => Promise<unknown>
  del: (k: string) => Promise<unknown>
  incrby: (k: string, n: number) => Promise<number>
  decrby: (k: string, n: number) => Promise<number>
  getdel?: <T = unknown>(k: string) => Promise<T | null>
}

export const DEFAULT_CARD_FEE_BPS = 300

/** The card fee in basis points. A missing, zero or invalid setting never switches the fee off: it falls back to 3%. */
export function cardFeeBps(): number {
  const raw = Number((process.env.FEE_CARD_BPS ?? process.env.VITE_FEE_CARD_BPS ?? '').toString().trim())
  return Number.isInteger(raw) && raw > 0 && raw <= 2000 ? raw : DEFAULT_CARD_FEE_BPS
}

/** The wallet that receives the fee. Only a valid address from the server's own settings, else NAN's wallet. */
export const feeWalletAddress = (): string => cleanAddress(process.env.FEE_WALLET ?? process.env.VITE_FEE_WALLET) ?? NAN_FEE_WALLET

/** The least and most the percentage part of a card load can be: $0.10 and $50, in micro-USDC. */
export const CARD_FEE_MIN_MICRO = 100_000
export const CARD_FEE_MAX_MICRO = 50_000_000

/** The fee for loading `amountUsd`, in micro-USDC, rounded up so it is never short: the rate on the load, but never under $0.10 and never over $50. */
export function requiredMicro(amountUsd: number): number {
  const micro = Math.round(amountUsd * 1e6)
  return Math.min(CARD_FEE_MAX_MICRO, Math.max(CARD_FEE_MIN_MICRO, Math.ceil((micro * cardFeeBps()) / 10_000)))
}

/** What Nαn adds on top of the partner's own card creation cost (Proxim charges $1.25 for a reusable card, which the person pays Proxim directly), paid with the 3% when any new card is made. */
export const CARD_CREATE_MARKUP_MICRO = 250_000

/** What Nαn charges to make a single-use card, which Proxim makes for nothing: $1 instead of the $0.25. */
export const CARD_CREATE_SINGLE_USE_MICRO = 1_000_000

/** The Nαn fee for one card load. Any new card being made also pays the creation charge ($0.25 reusable, $1 single use); a top-up does not. All of it goes to the fee wallet. */
export const cardLoadFeeMicro = (amountUsd: number, creation: boolean, singleUse = false): number =>
  requiredMicro(amountUsd) + (creation ? (singleUse ? CARD_CREATE_SINGLE_USE_MICRO : CARD_CREATE_MARKUP_MICRO) : 0)

const lower = (a: string) => a.toLowerCase()
/** Fee credit and attempt marks are kept per account: a business has its own, apart from the person's (`scope` is 'business'; personal has none, so older records still work). */
const scoped = (addr: string, scope?: string) => (scope ? `${lower(addr)}:${scope}` : lower(addr))
const creditKey = (addr: string, scope?: string) => `cardfee:credit:${scoped(addr, scope)}`
const quoteKey = (id: string) => `cardfee:quote:${id}`
const hashKey = (h: string) => `cardfee:tx:${lower(h)}`
const attemptKey = (addr: string, attempt: string, scope?: string) => `cardfee:att:${scoped(addr, scope)}:${attempt}`

export async function creditMicro(kv: FeeKv, address: string, scope?: string): Promise<number> {
  return Number(await kv.get(creditKey(address, scope)) ?? 0) || 0
}

export interface FeeQuote { quoteId: string; to: string; payMicro: number; requiredMicro: number; creditMicro: number; bps: number }

/** What the person has to pay before this load: the fee, less any credit they already hold. Zero means nothing is due. */
export async function quoteFee(kv: FeeKv, address: string, amountUsd: number, attempt?: string, scope?: string, fixedMicro?: number, tag?: string): Promise<FeeQuote> {
  const need = fixedMicro && fixedMicro > 0 ? fixedMicro : requiredMicro(amountUsd)
  const have = await creditMicro(kv, address, scope)
  // A retry of a load whose fee was already taken owes nothing more, so a dropped answer never makes anyone pay twice.
  const taken = attempt ? await kv.get(attemptKey(address, attempt, scope)) : null
  const payMicro = taken ? 0 : Math.max(0, need - have)
  const quoteId = crypto.randomBytes(18).toString('base64url')
  if (payMicro > 0) await kv.set(quoteKey(quoteId), { address: lower(address), scope: scope ?? '', micro: payMicro, at: Date.now(), ...(tag ? { tag } : {}) }, { ex: 60 * 60 * 24 })
  return { quoteId, to: feeWalletAddress(), payMicro, requiredMicro: need, creditMicro: have, bps: cardFeeBps() }
}

export type ClaimResult =
  | { ok: true; creditMicro: number; addedMicro: number }
  | { ok: false; status: number; code: string; message: string }

/** Turns a payment on the chain into credit. Verified against the chain, single use, and never counted twice. */
export async function claimFee(kv: FeeKv, address: string, quoteId: string, txHash: string, verify: (hash: string, from: string, to: string) => Promise<UsdcTransferVerification> = verifyUsdcTransfer, extraPayers: string[] = [], scope?: string): Promise<ClaimResult> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(quoteId)) return { ok: false, status: 400, code: 'bad_request', message: 'That fee quote is not valid.' }
  const key = hashKey(txHash)
  // Asked twice for the same payment (a retry after a dropped answer): say what it already gave, and add nothing.
  const seen = await kv.get<{ address: string; micro: number }>(key)
  if (seen) {
    if (seen.address !== lower(address)) return { ok: false, status: 409, code: 'fee_used', message: 'That payment was already used.' }
    return { ok: true, creditMicro: await creditMicro(kv, address, scope), addedMicro: 0 }
  }
  // A payment the onramp fee (api/_onramp-fee.ts) has already used cannot also become card credit.
  if (await kv.get(`onrampfee:paid:${lower(txHash)}`)) return { ok: false, status: 409, code: 'fee_used', message: 'That payment was already used.' }
  const quote = await kv.get<{ address: string; scope?: string; micro: number; at: number; tag?: string }>(quoteKey(quoteId))
  if (!quote || quote.address !== lower(address) || (quote.scope ?? '') !== (scope ?? '')) return { ok: false, status: 404, code: 'fee_quote_expired', message: 'That fee quote has expired. Please start again.' }
  let v = await verify(txHash, address, feeWalletAddress())
  // The business wallet may pay the fee too. Its address was checked with Circle when it was registered, and the quote, amount and time checks below still apply.
  if (!v.ok && v.reason !== 'not_found' && v.reason !== 'rpc_error') {
    for (const payer of extraPayers) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(payer)) continue
      const w = await verify(txHash, payer, feeWalletAddress())
      if (w.ok) { v = w; break }
    }
  }
  if (!v.ok) {
    if (v.reason === 'not_found' || v.reason === 'rpc_error') return { ok: false, status: 409, code: 'fee_pending', message: 'The payment has not appeared on the network yet. Please wait a moment.' }
    return { ok: false, status: 402, code: 'fee_not_paid', message: 'We could not find a fee payment from your wallet in that transaction.' }
  }
  // Paid before the quote was made: it belongs to something else (an agent or an earlier load), not to this fee.
  if (v.blockTime * 1000 < quote.at - 60_000) return { ok: false, status: 402, code: 'fee_not_paid', message: 'That payment was made before this fee was requested.' }
  const paid = Number(v.micro)
  if (paid < quote.micro) return { ok: false, status: 402, code: 'fee_short', message: 'That payment is less than the fee.' }
  // Only the first claim wins. A second claim of the same transaction (even at the same moment) adds nothing.
  const won = await kv.set(key, { address: lower(address), micro: paid, at: Date.now() }, { nx: true })
  if (!won) return { ok: true, creditMicro: await creditMicro(kv, address, scope), addedMicro: 0 }
  const total = await kv.incrby(creditKey(address, scope), paid)
  // Accounts outside Africa: the quote says whether this payment was the opening fee or paid ahead for the month. Anything else here is a card fee.
  await recordFee(kv, scope && /(^|:)acct$/.test(scope) ? (quote.tag === 'monthly' ? 'acct_monthly' : 'acct_open') : 'card', paid, txHash)
  await kv.del(quoteKey(quoteId))
  return { ok: true, creditMicro: total, addedMicro: paid }
}

export type SpendResult = { ok: true; repeat: boolean } | { ok: false; requiredMicro: number; creditMicro: number }

/** Takes the fee for one card load out of the credit. The same attempt never pays twice. */
export async function spendFee(kv: FeeKv, address: string, attempt: string, amountUsd: number, scope?: string, fixedMicro?: number): Promise<SpendResult> {
  const need = fixedMicro && fixedMicro > 0 ? fixedMicro : requiredMicro(amountUsd)
  const mark = attemptKey(address, attempt, scope)
  const first = await kv.set(mark, need, { nx: true, ex: 60 * 60 * 24 * 7 })
  if (!first) return { ok: true, repeat: true }
  const left = await kv.decrby(creditKey(address, scope), need)
  if (left < 0) {
    await kv.incrby(creditKey(address, scope), need)
    await kv.del(mark)
    return { ok: false, requiredMicro: need, creditMicro: await creditMicro(kv, address, scope) }
  }
  return { ok: true, repeat: false }
}

/** Gives the fee back after the partner refused the load outright, so a load that did not happen never costs a fee. */
export async function refundFee(kv: FeeKv, address: string, attempt: string, scope?: string): Promise<void> {
  const mark = attemptKey(address, attempt, scope)
  const taken = kv.getdel ? await kv.getdel<number>(mark) : await kv.get<number>(mark)
  if (!kv.getdel) await kv.del(mark)
  const n = Number(taken)
  if (Number.isFinite(n) && n > 0) await kv.incrby(creditKey(address, scope), n)
}
