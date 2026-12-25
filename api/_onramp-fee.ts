/**
 * api/_onramp-fee.ts - NAN's 1% fee on buying USDC with a card or bank (Circle onramp), enforced by the server.
 *
 * Circle's onramp sends the purchased USDC straight to the person's wallet and offers no way for NAN to take a cut on the way,
 * and no webhook. So the fee is collected after the purchase, and a new purchase is refused until it is paid:
 *   1. record   the browser reports the deposit's transaction. The server reads it on the chain: the amount is what the chain says
 *               arrived in the person's wallet, never a number from the request. 1% of that (rounded up) becomes a fee due.
 *               Each deposit transaction counts once, ever.
 *   2. pay      the person sends that USDC on Arc to the fee wallet.
 *   3. claim    the server reads the payment on the chain (a USDC Transfer from their wallet to the fee wallet, made after the
 *               fee became due). Each payment counts once, ever, and never also counts toward the card fee.
 *   4. gate     while a fee is due, no new onramp session is minted for that person or their wallet.
 * The amounts are whole micro-USDC (1e-6) integers. The fee is tied to the signed-in account (cookie session) and to the wallet,
 * and only a wallet the signed-in account owns can be recorded or paid for, so nobody can put a fee on someone else.
 *
 * What it cannot do: a person who closes the page before the deposit is reported, or who buys into a different wallet or account,
 * is not caught. A purchase that goes straight to a merchant (an invoice) never reaches the buyer's wallet and carries no fee here.
 */
import { recordFee } from './_fee-ledger.js'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { NAN_FEE_WALLET, cleanAddress } from '../src/lib/nan-wallet.js'
import { getRedis } from './_redis.js'
import { ADDR_RE, getSession, getUser, loadCircleCreds, noStore, rateLimit, sameOrigin, uidByWallet, type Kv } from './_auth-core.js'
import { TX_HASH_RE, verifyPaymentTo, verifyUsdcTransfer, type PaymentToVerification, type UsdcTransferVerification } from './_txverify.js'

/** The slice of Redis the fee needs. */
export interface OnrampFeeKv {
  get: <T = unknown>(k: string) => Promise<T | null>
  set: (k: string, v: unknown, o?: { nx?: boolean; ex?: number }) => Promise<unknown>
  incrby: (k: string, n: number) => Promise<number>
  decrby: (k: string, n: number) => Promise<number>
}

export const DEFAULT_ONRAMP_FEE_BPS = 100
/** A fee below this is dust (one cent). It is still counted, but it does not hold up the next purchase. */
export const MIN_BLOCKING_MICRO = 10_000

/** The onramp fee in basis points. A missing, zero or invalid setting never switches the fee off: it falls back to 1%. */
export function onrampFeeBps(): number {
  const raw = Number((process.env.FEE_ONRAMP_BPS ?? process.env.VITE_FEE_ONRAMP_BPS ?? '').toString().trim())
  return Number.isInteger(raw) && raw > 0 && raw <= 2000 ? raw : DEFAULT_ONRAMP_FEE_BPS
}

/** The wallet that receives every NAN fee. Only a valid address from the server's own settings, else NAN's wallet. */
export const feeWalletAddress = (): string => cleanAddress(process.env.FEE_WALLET ?? process.env.VITE_FEE_WALLET) ?? NAN_FEE_WALLET

/** The fee on a deposit of `depositMicro`, rounded up so it is never short. */
export const feeForDeposit = (depositMicro: number): number => Math.max(1, Math.ceil((depositMicro * onrampFeeBps()) / 10_000))

const lower = (s: string) => s.toLowerCase()
const debtKey = (uid: string) => `onrampfee:debt:${uid}`
const sinceKey = (uid: string) => `onrampfee:since:${uid}`
const depKey = (h: string) => `onrampfee:dep:${lower(h)}`
const paidKey = (h: string) => `onrampfee:paid:${lower(h)}`
/** The card fee marks each payment it has used under this key (api/_card-fee.ts). */
const cardUsedKey = (h: string) => `cardfee:tx:${lower(h)}`

/** What the person owes, in micro-USDC. Negative means they have paid ahead. */
export async function dueMicro(kv: OnrampFeeKv, uid: string): Promise<number> {
  return Number(await kv.get(debtKey(uid)) ?? 0) || 0
}

export type RecordResult =
  | { ok: true; addedMicro: number; dueMicro: number }
  | { ok: false; status: number; code: string; message: string }

