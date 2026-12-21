import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'
import { phaseLabel, isFinalPhase } from '../src/lib/naira-ramp'

// In-memory stand-in for Upstash Redis.
const store = new Map<string, unknown>()
const lists = new Map<string, string[]>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown) => { store.set(k, v); return 'OK' },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  incrbyfloat: async (k: string, v: number) => { const n = Number(store.get(k) ?? 0) + v; store.set(k, n); return n },
  expire: async () => 1,
  lpush: async (k: string, v: string) => { lists.set(k, [v, ...(lists.get(k) ?? [])]); return 1 },
  ltrim: async () => 'OK',
  lrange: async (k: string) => lists.get(k) ?? [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))

const { handleProximOfframp, phaseOf } = await import('../api/_proxim-offramp')
const realFetch = globalThis.fetch
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const REAL_FUNDING = '0x1111111111111111111111111111111111111111'

let funding: Record<string, unknown> = {}
let status = 'awaiting_funding'
let upstream: Array<{ method: string; url: string; body?: Record<string, unknown> }> = []

beforeEach(() => {
  store.clear(); lists.clear(); upstream = []; status = 'awaiting_funding'
  process.env.PROXIM_API_KEY = 'prx_live_abc123'
  process.env.RAMP_KYC_FREE_USDC = '1000000'
  funding = { success: true, mode: 'awaiting_funding', orderId: 'offramp_1', fundingAddress: REAL_FUNDING, fundingChain: 'ARC', fundingAmountUsdc: 20, estimatedNgn: 30200, rate: 1510 }
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    upstream.push({ method: init?.method ?? 'GET', url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/offramp/rates')) return json({ success: true, offRampRate: 1510 })
    if (url.endsWith('/naira/banks/resolve')) return json({ success: true, accountName: 'ADA OKAFOR' })
    if (url.endsWith('/offramp/bank-transfer')) return json(funding)
    if (url.includes('/offramp/status/')) return json({ success: true, order: { id: 'offramp_1', status } })
    return json({ success: true })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY; delete process.env.RAMP_KYC_FREE_USDC })

function call(query: Record<string, string>, body?: unknown) {
  const res = { code: 0, body: undefined as { error?: string; order?: { id: string; phase: string; receiveAddress: string; amountToTransfer: string; sandbox: boolean; network: string }; orders?: unknown[] } | undefined, status(c: number) { res.code = c; return res }, json(b: never) { res.body = b; return res }, setHeader() {} }
  const req = { query, body, method: body === undefined ? 'GET' : 'POST', headers: { 'x-forwarded-for': '9.9.9.9' } }
  return handleProximOfframp(req as never, res as never).then(() => res)
}
const create = (extra: Record<string, unknown> = {}) => call({ action: 'create' }, { address: ME, institution: '058', bankName: 'GTBank', accountIdentifier: '0123456789', amountUsdc: 20, ...extra })

describe('payout status', () => {
  test('partner statuses become a few plain states', () => {
    expect(phaseOf('awaiting_funding')).toBe('awaiting_deposit')
    expect(phaseOf('pending')).toBe('awaiting_deposit')
    expect(phaseOf('funded')).toBe('processing')
    expect(phaseOf('processing')).toBe('processing')
    expect(phaseOf('completed')).toBe('paid')
    expect(phaseOf('refunded')).toBe('refunded')
    expect(phaseOf('failed')).toBe('failed')
    expect(phaseOf('expired')).toBe('expired')
  })
  test('only finished orders stop being followed', () => {
    expect(isFinalPhase('paid')).toBe(true)
    expect(isFinalPhase('failed')).toBe(true)
    expect(isFinalPhase('processing')).toBe(false)
    expect(phaseLabel('paid')).toContain('Paid')
  })
})

describe('creating a payout', () => {
  test('asks Proxim for a self-funded Arc order and saves it', async () => {
    const r = await create()
    expect(r.code).toBe(200)
    expect(r.body?.order?.receiveAddress).toBe(REAL_FUNDING)
    expect(r.body?.order?.network).toBe('arc')
    const post = upstream.find(u => u.url.endsWith('/offramp/bank-transfer'))
    expect(post?.body).toMatchObject({ amountUsdc: 20, bankCode: '058', accountNumber: '0123456789', accountName: 'ADA OKAFOR' })
    expect(post?.body && 'userId' in post.body).toBe(false)
  })

  test('a naira amount is rounded up to the cent in USDC', async () => {
    funding.fundingAmountUsdc = 3.32
    await call({ action: 'create' }, { address: ME, institution: '058', accountIdentifier: '0123456789', amountNgn: 5000 })
    expect(upstream.find(u => u.url.endsWith('/offramp/bank-transfer'))?.body?.amountUsdc).toBe(3.32)
  })

  test('refuses a live order that points at a burn address, the wrong chain, a different amount or another mode', async () => {
    for (const bad of [
      { fundingAddress: '0x000000000000000000000000000000000000dEaD' },
      { fundingAddress: '0x0000000000000000000000000000000000000000' },
      { fundingChain: 'BASE' },
      { fundingAmountUsdc: 25 },
      { mode: 'executed' },
      { fundingAddress: 'nope' },
    ]) {
      funding = { success: true, mode: 'awaiting_funding', orderId: 'offramp_1', fundingAddress: REAL_FUNDING, fundingChain: 'ARC', fundingAmountUsdc: 20, estimatedNgn: 30200, rate: 1510, ...bad }
      const r = await create()
      expect(r.code).toBe(502)
    }
  })

  test('a sandbox order may use the burn address but is flagged so no USDC is sent', async () => {
    process.env.PROXIM_API_KEY = 'prx_test_abc123'
    funding = { ...funding, sandbox: true, fundingAddress: '0x000000000000000000000000000000000000dEaD' }
    const r = await create()
    expect(r.code).toBe(200)
    expect(r.body?.order?.sandbox).toBe(true)
  })

  test('checks amount limits and the identity rule before calling Proxim', async () => {
    expect((await create({ amountUsdc: 0.1 })).code).toBe(400)
    expect((await create({ amountUsdc: 999_999 })).code).toBe(400)
    expect(upstream.some(u => u.url.endsWith('/offramp/bank-transfer'))).toBe(false)
    process.env.RAMP_KYC_FREE_USDC = '0'
    const r = await create()
    expect(r.code).toBe(403)
  })
})

describe('following a payout', () => {
  test('only the owner can read it and the state comes from Proxim', async () => {
    await create()
    expect((await call({ action: 'order', id: 'offramp_1', address: '0x0000000000000000000000000000000000000001' })).code).toBe(404)
    expect((await call({ action: 'order', id: 'offramp_1', address: ME })).body?.order?.phase).toBe('awaiting_deposit')
    status = 'completed'
    expect((await call({ action: 'order', id: 'offramp_1', address: ME })).body?.order?.phase).toBe('paid')
    expect((await call({ action: 'orders', address: ME })).body?.orders?.length).toBe(1)
  })
})
