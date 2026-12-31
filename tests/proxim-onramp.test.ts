import { test, expect, mock, beforeEach, afterEach } from 'bun:test'

// In-memory stand-in for Upstash Redis.
const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown) => { store.set(k, v); return 'OK' },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  expire: async () => 1,
  incrbyfloat: async (k: string, v: number) => { const n = Number(store.get(k) ?? 0) + v; store.set(k, n); return n },
  lpush: async () => 1,
  ltrim: async () => 'OK',
  lrange: async () => [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))

const { handleProximOnramp, phaseOf, createAccountOnramp, readAccountOnramp } = await import('../api/_proxim-onramp')
const realFetch = globalThis.fetch
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
let upstream: string[] = []
let statusWord = 'pending'
let expiredFlag = false
let extraOrder: Record<string, unknown> = {}
let extraCreate: Record<string, unknown> = {}

beforeEach(() => {
  store.clear(); upstream = []; statusWord = 'pending'; expiredFlag = false; extraOrder = {}; extraCreate = {}
  process.env.PROXIM_API_KEY = 'prx_live_abc123'
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    upstream.push(`${init?.method ?? 'GET'} ${url}`)
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/onramp/bank-transfer')) return json({ success: true, orderId: 'onramp_test_1', status: 'pending', estimatedUsdc: 3.29, rate: 1520, ...extraCreate, virtualAccount: { bankName: 'B', accountNumber: '9009876543', accountName: 'N', amountNgn: 5000, expiresAt: new Date(Date.now() + 3600_000).toISOString() } })
    if (url.includes('/onramp/status/')) return json({ success: true, ...(expiredFlag ? { expired: true } : {}), order: { id: 'onramp_test_1', status: statusWord, amountUsdc: 3.29, ...extraOrder } })
    return json({ success: true, onRampRate: 1525 })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY })

function call(query: Record<string, string>, body?: unknown) {
  const res = { code: 0, body: undefined as { code?: string; order?: { accountNumber?: string; phase?: string } } | undefined, status(c: number) { res.code = c; return res }, json(b: unknown) { res.body = b; return res }, setHeader() {} }
  const req = { query, body, method: body === undefined ? 'GET' : 'POST', headers: { 'x-forwarded-for': '1.2.3.4' } }
  return handleProximOnramp(req as never, res as never).then(() => res)
}

test('phaseOf maps partner words', () => {
  expect(phaseOf('completed')).toBe('paid'); expect(phaseOf('pending')).toBe('awaiting_payment')
  expect(phaseOf('expired')).toBe('expired'); expect(phaseOf('failed')).toBe('failed')
})

test('the open create route is retired: orders come from a signed-in account', async () => {
  const r = await call({ action: 'create' }, { address: ME, amountNgn: 5000 })
  expect(r.code).toBe(410); expect(r.body?.code).toBe('use_account')
  expect(upstream.length).toBe(0)
})

test('an account order checks the amount limits before calling Proxim', async () => {
  const small = await createAccountOnramp({ address: ME, userId: -104281, amountNgn: 10 })
  const big = await createAccountOnramp({ address: ME, userId: -104281, amountNgn: 9_000_000 })
  expect(small.ok === false && small.code).toBe('amount_too_small'); expect(big.ok === false && big.code).toBe('amount_too_large')
  expect(upstream.length).toBe(0)
})

test('an account order is credited to the person (userId), only its owner can read it, and paid comes from Proxim', async () => {
  const c = await createAccountOnramp({ address: ME, userId: -104281, amountNgn: 5000 })
  expect(c.ok).toBe(true)
  expect(c.ok && c.order.accountNumber).toBe('9009876543')
  const sent = upstream.find(u => u.startsWith('POST') && u.endsWith('/onramp/bank-transfer'))
  expect(sent).toBeDefined()
  expect((await readAccountOnramp('onramp_test_1', '0x0000000000000000000000000000000000000001'))).toBeNull()
  expect((await readAccountOnramp('onramp_test_1', ME))?.phase).toBe('awaiting_payment')
  statusWord = 'completed'
  expect((await readAccountOnramp('onramp_test_1', ME))?.phase).toBe('paid')
})

test('rate limit: the 11th order for one account in an hour is refused', async () => {
  for (let i = 0; i < 10; i++) expect((await createAccountOnramp({ address: ME, userId: -104281, amountNgn: 5000 })).ok).toBe(true)
  const last = await createAccountOnramp({ address: ME, userId: -104281, amountNgn: 5000 })
  expect(last.ok === false && last.status).toBe(429)
})

test('every terminal status word, and expired:true, stops the order for good: it is never asked about again', async () => {
  for (const [word, phase] of [['completed', 'paid'], ['failed', 'failed'], ['error', 'failed'], ['expired', 'expired'], ['cancelled', 'expired']] as const) {
    store.clear(); upstream = []; statusWord = 'pending'
    await createAccountOnramp({ address: ME, userId: -104281, amountNgn: 5000 })
    statusWord = word
    expect((await readAccountOnramp('onramp_test_1', ME))?.phase).toBe(phase)
    const asked = upstream.filter(u => u.includes('/onramp/status/')).length
    // Done: reading it again does not call Proxim.
    expect((await readAccountOnramp('onramp_test_1', ME))?.phase).toBe(phase)
    expect(upstream.filter(u => u.includes('/onramp/status/')).length).toBe(asked)
  }
  // `expired: true` ends an order that is still waiting for the naira, even when the status word has not changed.
  store.clear(); upstream = []; statusWord = 'pending'
  await createAccountOnramp({ address: ME, userId: -104281, amountNgn: 5000 })
  expiredFlag = true
  expect((await readAccountOnramp('onramp_test_1', ME))?.phase).toBe('expired')
  const asked = upstream.filter(u => u.includes('/onramp/status/')).length
  await readAccountOnramp('onramp_test_1', ME)
  expect(upstream.filter(u => u.includes('/onramp/status/')).length).toBe(asked)
})

test('the name the naira must come from is kept and shown, and a failed order carries Proxim\'s reason', async () => {
  extraCreate = { requiredSenderName: 'Ada Okafor', thirdPartyAllowed: false }
  const c = await createAccountOnramp({ address: ME, userId: -104281, amountNgn: 5000 })
  expect(c.ok && (c.order as { requiredSenderName?: string }).requiredSenderName).toBe('ADA OKAFOR')
  statusWord = 'rejected'; extraOrder = { failureReason: 'Sender name does not match <b>the account holder</b>' }
  const o = await readAccountOnramp('onramp_test_1', ME) as { phase?: string; partnerReason?: string; requiredSenderName?: string }
  expect(o.phase).toBe('failed')
  expect(o.requiredSenderName).toBe('ADA OKAFOR')
  expect(o.partnerReason).toContain('Sender name does not match')
  expect(o.partnerReason).not.toMatch(/[<>]/)
})
