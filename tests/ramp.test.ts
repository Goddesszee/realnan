import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'
import { phaseLabel, isFinalPhase } from '../src/lib/naira-ramp'
import { signedInCookie } from './_signed-in'

// In-memory stand-in for Upstash Redis.
const store = new Map<string, unknown>()
const lists = new Map<string, string[]>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown) => { store.set(k, v); return 'OK' },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  incrbyfloat: async (k: string, v: number) => { const n = Number(store.get(k) ?? 0) + v; store.set(k, n); return n },
  expire: async () => 1,
  sadd: async () => 1,
  lpush: async (k: string, v: string) => { lists.set(k, [v, ...(lists.get(k) ?? [])]); return 1 },
  ltrim: async () => 'OK',
  lrange: async (k: string) => lists.get(k) ?? [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))

const { handleProximOfframp, phaseOf, setIdentityCheckForTests } = await import('../api/_proxim-offramp')
const realFetch = globalThis.fetch
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const REAL_FUNDING = '0x1111111111111111111111111111111111111111'

let signedIn = true
let funding: Record<string, unknown> = {}
let status = 'awaiting_funding'
let upstream: Array<{ method: string; url: string; body?: Record<string, unknown> }> = []

beforeEach(() => {
  store.clear(); lists.clear(); upstream = []; status = 'awaiting_funding'; signedIn = true
  setIdentityCheckForTests(async () => 'verified')
  process.env.PROXIM_API_KEY = 'prx_live_abc123'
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
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY; setIdentityCheckForTests(null) })

function call(query: Record<string, string>, body?: unknown) {
  const res = { code: 0, body: undefined as { error?: string; order?: { id: string; phase: string; receiveAddress: string; amountToTransfer: string; network: string }; orders?: unknown[] } | undefined, status(c: number) { res.code = c; return res }, json(b: never) { res.body = b; return res }, setHeader() {} }
  const req = { query, body, method: body === undefined ? 'GET' : 'POST', headers: { 'x-forwarded-for': '9.9.9.9', ...(signedIn ? { cookie: signedInCookie(store, [ME]) } : {}) } }
  return handleProximOfframp(req as never, res as never).then(() => res)
}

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

const seed = (o: Record<string, unknown>) => {
  const order = { id: 'offramp_1', address: ME.toLowerCase(), status: 'processing', phase: 'processing', network: 'arc', receiveAddress: '', validUntil: '', amountToTransfer: '20.000000', amountUsdc: '20',
    naira: '30200', rate: '1510', institution: '058', bankName: 'GTBank', accountLast4: '6789', accountName: 'Ada Okafor', paymentReference: null, createdAt: 1, updatedAt: 1, ...o }
  store.set('proxim:payout:offramp_1', JSON.stringify(order)); lists.set(`proxim:payout:wallet:${ME.toLowerCase()}`, ['offramp_1'])
}

describe('payouts belong to the signed-in owner of the wallet', () => {
  test('a stranger, or nobody signed in, can neither read nor start a payout for a wallet address', async () => {
    seed({})
    signedIn = false
    expect((await call({ action: 'orders', address: ME })).code).toBe(401)
    expect((await call({ action: 'order', id: 'offramp_1', address: ME })).code).toBe(401)
    expect((await call({ action: 'create' }, { address: ME, institution: '058', accountIdentifier: '0123456789', amountUsdc: 20 })).code).toBe(401)
    signedIn = true
    // signed in, but asking about a wallet that is not on the account
    const other = '0x0000000000000000000000000000000000000002'
    expect((await call({ action: 'orders', address: other })).code).toBe(403)
    expect((await call({ action: 'create' }, { address: other, institution: '058', accountIdentifier: '0123456789', amountUsdc: 20 })).code).toBe(403)
    expect(upstream.filter(u => u.url.endsWith('/offramp/bank-transfer'))).toHaveLength(0)
  })
})

describe('a payout paid from the wallet', () => {
  const body = { address: ME, institution: '058', accountIdentifier: '0123456789', bankName: 'GTBank', amountUsdc: 20 }
  test('creates an order with no userId, so Proxim debits nobody and gives a funding address', async () => {
    const r = await call({ action: 'create' }, body)
    expect(r.code).toBe(200)
    expect(r.body?.order?.receiveAddress).toBe(REAL_FUNDING)
    expect(r.body?.order?.phase).toBe('awaiting_deposit')
    expect(Number(r.body?.order?.amountToTransfer)).toBe(20)
    const sent = upstream.find(u => u.url.endsWith('/offramp/bank-transfer'))
    expect(sent?.body).not.toHaveProperty('userId')
    expect(sent?.body).not.toHaveProperty('pin')
  })
  test('does not start a payout until the identity check is passed', async () => {
    setIdentityCheckForTests(async () => 'not_verified')
    const r = await call({ action: 'create' }, body)
    expect(r.code).toBe(403)
    expect((r.body as { code?: string }).code).toBe('kyc_required')
    expect(upstream.some(u => u.url.endsWith('/offramp/bank-transfer'))).toBe(false)
  })
  test('does not start a payout when the identity check cannot be read', async () => {
    setIdentityCheckForTests(async () => 'unknown')
    expect((await call({ action: 'create' }, body)).code).toBe(503)
    expect(upstream.some(u => u.url.endsWith('/offramp/bank-transfer'))).toBe(false)
  })
  test('refuses an order that did not come back as awaiting funding, or that points at a burn address', async () => {
    funding = { ...funding, mode: 'executed' }
    expect((await call({ action: 'create' }, body)).code).toBe(502)
    funding = { success: true, mode: 'awaiting_funding', orderId: 'offramp_2', fundingAddress: '0x000000000000000000000000000000000000dEaD', fundingChain: 'ARC', fundingAmountUsdc: 20 }
    expect((await call({ action: 'create' }, body)).code).toBe(502)
  })
  test('refuses to ask the wallet for more than the person agreed to', async () => {
    funding = { ...funding, fundingAmountUsdc: 25 }
    expect((await call({ action: 'create' }, body)).code).toBe(502)
  })
  test('accepts the partner asking for a little more than the quote, and tells the wallet exactly what to send', async () => {
    funding = { ...funding, fundingAmountUsdc: 20.6 }
    const r = await call({ action: 'create' }, body)
    expect(r.code).toBe(200)
    expect(r.body.order.amountToTransfer).toBe('20.600000')
  })
})

