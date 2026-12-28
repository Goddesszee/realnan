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
const { createCustodialPayout } = await import('../api/_proxim-offramp')

const realFetch = globalThis.fetch
let calls: Array<{ url: string; init: RequestInit }> = []

/** Answers each Proxim path the payout touches. */
function mockProxim(transfer: { status: number; body: unknown }) {
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/offramp/rates')) return json(200, { offRampRate: 1500 })
    if (url.endsWith('/naira/banks/resolve')) return json(200, { accountName: 'ZARA FATOLU' })
    if (url.endsWith('/transfers')) return json(200, { success: true })
    if (url.endsWith('/offramp/bank-transfer')) return json(transfer.status, transfer.body)
    return json(404, {})
  }) as unknown as typeof fetch
}
beforeEach(() => { calls = []; store.clear(); process.env.PROXIM_API_KEY = 'prx_live_abc123' })
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY })

const base = { address: '0x1111111111111111111111111111111111111111', userId: -104281, pin: '482910', institution: '058', account: '0123456789', bankName: 'GTBank', attempt: 'a1b2c3d4e5f60718' }

test('pays from the NAN balance: userId and PIN go to Proxim, the same attempt reuses one idempotency key', async () => {
  mockProxim({ status: 200, body: { orderId: 'ord_1', mode: 'executed', status: 'processing', estimatedNgn: 15000 } })
  const out = await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(out.ok).toBe(true)
  const send = calls.find(c => c.url.endsWith('/offramp/bank-transfer'))!
  const body = JSON.parse(String(send.init.body))
  expect(body.userId).toBe(-104281)
  expect(body.pin).toBe('482910')
  expect(body.amountUsdc).toBe(10)
  expect(body.accountName).toBe('ZARA FATOLU')
  expect((send.init.headers as Record<string, string>)['Idempotency-Key']).toBe('ngn_nan_-104281_a1b2c3d4e5f60718')
  if (out.ok) { expect(out.order.id).toBe('ord_1'); expect(out.order.receiveAddress).toBe(''); expect(out.order.accountLast4).toBe('6789') }
})

test('a payout under the smallest amount is refused before Proxim is asked to move anything', async () => {
  mockProxim({ status: 200, body: {} })
  const out = await createCustodialPayout({ ...base, amountNgn: 200 })
  expect(out.ok).toBe(false)
  expect(calls.some(c => c.url.endsWith('/offramp/bank-transfer'))).toBe(false)
})

test('a wrong PIN and an empty balance get plain messages', async () => {
  mockProxim({ status: 403, body: { success: false, code: 'invalid_pin', error: 'Invalid PIN' } })
  const wrong = await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(wrong.ok === false && wrong.error).toBe('That PIN is not right.')
  mockProxim({ status: 400, body: { success: false, code: 'insufficient_balance', error: 'Insufficient balance' } })
  const empty = await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(empty.ok === false && empty.error).toBe('Your Nαn balance is not enough for this payout.')
})

test('a reply that says awaiting_funding is never treated as paid', async () => {
  mockProxim({ status: 200, body: { orderId: 'ord_9', mode: 'awaiting_funding', status: 'awaiting_funding', fundingAddress: '0x2222222222222222222222222222222222222222' } })
  const out = await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(out.ok).toBe(false)
})

test('an executed order is never left in the waiting-for-deposit state', async () => {
  mockProxim({ status: 200, body: { orderId: 'ord_2', mode: 'executed' } })
  const out = await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(out.ok && out.order.phase).toBe('processing')
  mockProxim({ status: 200, body: { orderId: 'ord_3', mode: 'executed', status: 'completed' } })
  const done = await createCustodialPayout({ ...base, amountNgn: 15000, attempt: 'ffffffffffffffff' })
  expect(done.ok && done.order.phase).toBe('paid')
})

test('NAN takes its 0.6% first with a transfer to its own account, then sends the payout with no markup', async () => {
  mockProxim({ status: 200, body: { orderId: 'ord_4', mode: 'executed', status: 'processing' } })
  const out = await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(out.ok).toBe(true)
  const order = calls.filter(c => /\/(transfers|offramp\/bank-transfer)$/.test(c.url)).map(c => c.url.split('/api/v1')[1])
  expect(order).toEqual(['/transfers', '/offramp/bank-transfer'])
  // 0.6% of N15,000 is N90; at N1,500 to the dollar that is $0.06
  const fee = JSON.parse(String(calls.find(c => c.url.endsWith('/transfers'))!.init.body))
  expect(fee).toMatchObject({ fromUserId: -104281, toAddress: '0xCF81a5B4D6b205B6Ba805b418388e388513eF9C2', amountUsdc: 0.06 })
  expect(JSON.parse(String(calls.find(c => c.url.endsWith('/offramp/bank-transfer'))!.init.body))).not.toHaveProperty('markupBps')
})

test('the same attempt never pays the fee twice, and a payout Proxim refuses gives it back as credit', async () => {
  mockProxim({ status: 200, body: { orderId: 'ord_5', mode: 'executed', status: 'processing' } })
  await createCustodialPayout({ ...base, amountNgn: 15000 })
  calls = []
  await createCustodialPayout({ ...base, amountNgn: 15000 })
  expect(calls.filter(c => c.url.endsWith('/transfers')).length).toBe(0)
  mockProxim({ status: 422, body: { success: false, code: 'invalid_recipient', error: 'Check the account' } })
  await createCustodialPayout({ ...base, amountNgn: 15000, attempt: 'eeeeeeeeeeeeeeee' })
  expect(store.get(`nanfee:credit:${base.userId}`)).toBe(60_000)
})

test('the developer own account pays no NAN fee and a failed fee transfer stops the payout', async () => {
  mockProxim({ status: 200, body: { orderId: 'ord_6', mode: 'executed', status: 'processing' } })
  await createCustodialPayout({ ...base, amountNgn: 15000, ownerAccount: true })
  expect(calls.some(c => c.url.endsWith('/transfers'))).toBe(false)
  calls = []
  const inner = globalThis.fetch
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (url.endsWith('/transfers')) return new Response(JSON.stringify({ success: false, code: 'insufficient_balance', error: 'Insufficient balance' }), { status: 400, headers: { 'content-type': 'application/json' } })
    return inner(url, init)
  }) as unknown as typeof fetch
  const out = await createCustodialPayout({ ...base, amountNgn: 15000, attempt: 'dddddddddddddddd' })
  expect(out.ok).toBe(false)
  expect(calls.some(c => c.url.endsWith('/offramp/bank-transfer'))).toBe(false)
})
