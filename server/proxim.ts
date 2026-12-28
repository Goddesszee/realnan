/**
 * server/proxim.ts - Express routes for the Proxim Developer API.
 *
 *   POST /api/proxim/webhook   signed webhook receiver (public, raw body, HMAC verified)
 *   GET  /api/proxim/status    key environment + recent webhook count   (admin)
 *   GET  /api/proxim/events    recent verified webhook events          (admin)
 *   ANY  /api/proxim/<path>    allow-listed passthrough to https://proximfi.xyz/api/v1/<path>
 *
 * The API key stays on the server. Read-only bank / rate / checkout-status lookups are public
 * (and rate limited per IP); everything else, including every money-moving call, needs the admin guard.
 */
import express from 'express'
import type { Request, Response, NextFunction } from 'express'
import { MAX_AGE_MS, reconcile, touchUser } from '../api/_proxim-webhook.js'
import {
  ProximError, proximConfigured, proximEnvironment, proximRequest, verifyProximWebhook,
  IDEMPOTENCY_RE,
} from '../api/_proxim.js'

type Guard = (req: Request, res: Response, next: NextFunction) => void

// ── error replies ────────────────────────────────────────────────────────────

/**
 * Replies with { success:false, code, error } built from Proxim's own `code` / `error` fields.
 * A Proxim 401 means OUR server key (or a wallet PIN) was refused, not that the caller is logged out,
 * so it goes back as 502 with `upstreamStatus: 401`; the browser's admin session logic must not treat it as expiry.
 */
export function sendProximError(res: Response, e: unknown) {
  const err = e instanceof ProximError ? e : new ProximError(500, 'internal_error', 'Unexpected error while calling the payment service.')
  if (err.status === 429) {
    const wait = err.retryAfterSeconds ?? 1
    res.setHeader('Retry-After', String(wait))
    res.status(429).json({ success: false, code: err.code, error: err.message, retryAfterSeconds: wait })
    return
  }
  if (err.status === 401) {
    console.warn(`[proxim] 401 ${err.code}: ${err.message}`)
    res.status(502).json({ success: false, code: err.code, error: err.message, upstreamStatus: 401 })
    return
  }
  if (err.status === 403) {
    res.status(403).json({ success: false, code: err.code, error: err.message, upstreamStatus: 403 })
    return
  }
  const status = err.status === 0 ? 504 : err.status === 503 ? 503 : err.status >= 400 && err.status < 500 ? err.status : 502
  res.status(status).json({ success: false, code: err.code, error: err.message })
}

// ── allow-list ───────────────────────────────────────────────────────────────

const ID = '[A-Za-z0-9_:-]{1,128}'
interface Rule { method: string; re: RegExp; open?: boolean }
const rule = (method: string, path: string, open = false): Rule => ({ method, re: new RegExp(`^${path}$`), open })

const RULES: Rule[] = [
  // public, rate-limited lookups
  rule('GET', '/naira/banks', true),
  rule('POST', '/naira/banks/resolve', true),
  rule('GET', '/offramp/rates', true),
  rule('GET', `/checkout/public/${ID}`, true),
  // admin only
  rule('GET', '/auth/me'),
  rule('GET', '/merchant/analytics'),
  rule('GET', '/merchant/profile'),
  rule('POST', '/naira/kyc/start'),
  rule('POST', '/naira/kyc/verify-otp'),
  rule('POST', '/naira/kyc/resend-otp'),
  rule('GET', `/naira/kyc/status/${ID}`),
  rule('POST', '/naira/virtual-account'),
  rule('GET', `/naira/virtual-account/${ID}`),
  rule('POST', '/onramp/bank-transfer'),
  rule('GET', `/onramp/status/${ID}`),
  rule('POST', '/offramp/bank-transfer'),
  rule('GET', `/offramp/status/${ID}`),
  rule('POST', '/checkout/sessions'),
  rule('GET', '/checkout/sessions'),
  rule('GET', `/checkout/sessions/${ID}`),
  rule('POST', `/checkout/sessions/${ID}/cancel`),
  rule('POST', '/invoices'),
  rule('GET', '/invoices'),
  rule('GET', `/invoices/${ID}`),
  rule('GET', `/receipts/${ID}`),
  rule('GET', '/webhooks/deliveries'),
  rule('POST', '/webhooks/test'),
]

// ── tiny per-IP limiter for the public lookups ───────────────────────────────

const hits = new Map<string, { n: number; resetAt: number }>()
function publicLimited(ip: string): number {
  const now = Date.now()
  const h = hits.get(ip)
  if (!h || h.resetAt <= now) { hits.set(ip, { n: 1, resetAt: now + 60_000 }); return 0 }
  h.n += 1
  return h.n > 30 ? Math.ceil((h.resetAt - now) / 1000) : 0
}
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k) }, 5 * 60_000).unref()

// ── webhook receiver ─────────────────────────────────────────────────────────

export interface ProximEvent { deliveryId: string; event: string; attempt: number; receivedAt: number; payload: unknown }

const recent: ProximEvent[] = []
const seen = new Map<string, number>() // deliveryId -> ts, so a retry of an already-handled delivery is acknowledged only
const handlers = new Map<string, Array<(e: ProximEvent) => void | Promise<void>>>()

/** Register work for an event name, e.g. onProximEvent('checkout.session.completed', fn). '*' matches all. */
export function onProximEvent(event: string, fn: (e: ProximEvent) => void | Promise<void>) {
  handlers.set(event, [...(handlers.get(event) ?? []), fn])
}

