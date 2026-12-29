import { test, expect, beforeEach, afterEach, mock } from 'bun:test'

const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  expire: async () => 1,
  del: async (k: string) => { store.delete(k); return 1 },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
  getdel: async (k: string) => { const v = store.get(k) ?? null; store.delete(k); return v },
  incrbyfloat: async (k: string, by: number) => { const n = Number(store.get(k) ?? 0) + by; store.set(k, n); return n },
  decr: async (k: string) => { const n = Number(store.get(k) ?? 0) - 1; store.set(k, n); return n },
  lpush: async () => 1,
  ltrim: async () => 'OK',
  lrange: async () => [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { createAccountWithdrawal } = await import('../api/_proxim-offramp')

const realFetch = globalThis.fetch
let calls: Array<{ url: string; init: RequestInit }> = []

function mockProxim(withdraw: { status: number; body: unknown }) {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/naira/banks/resolve')) return json(200, { accountName: 'ZARA FATOLU' })
    if (url.endsWith('/offramp/rates')) return json(200, { offRampRate: 1500 })
    if (url.endsWith('/transfers')) return json(200, { success: true })
    if (url.endsWith('/payouts/naira') || url.endsWith('/naira/virtual-account/withdraw')) return json(withdraw.status, withdraw.body)
    return json(404, {})
  }) as unknown as typeof fetch
}
beforeEach(() => { calls = []; store.clear(); process.env.PROXIM_API_KEY = 'prx_live_abc123'; process.env.PROXIM_VA_WITHDRAW = 'on' })
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY; delete process.env.PROXIM_VA_WITHDRAW })

// Each test gets its own attempt reference: tests in one process may share a fake store, and one attempt reaches Proxim only once.
let n = 0
const attempt = () => `attempt${String(++n).padStart(10, '0')}`
const base = { address: '0x1111111111111111111111111111111111111111', userId: -104281, pin: '482910', institution: '058', account: '0123456789', bankName: 'GTBank', amountNgn: 15000 }

test('is on by default, and PROXIM_VA_WITHDRAW=off asks Proxim for nothing', async () => {
  process.env.PROXIM_VA_WITHDRAW = 'off'
  mockProxim({ status: 200, body: {} })
  const out = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(out.ok).toBe(false)
  expect(calls.length).toBe(0)
})

test('naira in the dedicated naira account is paid with its own withdraw route, one idempotency key per attempt', async () => {
  mockProxim({ status: 200, body: { success: true, reference: 'wd_77', status: 'processing' } })
  const out = await createAccountWithdrawal({ ...base, attempt: 'a1b2c3d4e5f60718' + String(++n) })
  expect(out.ok).toBe(true)
  const send = calls.find(c => c.url.endsWith('/naira/virtual-account/withdraw'))!
  expect(JSON.parse(String(send.init.body))).toMatchObject({ userId: -104281, amountNgn: 15000, bankCode: '058', accountNumber: '0123456789', accountName: 'ZARA FATOLU', pin: '482910' })
  expect(JSON.parse(String(send.init.body))).not.toHaveProperty('preferRail')
  expect(calls.some(c => c.url.endsWith('/payouts/naira') || c.url.endsWith('/offramp/bank-transfer'))).toBe(false)
  expect((send.init.headers as Record<string, string>)['Idempotency-Key']).toBe(`vaw_nan_-104281_a1b2c3d4e5f60718${n}`)
  if (out.ok) { expect(out.order.id.startsWith('vawd_')).toBe(true); expect(out.order.phase).toBe('processing'); expect(out.order.network).toBe('ngn'); expect(out.order.paymentReference).toBe('wd_77'); expect(out.order.accountLast4).toBe('6789') }
})

test('a reply with no status is shown as processing, never as paid', async () => {
  mockProxim({ status: 200, body: { success: true } })
  const out = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(out.ok && out.order.phase).toBe('processing')
})

test('a reply that says success false is refused', async () => {
  mockProxim({ status: 200, body: { success: false } })
  expect((await createAccountWithdrawal({ ...base, attempt: attempt() })).ok).toBe(false)
})

test('under the smallest amount is refused before Proxim moves anything', async () => {
  mockProxim({ status: 200, body: {} })
  const out = await createAccountWithdrawal({ ...base, amountNgn: 200, attempt: attempt() })
  expect(out.ok).toBe(false)
  expect(calls.some(c => c.url.endsWith('/payouts/naira'))).toBe(false)
})

