import { test, expect, beforeEach, afterEach } from 'bun:test'
import crypto from 'crypto'
import { proximRequest, verifyProximWebhook, verifyProximWebhookV2, verifyProximDelivery, ProximError, isMoneyMoving } from '../api/_proxim'

const KEY = 'prx_test_abc123'
const realFetch = globalThis.fetch
let calls: Array<{ url: string; init: RequestInit }> = []

function mockFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
  }) as unknown as typeof fetch
}

beforeEach(() => { calls = []; process.env.PROXIM_API_KEY = KEY })
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY })

const sign = (raw: string, key = KEY) =>
  crypto.createHmac('sha256', crypto.createHash('sha256').update(key.trim()).digest('hex')).update(raw).digest('hex')

test('webhook signature: valid, tampered, missing, wrong key, sha256= prefix', () => {
  const raw = '{"event":"developer.ping"}'
  expect(verifyProximWebhook(Buffer.from(raw), sign(raw))).toBe(true)
  expect(verifyProximWebhook(Buffer.from(raw), `sha256=${sign(raw).toUpperCase()}`)).toBe(true)
  expect(verifyProximWebhook(Buffer.from(raw + ' '), sign(raw))).toBe(false)
  expect(verifyProximWebhook(Buffer.from(raw), undefined)).toBe(false)
  expect(verifyProximWebhook(Buffer.from(raw), 'zz')).toBe(false)
  expect(verifyProximWebhook(Buffer.from(raw), sign(raw, 'prx_test_other'))).toBe(false)
})

