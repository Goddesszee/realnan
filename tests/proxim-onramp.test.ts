import { test, expect, mock, beforeEach, afterEach } from 'bun:test'

// In-memory stand-in for Upstash Redis.
const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown) => { store.set(k, v); return 'OK' },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  expire: async () => 1,
  lpush: async () => 1,
  ltrim: async () => 'OK',
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))

const { handleProximOnramp, phaseOf } = await import('../api/_proxim-onramp')
const realFetch = globalThis.fetch
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
let upstream: string[] = []
let statusWord = 'pending'

beforeEach(() => {
  store.clear(); upstream = []; statusWord = 'pending'
  process.env.PROXIM_API_KEY = 'prx_test_abc123'
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    upstream.push(`${init?.method ?? 'GET'} ${url}`)
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/onramp/bank-transfer')) return json({ success: true, orderId: 'onramp_test_1', status: 'pending', estimatedUsdc: 3.29, rate: 1520, virtualAccount: { bankName: 'B', accountNumber: '9009876543', accountName: 'N', amountNgn: 5000, expiresAt: new Date(Date.now() + 3600_000).toISOString() } })
    if (url.includes('/onramp/status/')) return json({ success: true, order: { id: 'onramp_test_1', status: statusWord, amountUsdc: 3.29 } })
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

test('create validates address and amount limits before calling Proxim', async () => {
  expect((await call({ action: 'create' }, { address: 'nope', amountNgn: 5000 })).body?.code).toBe('bad_address')
  expect((await call({ action: 'create' }, { address: ME, amountNgn: 10 })).body?.code).toBe('amount_too_small')
  expect((await call({ action: 'create' }, { address: ME, amountNgn: 9_000_000 })).body?.code).toBe('amount_too_large')
  expect(upstream.length).toBe(0)
})

test('create stores the order; only its owner can read it; paid state comes from Proxim', async () => {
  const c = await call({ action: 'create' }, { address: ME, amountNgn: 5000 })
  expect(c.code).toBe(200); expect(c.body?.order?.accountNumber).toBe('9009876543')
  expect(upstream.some(u => u.startsWith('POST') && u.endsWith('/onramp/bank-transfer'))).toBe(true)

  const other = await call({ action: 'order', id: 'onramp_test_1', address: '0x0000000000000000000000000000000000000001' })
  expect(other.code).toBe(404)
  expect((await call({ action: 'order', id: 'onramp_test_1', address: ME })).body?.order?.phase).toBe('awaiting_payment')

  statusWord = 'completed'
  expect((await call({ action: 'order', id: 'onramp_test_1', address: ME })).body?.order?.phase).toBe('paid')
})

test('rate limit: 6th order for one address in an hour is refused', async () => {
  for (let i = 0; i < 5; i++) expect((await call({ action: 'create' }, { address: ME, amountNgn: 5000 })).code).toBe(200)
  expect((await call({ action: 'create' }, { address: ME, amountNgn: 5000 })).code).toBe(429)
})
