/**
 * api/_proxim-webhook.ts - Proxim webhook receiver for Vercel (reached through /api/misc?route=proxim-webhook).
 *
 * Verifies X-Proxim-Signature (HMAC-SHA256 over the raw body, keyed by SHA-256(PROXIM_API_KEY.trim()),
 * constant-time) before anything is stored. Verified events are kept in Redis (`proxim:events`, newest first,
 * last 100) and repeat deliveries of the same X-Proxim-Delivery id are acknowledged once.
 * Without Redis the event is still verified and acknowledged, just not kept.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getRedis } from './_redis.js'
import { alertProximEvent } from './_nan-bot.js'
import { proximConfigured, verifyProximWebhook, verifyProximWebhookV2 } from './_proxim.js'
import { reconcileOnramp } from './_proxim-onramp.js'
import { applyHeldPayoutEvent, reconcilePayout } from './_proxim-offramp.js'
import { autoSweepForEvent, issueNairaAccountFor, openAfricanAccountsFor, SWEEP_EVENTS, takeReceiveFee, walletOfProximUser } from './_proxim-customer.js'
import { pushToWallet } from './_pushscan.js'
import { handleRefundEvent } from './_proxim-refunds.js'
import { handleCardEvent } from './_proxim-card-events.js'
import { INBOUND_FEES, inboundFeeOf, isFeeAbsorbed } from '../src/lib/inbound-fees.js'

/** Reads the unparsed request stream, or returns null when the platform already consumed it. */
async function readStream(req: VercelRequest): Promise<Buffer | null> {
  if (req.readableEnded || req.destroyed) return null
  const read = (async () => {
    const chunks: Buffer[] = []
    for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c as Buffer)
    return Buffer.concat(chunks)
  })()
  const timeout = new Promise<null>(r => setTimeout(() => r(null), 3000))
  const buf = await Promise.race([read, timeout])
  return buf && buf.length ? buf : null
}

/**
 * Every plausible byte form of the body. The raw stream is tried first; if the platform parsed it already,
 * the compact re-serialisation Proxim itself produces is tried. A match on any form still needs the HMAC key.
 */
async function bodyCandidates(req: VercelRequest): Promise<Buffer[]> {
  const out: Buffer[] = []
  const streamed = await readStream(req)
  if (streamed) out.push(streamed)
  const b: unknown = req.body
  if (Buffer.isBuffer(b)) out.push(b)
  else if (typeof b === 'string') out.push(Buffer.from(b))
  else if (b && typeof b === 'object') out.push(Buffer.from(JSON.stringify(b)))
  return out
}

/** Every short id-like text in a payload (order ids, references), up to a small limit. The body is only used to find which of OUR orders to re-read. */
export function candidateIds(payload: unknown, limit = 12): string[] {
  const out = new Set<string>()
  const walk = (v: unknown, depth: number) => {
    if (out.size >= limit || depth > 4) return
    if (typeof v === 'string') { if (/^[A-Za-z0-9_:-]{6,128}$/.test(v)) out.add(v) } else if (Array.isArray(v)) v.slice(0, 20).forEach(x => walk(x, depth + 1))
    else if (v && typeof v === 'object') Object.values(v as Record<string, unknown>).slice(0, 40).forEach(x => walk(x, depth + 1))
  }
  walk(payload, 0)
  return [...out]
}

/** Events that can change what an account holds or what a screen shows. Each one marks the person's account as changed so their screens refresh. */
const TOUCHING = /^(deposit|withdrawal|payout|offramp|kyc|kyb|rfi|account|card|checkout|invoice|capital)\./