test('sends bearer auth against the v1 base URL', async () => {
  mockFetch(200, { ok: true })
  await proximRequest('/auth/me')
  expect(calls[0].url).toBe('https://proximfi.xyz/api/v1/auth/me')
  expect((calls[0].init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`)
})

test('money-moving POSTs get a unique Idempotency-Key, caller key is honoured', async () => {
  mockFetch(200, {})
  await proximRequest('/offramp/bank-transfer', { method: 'POST', body: {} })
  await proximRequest('/offramp/bank-transfer', { method: 'POST', body: {} })
  const k = calls.map(c => (c.init.headers as Record<string, string>)['Idempotency-Key'])
  expect(k[0]).toMatch(/^idem_/); expect(k[0]).not.toBe(k[1])
  await proximRequest('/checkout/sessions', { method: 'POST', body: {}, idempotencyKey: 'order_web_5510' })
  expect((calls[2].init.headers as Record<string, string>)['Idempotency-Key']).toBe('order_web_5510')
  await proximRequest('/naira/kyc/start', { method: 'POST', body: {} })
  expect((calls[3].init.headers as Record<string, string>)['Idempotency-Key']).toBeUndefined()
  expect(isMoneyMoving('POST', '/global/cards/abc/topup')).toBe(true)
  expect(isMoneyMoving('GET', '/invoices')).toBe(false)
})

test('401 / 403 / 429 surface the JSON code and error', async () => {
  mockFetch(401, { success: false, code: 'invalid_api_key', error: 'Key revoked' })
  await expect(proximRequest('/auth/me')).rejects.toMatchObject({ status: 401, code: 'invalid_api_key', message: 'Key revoked' })
  mockFetch(403, { success: false, code: 'developer_kyb_required', error: 'KYB needed' })
  await expect(proximRequest('/auth/me')).rejects.toMatchObject({ status: 403, code: 'developer_kyb_required' })
  mockFetch(429, { success: false, code: 'rate_limited', error: 'Slow down' }, { 'retry-after': '7' })
  const e = await proximRequest('/auth/me').catch(x => x) as ProximError
  expect(e.status).toBe(429); expect(e.retryAfterSeconds).toBe(7)
})

test('missing key fails cleanly without calling out', async () => {
  delete process.env.PROXIM_API_KEY
  mockFetch(200, {})
  await expect(proximRequest('/auth/me')).rejects.toMatchObject({ status: 503, code: 'proxim_not_configured' })
  expect(calls.length).toBe(0)
})

// ── Vercel webhook handler ───────────────────────────────────────────────────
import { Readable } from 'stream'
import { handleProximWebhook } from '../api/_proxim-webhook'

function fakeReq(raw: string, headers: Record<string, string>, parsed: boolean) {
  if (parsed) return { method: 'POST', headers, body: JSON.parse(raw), readableEnded: true, destroyed: false } as never
  return Object.assign(Readable.from([Buffer.from(raw)]), { method: 'POST', headers }) as never
}
function fakeRes() {
  const o = { code: 0, body: undefined as unknown, status(c: number) { o.code = c; return o }, json(b: unknown) { o.body = b; return o } }
  return o
}

test('vercel webhook: raw stream, pre-parsed body, and bad signature', async () => {
  const raw = '{"event":"checkout.session.completed","data":{"id":"cs_1","amount":25000}}'
  const h = { 'x-proxim-signature': sign(raw), 'x-proxim-event': 'checkout.session.completed' }
  let res = fakeRes(); await handleProximWebhook(fakeReq(raw, h, false), res as never)
  expect(res.code).toBe(200)
  res = fakeRes(); await handleProximWebhook(fakeReq(raw, h, true), res as never)
  expect(res.code).toBe(200)
  res = fakeRes(); await handleProximWebhook(fakeReq(raw.replace('25000', '1'), h, false), res as never)
  expect(res.code).toBe(401)
  res = fakeRes(); await handleProximWebhook(fakeReq(raw, {}, false), res as never)
  expect(res.code).toBe(401)
})

test('offramp bank-transfer never sends customerId', async () => {
  mockFetch(200, { success: true, orderId: 'ord_12345678' })
  await proximRequest('/offramp/bank-transfer', { method: 'POST', body: { userId: -5, customerId: 'x', amountUsdc: 5 } })
  const sent = JSON.parse(String(calls[0].init.body))
  expect('customerId' in sent).toBe(false)
  expect(sent.userId).toBe(-5)
})

test('a USC statement is never requested', async () => {
  mockFetch(200, { success: true })
  await expect(proximRequest('/global/accounts/-5/statements?currency=USC&year=2026&month=12')).rejects.toMatchObject({ code: 'invalid_currency' })
  expect(calls.length).toBe(0)
  await proximRequest('/global/accounts/-5/statements?currency=USD&year=2026&month=12')
  expect(calls.length).toBe(1)
})

test('a money-moving 200 with success:false is a failure, never shown as done', async () => {
  mockFetch(200, { success: false, code: 'payout_rejected', error: 'Rejected' })
  await expect(proximRequest('/payouts/naira', { method: 'POST', body: { userId: -5 } })).rejects.toBeInstanceOf(ProximError)
})

test('202 bridge_settling is a retry-later answer with the stated wait', async () => {
  mockFetch(202, { success: false, code: 'bridge_settling', error: 'Converting', retryAfterSeconds: 20 })
  await expect(proximRequest('/transfers', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 202, code: 'bridge_settling', retryAfterSeconds: 20 })
})

test('patchTargetFor picks the check to patch from the missing fields', async () => {
  const { patchTargetFor } = await import('../api/_proxim')
  expect(patchTargetFor(['person.id_expiry_date'])).toBe('kyc')
  expect(patchTargetFor(['business.registration_number'])).toBe('kyb')
  expect(patchTargetFor([])).toBeNull()
})

test('a 200 saying bridge_settling is a retry-later answer, not a generic failure', async () => {
  mockFetch(200, { success: false, code: 'bridge_settling', error: 'Converting' })
  await expect(proximRequest('/payouts/naira', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 202, code: 'bridge_settling', retryAfterSeconds: 20 })
})

test('a naira account conversion in progress is read as converting; a finished one is not', async () => {
  const { readConvertReply } = await import('../api/_proxim')
  expect(readConvertReply({ success: true, fundingRail: 'naira_va', status: 'converting', convertedNgn: 1500, feeNgn: 15, totalUsd: 0.98, orderId: 'o1', withdrawalId: 'w1' })).toEqual({ converting: true, fundingRail: 'naira_va', convertedNgn: 1500, feeNgn: 15, totalUsd: 0.98, orderId: 'o1', withdrawalId: 'w1' })
  expect(readConvertReply({ success: true, status: 'completed', totalUsd: 5 }).converting).toBe(false)
  expect(readConvertReply({ success: true, converted: true, totalUsd: 5, conversions: [] }).converting).toBe(false)
})

test('a 422 that names the field only in its message still gives the field', async () => {
  mockFetch(422, { success: false, error: 'person.id_expiry_date is required' })
  const e = await proximRequest('/global/accounts', { method: 'POST', body: {} }).catch(x => x) as ProximError
  expect(e.fields).toEqual(['person.id_expiry_date'])
})

test('409 idempotency_in_progress waits and asks again with the same key, so a double tap is never a second payment', async () => {
  process.env.PROXIM_INFLIGHT_RETRY_MS = '0'
  let n = 0
  const keys: string[] = []
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    keys.push((init.headers as Record<string, string>)['Idempotency-Key'])
    n += 1
    return n < 3
      ? new Response(JSON.stringify({ success: false, code: 'idempotency_in_progress', error: 'Still running' }), { status: 409, headers: { 'content-type': 'application/json' } })
      : new Response(JSON.stringify({ success: true, reference: 'r1' }), { status: 200, headers: { 'content-type': 'application/json', 'idempotency-replayed': 'true' } })
  }) as unknown as typeof fetch
  const r = await proximRequest<{ reference: string }>('/transfers', { method: 'POST', body: { amountUsdc: 1 }, idempotencyKey: 'idem_double_tap_1' })
  expect(r.data.reference).toBe('r1')
  expect(keys).toEqual(['idem_double_tap_1', 'idem_double_tap_1', 'idem_double_tap_1'])
  delete process.env.PROXIM_INFLIGHT_RETRY_MS
})

test('opening an account: a rail that says it is down is never retried, and its Retry-After is passed on', async () => {
  process.env.PROXIM_BUSY_RETRY_MS = '0'
  mockFetch(503, { success: false, code: 'partner_rail_temporarily_unavailable', error: 'down' }, { 'retry-after': '120' })
  await expect(proximRequest('/global/accounts', { method: 'POST', body: { userId: 1, currency: 'GBP' } })).rejects.toMatchObject({ status: 503, code: 'partner_rail_temporarily_unavailable', retryAfterSeconds: 120 })
  expect(calls.length).toBe(1)
})

test('opening an account: a busy partner waits at least its Retry-After, and a long one is handed back instead of held open', async () => {
  process.env.PROXIM_BUSY_RETRY_MS = '0'
  mockFetch(503, { success: false, error: 'busy' }, { 'retry-after': '60' })
  await expect(proximRequest('/global/accounts', { method: 'POST', body: { userId: 1, currency: 'GBP' } })).rejects.toMatchObject({ status: 503, retryAfterSeconds: 60 })
  expect(calls.length).toBe(1)
  calls = []
  const t = Date.now()
  mockFetch(503, { success: false, error: 'busy' }, { 'retry-after': '1' })
  await expect(proximRequest('/global/accounts', { method: 'POST', body: { userId: 1, currency: 'GBP' } })).rejects.toMatchObject({ status: 503 })
  expect(calls.length).toBe(3)
  expect(Date.now() - t).toBeGreaterThanOrEqual(1900)
  delete process.env.PROXIM_BUSY_RETRY_MS
})

test('statements are asked for only for currencies Proxim lists as active', async () => {
  const { statementCurrencies } = await import('../api/_proxim-balance')
  expect(statementCurrencies([
    { currency: 'USD', status: 'active' }, { currency: 'GBP', status: 'pending' }, { currency: 'eur' }, { currency: 'CAD', status: 'closed' },
    { currency: 'USD', status: 'active' }, { currency: 'USC', status: 'active' }, { currency: 'NGN', status: 'Active' }, { currency: 'AED', status: 'suspended' },
  ])).toEqual(['USD', 'EUR', 'NGN'])
  expect(statementCurrencies(null)).toEqual([])
})

test('a conversion Proxim is reviewing, or that waits for a compliance answer, is told apart and is never read as done', async () => {
  const { readConvertReply } = await import('../api/_proxim')
  expect(readConvertReply({ success: true, status: 'completed', converted: 5 })).toMatchObject({ converting: false })
  expect(readConvertReply({ success: true, status: 'pending', inReview: true, settlementRoute: 'base_usc_bridge' })).toMatchObject({ converting: true, inReview: true, settlementRoute: 'base_usc_bridge' })
  expect(readConvertReply({ success: true, status: 'pending', inReview: true, actionNeeded: true })).toMatchObject({ converting: true, actionNeeded: true })
})

test('the balance reply\'s pending conversions are read safely: clean currencies, flags and the request they wait for', async () => {
  const { readPendingConversions } = await import('../api/_proxim-balance')
  const out = readPendingConversions([
    { transferId: 't1', currency: 'eur', amountMajor: 120, amountUsd: 127.5, status: 'processing', inReview: true, actionNeeded: true, rfiId: 'rfi_9', rfiDueAt: '2026-12-31T00:00:00Z', rfiDescription: 'Source of funds' },
    { currency: 'USD', amountUsd: '10', status: 'pending' },
    { currency: 'EURO', amountUsd: 5 },
    'junk',
  ])
  expect(out).toHaveLength(2)
  expect(out[0]).toMatchObject({ currency: 'EUR', amountUsd: 127.5, inReview: true, actionNeeded: true, rfiId: 'rfi_9' })
  expect(out[1]).toMatchObject({ currency: 'USD', amountUsd: 10, inReview: false, actionNeeded: false })
  expect(readPendingConversions(undefined)).toEqual([])
})

const NOW = 1_800_000_000
const signV2 = (raw: string, t: number, key = KEY) =>
  `t=${t},v1=${crypto.createHmac('sha256', crypto.createHash('sha256').update(key.trim()).digest('hex')).update(`${t}.${raw}`).digest('hex')}`

test('webhook signature V2: the timestamp is part of what is signed, and a stale or altered delivery is refused', () => {
  const raw = '{"id":"wh_1","event":"deposit.completed"}'
  expect(verifyProximWebhookV2(Buffer.from(raw), signV2(raw, NOW), KEY, NOW)).toBe(true)
  expect(verifyProximWebhookV2(Buffer.from(raw), signV2(raw, NOW - 299), KEY, NOW)).toBe(true)
  expect(verifyProximWebhookV2(Buffer.from(raw), signV2(raw, NOW - 301), KEY, NOW)).toBe(false)
  expect(verifyProximWebhookV2(Buffer.from(raw), signV2(raw, NOW + 301), KEY, NOW)).toBe(false)
  // the same body signed for another moment, or a body changed by a byte, does not pass
  const sig = signV2(raw, NOW)
  expect(verifyProximWebhookV2(Buffer.from(raw + ' '), sig, KEY, NOW)).toBe(false)
  expect(verifyProximWebhookV2(Buffer.from(raw), sig.replace(`t=${NOW}`, `t=${NOW + 1}`), KEY, NOW)).toBe(false)
  expect(verifyProximWebhookV2(Buffer.from(raw), signV2(raw, NOW, 'prx_test_other'), KEY, NOW)).toBe(false)
  expect(verifyProximWebhookV2(Buffer.from(raw), undefined, KEY, NOW)).toBe(false)
  expect(verifyProximWebhookV2(Buffer.from(raw), 't=abc,v1=zz', KEY, NOW)).toBe(false)
})

test('a V2 header is the only check while it is present; the older signature is used only when there is no V2 header', () => {
  const raw = '{"event":"payout.completed"}'
  const legacy = sign(raw)
  expect(verifyProximDelivery(Buffer.from(raw), { legacy }, KEY, NOW)).toBe(true)
  expect(verifyProximDelivery(Buffer.from(raw), { v2: signV2(raw, NOW), legacy: 'bad' }, KEY, NOW)).toBe(true)
  // a captured body-only signature cannot be paired with a stale or forged V2 header
  expect(verifyProximDelivery(Buffer.from(raw), { v2: signV2(raw, NOW - 3600), legacy }, KEY, NOW)).toBe(false)
  expect(verifyProximDelivery(Buffer.from(raw), { v2: 't=1,v1=' + '0'.repeat(64), legacy }, KEY, NOW)).toBe(false)
})

test('a rotated whsec_ secret signs V2 too', () => {
  process.env.PROXIM_WEBHOOK_SECRET = 'whsec_rotated123'
  try {
    const raw = '{"event":"developer.ping"}'
    const v1 = crypto.createHmac('sha256', 'whsec_rotated123').update(`${NOW}.${raw}`).digest('hex')
    expect(verifyProximWebhookV2(Buffer.from(raw), `t=${NOW},v1=${v1}`, KEY, NOW)).toBe(true)
  } finally { delete process.env.PROXIM_WEBHOOK_SECRET }
})
