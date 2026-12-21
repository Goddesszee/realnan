/**
 * api/_proxim-admin.ts - admin-only Proxim tools for the dashboard (Vercel), reached through
 * POST /api/admin/proxim with { action, ...params } once community.ts has checked the admin token.
 *
 * Read-only plus "create a checkout session". It never sends a payout or moves funds.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { Redis } from '@upstash/redis'
import { ProximError, proximConfigured, proximEnvironment, proximRequest } from './_proxim.js'
import { linkOwnerWallet, linkedUserId, unlinkWallet } from './_proxim-customer.js'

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
    if (action === 'link-owner') {
      // Use the owner's own, already verified Proxim account for one NAN wallet. Needs the admin session, like everything here.
      const address = str(b.address, 42)
      if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return res.status(400).json({ success: false, code: 'bad_address', error: 'Sign in with your own wallet first.' })
      const isId = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v !== 0
      // A pasted id such as -2430174323.0 is the same whole number: drop the ".0".
      const typedId = str(b.userId, 24).replace(/\.0+$/, '')
      let userId: number | null = /^-?\d+$/.test(typedId) ? Number(typedId) : null
      if (userId === null) {
        // Proxim's key details may name the account that owns the key.
        const me = (await proximRequest<Record<string, unknown>>('/auth/me')).data
        const hold = (o: unknown) => (o && typeof o === 'object' ? (o as Record<string, unknown>) : {})
        const found = [me.userId, hold(me.user).userId, hold(me.user).id, hold(me.owner).userId, hold(me.owner).id, hold(me.account).userId, hold(me.account).id, hold(me.key).userId].find(isId)
        userId = found ?? null
      }
      if (userId === null || !Number.isSafeInteger(userId) || userId === 0) {
        return res.status(400).json({ success: false, code: 'user_id_needed', error: 'Proxim did not say which account owns this key. Type your Proxim user id (the number shown on your Proxim profile) and try again.' })
      }
      const { token } = await linkOwnerWallet(kv, address, userId)
      return res.status(200).json({ success: true, token, userId })
    }
    if (action === 'unlink-owner') {
      const address = str(b.address, 42)
      if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return res.status(400).json({ success: false, code: 'bad_address', error: 'Sign in with your own wallet first.' })
      await unlinkWallet(kv, address)
      return res.status(200).json({ success: true })
    }
    if (action === 'owner-check') {
      // What Proxim says about the account a wallet is linked to: field names and short values only, never documents or secrets.
      const address = str(b.address, 42)
      if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return res.status(400).json({ success: false, code: 'bad_address', error: 'Sign in with your own wallet first.' })
      const uid = await linkedUserId(address)
      if (uid === null) return res.status(200).json({ success: true, linked: false })
      const slim = (v: unknown, depth = 0): unknown => {
        if (Array.isArray(v)) return v.slice(0, 5).map(x => slim(x, depth + 1))
        if (v && typeof v === 'object') {
          if (depth > 2) return '{...}'
          return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => !/token|secret|key|email|phone|name|address|number|bvn|nin/i.test(k)).map(([k, x]) => [k, slim(x, depth + 1)]))
        }
        return typeof v === 'string' ? v.slice(0, 60) : v
      }
      const probe = async (path: string) => { try { return slim((await proximRequest(path)).data) } catch (e) { return e instanceof ProximError ? { error: `${e.status} ${e.code}: ${e.message.slice(0, 120)}` } : { error: 'failed' } } }
      const [naira, global, account, balance] = await Promise.all([probe(`/naira/kyc/status/${uid}`), probe(`/global/kyc/${uid}`), probe(`/naira/virtual-account/${uid}`), probe(`/wallets/${uid}/balance`)])
      // Whole-number ids Proxim itself names for this key, so they can be compared with the saved one.
      const keyIds: string[] = []
      try {
        const walk = (o: unknown, path: string, depth: number) => {
          if (!o || typeof o !== 'object' || depth > 2) return
          for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
            if (typeof v === 'number' && Number.isSafeInteger(v) && /id$/i.test(k)) keyIds.push(`${path}${k}=${v}`)
            else if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, `${path}${k}.`, depth + 1)
          }
        }
        walk((await proximRequest('/auth/me')).data, '', 0)
      } catch { /* the key check is shown by Test key */ }
      return res.status(200).json({ success: true, linked: true, userId: uid, naira, global, account, balance, keyIds })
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