/** Mount with express.raw() BEFORE express.json(): the signature covers the exact raw bytes. */
export function proximWebhook(req: Request, res: Response) {
  const raw = req.body
  if (!Buffer.isBuffer(raw)) { res.status(400).json({ success: false, code: 'raw_body_required', error: 'Expected a raw request body.' }); return }
  if (!proximConfigured()) { res.status(503).json({ success: false, code: 'proxim_not_configured', error: 'PROXIM_API_KEY is not set.' }); return }

  const sig = req.header('x-proxim-signature')
  if (!verifyProximWebhook(raw, sig)) {
    res.status(401).json({ success: false, code: 'invalid_signature', error: 'Webhook signature did not match.' })
    return
  }

  let payload: unknown
  try { payload = JSON.parse(raw.toString('utf8')) } catch {
    res.status(400).json({ success: false, code: 'invalid_json', error: 'Webhook body is not valid JSON.' })
    return
  }

  const env = payload && typeof payload === 'object' ? (payload as { id?: unknown; event?: unknown; timestamp?: unknown }) : {}
  const deliveryId = req.header('x-proxim-delivery') ?? (typeof env.id === 'string' ? env.id : '')
  const event = req.header('x-proxim-event') ?? (typeof env.event === 'string' ? env.event : 'unknown')
  const attempt = Number(req.header('x-proxim-attempt')) || 1
  // The envelope timestamp is inside the signed body: a stale FIRST delivery is a captured one sent again. Retries and manual replays keep their original time, so they are exempt.
  const when = typeof env.timestamp === 'string' ? Date.parse(env.timestamp) : NaN
  if (attempt === 1 && req.header('x-proxim-replay') !== 'true' && Number.isFinite(when) && Math.abs(Date.now() - when) > MAX_AGE_MS) {
    res.status(400).json({ success: false, code: 'stale_timestamp', error: 'Webhook is older than 5 minutes.' })
    return
  }

  if (deliveryId && seen.has(deliveryId)) { res.json({ success: true, received: true, duplicate: true }); return }
  if (deliveryId) {
    seen.set(deliveryId, Date.now())
    if (seen.size > 2000) { const first = seen.keys().next().value; if (first !== undefined) seen.delete(first) }
  }

  const evt: ProximEvent = { deliveryId, event, attempt, receivedAt: Date.now(), payload }
  recent.unshift(evt)
  if (recent.length > 100) recent.pop()

  // Acknowledge inside Proxim's 10s window; do real work after replying.
  res.json({ success: true, received: true })
  // Same as the Vercel receiver: re-read the matching order, then mark the account as changed so the person's screens refresh.
  void reconcile(event, payload).catch(err => console.warn('[proxim] reconcile failed:', err instanceof Error ? err.message : err))
  void touchUser(event, payload).catch(err => console.warn('[proxim] touchUser failed:', err instanceof Error ? err.message : err))
  for (const fn of [...(handlers.get(event) ?? []), ...(handlers.get('*') ?? [])]) {
    Promise.resolve().then(() => fn(evt)).catch(err => console.warn(`[proxim] handler for ${event} failed:`, err))
  }
}

// ── router ───────────────────────────────────────────────────────────────────

export function createProximRouter(requireAdmin: Guard) {
  const router = express.Router()

  router.get('/status', requireAdmin, (_req, res) => {
    res.json({ success: true, configured: proximConfigured(), environment: proximEnvironment(), eventsBuffered: recent.length })
  })

  router.get('/events', requireAdmin, (_req, res) => {
    res.json({ success: true, events: recent })
  })

  router.use((req, res) => {
    const path = req.path.replace(/\/+$/, '') || '/'
    const matched = RULES.find(r => r.method === req.method && r.re.test(path))
    if (!matched) { res.status(404).json({ success: false, code: 'not_found', error: 'Unknown route.' }); return }

    const run = async () => {
      if (matched.open) {
        const wait = publicLimited(req.ip ?? 'unknown')
        if (wait) {
          res.setHeader('Retry-After', String(wait))
          res.status(429).json({ success: false, code: 'rate_limited', error: `Too many requests. Try again in ${wait}s.`, retryAfterSeconds: wait })
          return
        }
      }

      // Only plain string query values are forwarded.
      const qs = new URLSearchParams()
      for (const [k, v] of Object.entries(req.query)) if (typeof v === 'string') qs.set(k, v)
      const target = qs.size ? `${path}?${qs.toString()}` : path

      let body: unknown
      let idempotencyKey = req.header('idempotency-key') ?? undefined
      if (req.method === 'POST' && req.body && typeof req.body === 'object') {
        const { idempotencyKey: fromBody, ...rest } = req.body as Record<string, unknown>
        if (!idempotencyKey && typeof fromBody === 'string') idempotencyKey = fromBody
        body = rest
      }
      if (idempotencyKey && !IDEMPOTENCY_RE.test(idempotencyKey)) {
        res.status(400).json({ success: false, code: 'invalid_idempotency_key', error: 'Idempotency-Key must be 8-128 characters of letters, digits, ".", "_", ":" or "-".' })
        return
      }

      try {
        const out = await proximRequest(target, { method: req.method as 'GET' | 'POST', body, idempotencyKey })
        if (out.rateLimit.remaining !== undefined) res.setHeader('X-RateLimit-Remaining', String(out.rateLimit.remaining))
        if (out.replayed) res.setHeader('Idempotency-Replayed', 'true')
        if (out.binary) { res.status(out.status).type(out.binary.contentType).send(out.binary.body); return }
        res.status(out.status).json(out.data)
      } catch (e) {
        sendProximError(res, e)
      }
    }

    if (matched.open) { void run(); return }
    requireAdmin(req, res, () => { void run() })
  })

  return router
}
