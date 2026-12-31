/**
 * api/_proxim-onramp.ts - "Add money with naira" through Proxim (reached through /api/misc?route=proxim-onramp).
 *
 *   GET  ?action=status                      is Proxim connected, limits, today's rate
 *   POST ?action=create  { address, amountNgn }   makes a one-time bank account to pay into
 *   GET  ?action=order&id=&address=          one order, re-read from Proxim while it is still open
 *
 * Proxim sends the USDC to `address` once the naira arrives. NAN never touches the funds, so this only
 * creates the order and reports its state. Order state is always read from Proxim with our own key,
 * never taken from a webhook body or from the browser. Orders live in Redis (`proxim:onramp:<id>`).
 */
import { recordFeeOnce } from './_fee-ledger.js'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getRedis } from './_redis.js'
import { ProximError, proximEnvironment, proximConfigured, proximRequest } from './_proxim.js'
import { nairaFee, nairaMarkupBps, withMarkup } from './_nan-fees.js'

const ORDER_ID = /^[A-Za-z0-9_:-]{1,128}$/
const envNum = (name: string, fallback: number) => { const n = Number(process.env[name]); return Number.isFinite(n) && n > 0 ? n : fallback }
const MIN_NGN = () => envNum('PROXIM_ONRAMP_MIN_NGN', 1000)
const MAX_NGN = () => envNum('PROXIM_ONRAMP_MAX_NGN', 500_000)
const ORDER_TTL = 60 * 60 * 24 * 30

export type OnrampPhase = 'awaiting_payment' | 'processing' | 'paid' | 'expired' | 'failed'

interface StoredOrder {
  id: string
  address: string
  amountNgn: number
  estimatedUsdc: number
  rate: number
  bankName: string
  accountNumber: string
  accountName: string
  expiresAt: string
  phase: OnrampPhase
  amountUsdc?: number
  /** The status word Proxim last gave for this order, shown as it came so a stuck order can be told apart from a missing payment. */
  partnerStatus?: string
  /** The name on the bank account the naira must come from. Proxim's one-time transfer is for the account holder's own account only (`requiredSenderName`, `thirdPartyAllowed: false`). */
  requiredSenderName?: string
  /** Proxim's own words about this order when it failed or was refused, shortened. */
  partnerReason?: string
  createdAt: number
  updatedAt: number
}

/** Maps whatever status word Proxim uses onto the few states the screen shows. `processing` is the naira having arrived while the USDC is still on its way. */
export function phaseOf(status: unknown): OnrampPhase {
  const s = String(status ?? '').toLowerCase()
  // "unpaid", "partially_paid" and "incomplete" contain a paid word but mean the money has not fully arrived.
  if (/un[_ -]?paid|not[_ -]?(paid|complete)|in[_ -]?complete|partial/.test(s)) return 'awaiting_payment'
  if (/complete|success|paid|credited|settled|fulfil/.test(s)) return 'paid'
  if (/receiv|confirm|fund|process|progress|convert|sending|transit|payout/.test(s) && !/await|waiting|pending_pay/.test(s)) return 'processing'
  if (/expire|cancel/.test(s)) return 'expired'
  if (/fail|reject|declin|error/.test(s)) return 'failed'
  return 'awaiting_payment'
}

const fail = (res: VercelResponse, status: number, code: string, error: string, extra: Record<string, unknown> = {}) =>
  res.status(status).json({ success: false, code, error, ...extra })

/** Fixed-window counter. Returns false once `max` is exceeded. Allows everything when Redis is down. */
async function allow(bucket: string, max: number, seconds: number): Promise<boolean> {
  // Without storage the limits cannot be counted. Live money never runs without them.
  const kv = getRedis(); if (!kv) return proximEnvironment() !== 'live'
  const k = `proxim:onramp:rl:${bucket}`
  const n = await kv.incr(k)
  if (n === 1) await kv.expire(k, seconds)
  return n <= max
}

