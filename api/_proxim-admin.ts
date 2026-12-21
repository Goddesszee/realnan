/**
 * api/_proxim-admin.ts - admin-only Proxim tools for the dashboard (Vercel), reached through
 * POST /api/admin/proxim with { action, ...params } once community.ts has checked the admin token.
 *
 * Read-only plus "create a checkout session". It never sends a payout or moves funds.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { Redis } from '@upstash/redis'
import { ProximError, proximConfigured, proximEnvironment, proximRequest } from './_proxim.js'

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

function fail(res: VercelResponse, e: unknown) {
  const err = e instanceof ProximError ? e : new ProximError(500, 'internal_error', 'Unexpected error while calling Proxim.')
  if (err.status === 429) res.setHeader('Retry-After', String(err.retryAfterSeconds ?? 1))
  // A Proxim 401 is our server key being refused, not the admin's session: 502 keeps the dashboard signed in.
  const status = err.status === 401 ? 502 : err.status === 0 ? 504 : err.status >= 400 && err.status < 600 ? err.status : 502
  return res.status(status).json({ success: false, code: err.code, error: err.message, retryAfterSeconds: err.retryAfterSeconds, upstreamStatus: err.status })
}

export async function handleProximAdmin(req: VercelRequest, res: VercelResponse, kv: Redis) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' })
  const b = (req.body ?? {}) as Record<string, unknown>
  const action = str(b.action, 40)

  try {
    if (action === 'status') {
      return res.status(200).json({ success: true, configured: proximConfigured(), environment: proximEnvironment() })
    }
    if (action === 'me') {
      return res.status(200).json((await proximRequest('/auth/me')).data)
    }
    if (action === 'rates') {
      return res.status(200).json((await proximRequest('/offramp/rates')).data)
    }
    if (action === 'banks') {
      const q = new URLSearchParams()
      if (str(b.search)) q.set('search', str(b.search))
      return res.status(200).json((await proximRequest(`/naira/banks${q.size ? `?${q}` : ''}`)).data)
    }
    if (action === 'resolve') {
      const accountNumber = str(b.accountNumber, 10), bankCode = str(b.bankCode, 10)
      if (!/^\d{10}$/.test(accountNumber) || !bankCode) return res.status(400).json({ success: false, code: 'bad_request', error: 'Enter a 10-digit account number and pick a bank.' })
      return res.status(200).json((await proximRequest('/naira/banks/resolve', { method: 'POST', body: { accountNumber, bankCode } })).data)
    }
    if (action === 'checkout-create') {
      const amount = Number(b.amount)
      const currency = str(b.currency, 3).toUpperCase() === 'USD' ? 'USD' : 'NGN'
      if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ success: false, code: 'bad_request', error: 'Enter an amount above zero.' })
      const reference = str(b.reference, 64) || `nan_admin_${Date.now()}`
      const origin = str(b.origin, 200)
      const body: Record<string, unknown> = {
        amount, currency, reference,
        channels: currency === 'NGN' ? ['ngn_bank', 'crypto'] : ['crypto'],
        description: str(b.description) || 'NAN admin test checkout',
      }
      if (/^https:\/\//.test(origin)) { body.successUrl = `${origin}/?paid=${encodeURIComponent(reference)}`; body.cancelUrl = origin }
      // The reference doubles as the idempotency key, so a double click returns the same session.
      const idem = `chk_${reference}`.replace(/[^A-Za-z0-9._:-]/g, '_').slice(0, 128).padEnd(8, '_')
      const out = await proximRequest('/checkout/sessions', { method: 'POST', body, idempotencyKey: idem })
      return res.status(200).json({ ...(out.data as object), replayed: out.replayed })
    }
    if (action === 'checkout-get') {
      const id = str(b.id, 128)
      if (!/^[A-Za-z0-9_:-]{1,128}$/.test(id)) return res.status(400).json({ success: false, code: 'bad_request', error: 'Invalid session id.' })
      return res.status(200).json((await proximRequest(`/checkout/sessions/${id}`)).data)
    }
    if (action === 'deliveries') {
      return res.status(200).json((await proximRequest('/webhooks/deliveries?limit=10')).data)
    }
    if (action === 'ping') {
      return res.status(200).json((await proximRequest('/webhooks/test', { method: 'POST', body: {} })).data)
    }
    if (action === 'events') {
      const raw = (await kv.lrange('proxim:events', 0, 29)) ?? []
      const events = raw.map(r => { if (typeof r !== 'string') return r; try { return JSON.parse(r) } catch { return null } }).filter(Boolean)
      return res.status(200).json({ success: true, events })
    }
    return res.status(400).json({ success: false, code: 'unknown_action', error: 'Unknown action.' })
  } catch (e) {
    return fail(res, e)
  }
}
