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
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getRedis } from './_redis.js'
import { ProximError, proximConfigured, proximEnvironment, proximRequest } from './_proxim.js'

const ADDR = /^0x[0-9a-fA-F]{40}$/
const ORDER_ID = /^[A-Za-z0-9_:-]{1,128}$/
const envNum = (name: string, fallback: number) => { const n = Number(process.env[name]); return Number.isFinite(n) && n > 0 ? n : fallback }
const MIN_NGN = () => envNum('PROXIM_ONRAMP_MIN_NGN', 1000)
const MAX_NGN = () => envNum('PROXIM_ONRAMP_MAX_NGN', 500_000)
const ORDER_TTL = 60 * 60 * 24 * 30

export type OnrampPhase = 'awaiting_payment' | 'paid' | 'expired' | 'failed'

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
  sandbox: boolean
  createdAt: number
  updatedAt: number
}

/** Maps whatever status word Proxim uses onto the four states the screen shows. */
export function phaseOf(status: unknown): OnrampPhase {
  const s = String(status ?? '').toLowerCase()
  // "unpaid", "partially_paid" and "incomplete" contain a paid word but mean the money has not fully arrived.
  if (/un[_ -]?paid|not[_ -]?(paid|complete)|in[_ -]?complete|partial/.test(s)) return 'awaiting_payment'
  if (/complete|success|paid|credited|settled|fulfil/.test(s)) return 'paid'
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

const publicOrder = (o: StoredOrder) => ({
  id: o.id, phase: o.phase, amountNgn: o.amountNgn, estimatedUsdc: o.estimatedUsdc, amountUsdc: o.amountUsdc, rate: o.rate,
  bankName: o.bankName, accountNumber: o.accountNumber, accountName: o.accountName, expiresAt: o.expiresAt, sandbox: o.sandbox, createdAt: o.createdAt,
})

async function loadOrder(id: string): Promise<StoredOrder | null> {
  const kv = getRedis(); if (!kv) return null
  const raw = await kv.get<StoredOrder | string>(`proxim:onramp:${id}`).catch(() => null)
  if (!raw) return null
  if (typeof raw === 'string') { try { return JSON.parse(raw) as StoredOrder } catch { return null } }
  return raw
}

/** Asks Proxim where an open order stands (with our own key) and saves the answer. Throws when Proxim cannot be reached. */
async function refreshOnramp(o: StoredOrder): Promise<StoredOrder> {
  const kv = getRedis()
  const r = await proximRequest<{ order?: { status?: string; amountUsdc?: number } }>(`/onramp/status/${encodeURIComponent(o.id)}`)
  const phase = phaseOf(r.data.order?.status)
  const expired = o.expiresAt && Date.parse(o.expiresAt) < Date.now() && phase === 'awaiting_payment'
  const next: StoredOrder = { ...o, phase: expired ? 'expired' : phase, amountUsdc: Number(r.data.order?.amountUsdc) || o.amountUsdc, updatedAt: Date.now() }
  if (kv && (next.phase !== o.phase || next.amountUsdc !== o.amountUsdc)) await kv.set(`proxim:onramp:${o.id}`, JSON.stringify(next), { ex: ORDER_TTL })
  return next
}

/** A webhook named this id: if it is one of our open on-ramp orders, re-read it from Proxim now instead of waiting for a screen to ask. */
export async function reconcileOnramp(id: string): Promise<boolean> {
  if (!ORDER_ID.test(id)) return false
  const o = await loadOrder(id)
  if (!o || o.phase !== 'awaiting_payment') return false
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
 * A one-time naira bank transfer for a person with a NAN account: Proxim credits the money to THEIR account balance (userId), so it shows up
 * with everything else they hold and needs no wallet. `address` is only the key their orders are listed under.
 */
export async function createAccountOnramp(a: { address: string; userId: number | string; amountNgn: number }): Promise<{ ok: true; order: ReturnType<typeof publicOrder> } | OnrampFail> {
  const kv = getRedis()
  if (!kv) return { ok: false, status: 503, code: 'storage_not_configured', error: 'Naira bank transfer is temporarily unavailable. Please try again later.' }
  const amountNgn = Math.round(Number(a.amountNgn))
  if (!Number.isFinite(amountNgn) || amountNgn < MIN_NGN()) return { ok: false, status: 400, code: 'amount_too_small', error: `The smallest amount is ₦${MIN_NGN().toLocaleString('en')}.` }
  if (amountNgn > MAX_NGN()) return { ok: false, status: 400, code: 'amount_too_large', error: `The largest amount for one transfer is ₦${MAX_NGN().toLocaleString('en')}.` }
  if (!(await allow(`acct:${String(a.userId)}`, 10, 3600))) return { ok: false, status: 429, code: 'rate_limited', error: 'Too many requests. Please try again later.' }
  try {
    const r = await proximRequest<{
      orderId?: string; status?: string; estimatedUsdc?: number; rate?: number; sandbox?: boolean
      virtualAccount?: { bankName?: string; accountNumber?: string; accountName?: string; amountNgn?: number; expiresAt?: string }
    }>('/onramp/bank-transfer', { method: 'POST', body: { userId: a.userId, amountNgn } })
    const d = r.data, va = d.virtualAccount
    if (!d.orderId || !ORDER_ID.test(d.orderId) || !va?.accountNumber) return { ok: false, status: 502, code: 'bad_partner_reply', error: 'The payment partner sent an unexpected answer. Please try again.' }
    const now = Date.now()
    const order: StoredOrder = {
      id: d.orderId, address: a.address, amountNgn: Number(va.amountNgn) || amountNgn, estimatedUsdc: Number(d.estimatedUsdc) || 0, rate: Number(d.rate) || 0,
      bankName: va.bankName ?? '', accountNumber: va.accountNumber, accountName: va.accountName ?? '', expiresAt: va.expiresAt ?? '',
      phase: phaseOf(d.status), sandbox: d.sandbox === true, createdAt: now, updatedAt: now,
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
  if (o.phase !== 'awaiting_payment') return publicOrder(o)
  try { return publicOrder(await refreshOnramp(o)) } catch { return publicOrder(o) }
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

  if (!proximConfigured()) return fail(res, 503, 'not_configured', 'Naira bank transfer is launching soon.')
  const kv = getRedis()
  if (!kv) return fail(res, 503, 'storage_not_configured', 'Naira bank transfer is temporarily unavailable. Please try again later.')

  // Orders are made from a signed-in NAN account (see createAccountOnramp), so the money is credited to that account's balance.
  if (action === 'create') return fail(res, 410, 'use_account', 'Add money from your NAN account. Open Add money and choose Bank transfer.')

  if (action === 'order') {
    const id = String(req.query.id ?? '')
    const address = String(req.query.address ?? '').trim()
    if (!ORDER_ID.test(id) || !ADDR.test(address)) return fail(res, 400, 'bad_request', 'Invalid order.')
    if (!(await allow(`poll:${ip}`, 240, 600))) return fail(res, 429, 'rate_limited', 'Too many requests. Please slow down.')
    const o = await loadOrder(id)
    // Same answer for "no such order" and "someone else's order" so ids cannot be probed.
    if (!o || o.address.toLowerCase() !== address.toLowerCase()) return fail(res, 404, 'not_found', 'We could not find that order.')
    if (o.phase === 'awaiting_payment') {
      try {
        return res.status(200).json({ success: true, order: publicOrder(await refreshOnramp(o)) })
      } catch (e) {
        // A hiccup while checking must not look like a failed payment: show the last known state.
        console.warn('[proxim-onramp] status check failed:', e instanceof Error ? e.message : e)
      }
    }
    return res.status(200).json({ success: true, order: publicOrder(o) })
  }

  return fail(res, 400, 'unknown_action', 'Unknown action.')
}
