import { afterEach, beforeEach, expect, mock, test } from 'bun:test'

const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  expire: async () => 1,
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { handleProximCustomer } = await import('../api/_proxim-customer')

const realFetch = globalThis.fetch
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const OTHER = '0x0000000000000000000000000000000000000001'
const ARC = '0x2222222222222222222222222222222222222222'
let calls: Array<{ method: string; url: string; body?: Record<string, unknown> }> = []
let pinStatus = 200

beforeEach(() => {
  store.clear(); calls = []; pinStatus = 200
  process.env.PROXIM_API_KEY = 'prx_live_abc123'
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/wallets')) return json({ success: true, userId: -777, addresses: { arc: ARC } }, 201)
    if (url.endsWith('/global/cards/-777')) return json({ success: true, cards: [{ cardId: 'card_mine', last4: '4242', status: 'active', availableUsd: 5 }] })
    if (url.endsWith('/details')) return pinStatus === 200 ? json({ success: true, card: { cardId: 'card_mine', number: '4111111111111111', cvv: '123' } }) : json({ success: false, code: 'invalid_pin', error: 'bad pin' }, 401)
    return json({ success: true })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY })

function call(body: Record<string, unknown>) {
  const res = { code: 0, body: undefined as Record<string, unknown> | undefined, status(c: number) { res.code = c; return res }, json(b: never) { res.body = b; return res }, setHeader() {} }
  return handleProximCustomer({ method: 'POST', body, headers: {} } as never, res as never).then(() => res)
}
const activate = async () => (await call({ action: 'activate', address: ME, pin: '482910' })).body?.token as string

test('activate makes a wallet with the chosen PIN, returns a token once, and refuses a second activation', async () => {
  const r = await call({ action: 'activate', address: ME, pin: '482910' })
  expect(r.code).toBe(200)
  expect(String(r.body?.token)).toMatch(/^[a-f0-9]{64}$/)
  expect(calls.find(c => c.url.endsWith('/wallets'))?.body).toMatchObject({ pin: '482910' })
  expect(JSON.stringify([...store.values()])).not.toContain(String(r.body?.token))
  expect((await call({ action: 'activate', address: ME, pin: '111111' })).code).toBe(409)
  expect((await call({ action: 'activate', address: OTHER, pin: '12' })).code).toBe(400)
})

test('every other action needs the right address and token', async () => {
  const token = await activate()
  expect((await call({ action: 'cards', address: ME, token })).code).toBe(200)
  expect((await call({ action: 'cards', address: ME, token: 'a'.repeat(64) })).code).toBe(401)
  expect((await call({ action: 'cards', address: ME })).code).toBe(401)
  expect((await call({ action: 'cards', address: OTHER, token })).code).toBe(401)
})

test('the user id comes from the server, never from the browser', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token, userId: 5 })
  expect(calls.at(-1)?.url).toContain('/global/cards/-777')
})

test('card actions on a card that is not yours are refused on a live key, and a wrong PIN says so', async () => {
  const token = await activate()
  expect((await call({ action: 'card-freeze', address: ME, token, cardId: 'card_someone_else' })).code).toBe(404)
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '482910' })).code).toBe(200)
  pinStatus = 401
  const bad = await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '000000' })
  expect(bad.code).toBe(401); expect(bad.body?.code).toBe('wrong_pin')
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: 'abc' })).code).toBe(400)
})

test('a refused API key on a non-PIN action is not blamed on the PIN', async () => {
  const token = await activate()
  globalThis.fetch = (async () => new Response(JSON.stringify({ success: false, code: 'invalid_api_key', error: 'revoked' }), { status: 401, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch
  const r = await call({ action: 'naira-status', address: ME, token })
  expect(r.code).toBe(503); expect(r.body?.code).toBe('invalid_api_key')
})

test('card numbers are not kept anywhere', async () => {
  const token = await activate()
  await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '482910' })
  expect(JSON.stringify([...store.values()])).not.toContain('4111111111111111')
})
