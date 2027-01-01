import { signedInCookie } from './_signed-in'
import { afterEach, beforeEach, expect, mock, test } from 'bun:test'
import crypto from 'crypto'
import { Readable } from 'stream'
import { UNAVAILABLE_ACCOUNT_CURRENCIES } from '../src/lib/account-currencies'

// The global naira account is paused in the app (src/lib/account-currencies.ts). These tests cover how it behaves when it is open.
UNAVAILABLE_ACCOUNT_CURRENCIES.length = 0

const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  incrbyfloat: async (k: string, by: number) => { const n = Number(store.get(k) ?? 0) + by; store.set(k, n); return n },
  decr: async (k: string) => { const n = Number(store.get(k) ?? 0) - 1; store.set(k, n); return n },
  expire: async () => 1,
  del: async (k: string) => { store.delete(k); return 1 },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
  getdel: async (k: string) => { const v = store.get(k) ?? null; store.delete(k); return v },
  sadd: async (k: string, ...v: string[]) => { const set = (store.get(k) as Set<string>) ?? new Set<string>(); v.forEach(x => set.add(x)); store.set(k, set); return v.length },
  smembers: async (k: string) => [...((store.get(k) as Set<string>) ?? [])],
  lpush: async () => 1,
  ltrim: async () => 'OK',
  lrange: async () => [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { handleProximCustomer } = await import('../api/_proxim-customer')
const { handleProximWebhook } = await import('../api/_proxim-webhook')
const { proximRequest, isMoneyMoving, ProximError } = await import('../api/_proxim')
const { readFiatPockets, readFiatBalances, readWalletTransactions } = await import('../api/_proxim-balance')

const realFetch = globalThis.fetch
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const KEY = 'prx_live_abc123'
let calls: Array<{ method: string; url: string; headers: Record<string, string>; body?: Record<string, unknown> }> = []
let balance: Record<string, unknown> = {}
let respond: (url: string, init?: RequestInit) => Response | null = () => null
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  store.clear(); calls = []; respond = () => null; store.set(`cardfee:credit:${ME.toLowerCase()}:acct`, 10_000_000)
  process.env.PROXIM_API_KEY = KEY
  balance = { success: true, userId: -777, onchainUsdc: 4, totalUsd: 1004, totalNgn: 1_500_000, fiatHoldingUsd: 1000, nairaVaBalanceNgn: 250000, usdToNgnRate: 1500,
    fiatBalances: [{ currency: 'USD', available: 1000, pending: 0, accountType: 'personal', accountRail: 'global' }, { currency: 'NGN', available: 250000, pending: 0, accountType: 'personal', accountRail: 'naira_only' }] }
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', url, headers: (init?.headers ?? {}) as Record<string, string>, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const custom = respond(url, init); if (custom) return custom
    if (url.endsWith('/wallets')) return json({ success: true, userId: -777, addresses: { arc: '0x2222222222222222222222222222222222222222' } }, 201)
    if (url.split('?')[0].endsWith('/wallets/-777/balance')) return json(balance)
    if (url.includes('/global/accounts/-777') && !url.includes('statements')) return json({ success: true, accounts: [{ currency: 'USC', status: 'active' }, { currency: 'USD', status: 'active', accountNumber: '111' }] })
    if (url.endsWith('/offramp/rates')) return json({ success: true, offRampRate: 1500 })
    if (url.endsWith('/naira/banks/resolve')) return json({ success: true, accountName: 'ADA OKAFOR' })
    return json({ success: true })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY; delete process.env.PROXIM_VA_WITHDRAW })

function call(body: Record<string, unknown>) {
  const res = { code: 0, body: undefined as Record<string, unknown> | undefined, status(c: number) { res.code = c; return res }, json(b: never) { res.body = b; return res }, setHeader() {} }
  return handleProximCustomer({ method: 'POST', body, headers: { cookie: signedInCookie(store, [ME]) } } as never, res as never).then(() => res)
}
const activate = async () => (await call({ action: 'activate', address: ME, pin: '4829' })).body?.token as string

test('balance returns the unified portfolio and never asks for a statement of a non-fiat code (USC)', async () => {
  const token = await activate()
  const r = await call({ action: 'balance', address: ME, token })
  expect(r.code).toBe(200)
  const p = r.body?.portfolio as Record<string, unknown>
  expect(p).toMatchObject({ totalUsd: 1004, totalNgn: 1_500_000, usdToNgnRate: 1500, fiatHoldingUsd: 1000, nairaVaBalanceNgn: 250000 })
  expect((p.fiatBalances as Array<Record<string, unknown>>)[1]).toEqual({ currency: 'NGN', available: 250000, pending: 0, accountType: 'personal', accountRail: 'naira_only' })
  expect(r.body?.arcUsdc).toBe(4)
  const statementUrls = calls.filter(c => c.url.includes('/statements')).map(c => c.url)
  // This month, then five earlier months, so older deposits stay in History. Only the dollar account has one, and never a USC one.
  expect(statementUrls.length).toBe(6); expect(statementUrls.every(u => u.includes('currency=USD'))).toBe(true)
  expect(new Set(statementUrls).size).toBe(6)
  expect(calls.some(c => c.url.includes('currency=USC'))).toBe(false)
})