/** Turns a deposit on the chain into a fee due. Verified against the chain and counted once. */
export async function recordDeposit(kv: OnrampFeeKv, uid: string, address: string, txHash: string, verify: (hash: string, to: string) => Promise<PaymentToVerification> = verifyPaymentTo): Promise<RecordResult> {
  if (!TX_HASH_RE.test(txHash)) return { ok: false, status: 400, code: 'bad_request', message: 'That is not a valid transaction.' }
  const seen = await kv.get<{ uid: string }>(depKey(txHash))
  if (seen) return seen.uid === uid ? { ok: true, addedMicro: 0, dueMicro: await dueMicro(kv, uid) } : { ok: false, status: 409, code: 'deposit_used', message: 'That deposit was already counted.' }
  const v = await verify(txHash, address)
  if (!v.verified) {
    if (v.reason === 'not_found' || v.reason === 'rpc_error') return { ok: false, status: 409, code: 'deposit_pending', message: 'The deposit has not appeared on the network yet.' }
    return { ok: false, status: 402, code: 'no_deposit', message: 'We could not find a deposit to your wallet in that transaction.' }
  }
  // Money you sent to yourself is not a purchase.
  if (v.from && lower(v.from) === lower(address)) return { ok: false, status: 402, code: 'no_deposit', message: 'That transaction is not a purchase into your wallet.' }
  const micro = Math.round(v.amount * 1e6)
  if (!(micro > 0)) return { ok: false, status: 402, code: 'no_deposit', message: 'We could not find a deposit to your wallet in that transaction.' }
  const fee = feeForDeposit(micro)
  const won = await kv.set(depKey(txHash), { uid, address: lower(address), micro, fee, at: Date.now() }, { nx: true })
  if (!won) return { ok: true, addedMicro: 0, dueMicro: await dueMicro(kv, uid) }
  // The fee is due from now on: a payment made before this moment belongs to something else.
  await kv.set(sinceKey(uid), Date.now())
  const total = await kv.incrby(debtKey(uid), fee)
  return { ok: true, addedMicro: fee, dueMicro: total }
}

export type ClaimResult =
  | { ok: true; paidMicro: number; dueMicro: number }
  | { ok: false; status: number; code: string; message: string }

/** Turns a payment to the fee wallet into a lower fee due. Verified against the chain, single use. */
export async function claimPayment(kv: OnrampFeeKv, uid: string, address: string, txHash: string, verify: (hash: string, from: string, to: string) => Promise<UsdcTransferVerification> = verifyUsdcTransfer): Promise<ClaimResult> {
  if (!TX_HASH_RE.test(txHash)) return { ok: false, status: 400, code: 'bad_request', message: 'That is not a valid transaction.' }
  const seen = await kv.get<{ uid: string }>(paidKey(txHash))
  if (seen) return seen.uid === uid ? { ok: true, paidMicro: 0, dueMicro: await dueMicro(kv, uid) } : { ok: false, status: 409, code: 'fee_used', message: 'That payment was already used.' }
  // A payment the card fee has already used cannot pay this fee too.
  if (await kv.get(cardUsedKey(txHash))) return { ok: false, status: 409, code: 'fee_used', message: 'That payment was already used.' }
  const v = await verify(txHash, address, feeWalletAddress())
  if (!v.ok) {
    if (v.reason === 'not_found' || v.reason === 'rpc_error') return { ok: false, status: 409, code: 'fee_pending', message: 'The payment has not appeared on the network yet. Please wait a moment.' }
    return { ok: false, status: 402, code: 'fee_not_paid', message: 'We could not find a fee payment from your wallet in that transaction.' }
  }
  const since = Number(await kv.get(sinceKey(uid)) ?? 0) || 0
  if (v.blockTime * 1000 < since - 60_000) return { ok: false, status: 402, code: 'fee_not_paid', message: 'That payment was made before this fee was due.' }
  const paid = Number(v.micro)
  const won = await kv.set(paidKey(txHash), { uid, address: lower(address), micro: paid, at: Date.now() }, { nx: true })
  if (!won) return { ok: true, paidMicro: 0, dueMicro: await dueMicro(kv, uid) }
  const left = await kv.decrby(debtKey(uid), paid)
  await recordFee(kv, 'buy', paid, txHash)
  return { ok: true, paidMicro: paid, dueMicro: left }
}

