/**
 * api/_proxim-refunds.ts - money Proxim gave back: a payout that failed and was refunded (`payout.failed`), a naira withdrawal that was reversed
 * (`withdrawal.updated` with status REVERSED) and a card purchase that was refunded (`card.transaction` with status refunded).
 *
 * Each one is kept per Proxim user (newest first, 90 days) so the Balance page can say "refunded" next to the account it went back to, and the
 * person gets a phone alert once. The refund itself is Proxim's: by the time the event arrives the money is already back in the balance. Nothing here
 * moves money or changes a balance. Never throws.
 */
import { getRedis } from './_redis.js'
import { pushToWallet } from './_pushscan.js'
import { walletOfProximUser } from './_proxim-customer.js'

export interface Refund {
  /** Currency the money went back in (for example NGN, USD). */
  code: string
  amount: number
  /** What was refunded, in a few plain words: a payout, a naira withdrawal, a card purchase. */
  what: 'payout' | 'withdrawal' | 'card'
  at: string
  ref: string
  /** Why it failed, when Proxim says. */
  reason?: string
  /** The shop, for a card refund. */
  merchant?: string
}

export const REFUNDS_KEY = (userId: unknown) => `proxim:refunds:${String(userId)}`
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max = 80) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
const money = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0 }
const ccy = (v: unknown) => { const c = text(v, 3).toUpperCase(); return /^[A-Z]{3}$/.test(c) ? c : '' }

/** The refund an event describes, or null when it is not one (or says no money was returned). */
export function refundFromEvent(event: string, data: unknown, now = new Date()): Refund | null {
  if (!isObj(data)) return null
  const at = now.toISOString()
  if (event === 'payout.failed') {
    // Proxim refunds a failed payout automatically; only an explicit `refunded: false` means nothing came back.
    if (data.refunded === false) return null
    const code = ccy(data.refundCurrency) || ccy(data.currency), amount = money(data.refundAmount) || money(data.amount)
    if (!code || !amount) return null
    return { code, amount, what: 'payout', at, ref: text(data.reference) || text(data.transferId) || `${event}:${at}`, ...(text(data.reason, 160) ? { reason: text(data.reason, 160) } : {}) }
  }
  if (event === 'withdrawal.updated') {
    if (!/^reversed$/i.test(text(data.status))) return null
    const amount = money(data.amountNgn)
    if (!amount) return null
    return { code: 'NGN', amount, what: 'withdrawal', at, ref: text(data.withdrawalId) || `${event}:${at}` }
  }
  if (event === 'card.transaction') {
    if (!/^refund(ed)?$/i.test(text(data.status)) && !/^refund$/i.test(text(data.transactionType))) return null
    const amount = money(data.amountUsd)
    if (!amount) return null
    return { code: 'USD', amount, what: 'card', at, ref: `card:${text(data.cardId)}:${text(data.reference) || text(data.transactionId) || at}`, ...(text(data.merchant, 60) ? { merchant: text(data.merchant, 60) } : {}) }
  }
  return null
}

/** The refunds kept for one Proxim user, newest first. */
export async function readRefunds(userId: unknown): Promise<Refund[]> {
  const kv = getRedis(); if (!kv) return []
  const cur = await kv.get<Refund[]>(REFUNDS_KEY(userId)).catch(() => null)
  return Array.isArray(cur) ? cur.filter(r => r && typeof r.ref === 'string' && Number.isFinite(Number(r.amount))).slice(0, 10) : []
}

/** Keeps the refund once (the same reference never counts twice). Returns whether it was new. */
export async function recordRefund(userId: unknown, refund: Refund): Promise<boolean> {
  const kv = getRedis(); if (!kv || !/^-?\d{1,20}$/.test(String(userId))) return false
  const cur = await readRefunds(userId)
  if (cur.some(r => r.ref === refund.ref)) return false
  await kv.set(REFUNDS_KEY(userId), [refund, ...cur].slice(0, 10), { ex: 60 * 60 * 24 * 90 }).catch(() => undefined)
  return true
}

const fmt = (code: string, n: number) => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).format(n) } catch { return `${n.toFixed(2)} ${code}` } }

/** The phone alert for a refund. */
export function refundAlert(r: Refund): { title: string; body: string } {
  const shown = fmt(r.code, r.amount), acct = r.code === 'NGN' ? 'naira' : r.code
  const what = r.what === 'card' ? `a card purchase${r.merchant ? ` at ${r.merchant}` : ''}` : r.what === 'withdrawal' ? 'a naira withdrawal that did not go through' : 'a payout that did not go through'
  return { title: `${shown} refunded`, body: `${what.charAt(0).toUpperCase()}${what.slice(1)} was returned to your ${acct} account.` }
}

/** Keeps and announces the refund an event carries. A repeat delivery does neither twice. Never throws. */
export async function handleRefundEvent(event: string, payload: unknown, deliveryId: string): Promise<void> {
  try {
    const data = isObj(payload) ? payload.data : undefined
    const refund = refundFromEvent(event, data)
    if (!refund || !isObj(data)) return
    if (!(await recordRefund(data.userId, refund))) return
    const who = await walletOfProximUser(data.userId).catch(() => null)
    if (!who) return
    const msg = refundAlert(refund)
    await pushToWallet(who.address, { ...msg, amount: refund.amount, workspace: who.kind }, `refund:${refund.ref}:${deliveryId || refund.at}`)
  } catch { /* a refund notice never fails a delivery */ }
}
