/**
 * api/_proxim-admin.ts - admin-only Proxim tools for the dashboard (Vercel), reached through
 * POST /api/admin/proxim with { action, ...params } once community.ts has checked the admin token.
 *
 * Read-only plus "create a checkout session", customer management (list, rename, freeze / unfreeze) and webhook set-up (config, replay, sandbox
 * simulator). It never sends a payout or moves funds.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { Redis } from '@upstash/redis'
import { ProximError, proximConfigured, proximEnvironment, proximRequest } from './_proxim.js'
import { linkOwnerWallet, linkedUserId, storeLinkedAccounts, unlinkWallet } from './_proxim-customer.js'
import { describeShape } from './_proxim-global.js'
import { statementCurrencies } from './_proxim-balance.js'

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

function fail(res: VercelResponse, e: unknown) {
  // Only a signed-in admin sees this route, so the real reason is shown instead of a blank "unexpected error".
  const err = e instanceof ProximError ? e : new ProximError(500, 'internal_error', `Unexpected error: ${e instanceof Error ? e.message.slice(0, 200) : 'unknown'}`)
  if (!(e instanceof ProximError)) console.error('[proxim-admin] unexpected error', e)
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
    if (action === 'my-accounts') {
      // The owner's own verified accounts (Proxim: GET /accounts/me), saved for this wallet so NAN shows them. Nothing is re-submitted.
      const address = str(b.address, 42)
      if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return res.status(400).json({ success: false, code: 'bad_address', error: 'Sign in with your own wallet first.' })
      // Proxim's own guide lists several ways to read the key owner's verified accounts. Try them in turn, so one that answers badly
      // (an error, or a reply that is not JSON) does not stop the pull.
      const tried: string[] = []
      const grab = async (path: string): Promise<Record<string, unknown> | null> => {
        try {
          const out = (await proximRequest<Record<string, unknown>>(path)).data
          if (out && typeof out === 'object' && !Array.isArray(out)) return out
          tried.push(`${path}: not a JSON object`)
        } catch (e) { tried.push(`${path}: ${e instanceof ProximError ? `${e.status} ${e.code}` : 'failed'}`) }
        return null
      }
      let source = '/accounts/me'
      let data = await grab('/accounts/me')
      if (!data) { source = '/auth/me'; data = await grab('/auth/me') }
      if (!data) {
        source = '/naira/virtual-account/me + /global/accounts/me'
        const [n, g] = await Promise.all([grab('/naira/virtual-account/me'), grab('/global/accounts/me')])
        if (n || g) data = { naira: n, global: Array.isArray(g?.accounts) ? g.accounts : Array.isArray(g) ? g : [] }
      }
      if (!data) return res.status(502).json({ success: false, code: 'accounts_unavailable', error: `Proxim did not give your accounts. ${tried.join('; ')}` })
      // The business account's own id is what lets this wallet open accounts, send money and issue cards without a second verification.
      // Proxim's /accounts/me names it; if it does not, use the one typed in the admin box.
      const typed = Number(String(b.userId ?? '').trim().replace(/\.0+$/, ''))
      const good = (v: unknown) => { const n = Number(String(v ?? '').trim().replace(/\.0+$/, '')); return Number.isSafeInteger(n) && n !== 0 ? n : null }
      // Where the id comes from, in order: /accounts/me, then /auth/me (which also names it), then the one typed in the admin box.
      let id = good(data.developerUserId)
      if (id === null) { try { const me = (await proximRequest<Record<string, unknown>>('/auth/me')).data; id = good(me.developerUserId) ?? good(me.userId) } catch { /* try the typed one */ } }
      if (id === null) id = good(typed)
      const stored = await storeLinkedAccounts(kv, address, { ...data, developerUserId: id }, true)
      // Everything below is only for the admin to read. If any of it fails, the saved accounts above still stand.
      let balance: unknown = null
      let held: unknown = null
      let shape: string[] = []
      try {
        // What Proxim says that account holds right now, so a missing balance can be told apart from a wrong id.
        if (id !== null) { try { balance = (await proximRequest(`/wallets/${id}/balance`)).data } catch (e) { balance = { error: e instanceof ProximError ? `${e.status} ${e.code}: ${e.message.slice(0, 140)}` : 'failed' } } }
        held = { naira: stored?.naira?.balanceNgn ?? null, global: Object.fromEntries((stored?.global ?? []).filter(a => typeof a.balance === 'number').map(a => [String(a.currency), a.balance])) }
        // An outline of what Proxim sent (digits hidden), to see where the dashboard balance is kept: the naira account, the first global one,
        // the key owner's profile, and a balance read by the word "me".
        const accs = (data.accounts && typeof data.accounts === 'object' && !Array.isArray(data.accounts) ? data.accounts : data) as Record<string, unknown>
        const meProfile = await proximRequest<Record<string, unknown>>('/auth/me').then(r => r.data).catch(() => null)
        const meBalance = await proximRequest('/wallets/me/balance').then(r => r.data).catch((e: unknown) => ({ error: e instanceof ProximError ? `${e.status} ${e.code}` : 'failed' }))
        // Every global account in one line each (so a pending or empty one stands out), then what Proxim says when asked about the
        // naira account, the global accounts and this month's NGN and USD statements: the dashboard balance may be reported there.
        const globals = Array.isArray(accs.global) ? accs.global : []
        const oneLine = (g: unknown, i: number) => {
          const o = g && typeof g === 'object' ? g as Record<string, unknown> : {}
          const keys = Object.keys(o).filter(k => /balance|available|amount|ledger/i.test(k)).map(k => `${k}=${JSON.stringify(o[k])}`).join(' ')
          return `global[${i}] ${String(o.currency ?? '?')} ${String(o.accountType ?? '')} status=${String(o.status ?? '?')} number=${o.accountNumber || o.iban ? 'yes' : 'no'} ${keys}`.trim()
        }
        const now = new Date()
        const probeShape = async (label: string, path: string) => {
          try { return describeShape((await proximRequest(path)).data, label) } catch (e) { return [`${label}: ${e instanceof ProximError ? `${e.status} ${e.code}` : 'failed'}`] }
        }
        shape = [
          ...describeShape(accs.naira, 'naira'),
          ...globals.map(oneLine),
          ...describeShape(meProfile && typeof meProfile === 'object' ? { ...meProfile, accounts: undefined, compliance: undefined } : null, 'me'),
          ...describeShape(meBalance, 'wallets/me/balance'),
          ...(await probeShape('naira/virtual-account/me', '/naira/virtual-account/me')),
          ...(await probeShape('global/accounts/me', '/global/accounts/me')),
          // Only currencies Proxim lists as active get a statement probe.
          ...(await Promise.all(statementCurrencies(globals as Array<{ currency?: unknown; status?: unknown }>).slice(0, 2).map(c => probeShape(`statement ${c}`, `/global/accounts/${id ?? 'me'}/statements?currency=${c}&year=${now.getUTCFullYear()}&month=${now.getUTCMonth() + 1}`)))).flat(),
        ]
      } catch (e) { shape = [`outline failed: ${e instanceof Error ? e.message.slice(0, 120) : 'unknown'}`] }
      return res.status(200).json({ success: true, saved: !!stored, ownerIdSaved: typeof stored?.ownerUserId === 'number', naira: !!stored?.naira, currencies: (stored?.global ?? []).map(a => a.currency), compliance: data.compliance ?? null, developerUserId: id, balance, held, shape, source, tried })
    }
    if (action === 'link-owner' || action === 'unlink-owner' || action === 'owner-check') {
      // Use the business owner's own Proxim account for one NAN wallet. The admin session has already been checked.
      const address = str(b.address, 42)
      if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return res.status(400).json({ success: false, code: 'bad_address', error: 'Sign in with your own wallet first.' })
      if (action === 'unlink-owner') { await unlinkWallet(kv, address); return res.status(200).json({ success: true }) }
      const probe = async (path: string) => { try { return (await proximRequest(path)).data } catch (e) { return { error: e instanceof ProximError ? `${e.status} ${e.code}: ${e.message.slice(0, 140)}` : 'failed' } } }
      const idsOf = (o: unknown) => {
        const out: Array<[string, number]> = []
        const walk = (v: unknown, path: string, d: number) => {
          if (!v || typeof v !== 'object' || d > 2) return
          for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
            if (typeof x === 'number' && Number.isSafeInteger(x) && x !== 0 && /id$/i.test(k)) out.push([`${path}${k}`, x])
            else if (x && typeof x === 'object' && !Array.isArray(x)) walk(x, `${path}${k}.`, d + 1)
          }
        }
        walk(o, '', 0)
        return out
      }
      if (action === 'owner-check') {
        const saved = await linkedUserId(address)
        if (!saved) return res.status(200).json({ success: true, linked: false })
        const [naira, balance] = await Promise.all([probe(`/naira/kyc/status/${saved.userId}`), probe(`/wallets/${saved.userId}/balance`)])
        const me = (await probe('/auth/me')) as Record<string, unknown>
        return res.status(200).json({ success: true, linked: true, owner: saved.owner, userId: saved.userId, compliance: me.compliance ?? null, naira, balance })
      }
      // link-owner: use the id typed in (a trailing ".0" is the same number), or the one Proxim names for the key.
      const typed = str(b.userId, 24).replace(/\.0+$/, '')
      const me = (await proximRequest<Record<string, unknown>>('/auth/me')).data
      const found = idsOf(me).filter(([k]) => /(^|\.)(user|owner|account|wallet)?id$/i.test(k) && !/key/i.test(k)).map(([, v]) => v)
      const userId = /^-?\d+$/.test(typed) ? Number(typed) : found[0]
      if (!Number.isSafeInteger(userId) || userId === 0) return res.status(400).json({ success: false, code: 'user_id_needed', error: 'Proxim did not say which account owns this key. Type your Proxim user id and try again.', ids: idsOf(me).map(([k, v]) => `${k}=${v}`) })
      // Only link an id Proxim can actually read for this key.
      const bal = (await probe(`/wallets/${userId}/balance`)) as Record<string, unknown>
      if (typeof bal.error === 'string') return res.status(400).json({ success: false, code: 'not_your_account', error: `Proxim does not let this key use account ${userId} (${bal.error}). Check the id.`, ids: idsOf(me).map(([k, v]) => `${k}=${v}`) })
      const { token } = await linkOwnerWallet(kv, address, userId)
      return res.status(200).json({ success: true, token, userId })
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
      return res.status(200).json((await proximRequest('/webhooks/deliveries?limit=20')).data)
    }
    if (action === 'checkout-list') {
      const status = str(b.status, 12)
      return res.status(200).json((await proximRequest(`/checkout/sessions?limit=20${/^(open|paid|expired|cancelled)$/.test(status) ? `&status=${status}` : ''}`)).data)
    }
    if (action === 'checkout-cancel') {
      const id = str(b.id, 128)
      if (!/^[A-Za-z0-9_:-]{1,128}$/.test(id)) return res.status(400).json({ success: false, code: 'bad_request', error: 'Invalid session id.' })
      return res.status(200).json((await proximRequest(`/checkout/sessions/${id}/cancel`, { method: 'POST', body: {} })).data)
    }
    if (action === 'links-list') {
      return res.status(200).json((await proximRequest('/payment-links')).data)
    }
    if (action === 'link-delete') {
      const id = str(b.id, 128)
      if (!/^[A-Za-z0-9_:-]{1,128}$/.test(id)) return res.status(400).json({ success: false, code: 'bad_request', error: 'Invalid link id.' })
      return res.status(200).json((await proximRequest(`/payment-links/${id}`, { method: 'DELETE' })).data)
    }
    if (action === 'receipt') {
      // The branded PNG receipt for a transaction hash or id, returned as a data URL the page can show or download.
      const id = str(b.id, 128)
      if (!/^[A-Za-z0-9_:-]{1,128}$/.test(id)) return res.status(400).json({ success: false, code: 'bad_request', error: 'Invalid receipt id.' })
      const out = await proximRequest(`/receipts/${id}?format=png`)
      if (!out.binary) return res.status(502).json({ success: false, code: 'bad_partner_reply', error: 'Proxim did not return an image.' })
      return res.status(200).json({ success: true, dataUrl: `data:${out.binary.contentType};base64,${out.binary.body.toString('base64')}` })
    }
    // ── customer management (Proxim: GET /wallets, GET|PATCH /wallets/:userId, POST /wallets/:userId/freeze|unfreeze) ──
    if (action === 'wallets-list') {
      const q = new URLSearchParams()
      const search = str(b.search, 60); if (search) q.set('search', search)
      q.set('limit', String(Math.min(100, Math.max(1, Number(b.limit) || 25)))); q.set('offset', String(Math.max(0, Number(b.offset) || 0)))
      return res.status(200).json((await proximRequest(`/wallets?${q}`)).data)
    }
    if (action === 'wallet-get' || action === 'wallet-update' || action === 'wallet-freeze' || action === 'wallet-unfreeze') {
      const id = str(b.userId, 40)
      // A customer's numeric user id or the id the app gave it. "me" is the owner's own account, which Proxim never lets the API change.
      if (!/^-?\d{1,20}$/.test(id) && !/^[A-Za-z0-9._:-]{3,64}$/.test(id)) return res.status(400).json({ success: false, code: 'bad_request', error: 'Enter a customer user id.' })
      if (id.toLowerCase() === 'me' && action !== 'wallet-get') return res.status(400).json({ success: false, code: 'owner_account_protected', error: 'Your own account cannot be changed here.' })
      const path = `/wallets/${encodeURIComponent(id)}`
      if (action === 'wallet-get') return res.status(200).json((await proximRequest(path)).data)
      if (action === 'wallet-freeze') return res.status(200).json((await proximRequest(`${path}/freeze`, { method: 'POST', body: { reason: str(b.reason, 120) || 'Frozen by NAN admin' } })).data)
      if (action === 'wallet-unfreeze') return res.status(200).json((await proximRequest(`${path}/unfreeze`, { method: 'POST', body: {} })).data)
      const patch: Record<string, string> = {}
      for (const k of ['displayName', 'externalId', 'email', 'phone'] as const) { const v = str(b[k], 120); if (v) patch[k] = v }
      if (!Object.keys(patch).length) return res.status(400).json({ success: false, code: 'bad_request', error: 'Nothing to update.' })
      return res.status(200).json((await proximRequest(path, { method: 'PATCH', body: patch })).data)
    }
    // ── webhooks (Proxim: PUT /webhooks/config, POST /webhooks/replay/:deliveryId, POST /sandbox/simulate on a prx_test_ key) ──
    if (action === 'webhook-config') {
      const url = str(b.webhookUrl, 300)
      if (url && !/^https:\/\/[^\s]+$/.test(url)) return res.status(400).json({ success: false, code: 'bad_request', error: 'The webhook address must start with https://.' })
      return res.status(200).json((await proximRequest('/webhooks/config', { method: 'PUT', body: { webhookUrl: url || null } })).data)
    }
    if (action === 'webhook-replay') {
      const id = str(b.deliveryId, 80)
      if (!/^[A-Za-z0-9_-]{3,80}$/.test(id)) return res.status(400).json({ success: false, code: 'bad_request', error: 'Enter a delivery id (wh_...).' })
      return res.status(200).json((await proximRequest(`/webhooks/replay/${encodeURIComponent(id)}`, { method: 'POST', body: {} })).data)
    }
    if (action === 'sandbox-simulate') {
      if (proximEnvironment() !== 'test') return res.status(400).json({ success: false, code: 'sandbox_only', error: 'The simulator only works with a prx_test_ key.' })
      const event = str(b.event, 60)
      if (!/^[a-z]+(\.[a-z_]+)+$/.test(event)) return res.status(400).json({ success: false, code: 'bad_request', error: 'Enter an event name such as deposit.completed.' })
      return res.status(200).json((await proximRequest('/sandbox/simulate', { method: 'POST', body: { event } })).data)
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