/** Every event on Proxim's webhooks page (30 Dec 2026). A name outside this list is still acknowledged and handled by its prefix; it is only logged, so a new event is noticed. */
export const PROXIM_EVENTS = [
  'deposit.completed', 'deposit.conversion_updated', 'withdrawal.updated',
  'payout.completed', 'payout.failed', 'offramp.completed', 'offramp.failed',
  'kyc.approved', 'kyc.rejected', 'kyb.approved', 'kyb.rejected', 'kyc.naira.verified', 'kyc.naira.declined', 'kyc.naira.liveness_updated',
  'rfi.created', 'rfi.updated', 'rfi.completed', 'rfi.rejected', 'rfi.cancelled', 'rfi.expired',
  'account.ready', 'card.issued', 'card.topup.completed', 'card.transaction', 'card.frozen', 'card.unfrozen', 'card.deleted',
  'checkout.session.completed', 'checkout.session.expired', 'checkout.session.cancelled', 'invoice.paid',
  'capital.order_reserved', 'capital.order_confirmed', 'capital.order_updated', 'capital.order_failed', 'capital.account_active', 'capital.account_updated', 'capital.payout_completed',
  'developer.ping',
] as const
export const isKnownEvent = (event: string) => (PROXIM_EVENTS as readonly string[]).includes(event)
/** True when the event can change what an account shows (it marks the account as changed). */
export const touchesAccount = (event: string) => TOUCHING.test(event)

/**
 * Money events re-read the matching open order from Proxim with our own key, and a payout from held naira is updated from the event itself.
 * The webhook body never sets a deposit or an order's state by its own say-so; for the held-naira payouts it only moves an order we made
 * (matched by the reference we stored) to the state Proxim signed.
 */
export async function reconcile(event: string, payload: unknown) {
  const data = payload && typeof payload === 'object' && 'data' in payload ? (payload as { data?: unknown }).data : undefined
  alertProximEvent(event, data, payload && typeof payload === 'object' && typeof (payload as { id?: unknown }).id === 'string' ? (payload as { id: string }).id : '')
  if (/^(payout|withdrawal|offramp)\./.test(event)) await applyHeldPayoutEvent(event, data).catch(() => false)
  if (!/^(deposit|payout|checkout|offramp|withdrawal|invoice)\./.test(event)) return
  for (const id of candidateIds(payload)) {
    await reconcileOnramp(id).catch(() => false)
    await reconcilePayout(id).catch(() => false)
  }
}

/** Marks an account as changed (the screens poll one cheap value instead of Proxim). `data.userId` is on every user event. */
export async function touchUser(event: string, payload: unknown): Promise<void> {
  const kv = getRedis(); if (!kv || !TOUCHING.test(event)) return
  const data = payload && typeof payload === 'object' ? (payload as { data?: { userId?: unknown } }).data : undefined
  const id = data?.userId
  if ((typeof id === 'number' || typeof id === 'string') && /^-?\d{1,20}$/.test(String(id))) await kv.set(`proxim:changed:${id}`, String(Date.now()), { ex: 60 * 60 * 24 * 7 })
}

/** The text of a deposit alert: the amount in its own currency, who sent it, and which account it reached. */
export function depositAlert(data: Record<string, unknown>, kind: 'personal' | 'business'): { title: string; body: string; amount: number } | null {
  const absorbed = isFeeAbsorbed(data)
  const amount = absorbed ? Number(data.grossAmount) : Number(data.amount ?? data.grossAmount), code = String(data.currency ?? '').toUpperCase()
  if (!(amount > 0) || !/^[A-Z]{3}$/.test(code)) return null
  let shown: string
  try { shown = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).format(amount) } catch { shown = `${amount.toFixed(2)} ${code}` }
  if (absorbed) {
    const fee = Number(data.partnerFee) > 0 ? Number(data.partnerFee) : inboundFeeOf(INBOUND_FEES, code, amount)
    let feeShown: string
    try { feeShown = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).format(fee) } catch { feeShown = `${fee.toFixed(2)} ${code}` }
    return { title: `${shown} was not credited`, body: `The bank's receiving fee (${feeShown}) is more than this transfer, so it took all of it. Send more than ${feeShown} next time.`, amount }
  }
  const from = [data.senderName, data.senderBank].filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map(x => x.trim().slice(0, 60))
  return { title: `${kind === 'business' ? 'Business: ' : ''}You received ${shown}`, body: `Deposit into your ${code === 'NGN' ? 'naira' : code} account${from.length ? `\nFrom ${from.join(', ')}` : ''}`, amount }
}

