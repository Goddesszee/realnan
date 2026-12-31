/**
 * api/_pay-card.ts - rules for a card payment made on someone else's pay page.
 *
 * The person paying is usually a stranger: they have no Nαn account and are not signed in. The USDC goes straight to the
 * person who made the pay link, never to the payer. So, unlike a top-up of your own wallet (api/onramp-session.ts), this does not
 * ask the payer to sign in. What keeps it safe instead:
 *   - the receiving wallet must belong to a real Nαn account (nobody can aim a card session at a random address),
 *   - the amount is bounded,
 *   - sessions are limited per payer address and per receiving wallet,
 *   - the Circle user id is made from the payer's connection, never taken from the request.
 */
import crypto from 'node:crypto'
import type { VercelRequest } from '@vercel/node'
import { ADDR_RE, uidByWallet } from './_auth-core.js'
import { clientIpOf, limit } from './_caller.js'
import { getRedis } from './_redis.js'

export const PAY_CARD_MIN_USD = 1
export const PAY_CARD_MAX_USD = 10_000

export type PayCardCheck =
  | { ok: true; destinationAddress: string; amount: string; appUserId: string }
  | { ok: false; status: number; error: string }

/** Checks a pay-page card request and returns what to ask Circle for. */
export async function checkPayCard(req: VercelRequest): Promise<PayCardCheck> {
  const body = (typeof req.body === 'string' ? safeJson(req.body) : req.body ?? {}) as { destinationAddress?: unknown; amount?: unknown }
  const dest = typeof body.destinationAddress === 'string' ? body.destinationAddress.trim() : ''
  if (!ADDR_RE.test(dest)) return { ok: false, status: 400, error: 'This pay link has no wallet to pay to.' }

  const n = Number(body.amount)
  if (!Number.isFinite(n) || n < PAY_CARD_MIN_USD) return { ok: false, status: 400, error: `The smallest card payment is ${PAY_CARD_MIN_USD} USD.` }
  if (n > PAY_CARD_MAX_USD) return { ok: false, status: 400, error: `The largest card payment is ${PAY_CARD_MAX_USD.toLocaleString('en')} USD. Use a bank transfer for more.` }
  const amount = (Math.round(n * 100) / 100).toFixed(2)

  const kv = getRedis()
  if (!kv) return { ok: false, status: 503, error: 'Card payments are not available right now. Please try again shortly.' }

  const ip = clientIpOf(req)
  if (!(await limit(kv, 'paycard-ip', ip, 8, 3600))) return { ok: false, status: 429, error: 'Too many card attempts. Please try again later.' }
  if (!(await limit(kv, 'paycard-to', dest.toLowerCase(), 60, 3600))) return { ok: false, status: 429, error: 'This link is getting a lot of attempts. Please try again later.' }

  const owner = await uidByWallet(kv, dest)
  if (!owner) return { ok: false, status: 403, error: 'This person cannot receive card payments yet. Pay by bank transfer or from a wallet instead.' }

  const appUserId = `payer_${crypto.createHash('sha256').update(`paycard:${ip}`).digest('hex').slice(0, 24)}`
  return { ok: true, destinationAddress: dest, amount, appUserId }
}

function safeJson(s: string): unknown {
  try { return JSON.parse(s || '{}') } catch { return {} }
}