test('pockets of one currency add up, and a pocket keeps its rail and account type', () => {
  expect(readFiatBalances([{ currency: 'NGN', available: 100 }, { currency: 'ngn', available: 50.5 }])).toEqual({ NGN: 150.5 })
  expect(readFiatPockets([{ currency: 'USD', available: 5, pending: 2, accountType: 'business', accountRail: 'global' }])).toEqual([{ currency: 'USD', available: 5, pending: 2, accountType: 'business', accountRail: 'global' }])
})

test('the unified transaction list shows the source amount and currency, and rows it cannot read are dropped', () => {
  const rows = readWalletTransactions({ transactions: [
    { id: 't1', createdAt: '2026-12-20T10:00:00Z', type: 'deposit', amountUsdc: 33.333333333333333333, sourceCurrency: 'NGN', sourceAmount: 50000, senderName: 'A B' },
    { id: 't2', createdAt: '2026-12-21T10:00:00Z', direction: 'out', type: 'payout', amountUsdc: 10 },
    { id: 't3', createdAt: 'nope', type: 'deposit', amountUsdc: 1 },
    { id: 't4', createdAt: '2026-12-21T10:00:00Z', amountUsdc: 1 },
  ] })
  expect(rows).toHaveLength(2)
  expect(rows[0]).toMatchObject({ id: 't1', code: 'NGN', amount: 50000, kind: 'credit', from: 'A B' })
  expect(rows[1]).toMatchObject({ id: 't2', code: 'USD', amount: 10, kind: 'debit' })
})

test('a linked, read-only account shows balances but every outbound action is refused before Proxim is asked', async () => {
  const token = await activate()
  balance = { ...balance, linkedIdentity: true }
  expect((await call({ action: 'balance', address: ME, token })).body?.readOnly).toBe(true)
  const before = calls.length
  const r = await call({ action: 'move', address: ME, token, amountUsdc: 5, pin: '4829', attemptId: 'a1b2c3d4e5f60718' })
  expect(r.code).toBe(403); expect(r.body?.code).toBe('linked_read_only')
  expect(calls.length).toBe(before)
  balance = { ...balance, linkedIdentity: false }
  await call({ action: 'balance', address: ME, token })
  expect((await call({ action: 'move', address: ME, token, amountUsdc: 5, pin: '4829', attemptId: 'a1b2c3d4e5f60718' })).code).not.toBe(403)
})

test('held naira in the dedicated naira account is paid with its own withdraw route, never /offramp or /payouts/naira', async () => {
  process.env.PROXIM_VA_WITHDRAW = 'on'
  const token = await activate()
  const r = await call({ action: 'naira-withdraw', address: ME, token, institution: '058', accountIdentifier: '0123456789', bankName: 'GTBank', amountNgn: 5000, pin: '4829', attemptId: 'a1b2c3d4e5f60718' })
  expect(r.code).toBe(200)
  const w = calls.find(c => c.url.endsWith('/naira/virtual-account/withdraw'))
  expect(w?.body).toMatchObject({ userId: -777, amountNgn: 5000, bankCode: '058', accountNumber: '0123456789' })
  expect(calls.some(c => c.url.endsWith('/payouts/naira'))).toBe(false)
  expect(w?.headers['Idempotency-Key']).toBe('vaw_nan_-777_a1b2c3d4e5f60718')
  expect(calls.some(c => c.url.includes('/offramp/bank-transfer'))).toBe(false)
  expect(JSON.stringify(calls.map(c => c.body))).not.toContain('customerId')
})

test('naira held in a global NGN account is paid through the same route with the held-fiat rail named', async () => {
  process.env.PROXIM_VA_WITHDRAW = 'on'
  balance = { ...balance, fiatBalances: [{ currency: 'NGN', available: 90000, pending: 0, accountType: 'personal', accountRail: 'global' }] }
  respond = url => (url.endsWith('/payouts/naira') ? json({ success: true, reference: 'gp_ref_1', status: 'processing' }) : null)
  const token = await activate()
  const r = await call({ action: 'naira-withdraw', address: ME, token, institution: '058', accountIdentifier: '0123456789', bankName: 'GTBank', amountNgn: 5000, pin: '4829', attemptId: 'b1b2c3d4e5f60718' })
  expect(r.code).toBe(200)
  const pay = calls.find(c => c.url.endsWith('/payouts/naira') && c.method === 'POST')
  expect(pay?.body).toMatchObject({ userId: -777, amountNgn: 5000, preferRail: 'global_held_fiat' })
  expect(pay?.headers['Idempotency-Key']).toBe('vaw_nan_-777_b1b2c3d4e5f60718')
  expect(calls.some(c => c.url.endsWith('/global/payouts') || c.url.endsWith('/naira/virtual-account/withdraw'))).toBe(false)
  // The order is kept under the payout reference, so the webhook can update it.
  expect(store.get('proxim:vawref:gp_ref_1')).toBeTruthy()
})

