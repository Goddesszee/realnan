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
import { proximConfigured, verifyProximWebhook } from './_proxim.js'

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

export async function handleProximWebhook(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, code: 'method_not_allowed', error: 'POST only' })
  if (!proximConfigured()) return res.status(503).json({ success: false, code: 'proxim_not_configured', error: 'PROXIM_API_KEY is not set.' })

  const header = (n: string) => { const v = req.headers[n]; return Array.isArray(v) ? v[0] : v }
  const candidates = await bodyCandidates(req)
  const raw = candidates.find(c => verifyProximWebhook(c, header('x-proxim-signature')))
  if (!raw) return res.status(401).json({ success: false, code: 'invalid_signature', error: 'Webhook signature did not match.' })

  let payload: unknown
  try { payload = JSON.parse(raw.toString('utf8')) } catch {
    return res.status(400).json({ success: false, code: 'invalid_json', error: 'Webhook body is not valid JSON.' })
  }

  const deliveryId = header('x-proxim-delivery') ?? ''
  const event = header('x-proxim-event') ?? 'unknown'
  const attempt = Number(header('x-proxim-attempt')) || 1

  const kv = getRedis()
  if (kv) {
    try {
      if (deliveryId) {
        const first = await kv.set(`proxim:seen:${deliveryId}`, '1', { nx: true, ex: 86_400 })
        if (!first) return res.status(200).json({ received: true, duplicate: true })
      }
      await kv.lpush('proxim:events', JSON.stringify({ deliveryId, event, attempt, receivedAt: Date.now(), payload }))
      await kv.ltrim('proxim:events', 0, 99)
    } catch (e) {
      // Storage trouble must not make Proxim retry a delivery we already verified.
      console.warn('[proxim-webhook] could not store event:', e instanceof Error ? e.message : e)
    }
  }
  return res.status(200).json({ received: true })
}