test('wrong PIN and short balance get plain messages', async () => {
  mockProxim({ status: 403, body: { success: false, code: 'invalid_pin', error: 'Invalid PIN' } })
  const wrong = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(wrong.ok === false && wrong.error).toBe('That PIN is not right.')
  mockProxim({ status: 400, body: { success: false, code: 'insufficient_balance', error: 'Insufficient balance' } })
  const empty = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(empty.ok === false && empty.error).toBe('Your naira account does not hold enough for this payout.')
})

test('a 401 from Proxim on the payout is a wrong PIN, not "temporarily unavailable"', async () => {
  mockProxim({ status: 401, body: { success: false, code: 'unauthorized', error: 'Unauthorized' } })
  const out = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(out.ok).toBe(false)
  if (!out.ok) { expect(out.code).toBe('bad_pin'); expect(out.error).toBe('That PIN is not right.') }
})

test('a refusal about our own key is still "unavailable", and a 403 shows its own reason', async () => {
  mockProxim({ status: 401, body: { success: false, code: 'invalid_api_key', error: 'revoked' } })
  const key = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(!key.ok && key.status).toBe(503)
  mockProxim({ status: 403, body: { success: false, code: 'account_frozen', error: 'This account is frozen.' } })
  const frozen = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(!frozen.ok && frozen.error).toBe('This account is frozen.')
})

test('NAN takes its 0.6% first by a transfer, then pays from the naira with no markup', async () => {
  mockProxim({ status: 200, body: { success: true, reference: 'wd_5', status: 'processing' } })
  const out = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(out.ok).toBe(true)
  const order = calls.filter(c => /\/(transfers|naira\/virtual-account\/withdraw)$/.test(c.url)).map(c => c.url.split('/api/v1')[1])
  expect(order).toEqual(['/transfers', '/naira/virtual-account/withdraw'])
  // 0.6% of N15,000 is N90, which is $0.06 at N1,500 to the dollar
  expect(JSON.parse(String(calls.find(c => c.url.endsWith('/transfers'))!.init.body))).toMatchObject({ fromUserId: -104281, toAddress: '0xCF81a5B4D6b205B6Ba805b418388e388513eF9C2', amountUsdc: 0.06 })
  expect(JSON.parse(String(calls.find(c => c.url.endsWith('/naira/virtual-account/withdraw'))!.init.body))).not.toHaveProperty('markupBps')
})

test('the developer own account pays no fee and sends no markup', async () => {
  mockProxim({ status: 200, body: { success: true, reference: 'wd_6', status: 'processing' } })
  const out = await createAccountWithdrawal({ ...base, ownerAccount: true, attempt: attempt() })
  expect(out.ok).toBe(true)
  expect(calls.some(c => c.url.endsWith('/transfers'))).toBe(false)
  expect(JSON.parse(String(calls.find(c => c.url.endsWith('/naira/virtual-account/withdraw'))!.init.body))).not.toHaveProperty('markupBps')
})

test('a payout Proxim refuses gives the fee back as credit', async () => {
  mockProxim({ status: 422, body: { success: false, code: 'invalid_recipient', error: 'Check the account' } })
  await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(store.get(`nanfee:credit:${base.userId}`)).toBe(60_000)
})

test('when the fee cannot be covered by a transfer it rides on the payout as markup, and a refused markup stops the payout', async () => {
  let sent = 0
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/naira/banks/resolve')) return json(200, { accountName: 'ZARA FATOLU' })
    if (url.endsWith('/offramp/rates')) return json(200, { offRampRate: 1500 })
    if (url.endsWith('/transfers')) return json(400, { success: false, code: 'insufficient_balance', error: 'Insufficient balance' })
    if (url.endsWith('/payouts/naira')) {
      sent++
      return JSON.parse(String(init.body)).markupBps ? json(403, { success: false, code: 'markup_not_allowed', error: 'markupBps is not allowed for this key' }) : json(200, { success: true, reference: 'wd_1', status: 'processing' })
    }
    return json(404, {})
  }) as unknown as typeof fetch
  const out = await createAccountWithdrawal({ ...base, attempt: attempt() })
  expect(out.ok).toBe(false)
  expect(!out.ok && out.code).toBe('nan_fee_unavailable')
  expect(sent).toBe(1)
})