test('a payout bigger than everything held in naira is stopped before it reaches Proxim', async () => {
  process.env.PROXIM_VA_WITHDRAW = 'on'
  const token = await activate()
  const r = await call({ action: 'naira-withdraw', address: ME, token, institution: '058', accountIdentifier: '0123456789', bankName: 'GTBank', amountNgn: 900000, pin: '4829', attemptId: 'c1b2c3d4e5f60718' })
  expect(r.code).toBe(402); expect(r.body?.code).toBe('insufficient_balance')
  expect(calls.some(c => c.url.endsWith('/payouts/naira'))).toBe(false)
})

test('USDC payout: no customerId, an Idempotency-Key, autoConvert only when asked, and 202 bridge_settling is "try again", not a failure', async () => {
  const token = await activate()
  respond = url => (url.endsWith('/offramp/bank-transfer') ? json({ success: false, code: 'bridge_settling', error: 'Converting held fiat' }, 202) : null)
  const r = await call({ action: 'naira-payout', address: ME, token, institution: '058', accountIdentifier: '0123456789', bankName: 'GTBank', amountUsdc: 10, pin: '4829', autoConvert: true, attemptId: 'd1b2c3d4e5f60718' })
  expect(r.code).toBe(202); expect(r.body?.code).toBe('bridge_settling'); expect(r.body?.retryAfterSeconds).toBe(20)
  const sent = calls.find(c => c.url.endsWith('/offramp/bank-transfer'))
  expect(sent?.body).toMatchObject({ userId: -777, amountUsdc: 10, autoConvert: true })
  expect(sent?.body).not.toHaveProperty('customerId')
  expect(sent?.headers['Idempotency-Key']).toBe('ngn_nan_-777_d1b2c3d4e5f60718')
  calls = []
  respond = () => null
  await call({ action: 'naira-payout', address: ME, token, institution: '058', accountIdentifier: '0123456789', bankName: 'GTBank', amountUsdc: 10, pin: '4829', attemptId: 'e1b2c3d4e5f60718' })
  expect(calls.find(c => c.url.endsWith('/offramp/bank-transfer'))?.body).not.toHaveProperty('autoConvert')
})

test('a 422 names the missing field and says not to retry; an identity that already exists can be linked by email code', async () => {
  const token = await activate()
  respond = url => (url.endsWith('/global/accounts') ? json({ success: false, code: 'validation_failed', error: 'Missing details', validations: [{ field: 'person.id_expiry_date', message: 'required' }] }, 422) : null)
  const r = await call({ action: 'global-account-open', address: ME, token, agree: true, currency: 'AED' })
  expect(r.code).toBe(422)
  expect(r.body?.validations).toEqual(['person.id_expiry_date']); expect(r.body?.retry).toBe(false)
  expect(String(r.body?.error)).toContain('person.id_expiry_date')
  respond = url => (url.endsWith('/global/kyc') ? json({ success: false, code: 'identity_already_exists', error: 'exists', canLinkWithOtp: true }, 409) : null)
  const k = await call({ action: 'global-kyc-submit', address: ME, token, countryCode: 'NG', firstName: 'Ada', lastName: 'Okafor', email: 'a@b.co', phoneNumber: '+2348012345678', dateOfBirth: '1992-04-12', address1: '1 A St', city: 'Lagos', state: 'Lagos', postalCode: '100001', idType: 'international_passport', idNumber: 'A12345678' })
  if (k.code === 409) { expect(k.body?.code).toBe('identity_already_exists'); expect(k.body?.canLinkWithOtp).toBe(true) }
})

test('every money-moving path Proxim lists carries an Idempotency-Key', async () => {
  for (const p of ['/transfers', '/offramp/bank-transfer', '/onramp/bank-transfer', '/global/payouts', '/global/accounts', '/global/cards/issue', '/global/cards/c1/topup', '/global/cards/c1/unload', '/wallets/-1/convert', '/savings/deposit', '/savings/withdraw', '/capital/orders', '/capital/orders/o1/confirm', '/capital/orders/o1/withdraw', '/naira/virtual-account', '/naira/virtual-account/withdraw', '/payouts/naira', '/bridge/transfer', '/checkout/sessions', '/invoices']) {
    expect(isMoneyMoving('POST', p)).toBe(true)
  }
  expect(isMoneyMoving('POST', '/global/payouts/quote')).toBe(false)
  await proximRequest('/wallets/-5/convert', { method: 'POST', body: {} })
  expect(calls.at(-1)?.headers['Idempotency-Key']).toMatch(/^[A-Za-z0-9._:-]{8,128}$/)
})