/** Does this signed-in account own this wallet? Its own sign-in wallets or its Circle wallet. */
async function owns(kv: Kv, uid: string, address: string): Promise<boolean> {
  const a = lower(address)
  const user = await getUser(kv, uid)
  if (user?.wallets?.some(w => lower(w) === a)) return true
  const circle = await loadCircleCreds(kv, uid).catch(() => null)
  return !!circle?.address && lower(circle.address) === a
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const fail = (res: VercelResponse, status: number, code: string, error: string) => res.status(status).json({ success: false, code, error })

/** POST /api/onramp-fee  { action: 'status' | 'record' | 'claim', address, txHash? } with the sign-in cookie. */
export async function handleOnrampFee(req: VercelRequest, res: VercelResponse) {
  noStore(res)
  if (req.method !== 'POST') return fail(res, 405, 'method_not_allowed', 'POST only')
  if (!sameOrigin(req)) return fail(res, 403, 'forbidden', 'Not allowed.')
  const kv = getRedis()
  if (!kv) return fail(res, 503, 'storage_not_configured', 'This feature is temporarily unavailable. Please try again later.')
  const s = await getSession(kv, req)
  if (!s) return fail(res, 401, 'signed_out', 'Please sign in again.')
  const b = (req.body ?? {}) as Record<string, unknown>
  const action = str(b.action, 16), address = str(b.address, 42), txHash = str(b.txHash, 80)
  if (!ADDR_RE.test(address)) return fail(res, 400, 'bad_address', 'We could not find your wallet address. Please sign in again.')
  if (!(await rateLimit(kv, 'onrampfee', s.uid, 60, 600))) return fail(res, 429, 'rate_limited', 'Too many requests. Please slow down.')
  if (!(await owns(kv, s.uid, address))) return fail(res, 403, 'not_your_wallet', 'That wallet is not on your account.')
  const fkv = kv as unknown as OnrampFeeKv

  if (action === 'status') {
    const due = await dueMicro(fkv, s.uid)
    return res.status(200).json({ success: true, dueMicro: Math.max(0, due), dueUsd: Math.max(0, due) / 1e6, blocking: due >= MIN_BLOCKING_MICRO, to: feeWalletAddress(), bps: onrampFeeBps() })
  }
  if (action === 'record') {
    const r = await recordDeposit(fkv, s.uid, address, txHash)
    if (!r.ok) return fail(res, r.status, r.code, r.message)
    return res.status(200).json({ success: true, addedUsd: r.addedMicro / 1e6, dueMicro: Math.max(0, r.dueMicro), dueUsd: Math.max(0, r.dueMicro) / 1e6, blocking: r.dueMicro >= MIN_BLOCKING_MICRO, to: feeWalletAddress(), bps: onrampFeeBps() })
  }
  if (action === 'claim') {
    const r = await claimPayment(fkv, s.uid, address, txHash)
    if (!r.ok) return fail(res, r.status, r.code, r.message)
    return res.status(200).json({ success: true, paidUsd: r.paidMicro / 1e6, dueMicro: Math.max(0, r.dueMicro), dueUsd: Math.max(0, r.dueMicro) / 1e6, blocking: r.dueMicro >= MIN_BLOCKING_MICRO })
  }
  return fail(res, 400, 'bad_request', 'Unknown request.')
}

/**
 * Called before a new onramp session is minted. Returns what is due for the signed-in account, or for the account that owns the
 * destination wallet. If the fee cannot be looked up (storage down or an error), the purchase is held back too (`dueUsd` 0): a fee that
 * cannot be checked is never waived, so nobody gets past it while the check is broken.
 */
export async function onrampFeeBlock(req: VercelRequest, destinationAddress: string | undefined): Promise<{ blocked: false } | { blocked: true; dueUsd: number }> {
  try {
    const kv = getRedis()
    if (!kv) { console.error('[onramp-fee] storage is not configured: purchase held back'); return { blocked: true, dueUsd: 0 } }
    const uids = new Set<string>()
    const s = await getSession(kv, req)
    if (s) uids.add(s.uid)
    if (destinationAddress && ADDR_RE.test(destinationAddress)) { const w = await uidByWallet(kv, destinationAddress); if (w) uids.add(w) }
    let worst = 0
    for (const uid of uids) worst = Math.max(worst, await dueMicro(kv as unknown as OnrampFeeKv, uid))
    return worst >= MIN_BLOCKING_MICRO ? { blocked: true, dueUsd: worst / 1e6 } : { blocked: false }
  } catch (e) {
    console.error('[onramp-fee] could not check the fee due, purchase held back:', e instanceof Error ? e.message : e)
    return { blocked: true, dueUsd: 0 }
  }
}

/** The answer sent when a purchase is held back because a fee is due. */
export const feeDueBody = (dueUsd: number) => {
  if (!(dueUsd > 0)) {
    const m = 'We could not check your Nαn fee just now, so adding money is paused. Please try again in a moment.'
    return { code: 'onramp_fee_unchecked', dueUsd: 0, error: m, message: m }
  }
  const m = `Please pay the Nαn fee of $${dueUsd.toFixed(2)} from your last purchase before buying more.`
  return { code: 'onramp_fee_due', dueUsd, error: m, message: m }
}