/** Deposits the bank's receiving fee swallowed, kept per account so the app can say why nothing was credited. */
export const ABSORBED_KEY = (userId: unknown) => `proxim:nocredit:${String(userId)}`
export interface AbsorbedDeposit { code: string; gross: number; fee: number; at: string; ref: string; sender?: string }
export async function recordAbsorbed(data: Record<string, unknown>): Promise<void> {
  const kv = getRedis(); if (!kv) return
  const code = String(data.currency ?? '').toUpperCase(), gross = Number(data.grossAmount)
  if (!/^[A-Z]{3}$/.test(code) || !(gross > 0) || !/^-?\d{1,20}$/.test(String(data.userId))) return
  const fee = Number(data.partnerFee) > 0 ? Number(data.partnerFee) : inboundFeeOf(INBOUND_FEES, code, gross)
  const ref = String(data.reference ?? data.id ?? `${Date.now()}`).replace(/[^A-Za-z0-9_.:-]/g, '_').slice(0, 80)
  const cur = (await kv.get<AbsorbedDeposit[]>(ABSORBED_KEY(data.userId)).catch(() => null)) ?? []
  if (!Array.isArray(cur) || cur.some(x => x.ref === ref)) return
  const sender = typeof data.senderName === 'string' && data.senderName.trim() ? data.senderName.trim().slice(0, 60) : undefined
  await kv.set(ABSORBED_KEY(data.userId), [{ code, gross, fee, at: new Date().toISOString(), ref, ...(sender ? { sender } : {}) }, ...cur].slice(0, 10), { ex: 60 * 60 * 24 * 90 })
}

/** A bank deposit reaches the person's phone even when the app is closed (the app shows it in Notifications and History when it opens). Never throws. */
export async function pushDeposit(event: string, payload: unknown, deliveryId: string): Promise<void> {
  if (event !== 'deposit.completed') return
  const data = payload && typeof payload === 'object' ? (payload as { data?: Record<string, unknown> }).data : undefined
  if (!data) return
  const who = await walletOfProximUser(data.userId).catch(() => null)
  if (!who) return
  if (isFeeAbsorbed(data)) await recordAbsorbed(data).catch(() => undefined)
  const msg = depositAlert(data, who.kind)
  if (!msg) return
  await pushToWallet(who.address, { ...msg, workspace: who.kind }, `dep:${String(data.reference ?? deliveryId ?? Date.now())}`)
}

/** A compliance request from Proxim (RFI) reaches the person's phone, so it is answered before its deadline. Never throws. */
export async function pushRfi(event: string, payload: unknown, deliveryId: string): Promise<void> {
  if (event !== 'rfi.created') return
  const data = payload && typeof payload === 'object' ? (payload as { data?: Record<string, unknown> }).data : undefined
  if (!data) return
  const who = await walletOfProximUser(data.userId).catch(() => null)
  if (!who) return
  const due = typeof data.dueAt === 'string' && Number.isFinite(Date.parse(data.dueAt)) ? ` Answer by ${new Date(data.dueAt).toISOString().slice(0, 10)}.` : ''
  await pushToWallet(who.address, { title: 'Action needed on your account', body: `The bank asked for more information about your account.${due} Open Accounts to answer.`, workspace: who.kind }, `rfi:${String(data.rfiId ?? deliveryId ?? Date.now())}`)
}

/**
 * Compliance and account events reach the person's phone even when the app is closed: a bank account becoming ready (`account.ready`, with its currency) and the result
 * of an identity check (`kyc.approved|rejected`, `kyb.approved|rejected`, `kyc.naira.verified|declined`). Never throws.
 */