test('a 202 bridge_settling from Proxim becomes a retryable error carrying the wait', async () => {
  respond = () => json({ success: false, code: 'bridge_settling', error: 'x', retryAfterSeconds: 25 }, 202)
  let err: unknown
  try { await proximRequest('/transfers', { method: 'POST', body: {} }) } catch (e) { err = e }
  expect(err).toBeInstanceOf(ProximError); expect((err as InstanceType<typeof ProximError>).code).toBe('bridge_settling'); expect((err as InstanceType<typeof ProximError>).retryAfterSeconds).toBe(25)
})

// ── webhook ──
const sign = (raw: string) => crypto.createHmac('sha256', crypto.createHash('sha256').update(KEY).digest('hex')).update(raw).digest('hex')
function hook(body: Record<string, unknown>, h: Record<string, string> = {}) {
  const raw = JSON.stringify(body)
  const req = Object.assign(Readable.from([Buffer.from(raw)]), { method: 'POST', headers: { 'x-proxim-signature': sign(raw), 'x-proxim-delivery': String(body.id), 'x-proxim-event': String(body.event), ...h } })
  const res = { code: 0, body: undefined as unknown, status(c: number) { res.code = c; return res }, json(b: unknown) { res.body = b; return res } }
  return handleProximWebhook(req as never, res as never).then(() => res)
}
const envelope = (event: string, data: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ id: `wh_${crypto.randomUUID().slice(0, 12)}`, event, environment: 'live', timestamp: new Date().toISOString(), data, ...extra })

test('webhook: a deposit marks the account as changed, and the same delivery is handled once', async () => {
  const e = envelope('deposit.completed', { userId: -777, externalId: 'x', currency: 'NGN', amount: 5000, rail: 'naira_virtual_account', reference: 'dep_1' })
  expect((await hook(e)).code).toBe(200)
  expect(Number(store.get('proxim:changed:-777'))).toBeGreaterThan(0)
  store.delete('proxim:changed:-777')
  const again = await hook(e)
  expect(again.code).toBe(200); expect((again.body as { duplicate?: boolean }).duplicate).toBe(true)
  expect(store.has('proxim:changed:-777')).toBe(false)
})

test('webhook: a first delivery older than 5 minutes is refused, but a retry or a replay of an old event is accepted', async () => {
  const old = new Date(Date.now() - 10 * 60_000).toISOString()
  expect((await hook(envelope('deposit.completed', { userId: -777 }, { timestamp: old }), { 'x-proxim-attempt': '1' })).code).toBe(400)
  expect((await hook(envelope('deposit.completed', { userId: -777 }, { timestamp: old }), { 'x-proxim-attempt': '4' })).code).toBe(200)
  expect((await hook(envelope('deposit.completed', { userId: -777 }, { timestamp: old }), { 'x-proxim-attempt': '1', 'x-proxim-replay': 'true' })).code).toBe(200)
})

test('webhook: a payout from held naira is moved to the state Proxim signed, and a failed one says failed', async () => {
  process.env.PROXIM_VA_WITHDRAW = 'on'
  respond = url => (url.endsWith('/payouts/naira') ? json({ success: true, reference: 'gp_ref_9' }) : null)
  balance = { ...balance, fiatBalances: [{ currency: 'NGN', available: 90000, pending: 0, accountType: 'personal', accountRail: 'global' }] }
  const token = await activate()
  const paid = await call({ action: 'naira-withdraw', address: ME, token, institution: '058', accountIdentifier: '0123456789', bankName: 'GTBank', amountNgn: 5000, pin: '4829', attemptId: 'f1b2c3d4e5f60718' })
  const id = (paid.body?.order as { id: string }).id
  expect((paid.body?.order as { phase: string }).phase).toBe('processing')
  expect((await hook(envelope('payout.completed', { userId: -777, reference: 'gp_ref_9', status: 'completed' }))).code).toBe(200)
  expect((JSON.parse(String(store.get(`proxim:payout:${id}`))) as { phase: string }).phase).toBe('paid')
  const second = await call({ action: 'naira-withdraw', address: ME, token, institution: '058', accountIdentifier: '0123456789', bankName: 'GTBank', amountNgn: 5000, pin: '4829', attemptId: 'f2b2c3d4e5f60718' })
  respond = () => null
  const id2 = (second.body?.order as { id: string }).id
  store.set('proxim:vawref:gp_ref_9', id2)
  await hook(envelope('payout.failed', { userId: -777, reference: 'gp_ref_9', status: 'failed', refunded: true }))
  expect((JSON.parse(String(store.get(`proxim:payout:${id2}`))) as { phase: string }).phase).toBe('failed')
})

test('the changes question needs no call to Proxim', async () => {
  const token = await activate()
  const before = calls.length
  store.set('proxim:changed:-777', '1234')
  const r = await call({ action: 'changes', address: ME, token })
  expect(r.code).toBe(200); expect(r.body?.at).toBe(1234)
  expect(calls.length).toBe(before)
})

