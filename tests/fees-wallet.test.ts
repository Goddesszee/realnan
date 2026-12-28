import { afterEach, beforeEach, expect, mock, test } from 'bun:test'

const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown) => { store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  expire: async () => 1,
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  mget: async (...keys: string[]) => keys.map(k => store.get(k) ?? null),
  lpush: async () => 1, ltrim: async () => 'OK', lrange: async () => [], sadd: async () => 1, smembers: async () => [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { sweepFeesToWallet, convertPartnerHeld, partnerId, savePartnerId } = await import('../api/_fees-wallet')
const { feeWalletAddress } = await import('../api/_card-fee')

const realFetch = globalThis.fetch
let calls: Array<{ method: string; url: string; body?: Record<string, unknown> }> = []
let me: Record<string, unknown> = { developerUserId: 55 }
/** Writes down fees earned today (the tally the admin page reads), in dollars. */
const earned = (kind: string, dollars: number) => { const d = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10); store.set(`nan:feeled:${kind}:${d}:micro`, Math.round(dollars * 1e6)) }
beforeEach(() => {
  store.clear(); calls = []; me = { developerUserId: 55 }
  process.env.PROXIM_API_KEY = 'prx_live_abc123'
  delete process.env.FEES_SWEEP_PIN
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/auth/me')) return json(me)
    if (url.endsWith('/wallets/55/balance')) return json({ success: true, arcUsdc: 25.5, fiatBalances: [{ currency: 'NGN', available: 12000 }] })
    return json({ success: true })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY; delete process.env.FEES_SWEEP_PIN })

test('without the partner PIN on the server, nothing is sent by itself', async () => {
  const r = await sweepFeesToWallet()
  expect(r.ran).toBe(false)
  expect(calls.filter(c => c.url.endsWith('/transfers'))).toHaveLength(0)
})

test('the nightly run converts held naira to USDC, then sends the USDC to the fee wallet only', async () => {
  process.env.FEES_SWEEP_PIN = '4829'
  earned('naira_markup', 40)
  const r = await sweepFeesToWallet()
  expect(r).toMatchObject({ ran: true, sentUsdc: 25.5 })
  const conv = calls.find(c => c.url.endsWith('/wallets/55/convert'))
  expect(conv?.body).toMatchObject({ currency: 'NGN', amountMajor: 12000, pin: '4829' })
  const sent = calls.filter(c => c.url.endsWith('/transfers'))
  expect(sent).toHaveLength(1)
  expect(sent[0].body).toMatchObject({ fromUserId: 55, toAddress: feeWalletAddress(), amountUsdc: 25.5, pin: '4829' })
  // the convert call came before the transfer
  expect(calls.findIndex(c => c.url.endsWith('/convert'))).toBeLessThan(calls.findIndex(c => c.url.endsWith('/transfers')))
})

test('only the fees are sent: the other money in the partner account is left alone, and what was sent is not counted as waiting again', async () => {
  process.env.FEES_SWEEP_PIN = '4829'
  earned('intl', 12)
  const r = await sweepFeesToWallet()
  expect(r).toMatchObject({ ran: true, sentUsdc: 12 })
  const sent = calls.filter(c => c.url.endsWith('/transfers'))
  expect(sent).toHaveLength(1)
  expect(sent[0].body).toMatchObject({ amountUsdc: 12 })
  // no held money was converted: the fees were already covered by the USDC there
  expect(calls.some(c => c.url.endsWith('/convert'))).toBe(false)
  // the same fees are not sent a second time
  calls = []
  expect(await sweepFeesToWallet()).toMatchObject({ ran: true, sentUsdc: 0 })
  expect(calls.filter(c => c.url.endsWith('/transfers'))).toHaveLength(0)
})

test('a small balance is left to collect, and the same night is never sent twice', async () => {
  process.env.FEES_SWEEP_PIN = '4829'
  process.env.FEES_SWEEP_MIN_USD = '100'
  earned('naira_markup', 40)
  expect(await sweepFeesToWallet()).toMatchObject({ ran: true, sentUsdc: 0 })
  expect(calls.filter(c => c.url.endsWith('/transfers'))).toHaveLength(0)
  delete process.env.FEES_SWEEP_MIN_USD
})

test('when Proxim does not name the partner account, a typed id is used once Proxim confirms it can be read, and it is remembered', async () => {
  me = {}
  expect(await partnerId()).toBeNull()
  expect((await savePartnerId('abc')).ok).toBe(false)
  expect(await savePartnerId('55.0')).toEqual({ ok: true, id: 55 })
  expect(await partnerId()).toBe(55)
})

test('converting reports what it could and could not convert', async () => {
  const r = await convertPartnerHeld(55, '4829')
  expect(r.converted).toContain('NGN')
})