export async function pushAccountEvent(event: string, payload: unknown, deliveryId: string): Promise<void> {
  const text = ((): { title: string; body: string } | null => {
    const data = payload && typeof payload === 'object' ? (payload as { data?: Record<string, unknown> }).data : undefined
    const cur = typeof data?.currency === 'string' && /^[A-Za-z]{3}$/.test(data.currency) ? data.currency.toUpperCase() : ''
    if (event === 'account.ready') return { title: `${cur ? `${cur} account` : 'Account'} ready`, body: 'Your bank account details are ready. Open Accounts to see them.' }
    if (/^(kyc|kyb)\.(approved|naira\.verified)$/.test(event) || event === 'kyc.naira.verified') return { title: 'Identity check approved', body: 'You can now open your bank accounts.' }
    if (/^(kyc|kyb)\.(rejected|naira\.declined)$/.test(event) || event === 'kyc.naira.declined') return { title: 'Identity check needs attention', body: 'The check could not be approved. Open Accounts to see what is needed.' }
    return null
  })()
  if (!text) return
  const data = payload && typeof payload === 'object' ? (payload as { data?: Record<string, unknown> }).data : undefined
  if (!data) return
  const who = await walletOfProximUser(data.userId).catch(() => null)
  if (!who) return
  await pushToWallet(who.address, { ...text, workspace: who.kind }, `acctev:${event}:${String(data.detailId ?? data.entityId ?? data.userId)}:${String(deliveryId || Date.now())}`).catch(() => undefined)
}

/** A first delivery older than this is not a live event. Retries (attempts 2 to 6, up to ~13 minutes later) and manual replays keep their original time, so they are exempt. */
export const MAX_AGE_MS = 5 * 60_000