test('fixing a missing detail sends only that detail with PATCH, and resubmit only when asked', async () => {
  const token = await activate()
  const r = await call({ action: 'global-kyc-patch', address: ME, token, idDocument: { expiryDate: '2032-01-10' }, resubmit: true })
  expect(r.code).toBe(200)
  const p = calls.find(x => x.url.endsWith('/global/kyc') && x.method === 'PATCH')
  expect(p?.body).toEqual({ userId: -777, idDocument: { expiryDate: '2032-01-10' }, resubmit: true })
  calls = []
  expect((await call({ action: 'global-kyc-patch', address: ME, token, idDocument: { expiryDate: 'soon' } })).code).toBe(400)
  expect((await call({ action: 'global-kyc-patch', address: ME, token })).code).toBe(400)
  expect(calls.length).toBe(0)
})

test('a business detail is patched on the business account only', async () => {
  const token = await activate()
  expect((await call({ action: 'business-kyb-patch', address: ME, token, phoneNumber: '+2348012345678' })).code).toBe(400)
})

test('webhook: a rotated whsec_ secret verifies, and the default key still does', async () => {
  const { verifyProximWebhook } = await import('../api/_proxim')
  const raw = JSON.stringify({ id: 'wh_1', event: 'deposit.completed' })
  const whsec = 'whsec_test_secret_123'
  const signed = crypto.createHmac('sha256', whsec).update(raw).digest('hex')
  expect(verifyProximWebhook(raw, signed)).toBe(false)
  process.env.PROXIM_WEBHOOK_SECRET = whsec
  try {
    expect(verifyProximWebhook(raw, signed)).toBe(true)
    expect(verifyProximWebhook(raw, sign(raw))).toBe(true)
    expect(verifyProximWebhook(raw + ' ', signed)).toBe(false)
  } finally { delete process.env.PROXIM_WEBHOOK_SECRET }
})

test('the one-time naira transfer sends the USDC to the person\'s own wallet, not into a Proxim balance', async () => {
  const token = await activate()
  calls = []
  respond = url => (url.endsWith('/onramp/bank-transfer') ? json({ success: true, orderId: 'onramp_9', status: 'awaiting_payment', estimatedUsdc: 3.4, rate: 1470, virtualAccount: { bankName: 'Wema', accountNumber: '0123456789', accountName: 'Proxim', amountNgn: 5000, expiresAt: '2099-01-01T00:00:00Z' } }) : null)
  const r = await call({ action: 'onramp-create', address: ME, token, amountNgn: 5000 })
  expect(r.code).toBe(200)
  const sent = calls.find(c => c.url.endsWith('/onramp/bank-transfer'))
  expect(sent?.body).toEqual({ userId: -777, amountNgn: 5000, recipientAddress: ME, markupBps: 60 })
  expect((r.body?.order as { accountNumber: string }).accountNumber).toBe('0123456789')
})

test('a zero naira pocket never hides naira held in the dedicated naira account', async () => {
  balance = { ...balance, nairaVaBalanceNgn: 4900, fiatBalances: [{ currency: 'USD', available: 0, pending: 0, accountType: 'personal', accountRail: 'global' }, { currency: 'NGN', available: 0, pending: 0, accountType: 'personal', accountRail: 'global' }] }
  const token = await activate()
  const r = await call({ action: 'balance', address: ME, token })
  expect((r.body?.byCurrency as Record<string, number>).NGN).toBe(4900)
  expect((r.body?.fiatHeld as Record<string, number>).NGN).toBe(4900)
})

test('a send that Proxim refuses for held dollars converts the dollars it names, then sends once more', async () => {
  const token = await activate()
  calls = []
  let first = true
  respond = url => {
    if (url.endsWith('/transfers') && first) { first = false; return json({ success: false, code: 'insufficient_balance', error: 'Insufficient balance (on-chain USDC) to cover transfer ($1.30). Your funds are currently held in local fiat (USD 0.99). Pass autoConvert: true' }, 400) }
    return null
  }
  const r = await call({ action: 'net-withdraw', address: ME, token, chain: 'Arc', destinationAddress: ME, amountUsdc: '1.30', pin: '4829', attemptId: 'm1b2c3d4e5f60718' })
  expect(r.code).toBe(200)
  expect(calls.find(c => c.url.endsWith('/wallets/-777/convert'))?.body).toMatchObject({ currency: 'USD', amountMajor: 0.99 })
  expect(calls.filter(c => c.url.endsWith('/transfers')).length).toBe(2)
})