/** A short, plain piece of text from Proxim: trimmed and shortened, never anything but letters, numbers and common punctuation. */
export const cleanPartnerText = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined
  const t = v.replace(/[^\p{L}\p{N} .,'()\-:;/&₦$%]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max)
  return t || undefined
}
/** What Proxim says about why an order did not go through, under whichever name it uses. */
export const readPartnerReason = (o: unknown): string | undefined => {
  if (!o || typeof o !== 'object') return undefined
  const r = o as Record<string, unknown>
  return [r.failureReason, r.failure_reason, r.statusReason, r.status_reason, r.reason, r.message].map(x => cleanPartnerText(x, 160)).find(Boolean)
}

const publicOrder = (o: StoredOrder, checkFailed = false) => ({
  id: o.id, phase: o.phase, amountNgn: o.amountNgn, estimatedUsdc: o.estimatedUsdc, amountUsdc: o.amountUsdc, rate: o.rate,
  bankName: o.bankName, accountNumber: o.accountNumber, accountName: o.accountName, expiresAt: o.expiresAt, createdAt: o.createdAt,
  ...(o.partnerStatus ? { partnerStatus: o.partnerStatus } : {}), ...(checkFailed ? { checkFailed: true } : {}),
  ...(o.requiredSenderName ? { requiredSenderName: o.requiredSenderName } : {}), ...(o.partnerReason ? { partnerReason: o.partnerReason } : {}),
})

async function loadOrder(id: string): Promise<StoredOrder | null> {
  const kv = getRedis(); if (!kv) return null
  const raw = await kv.get<StoredOrder | string>(`proxim:onramp:${id}`).catch(() => null)
  if (!raw) return null
  let o: StoredOrder & { sandbox?: boolean }
  if (typeof raw === 'string') { try { o = JSON.parse(raw) as StoredOrder } catch { return null } } else o = raw
  // Orders kept from the old test key are not shown to anyone.
  return o.sandbox === true ? null : o
}

/** Asks Proxim where an open order stands (with our own key) and saves the answer. Throws when Proxim cannot be reached. */
/** For the admin Fees tab: Nαn's markup on a naira deposit, counted when the deposit is paid and once per order (an estimate: Proxim settles it). */
async function countDepositFee(o: StoredOrder, at?: number): Promise<boolean> {
  const kv = getRedis()
  const ngn = nairaFee(o.amountNgn)
  if (!kv || proximEnvironment() === 'test' || !(ngn > 0) || !(o.amountNgn > 0) || !(o.estimatedUsdc > 0)) return false
  // A deposit counted before deposits had their own line was counted under the naira line; it is not counted again.
  if (Number(await Promise.resolve().then(() => kv.sismember('nan:feeled:seen', `naira_markup:${o.id}`)).catch(() => 0)) === 1) return false
  return recordFeeOnce(kv as unknown as Parameters<typeof recordFeeOnce>[0], 'naira_deposit', o.id, Math.round((ngn / o.amountNgn) * o.estimatedUsdc * 1e6), ngn, at)
}

/** Counts the naira deposits still kept that were paid before the fee tally existed. Safe to run again. */
export async function backfillDepositFees(): Promise<{ counted: number; seen: number }> {
  const kv = getRedis(); if (!kv) return { counted: 0, seen: 0 }
  let counted = 0, seen = 0
  for (const k of ((await kv.keys('proxim:onramp:*').catch(() => [])) ?? []) as string[]) {
    const o = await loadOrder(k.slice('proxim:onramp:'.length)); if (!o || o.phase !== 'paid') continue
    seen++
    if (await countDepositFee(o, o.updatedAt || o.createdAt)) counted++
  }
  return { counted, seen }
}

async function refreshOnramp(o: StoredOrder): Promise<StoredOrder> {
  const kv = getRedis()
  const r = await proximRequest<{ expired?: boolean; requiredSenderName?: unknown; order?: { status?: string; amountUsdc?: number; requiredSenderName?: unknown } }>(`/onramp/status/${encodeURIComponent(o.id)}`)
  const phase = phaseOf(r.data.order?.status)
  // Done for good when Proxim says `expired: true` (an order still waiting for the naira), or when our own clock says its window has passed. Both stop all polling.
  const expired = (r.data.expired === true && phase === 'awaiting_payment') || (!!o.expiresAt && Date.parse(o.expiresAt) < Date.now() && phase === 'awaiting_payment')
  const word = typeof r.data.order?.status === 'string' ? r.data.order.status.slice(0, 40) : o.partnerStatus
  const sender = cleanPartnerText(r.data.order?.requiredSenderName ?? r.data.requiredSenderName, 60)?.toUpperCase() ?? o.requiredSenderName
  const reason = phase === 'failed' || phase === 'expired' ? readPartnerReason(r.data.order) ?? readPartnerReason(r.data) ?? o.partnerReason : o.partnerReason
  const next: StoredOrder = { ...o, phase: expired ? 'expired' : phase, amountUsdc: Number(r.data.order?.amountUsdc) || o.amountUsdc, partnerStatus: word, ...(sender ? { requiredSenderName: sender } : {}), ...(reason ? { partnerReason: reason } : {}), updatedAt: Date.now() }
  if (kv && (next.phase !== o.phase || next.amountUsdc !== o.amountUsdc || next.partnerStatus !== o.partnerStatus || next.requiredSenderName !== o.requiredSenderName || next.partnerReason !== o.partnerReason)) await kv.set(`proxim:onramp:${o.id}`, JSON.stringify(next), { ex: ORDER_TTL })
  if (next.phase === 'paid') await countDepositFee(next)
  return next
}

/** A webhook named this id: if it is one of our open on-ramp orders, re-read it from Proxim now instead of waiting for a screen to ask. */
export async function reconcileOnramp(id: string): Promise<boolean> {
  if (!ORDER_ID.test(id)) return false
  const o = await loadOrder(id)
  if (!o || (o.phase !== 'awaiting_payment' && o.phase !== 'processing')) return false
  try { await refreshOnramp(o); return true } catch { return false }
}

type OnrampFail = { ok: false; status: number; code: string; error: string }

/** A Proxim failure turned into a calm message for the person (the same rules as the screens above use). */
function onrampFail(e: unknown): OnrampFail {
  const err = e instanceof ProximError ? e : new ProximError(500, 'internal_error', 'Unexpected error.')
  if (err.status === 429) return { ok: false, status: 429, code: err.code, error: 'The payment partner is busy. Please try again in a moment.' }
  if (err.status === 401 || err.status === 403) { console.warn(`[proxim-onramp] ${err.status} ${err.code}: ${err.message}`); return { ok: false, status: 503, code: err.code, error: 'Naira bank transfer is temporarily unavailable. Please try again later.' } }
  if (err.status === 0) return { ok: false, status: 504, code: err.code, error: 'The payment partner took too long to answer. Please try again.' }
  const clientSide = err.status >= 400 && err.status < 500
  return { ok: false, status: clientSide ? err.status : 502, code: err.code, error: clientSide ? err.message : 'The payment partner had a problem. Please try again.' }
}

/**
 * A one-time naira bank transfer for a person with a NAN account. With `recipientAddress` (their own wallet on Arc) Proxim sends the USDC straight
 * to that wallet once the naira arrives, so nothing is held at Proxim. `address` is the key their orders are listed under.
 */
export async function createAccountOnramp(a: { address: string; userId: number | string; amountNgn: number; recipientAddress?: string }): Promise<{ ok: true; order: ReturnType<typeof publicOrder> } | OnrampFail> {
  const kv = getRedis()
  if (!kv) return { ok: false, status: 503, code: 'storage_not_configured', error: 'Naira bank transfer is temporarily unavailable. Please try again later.' }
  const amountNgn = Math.round(Number(a.amountNgn))
  if (!Number.isFinite(amountNgn) || amountNgn < MIN_NGN()) return { ok: false, status: 400, code: 'amount_too_small', error: `The smallest amount is ₦${MIN_NGN().toLocaleString('en')}.` }
  if (amountNgn > MAX_NGN()) return { ok: false, status: 400, code: 'amount_too_large', error: `The largest amount for one transfer is ₦${MAX_NGN().toLocaleString('en')}.` }
  if (!(await allow(`acct:${String(a.userId)}`, 10, 3600))) return { ok: false, status: 429, code: 'rate_limited', error: 'Too many requests. Please try again later.' }
  try {
    // NAN's fee (0.6% of the naira, at most N1,000) rides on the order as Proxim's markup.
    const r = await withMarkup(nairaMarkupBps(amountNgn), (markupBps) => proximRequest<{
      orderId?: string; status?: string; estimatedUsdc?: number; rate?: number; requiredSenderName?: unknown
      virtualAccount?: { bankName?: string; accountNumber?: string; accountName?: string; amountNgn?: number; expiresAt?: string }
    }>('/onramp/bank-transfer', { method: 'POST', body: { userId: a.userId, amountNgn, ...(a.recipientAddress ? { recipientAddress: a.recipientAddress } : {}), ...(markupBps ? { markupBps } : {}) } }))
    const d = r.data, va = d.virtualAccount
    if (!d.orderId || !ORDER_ID.test(d.orderId) || !va?.accountNumber) return { ok: false, status: 502, code: 'bad_partner_reply', error: 'The payment partner sent an unexpected answer. Please try again.' }
    const now = Date.now()
    const order: StoredOrder = {
      id: d.orderId, address: a.address, amountNgn: Number(va.amountNgn) || amountNgn, estimatedUsdc: Number(d.estimatedUsdc) || 0, rate: Number(d.rate) || 0,
      bankName: va.bankName ?? '', accountNumber: va.accountNumber, accountName: va.accountName ?? '', expiresAt: va.expiresAt ?? '',
      phase: phaseOf(d.status), createdAt: now, updatedAt: now,
      ...(cleanPartnerText(d.requiredSenderName, 60) ? { requiredSenderName: cleanPartnerText(d.requiredSenderName, 60)!.toUpperCase() } : {}),
    }
    await kv.set(`proxim:onramp:${order.id}`, JSON.stringify(order), { ex: ORDER_TTL })
    return { ok: true, order: publicOrder(order) }
  } catch (e) { return onrampFail(e) }
}

/** One of this person's orders, re-read from Proxim while it is still open. Null when it is not theirs or does not exist. */
export async function readAccountOnramp(id: string, address: string): Promise<ReturnType<typeof publicOrder> | null> {
  if (!ORDER_ID.test(id)) return null
  const o = await loadOrder(id)
  if (!o || o.address.toLowerCase() !== address.toLowerCase()) return null
  if (o.phase !== 'awaiting_payment' && o.phase !== 'processing') return publicOrder(o)
  try { return publicOrder(await refreshOnramp(o)) } catch (e) {
    console.warn(`[proxim-onramp] status check failed for ${o.id}: ${e instanceof ProximError ? `${e.status} ${e.code}` : 'error'}`)
    return publicOrder(o, true)
  }
}

export async function handleProximOnramp(req: VercelRequest, res: VercelResponse) {
  const action = String(req.query.action ?? '')

  if (action === 'status') {
    if (!proximConfigured()) return res.status(200).json({ success: true, configured: false })
    let rate: number | null = null
    try {
      const r = await proximRequest<{ onRampRate?: number }>('/offramp/rates')
      const n = Number(r.data.onRampRate)
      if (Number.isFinite(n) && n > 0) rate = n
    } catch { /* the screen falls back to its own estimate */ }
    return res.status(200).json({ success: true, configured: true, environment: proximEnvironment(), minNgn: MIN_NGN(), maxNgn: MAX_NGN(), rate })
  }

  if (!proximConfigured()) return fail(res, 503, 'not_configured', 'Naira bank transfer is not available right now. Please try again later.')
  const kv = getRedis()
  if (!kv) return fail(res, 503, 'storage_not_configured', 'Naira bank transfer is temporarily unavailable. Please try again later.')

  // Orders are made from a signed-in NAN account (see createAccountOnramp), so the money is credited to that account's balance.
  if (action === 'create') return fail(res, 410, 'use_account', 'Add money from your Nαn account. Open Add money and choose Bank transfer.')

  // Reading an order also needs the account (see readAccountOnramp), so bank details are never handed to someone who only knows an id and an address.
  if (action === 'order') return fail(res, 410, 'use_account', 'Open Add money in your Nαn account to see this order.')

  return fail(res, 400, 'unknown_action', 'Unknown action.')
}