export async function handleProximWebhook(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, code: 'method_not_allowed', error: 'POST only' })
  if (!proximConfigured()) return res.status(503).json({ success: false, code: 'proxim_not_configured', error: 'PROXIM_API_KEY is not set.' })

  const header = (n: string) => { const v = req.headers[n]; return Array.isArray(v) ? v[0] : v }
  const candidates = await bodyCandidates(req)
  // Proxim signs every delivery with X-Proxim-Signature-V2 (timestamp + body). It is the check that stops a captured delivery being sent again, so it wins
  // whenever the header is there. The legacy header signs the body only: it is accepted only when V2 is absent and PROXIM_WEBHOOK_REQUIRE_V2 is not set.
  const v2 = header('x-proxim-signature-v2')
  let raw: Buffer | undefined
  let v2Checked = false
  if (v2) {
    v2Checked = true
    let stale = false
    for (const c of candidates) {
      const r = verifyProximWebhookV2(c, v2)
      if (r === 'ok') { raw = c; break }
      if (r === 'stale') stale = true
    }
    if (!raw && stale) return res.status(400).json({ success: false, code: 'stale_timestamp', error: 'Webhook is older than 5 minutes.' })
  } else if (process.env.PROXIM_WEBHOOK_REQUIRE_V2 !== '1' && process.env.PROXIM_WEBHOOK_REQUIRE_V2 !== 'on') {
    raw = candidates.find(c => verifyProximWebhook(c, header('x-proxim-signature')))
  }
  if (!raw) return res.status(401).json({ success: false, code: 'invalid_signature', error: 'Webhook signature did not match.' })

  let payload: unknown
  try { payload = JSON.parse(raw.toString('utf8')) } catch {
    return res.status(400).json({ success: false, code: 'invalid_json', error: 'Webhook body is not valid JSON.' })
  }

  const env = payload && typeof payload === 'object' ? (payload as { id?: unknown; event?: unknown; timestamp?: unknown }) : {}
  // The delivery id is how repeats are told apart: the header, or the envelope's own id.
  const deliveryId = header('x-proxim-delivery') ?? (typeof env.id === 'string' ? env.id : '')
  const event = header('x-proxim-event') ?? (typeof env.event === 'string' ? env.event : 'unknown')
  if (!isKnownEvent(event)) console.warn('[proxim-webhook] event not in the catalog:', event.slice(0, 80))
  const attempt = Number(header('x-proxim-attempt')) || 1
  const replay = header('x-proxim-replay') === 'true'
  const when = typeof env.timestamp === 'string' ? Date.parse(env.timestamp) : NaN
  // The envelope's timestamp is inside the signed body, so a stale first delivery is a captured one being sent again.
  if (!v2Checked && attempt === 1 && !replay && Number.isFinite(when) && Math.abs(Date.now() - when) > MAX_AGE_MS) {
    return res.status(400).json({ success: false, code: 'stale_timestamp', error: 'Webhook is older than 5 minutes.' })
  }

  const kv = getRedis()
  if (kv && deliveryId && await kv.get(`proxim:seen:${deliveryId}`).catch(() => null)) return res.status(200).json({ success: true, received: true, duplicate: true })
  if (kv) {
    try {
      await kv.lpush('proxim:events', JSON.stringify({ deliveryId, event, attempt, receivedAt: Date.now(), payload }))
      await kv.ltrim('proxim:events', 0, 99)
    } catch (e) {
      // Storage trouble must not make Proxim retry a delivery we already verified.
      console.warn('[proxim-webhook] could not store event:', e instanceof Error ? e.message : e)
    }
  }
  // Answer within Proxim's 10 seconds: a slow lookup must never make it retry a delivery we already verified.
  // A deposit is also moved on, as USDC, to the person's own wallet (even when their app is closed). That can take a few calls, so it gets a little longer;
  // anything that does not finish stays in a queue and is tried again by the scheduled run, the next deposit, or the app when it opens.
  // The follow-up of a deposit (a converted naira deposit lands as USDC about a minute later) is driven by Proxim's own retries: while the move to the wallet is
  // not finished the delivery is answered 503, and Proxim sends it again (+1.5s, +4s, +30s, +2m, +10m). The first pass's other work (alerts, fees) is marked done
  // so a retry only runs the move again. A deposit therefore reaches the wallet minutes after it arrives, not at the next daily run.
  const fxKey = deliveryId ? `proxim:fx:${deliveryId}` : ''
  const effectsDone = !!(kv && fxKey && await kv.get(fxKey).catch(() => null))
  let sweep: { done: boolean; reason: string } | null = null
  let finished = false
  await Promise.race([
    (async () => {
      if (!effectsDone) {
        await reconcile(event, payload); await touchUser(event, payload); await pushDeposit(event, payload, deliveryId); await pushRfi(event, payload, deliveryId); await pushAccountEvent(event, payload, deliveryId); await handleRefundEvent(event, payload, deliveryId); await handleCardEvent(event, payload, deliveryId); await issueNairaAccountFor(event, payload); await openAfricanAccountsFor(event, payload); await takeReceiveFee(event, payload, deliveryId)
        if (kv && fxKey) await kv.set(fxKey, '1', { ex: 60 * 60 * 24 }).catch(() => undefined)
      }
      sweep = await autoSweepForEvent(event, payload)
      finished = true
    })().catch(e => console.warn('[proxim-webhook] handling failed:', e instanceof Error ? e.message : e)),
    new Promise(r => setTimeout(r, 8500)),
  ])
  if (SWEEP_EVENTS.test(event) && attempt < 6 && !replay && (!finished || (sweep !== null && !(sweep as { done: boolean }).done))) {
    return res.status(503).json({ success: false, code: 'sweep_pending', error: 'The deposit is still being moved to the wallet. Please retry.' })
  }
  // Marked as seen only after it was handled, so a delivery that failed halfway is handled again when Proxim retries it.
  if (kv && deliveryId) await kv.set(`proxim:seen:${deliveryId}`, '1', { ex: 60 * 60 * 24 * 7 }).catch(() => undefined)
  return res.status(200).json({ success: true, received: true })
}