test('the personal view of an owner-linked account leaves out business-tagged pockets', async () => {
  const token = await activate()
  balance = { ...balance, fiatBalances: [{ currency: 'USD', available: 1000, pending: 0, accountType: 'business', accountRail: 'global' }, { currency: 'NGN', available: 250000, pending: 0, accountType: 'personal', accountRail: 'naira_only' }] }
  const { scopePockets } = await import('../api/_proxim-balance')
  const kept = readFiatPockets(scopePockets(balance.fiatBalances, 'personal'))
  expect(kept.map(p => p.currency)).toEqual(['NGN'])
  expect(readFiatPockets(scopePockets(balance.fiatBalances, 'business')).map(p => p.currency)).toEqual(['USD'])
  expect(token).toBeTruthy()
})

test('a balance read is served from the saved one until money moves or Proxim reports a change, and `fresh` always reads again', async () => {
  const token = await activate()
  const reads = () => calls.filter(c => c.url.split('?')[0].endsWith('/wallets/-777/balance')).length
  calls = []
  await call({ action: 'balance', address: ME, token })
  const first = reads()
  expect(first).toBe(1)
  await call({ action: 'balance', address: ME, token })
  expect(reads()).toBe(first)
  await call({ action: 'balance', address: ME, token, fresh: true })
  expect(reads()).toBe(first + 1)
  // Money moving drops the saved balance, so the next read is new.
  await call({ action: 'net-withdraw', address: ME, token, chain: 'Arc', destinationAddress: '0x0000000000000000000000000000000000000001', amountUsdc: '5', pin: '4829', attemptId: 'z1b2c3d4e5f60718' })
  await call({ action: 'balance', address: ME, token })
  expect(reads()).toBe(first + 2)
  // A change reported by Proxim also drops it.
  store.set('proxim:changed:-777', Date.now() + 1000)
  await call({ action: 'balance', address: ME, token })
  expect(reads()).toBe(first + 3)
})

test('settle moves what the partner holds to the person\'s own wallet, with no PIN and a destination the request cannot change', async () => {
  const token = await activate()
  calls = []
  const r = await call({ action: 'settle', address: ME, token, toAddress: '0x9999999999999999999999999999999999999999' })
  expect(r.code).toBe(200)
  expect(r.body?.settled).toBe(4)
  // Held dollars and naira are converted first (only the documented fields), then everything on Arc goes to the wallet.
  const conv = calls.filter(c => c.url.endsWith('/wallets/-777/convert'))
  expect(conv.map(c => (c.body as { currency: string }).currency).sort()).toEqual(['NGN', 'USD'])
  const sent = calls.find(c => c.url.endsWith('/transfers'))
  expect(sent?.body).toMatchObject({ fromUserId: -777, toAddress: ME, amountUsdc: 4 })
  expect(sent?.body).not.toHaveProperty('pin')
  expect(sent?.headers['Idempotency-Key']).toContain('settle_nan_-777_400_')
})

test('settle takes an account fee that is due out of the money first, then moves the rest to the wallet', async () => {
  const token = await activate()
  const { newSub } = await import('../api/_acct-fees')
  store.set(`cardfee:credit:${ME.toLowerCase()}:acct`, 0)
  store.set('acctsub:personal:-777:USD', JSON.stringify(newSub({ gid: -777, address: ME, kind: 'personal', currency: 'USD', now: Date.parse('2026-11-10T00:00:00Z'), monthlyMicro: 2_500_000 })))
  calls = []
  const r = await call({ action: 'settle', address: ME, token })
  expect(r.code).toBe(200)
  const transfers = calls.filter(c => c.url.endsWith('/transfers')).map(c => c.body)
  expect(transfers).toHaveLength(2)
  expect(transfers[0]).toMatchObject({ fromUserId: -777, amountUsdc: 2.5, narration: 'NAN fee' })
  expect(transfers[1]).toMatchObject({ fromUserId: -777, toAddress: ME, amountUsdc: 1.5 })
  expect(r.body?.settled).toBe(1.5)
  // the account is paid up: a second settle takes no fee
  const saved = JSON.parse(String(store.get('acctsub:personal:-777:USD'))) as { status: string; lastChargedCycle?: string }
  expect(saved.status).toBe('active')
  expect(saved.lastChargedCycle).toBe('2026-12')
})

test('settle leaves money alone while a payment is funding itself from the wallet', async () => {
  const token = await activate()
  await call({ action: 'settle-hold', address: ME, token })
  calls = []
  const r = await call({ action: 'settle', address: ME, token })
  expect(r.body).toMatchObject({ settled: 0, reason: 'payment_in_progress' })
  expect(calls.some(c => c.url.endsWith('/transfers'))).toBe(false)
})

test('settle sends nothing when the partner holds less than the smallest amount worth moving', async () => {
  const token = await activate()
  balance = { ...balance, onchainUsdc: 0.2, fiatBalances: [{ currency: 'USD', available: 0.4, pending: 0, accountType: 'personal', accountRail: 'global' }] }
  calls = []
  const r = await call({ action: 'settle', address: ME, token })
  expect(r.body).toMatchObject({ settled: 0, reason: 'nothing_to_move' })
  expect(calls.some(c => c.url.endsWith('/transfers') || c.url.endsWith('/convert'))).toBe(false)
})