describe('following a payout', () => {
  test('only the owner can read it and the state comes from Proxim', async () => {
    seed({})
    expect((await call({ action: 'order', id: 'offramp_1', address: '0x0000000000000000000000000000000000000001' })).code).toBe(403)
    expect((await call({ action: 'order', id: 'offramp_1', address: ME })).body?.order?.phase).toBe('processing')
    status = 'completed'
    expect((await call({ action: 'order', id: 'offramp_1', address: ME })).body?.order?.phase).toBe('paid')
  })

  test('the list shows only initials of the account holder', async () => {
    seed({ status: 'completed', phase: 'paid' })
    const r = await call({ action: 'orders', address: ME })
    expect(r.body?.orders?.length).toBe(1)
    expect((r.body?.orders?.[0] as { accountName: string }).accountName).toBe('Ada O.')
  })
})

describe('finding the bank from an account number', () => {
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } })
  test('one smart-resolve call answers with the verified match, its risk level and the holder name', async () => {
    const seen: Array<{ url: string; body: Record<string, unknown> }> = []
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      seen.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : {} })
      if (String(url).endsWith('/naira/banks/smart-resolve')) return json({ success: true, matches: [{ bankCode: '058', bankName: 'GTBank', accountName: 'ADA OKAFOR', fraudCheck: { riskLevel: 'caution', reasons: ['new account'] } }], candidates: [{ bankCode: '044', bankName: 'Access' }, { bankCode: '058' }] })
      return json({ success: true })
    }) as unknown as typeof fetch
    const ok = await call({ action: 'detect' }, { accountIdentifier: '0123456789', institutions: ['044', '058', '057'] })
    expect(ok.code).toBe(200)
    // One call, never a loop over banks, and the `institutions` the old screen sent are ignored.
    expect(seen.filter(c => c.url.includes('/naira/banks/')).length).toBe(1)
    expect(seen[0].body).toEqual({ accountNumber: '0123456789', maxProbe: 4 })
    expect(ok.body).toMatchObject({ matches: [{ institution: '058', accountName: 'ADA OKAFOR', bankName: 'GTBank', fraudLevel: 'caution', fraudReasons: ['new account'] }] })
    // A candidate that is already a match is not listed twice.
    expect((ok.body as unknown as { candidates: unknown[] }).candidates).toEqual([{ institution: '044', bankName: 'Access' }])
    // The verified match counts for its bank.
    expect((await call({ action: 'rates', institution: '058' })).body).toMatchObject({ lookOk: 1, lookBad: 0 })
    expect((await call({ action: 'detect' }, { accountIdentifier: '123' })).code).toBe(400)
  })
  test('nothing verified gives the candidate banks; a failed call is an empty answer, never an error', async () => {
    globalThis.fetch = (async (url: string) => String(url).endsWith('/smart-resolve') ? json({ success: true, matches: [], candidates: [{ code: '057', name: 'Zenith' }] }) : json({ success: true })) as unknown as typeof fetch
    expect((await call({ action: 'detect' }, { accountIdentifier: '0123456789' })).body).toMatchObject({ matches: [], candidates: [{ institution: '057', bankName: 'Zenith' }] })
    globalThis.fetch = (async () => json({ success: false, error: 'busy' }, 503)) as unknown as typeof fetch
    const down = await call({ action: 'detect' }, { accountIdentifier: '0123456789' })
    expect(down.code).toBe(200)
    expect(down.body).toMatchObject({ matches: [], candidates: [] })
  })
  test('the manual bank pick still uses the single-bank lookup', async () => {
    const urls: string[] = []
    globalThis.fetch = (async (url: string) => { urls.push(String(url)); return json({ success: true, accountName: 'ADA OKAFOR' }) }) as unknown as typeof fetch
    expect((await call({ action: 'verify' }, { institution: '058', accountIdentifier: '0123456789' })).body).toMatchObject({ accountName: 'ADA OKAFOR' })
    expect(urls.some(u => u.endsWith('/naira/banks/resolve'))).toBe(true)
    expect(urls.some(u => u.includes('smart-resolve'))).toBe(false)
  })
})

describe('bank success rate', () => {
  test('it answers with counts for one bank or all banks, and refuses an odd bank code', async () => {
    const one = await call({ action: 'rates', institution: '058' })
    expect(one.code).toBe(200)
    expect(one.body).toMatchObject({ ok: 0, bad: 0 })
    expect((await call({ action: 'rates' })).code).toBe(200)
    expect((await call({ action: 'rates', institution: 'bad code!' })).code).toBe(400)
    // The monitor asks for every bank at once; with no tallies yet it is simply empty.
    const all = await call({ action: 'rates', all: '1' })
    expect(all.code).toBe(200)
    expect(all.body).toMatchObject({ banks: {}, ok: 0, bad: 0 })
  })
})