test('a business account with no business wallet is left where it is until the wallet exists', async () => {
  const token = await activate()
  await call({ action: 'activate', address: ME, pin: '4829', accountKind: 'business', token })
  calls = []
  const r = await call({ action: 'settle', address: ME, token, accountKind: 'business' })
  expect(r.body).toMatchObject({ settled: 0, reason: 'no_business_wallet' })
  expect(calls.some(c => c.url.endsWith('/transfers'))).toBe(false)
})

test('account and identity events never throw, whoever they are for, and unrelated events are ignored', async () => {
  const { pushAccountEvent } = await import('../api/_proxim-webhook')
  for (const e of ['account.ready', 'kyc.approved', 'kyb.rejected', 'kyc.naira.verified', 'kyc.naira.declined', 'card.transaction', 'deposit.completed']) {
    await expect(pushAccountEvent(e, { data: { userId: -424242, currency: 'USD' } }, 'wh_t1')).resolves.toBeUndefined()
  }
  await expect(pushAccountEvent('account.ready', null, 'wh_t2')).resolves.toBeUndefined()
})

const balanceUrls = () => calls.filter(c => /\/wallets\/-777\/balance/.test(c.url)).map(c => c.url)

test('a latest-figure balance read asks Proxim to read the money again; a plain one does not', async () => {
  const token = await activate()
  calls = []
  await call({ action: 'balance', address: ME, token, fresh: true })
  expect(balanceUrls().some(u => u.endsWith('/balance?refresh=true'))).toBe(true)
  calls = []; store.clear(); store.set(`cardfee:credit:${ME.toLowerCase()}:acct`, 10_000_000)
  const t2 = await activate()
  calls = []
  await call({ action: 'balance', address: ME, token: t2 })
  expect(balanceUrls().length).toBeGreaterThan(0)
  expect(balanceUrls().some(u => u.includes('refresh=true'))).toBe(false)
})

test('a change Proxim reported since the last read makes the next read ask Proxim to read again', async () => {
  const token = await activate()
  await call({ action: 'balance', address: ME, token })
  store.set('proxim:changed:-777', Date.now() + 5_000)
  calls = []
  await call({ action: 'balance', address: ME, token })
  expect(balanceUrls().some(u => u.endsWith('/balance?refresh=true'))).toBe(true)
  // the quick read stays quick: it never asks Proxim to refresh
  store.set('proxim:changed:-777', Date.now() + 9_000)
  calls = []
  await call({ action: 'balance', address: ME, token, quick: true })
  expect(balanceUrls().some(u => u.includes('refresh=true'))).toBe(false)
})

test('a stolen device token with someone else\'s sign-in cannot start a naira transfer or read its bank details for this wallet', async () => {
  const token = await activate()
  respond = url => (url.endsWith('/onramp/bank-transfer') ? json({ success: true, orderId: 'onramp_77', status: 'awaiting_payment', estimatedUsdc: 3.4, rate: 1470, virtualAccount: { bankName: 'Wema', accountNumber: '0123456789', accountName: 'N', amountNgn: 5000, expiresAt: new Date(Date.now() + 3600_000).toISOString() } }) : null)
  const mine = await call({ action: 'onramp-create', address: ME, token, amountNgn: 5000 })
  expect(mine.code).toBe(200)
  const other = '0x1111111111111111111111111111111111111111'
  const asOther = (body: Record<string, unknown>) => {
    const res = { code: 0, body: undefined as Record<string, unknown> | undefined, status(c: number) { res.code = c; return res }, json(b: never) { res.body = b; return res }, setHeader() {} }
    return handleProximCustomer({ method: 'POST', body, headers: { cookie: signedInCookie(store, [other], 'someone-else') } } as never, res as never).then(() => res)
  }
  calls = []
  const create = await asOther({ action: 'onramp-create', address: ME, token, amountNgn: 5000 })
  expect(create.code).toBe(401)
  const read = await asOther({ action: 'onramp-order', address: ME, token, id: 'onramp_77' })
  expect(read.code).toBe(401)
  expect(calls.length).toBe(0)
})

test('payout corridor status is a read of Proxim\'s partner availability and moves nothing', async () => {
  const token = await activate()
  respond = url => (url.endsWith('/global/corridors/status') ? json({ success: true, corridors: [{ currency: 'GBP', available: true }, { currency: 'AED', available: false, retryAfterSeconds: 600 }] }) : null)
  calls = []
  const r = await call({ action: 'payout-corridor-status', address: ME, token })
  expect(r.code).toBe(200)
  expect((r.body?.corridors as unknown[]).length).toBe(2)
  expect(calls.some(c => c.method === 'GET' && c.url.endsWith('/global/corridors/status'))).toBe(true)
  expect(calls.every(c => c.method === 'GET' || !/corridors/.test(c.url))).toBe(true)
})

test('a reused idempotency key is answered with a clear "nothing was sent, start again"', async () => {
  const token = await activate()
  respond = url => (url.endsWith('/onramp/bank-transfer') ? json({ success: false, code: 'idempotency_key_reused', error: 'Idempotency key reused with a different request.' }, 409) : null)
  const r = await call({ action: 'onramp-create', address: ME, token, amountNgn: 5000 })
  expect(r.code).toBe(409)
  expect(r.body?.code).toBe('idempotency_key_reused')
})

test('a recipient report is made as this person, with a chosen reason, and only a real reason is accepted', async () => {
  const token = await activate()
  calls = []
  const bad = await call({ action: 'risk-report', address: ME, token, type: 'bank', bankCode: '058', accountNumber: '0123456789', category: 'made-up' })
  expect(bad.code).toBe(400); expect(calls.some(c => c.url.endsWith('/risk/report'))).toBe(false)
  const ok = await call({ action: 'risk-report', address: ME, token, type: 'bank', bankCode: '058', accountNumber: '0123456789', accountName: 'X Y', category: 'scam', description: 'Took my money and went quiet' })
  expect(ok.code).toBe(200)
  const sent = calls.find(c => c.url.endsWith('/risk/report'))
  expect(sent?.method).toBe('POST')
  expect(sent?.body).toMatchObject({ type: 'bank', bankCode: '058', accountNumber: '0123456789', category: 'scam', reporterUserId: -777 })
})

test('business categories and the email-link status are plain reads for the signed-in person', async () => {
  const token = await activate()
  calls = []
  await call({ action: 'business-categories', address: ME, token })
  await call({ action: 'kyc-link-status', address: ME, token })
  expect(calls.some(c => c.method === 'GET' && c.url.endsWith('/global/business-categories'))).toBe(true)
  expect(calls.some(c => c.method === 'GET' && c.url.endsWith('/kyc/link/status/-777'))).toBe(true)
})

test('settle turns each held currency worth $5 or more into USDC, leaves a smaller one held, and sends only to the person\'s own wallet', async () => {
  balance = { ...balance, onchainUsdc: 0, arcUsdc: 0, fiatBalances: [
    { currency: 'USD', available: 12, pending: 0, accountType: 'personal', accountRail: 'global' },
    { currency: 'EUR', available: 3, pending: 0, accountType: 'personal', accountRail: 'global' },
    { currency: 'GBP', available: 20, pending: 0, accountType: 'personal', accountRail: 'global' },
  ] }
  const token = await activate()
  let converted = false
  respond = url => {
    if (url.startsWith('https://open.er-api.com')) return json({ rates: { USD: 1, EUR: 0.9, GBP: 0.8 } })
    if (url.endsWith('/wallets/-777/convert')) { converted = true; balance = { ...balance, onchainUsdc: 37, arcUsdc: 37, fiatBalances: [{ currency: 'EUR', available: 3, pending: 0, accountType: 'personal', accountRail: 'global' }] }; return json({ success: true, converted: true }) }
    return null
  }
  calls = []
  const r = await call({ action: 'settle', address: ME, token })
  expect(r.code).toBe(200)
  const conv = calls.filter(c => c.url.endsWith('/wallets/-777/convert')).map(c => (c.body as { currency: string }).currency).sort()
  expect(conv).toEqual(['GBP', 'USD'])
  expect(converted).toBe(true)
  expect(r.body?.belowMinimum).toEqual(['EUR'])
  expect(r.body?.settled).toBe(37)
  expect(calls.find(c => c.url.endsWith('/transfers'))?.body).toMatchObject({ fromUserId: -777, toAddress: ME, amountUsdc: 37 })
})

test('webhook: a V2-signed delivery with a stale timestamp is refused on every attempt, and a fresh one is accepted', async () => {
  const v2Of = (raw: string, t: number) => `t=${t},v1=${crypto.createHmac('sha256', crypto.createHash('sha256').update(KEY).digest('hex')).update(`${t}.${raw}`).digest('hex')}`
  const send = (t: number, attempt: string) => {
    const body = envelope('deposit.completed', { userId: -778, reference: `v2_${t}_${attempt}` })
    const raw = JSON.stringify(body)
    const req = Object.assign(Readable.from([Buffer.from(raw)]), { method: 'POST', headers: { 'x-proxim-signature-v2': v2Of(raw, t), 'x-proxim-delivery': String(body.id), 'x-proxim-event': 'deposit.completed', 'x-proxim-attempt': attempt } })
    const res = { code: 0, body: undefined as unknown, status(c: number) { res.code = c; return res }, json(b: unknown) { res.body = b; return res } }
    return handleProximWebhook(req as never, res as never).then(() => res)
  }
  const nowS = Math.floor(Date.now() / 1000)
  expect((await send(nowS - 3600, '1')).code).toBe(400)
  expect((await send(nowS - 3600, '2')).code).toBe(400)
  expect((await send(nowS, '1')).code).toBe(200)
  expect((await send(nowS, '3')).code).toBe(200)
})
