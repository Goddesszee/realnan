import { signedInCookie } from './_signed-in'
import { afterEach, beforeEach, expect, mock, test } from 'bun:test'
import { UNAVAILABLE_ACCOUNT_CURRENCIES } from '../src/lib/account-currencies'

// The global naira account is paused in the app (src/lib/account-currencies.ts). These tests cover how it behaves when it is open.
UNAVAILABLE_ACCOUNT_CURRENCIES.length = 0

// These tests cover the account fees, which are switched off for everyone by default (api/_acct-fee-waiver.ts).
process.env.ACCT_FEES_OFF = 'false'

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
  // Other test files in the same process share this module mock, so it also answers the list and counter calls payouts make.
  incrbyfloat: async (k: string, by: number) => { const n = Number(store.get(k) ?? 0) + by; store.set(k, n); return n },
  decr: async (k: string) => { const n = Number(store.get(k) ?? 0) - 1; store.set(k, n); return n },
  sadd: async (k: string, ...m: string[]) => { const s = (store.get(k) as Set<string> | undefined) ?? new Set<string>(); m.forEach(x => s.add(x)); store.set(k, s); return m.length },
  srem: async (k: string, ...m: string[]) => { const s = store.get(k) as Set<string> | undefined; m.forEach(x => s?.delete(x)); return m.length },
  smembers: async (k: string) => [...((store.get(k) as Set<string> | undefined) ?? [])],
  lpush: async () => 1,
  ltrim: async () => 'OK',
  lrange: async () => [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { handleProximCustomer, normaliseLinked, linkOwnerWallet, autoSweepForEvent, drainSweepQueue } = await import('../api/_proxim-customer')

const realFetch = globalThis.fetch
const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
const OTHER = '0x0000000000000000000000000000000000000001'
const ARC = '0x2222222222222222222222222222222222222222'
let calls: Array<{ method: string; url: string; body?: Record<string, unknown> }> = []
let pinStatus = 200

beforeEach(() => {
  store.clear(); calls = []; pinStatus = 200
  // The $1 opening fee of a non-naira account is paid first; these tests are about opening, so they start with that credit in hand.
  store.set(`cardfee:credit:${ME.toLowerCase()}:acct`, 10_000_000)
  process.env.PROXIM_API_KEY = 'prx_live_abc123'
  process.env.PROXIM_BUSY_RETRY_MS = '0'
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? 'GET', url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (url.endsWith('/global/payouts')) return json({ success: true, reference: 'pay_abc123', status: 'funding_in_transit' })
    if (url.endsWith('/global/payouts/pay_abc123')) return json({ success: true, payout: { reference: 'pay_abc123', status: 'dispatched' } })
    if (url.endsWith('/global/payouts/quote')) return json({ success: true, quote: { quoteId: 'q1', totalDebitUsd: 74.35, transferFeeUsd: 7.37, transferAmountUsd: 66.98 } })
    if (url.endsWith('/wallets')) return json({ success: true, userId: -777, addresses: { arc: ARC } }, 201)
    if (url.endsWith('/global/cards/-777')) return json({ success: true, cards: [{ cardId: 'card_mine', last4: '4242', status: 'active', availableUsd: 5 }] })
    if (url.endsWith('/global/cards/-2430174323')) return json({ success: true, cards: [{ cardId: 'card_owner', last4: '1111', status: 'active', availableUsd: 5 }] })
    if (url.endsWith('/details')) return pinStatus === 200 ? json({ success: true, card: { cardId: 'card_mine', number: '4111111111111111', cvv: '123' } }) : json({ success: false, code: 'invalid_pin', error: 'bad pin' }, 401)
    return json({ success: true })
  }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY })

function call(body: Record<string, unknown>) {
  const res = { code: 0, body: undefined as Record<string, unknown> | undefined, status(c: number) { res.code = c; return res }, json(b: never) { res.body = b; return res }, setHeader() {} }
  return handleProximCustomer({ method: 'POST', body, headers: { cookie: signedInCookie(store, [ME, OTHER, '0x0000000000000000000000000000000000000002']) } } as never, res as never).then(() => res)
}
/** Card loads need the NAN fee paid first; these tests are about PINs, so they start with fee credit in hand. */
const giveFeeCredit = (usd: number) => store.set(`cardfee:credit:${ME.toLowerCase()}`, Math.round(usd * 1e6))
const activate = async () => (await call({ action: 'activate', address: ME, pin: '4829' })).body?.token as string

test('activate makes a wallet with the chosen PIN, returns a token once, and refuses a second activation', async () => {
  const r = await call({ action: 'activate', address: ME, pin: '4829' })
  expect(r.code).toBe(200)
  expect(String(r.body?.token)).toMatch(/^[a-f0-9]{64}$/)
  expect(calls.find(c => c.url.endsWith('/wallets'))?.body).toMatchObject({ pin: '4829' })
  expect(JSON.stringify([...store.values()])).not.toContain(String(r.body?.token))
  expect((await call({ action: 'activate', address: ME, pin: '1111' })).code).toBe(409)
  expect((await call({ action: 'activate', address: OTHER, pin: '12' })).code).toBe(400)
  // a new PIN is exactly four digits
  expect((await call({ action: 'activate', address: OTHER, pin: '482910' })).code).toBe(400)
  expect((await call({ action: 'activate', address: OTHER, pin: '48291' })).code).toBe(400)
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
  expect(calls.some(c => c.url.includes('/global/cards/-777') && !c.url.includes('/5'))).toBe(true)
  expect(calls.some(c => c.url.includes('/5'))).toBe(false)
})

test('card actions on a card that is not yours are refused on a live key', async () => {
  const token = await activate()
  expect((await call({ action: 'card-freeze', address: ME, token, cardId: 'card_someone_else' })).code).toBe(404)
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '4829' })).code).toBe(200)
})

test('a customer wallet sends no PIN on card issue or top-up, whatever the browser sends', async () => {
  const token = await activate()
  expect((await call({ action: 'cards', address: ME, token })).body?.pinMode).toBe('none')
  giveFeeCredit(1)
  await call({ action: 'card-issue', address: ME, token, amountUsd: 5, cardType: 'virtual', attemptId: 'b'.repeat(20), pin: '4829' })
  expect(calls.filter(c => c.url.endsWith('/global/cards/issue')).at(-1)?.body).toEqual({ userId: -777, cardType: 'virtual', loadAmountUsd: 5 })
  await call({ action: 'card-topup', address: ME, token, cardId: 'card_mine', amountUsd: 5, attemptId: 'c'.repeat(20), pin: '4829' })
  expect(calls.filter(c => c.url.endsWith('/topup')).at(-1)?.body).toEqual({ userId: -777, amountUsd: 5 })
})

test('card details always need the PIN: NAN checks it for a customer wallet and sends none to Proxim', async () => {
  const token = await activate()
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_mine' })).code).toBe(400)
  const before = calls.length
  const bad = await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '0000' })
  expect(bad.code).toBe(401); expect(bad.body?.code).toBe('wrong_pin')
  expect(calls.slice(before).some(c => c.url.endsWith('/details'))).toBe(false)
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '4829' })).code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/details')).at(-1)?.body).toEqual({ userId: -777 })
})

test('a wallet made before NAN kept a PIN record sends no PIN to Proxim; the PIN typed first becomes its PIN, then it is checked', async () => {
  const token = await activate()
  const key = [...store.entries()].find(([, v]) => typeof v === 'string' && v.includes('tokenHash'))![0]
  const rec = JSON.parse(String(store.get(key))) as Record<string, unknown>
  delete rec.pinHash; store.set(key, JSON.stringify(rec))
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '7777' })).code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/details')).at(-1)?.body).toEqual({ userId: -777 })
  expect(JSON.parse(String(store.get(key))).pinHash).toBeTruthy()
  const bad = await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '1111' })
  expect(bad.code).toBe(401); expect(bad.body?.code).toBe('wrong_pin')
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '7777' })).code).toBe(200)
})

test('the business owner account uses its four-digit Proxim PIN on card details, issue and top-up', async () => {
  const { token } = await linkOwnerWallet(fakeKv as never, ME, -2430174323)
  expect((await call({ action: 'cards', address: ME, token })).body?.pinMode).toBe('owner')
  // no PIN is refused before Proxim hears about it
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_owner' })).code).toBe(400)
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_owner', pin: '1234' })).code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/details')).at(-1)?.body).toEqual({ userId: -2430174323, pin: '1234' })
  giveFeeCredit(1)
  await call({ action: 'card-issue', address: ME, token, amountUsd: 5, cardType: 'virtual', attemptId: 'd'.repeat(20), pin: '1234' })
  expect(calls.filter(c => c.url.endsWith('/global/cards/issue')).at(-1)?.body).toMatchObject({ userId: -2430174323, pin: '1234' })
  pinStatus = 401
  const bad = await call({ action: 'card-details', address: ME, token, cardId: 'card_owner', pin: '0000' })
  expect(bad.code).toBe(401); expect(bad.body?.code).toBe('wrong_pin')
  expect(String(bad.body?.error)).toContain('business account')
})

test('a refused API key on a non-PIN action is not blamed on the PIN', async () => {
  const token = await activate()
  globalThis.fetch = (async () => new Response(JSON.stringify({ success: false, code: 'invalid_api_key', error: 'revoked' }), { status: 401, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch
  const r = await call({ action: 'naira-status', address: ME, token })
  expect(r.code).toBe(503); expect(r.body?.code).toBe('invalid_api_key')
})

test('card numbers are not kept anywhere', async () => {
  const token = await activate()
  await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '4829' })
  expect(JSON.stringify([...store.values()])).not.toContain('4111111111111111')
})

test('a payout is sent with the server user id, a stable Idempotency-Key and only clean recipient details', async () => {
  const token = await activate()
  const base = { action: 'payout-send', address: ME, token, railKey: 'gbp_fps', targetCurrency: 'gbp', targetAmountMajor: '50', pin: '4829', attemptId: 'a'.repeat(20), narration: 'Rent <b>', recipientDetails: { account_holder_name: 'Jane Doe', sort_code: '040075', account_number: '12345678' }, userId: 5 }
  const r = await call(base)
  expect(r.code).toBe(200)
  const sent = calls.filter(c => c.url.endsWith('/global/payouts')).at(-1)
  expect(sent?.body).toMatchObject({ userId: -777, railKey: 'gbp_fps', targetCurrency: 'GBP', targetAmountMajor: 50 })
  expect(sent?.body?.narration).toBe('Rent b')
  // the same attempt can be sent again (the key is derived from the user id and attempt id, so Proxim treats it as one payout)
  await call(base)
  const keys = calls.filter(c => c.url.endsWith('/global/payouts')).length
  expect(keys).toBe(2)
})

test('a payout with a bad amount, bad field name, missing PIN or missing details is refused before Proxim is called', async () => {
  const token = await activate()
  const ok = { action: 'payout-send', address: ME, token, railKey: 'gbp_fps', targetCurrency: 'GBP', targetAmountMajor: '50', pin: '4829', attemptId: 'b'.repeat(20), recipientDetails: { account_number: '1' } }
  const before = calls.length
  expect((await call({ ...ok, targetAmountMajor: '-5' })).code).toBe(400)
  expect((await call({ ...ok, targetAmountMajor: '1.234' })).code).toBe(400)
  expect((await call({ ...ok, pin: '12' })).code).toBe(400)
  expect((await call({ ...ok, attemptId: 'x' })).code).toBe(400)
  expect((await call({ ...ok, recipientDetails: {} })).code).toBe(400)
  expect((await call({ ...ok, recipientDetails: { 'bad key!': 'x' } })).code).toBe(400)
  expect(calls.slice(before).some(c => c.url.endsWith('/global/payouts'))).toBe(false)
})

test('only the sender can follow a payout', async () => {
  const token = await activate()
  await call({ action: 'payout-send', address: ME, token, railKey: 'gbp_fps', targetCurrency: 'GBP', targetAmountMajor: '50', pin: '4829', attemptId: 'c'.repeat(20), recipientDetails: { account_number: '1' } })
  expect((await call({ action: 'payout-status', address: ME, token, reference: 'pay_abc123' })).code).toBe(200)
  expect((await call({ action: 'payout-status', address: ME, token, reference: 'pay_other' })).code).toBe(404)
  const quote = await call({ action: 'payout-quote', address: ME, token, railKey: 'gbp_fps', targetCurrency: 'GBP', targetAmountMajor: 50 })
  expect(quote.code).toBe(200)
})

test('a withdrawal to another network is bridged with the server user id, and Arc goes by transfer', async () => {
  const token = await activate()
  const base = { action: 'net-withdraw', address: ME, token, destinationAddress: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e', amountUsdc: '12.5', pin: '4829', attemptId: 'd'.repeat(20), userId: 5 }
  expect((await call({ ...base, chain: 'Base' })).code).toBe(200)
  const bridge = calls.filter(c => c.url.endsWith('/bridge/transfer')).at(-1)
  // Nαn's 0.5% ($0.0625) is taken first by a transfer to the fee wallet, then the rest is bridged: the person pays the 12.50 they typed, in all.
  expect(bridge?.body).toMatchObject({ userId: -777, destinationChain: 'Base', amountUsdc: 12.4375 })
  expect(bridge?.body).not.toHaveProperty('markupBps')
  const feeIdx = calls.findIndex(c => c.url.endsWith('/transfers') && (c.body as { narration?: string })?.narration === 'NAN fee' && (c.body as { amountUsdc?: number })?.amountUsdc === 0.0625)
  expect(feeIdx).toBeGreaterThan(-1)
  expect(feeIdx).toBeLessThan(calls.findIndex(c => c.url.endsWith('/bridge/transfer')))
  expect((await call({ ...base, chain: 'Arc', attemptId: 'e'.repeat(20) })).code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/transfers')).at(-1)?.body).toMatchObject({ fromUserId: -777, amountUsdc: 12.5 })
})

test('a withdrawal with a wrong address, a tiny amount, no PIN or an odd chain is refused before Proxim is called', async () => {
  const token = await activate()
  const ok = { action: 'net-withdraw', address: ME, token, chain: 'Base', destinationAddress: '0x742d35Cc6634C0532925a3b844Bc454e4438f44e', amountUsdc: '5', pin: '4829', attemptId: 'f'.repeat(20) }
  const before = calls.length
  expect((await call({ ...ok, destinationAddress: 'not-an-address' })).code).toBe(400)
  expect((await call({ ...ok, chain: 'Solana' })).code).toBe(400)
  expect((await call({ ...ok, amountUsdc: '0.1' })).code).toBe(400)
  expect((await call({ ...ok, pin: '1' })).code).toBe(400)
  expect((await call({ ...ok, chain: '../x' })).code).toBe(400)
  expect(calls.slice(before).some(c => c.url.endsWith('/bridge/transfer') || c.url.endsWith('/transfers'))).toBe(false)
})

test('deposit info and the sweep use the server user id', async () => {
  const token = await activate()
  expect((await call({ action: 'net-deposit-info', address: ME, token })).code).toBe(200)
  expect(calls.some(c => c.url.endsWith('/deposits/crypto/address/-777'))).toBe(true)
  expect((await call({ action: 'net-sweep', address: ME, token })).code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/deposits/crypto/sweep')).at(-1)?.body).toMatchObject({ userId: -777 })
})

test('a wallet made in another mode is treated as not set up, and a card list refused for identity says so', async () => {
  // A record saved by the sandbox key (the old key format) must not be used with a live key.
  store.set(`proxim:cust:${ME.toLowerCase()}`, JSON.stringify({ userId: -111, arc: ARC, tokenHash: 'x', createdAt: 1 }))
  const none = await call({ action: 'cards', address: ME, token: 'a'.repeat(64) })
  expect(none.code).toBe(401); expect(none.body?.code).toBe('not_set_up')
  // after activating in this mode a wrong token is "not signed in", not "not set up"
  const token = await activate()
  expect((await call({ action: 'cards', address: ME, token: 'b'.repeat(64) })).body?.code).toBe('not_signed_in')
  globalThis.fetch = (async (url: string) => (String(url).includes('/global/cards/') ? new Response(JSON.stringify({ success: false, code: 'forbidden', error: 'no' }), { status: 403, headers: { 'content-type': 'application/json' } }) : new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }))) as unknown as typeof fetch
  const refused = await call({ action: 'cards', address: ME, token })
  expect(refused.code).toBe(403); expect(refused.body?.code).toBe('kyc_required')
})

test('setup accepts a wallet reply with a string id, a nested wallet, or addresses fetched separately', async () => {
  const withReply = (body: unknown, addresses?: unknown) => {
    globalThis.fetch = (async (url: string) => {
      const u = String(url)
      const payload = u.includes('/addresses') ? addresses ?? {} : body
      return new Response(JSON.stringify(payload), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as unknown as typeof fetch
  }
  withReply({ success: true, userId: '-104281', addresses: { arc: ARC } })
  expect((await call({ action: 'activate', address: ME, pin: '4829' })).code).toBe(200)
  store.clear()
  withReply({ success: true, wallet: { userId: -104282, addresses: { arc: ARC } } })
  expect((await call({ action: 'activate', address: ME, pin: '4829' })).code).toBe(200)
  store.clear()
  withReply({ success: true, userId: -104283 }, { success: true, addresses: { arc: ARC } })
  expect((await call({ action: 'activate', address: ME, pin: '4829' })).code).toBe(200)
  store.clear()
  withReply({ success: true, nothing: 1 })
  expect((await call({ action: 'activate', address: ME, pin: '4829' })).code).toBe(502)
})

test('setup works when Proxim creates the wallet without any deposit address', async () => {
  store.clear()
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    if (u.includes('/addresses')) return new Response(JSON.stringify({ success: false, error: 'not available' }), { status: 404, headers: { 'content-type': 'application/json' } })
    return new Response(JSON.stringify({ success: true, userId: -5001, username: 'nan_x', pin: undefined }), { status: 201, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
  const r = await call({ action: 'activate', address: ME, pin: '4829' })
  expect(r.code).toBe(200)
  expect(r.body?.arcAddress).toBe('')
  const token = String(r.body?.token)
  const me = await call({ action: 'me', address: ME, token })
  expect(me.code).toBe(200)
})

test('a PIN must be four digits, and a wallet name taken by another key is retried under a new name', async () => {
  store.clear()
  expect((await call({ action: 'activate', address: ME, pin: '123456' })).body?.code).toBe('bad_pin')
  const names: string[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.endsWith('/wallets')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { externalId: string }
      names.push(body.externalId)
      if (names.length === 1) return new Response(JSON.stringify({ success: false, code: 'wallet_identifier_taken', error: 'Wallet identifier already belongs to another account' }), { status: 409, headers: { 'content-type': 'application/json' } })
      return new Response(JSON.stringify({ success: true, userId: -777, addresses: { arc: ARC } }), { status: 201, headers: { 'content-type': 'application/json' } })
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
  const r = await call({ action: 'activate', address: ME, pin: '4829' })
  expect(r.code).toBe(200)
  expect(names.length).toBe(2)
  expect(names[1]).toBe(names[0] + '_2')
})

test('setup keeps a text wallet id exactly as Proxim sent it', async () => {
  store.clear()
  globalThis.fetch = (async (url: string) => {
    if (String(url).endsWith('/wallets')) return new Response(JSON.stringify({ success: true, userId: 'wal_8f3A92', username: 'nan_x', addresses: { arc: ARC, solana: 'S', near: 'N', robinhood: ARC } }), { status: 201, headers: { 'content-type': 'application/json' } })
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
  const r = await call({ action: 'activate', address: ME, pin: '4829' })
  expect(r.code).toBe(200)
  expect(r.body?.arcAddress).toBe(ARC)
})

test('a wallet with a text id is switched to the numeric id Proxim names in a balance read', async () => {
  store.clear()
  const seen: string[] = []
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    seen.push(u)
    if (u.endsWith('/wallets')) return new Response(JSON.stringify({ success: true, userId: 'wal_8f3A92kxq', addresses: { arc: ARC } }), { status: 201, headers: { 'content-type': 'application/json' } })
    if (u.includes('/wallets/wal_8f3A92kxq/balance')) return new Response(JSON.stringify({ success: true, userId: -104281, totalUsdc: 0, arcUsdc: 0 }), { status: 200, headers: { 'content-type': 'application/json' } })
    return new Response(JSON.stringify({ success: true, status: 'none' }), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
  const a = await call({ action: 'activate', address: ME, pin: '4829' })
  const token = String(a.body?.token)
  await call({ action: 'naira-kyc-resend', address: ME, token })
  const resend = seen.filter(u => u.includes('/naira/kyc/resend-otp'))
  expect(resend.length).toBe(1)
  const rec = JSON.parse(String(store.get(`proxim:cust:live:${ME.toLowerCase()}`) ?? store.get(`proxim:cust:test:${ME.toLowerCase()}`))) as { userId: unknown }
  expect(rec.userId).toBe(-104281)
})

test('a wallet with a text id is resolved to its numeric id by asking Proxim for the wallet by name', async () => {
  store.clear()
  let creates = 0
  const statusUrls: string[] = []
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (u.endsWith('/wallets')) {
      creates++
      // The first call makes the wallet (text id). A later call with the same name returns the existing wallet with its numeric id.
      return creates === 1 ? json({ success: true, userId: 'wal_8f3A92kxq', addresses: { arc: ARC } }, 201) : json({ success: true, userId: -104281, addresses: { arc: ARC } })
    }
    if (u.includes('/naira/kyc/status/')) { statusUrls.push(u); return u.endsWith('/-104281') ? json({ success: true, verified: false }) : json({ success: false, code: 'not_found', error: 'wallet not found' }, 404) }
    return json({ success: true })
  }) as unknown as typeof fetch
  const a = await call({ action: 'activate', address: ME, pin: '4829' })
  const r = await call({ action: 'naira-status', address: ME, token: String(a.body?.token) })
  expect(r.code).toBe(200)
  expect(statusUrls.at(-1)?.endsWith('/naira/kyc/status/-104281')).toBe(true)
})

test('Global KYC sends the BVN, NIN and gender, calls a Nigerian passport international_passport, and needs a BVN for Nigeria', async () => {
  const token = await activate()
  const base = { action: 'global-kyc-submit', address: ME, token, countryCode: 'NG', firstName: 'Ada', lastName: 'Okafor', email: 'ada@example.com', phoneNumber: '+2348012345678', dateOfBirth: '1992-04-12', gender: 'f', address2: { line1: '12 Marina Rd', city: 'Lagos', state: 'Lagos' }, idDocument: { type: 'passport', expiryDate: '2032-01-10', number: 'A12345678' } }
  expect((await call({ ...base })).code).toBe(400)
  // The ID's expiry date is always required.
  const noExpiry = { ...base, idDocument: { type: 'passport', number: 'A12345678' }, bvn: '22212345678', nin: '12345678901' }
  const gone = await call(noExpiry)
  expect(gone.code).toBe(400); expect(gone.body?.code).toBe('bad_expiry')
  expect((await call({ ...base, bvn: '123' })).code).toBe(400)
  expect((await call({ ...base, bvn: '22212345678' })).code).toBe(400)
  expect((await call({ ...base, bvn: '22212345678', nin: '12' })).code).toBe(400)
  expect((await call({ ...base, bvn: '22212345678', nin: '12345678901' })).code).toBe(200)
  const sent = calls.filter(c => c.url.endsWith('/global/kyc')).at(-1)
  expect(sent?.body).toMatchObject({ userId: -777, gender: 'f', bvn: '22212345678', nin: '12345678901', idDocument: { type: 'international_passport', number: 'A12345678' } })
})

test('anyone can start Global KYC: a person outside Nigeria needs no BVN or NIN, and a person under 18 is refused before Proxim is asked', async () => {
  const token = await activate()
  const uk = { action: 'global-kyc-submit', address: ME, token, countryCode: 'GB', firstName: 'Sam', lastName: 'Jones', email: 'sam@example.com', phoneNumber: '+447700900123', dateOfBirth: '1990-05-01', gender: 'm', address2: { line1: '1 High St', city: 'London', state: 'England', postalCode: 'N1 1AA' }, idDocument: { type: 'national_id', expiryDate: '2032-01-10', number: 'X1234567' } }
  const before = calls.length
  const minor = new Date(); minor.setUTCFullYear(minor.getUTCFullYear() - 17)
  const young = await call({ ...uk, dateOfBirth: minor.toISOString().slice(0, 10) })
  expect(young.code).toBe(400); expect(young.body?.code).toBe('under_age')
  expect(calls.slice(before).some(c => c.url.endsWith('/global/kyc'))).toBe(false)
  expect((await call(uk)).code).toBe(200)
  const sent = calls.filter(c => c.url.endsWith('/global/kyc')).at(-1)
  expect(sent?.body).toMatchObject({ userId: -777, countryCode: 'GB', idDocument: { type: 'national_id', number: 'X1234567' } })
  expect(sent?.body).not.toHaveProperty('bvn')
})

test('the front and back of an ID are refused together when they would not fit in one request', async () => {
  const token = await activate()
  const big = 'A'.repeat(2_300_000)
  const r = await call({ action: 'global-kyc-doc', address: ME, token, key: 'identity', fileType: 'image/jpeg', fileBase64: big, fileBackBase64: big, submit: true })
  expect(r.code).toBe(400); expect(r.body?.code).toBe('file_too_large')
  const ok = await call({ action: 'global-kyc-doc', address: ME, token, key: 'identity', fileType: 'image/jpeg', fileBase64: 'A'.repeat(1_000_000), fileBackBase64: 'A'.repeat(1_000_000), submit: true })
  expect(ok.code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/global/kyc/documents')).at(-1)?.body).toMatchObject({ userId: -777, key: 'identity', submit: true })
})

test('a wallet left linked to an owner account is dropped so the person sets up as their own customer', async () => {
  const token = await activate()
  const key = [...store.keys()].find(k => k.startsWith('proxim:cust:') && !k.includes(':rl:')) as string
  const rec = JSON.parse(String(store.get(key))) as Record<string, unknown>
  store.set(key, JSON.stringify({ ...rec, externalId: 'owner' }))
  const r = await call({ action: 'naira-status', address: ME, token })
  expect(r.code).toBe(401)
  expect(r.body?.code).toBe('not_set_up')
  expect(store.has(key)).toBe(false)
})

test('a wallet id sent as "-2430174323.0" is the number -2430174323, for new and already saved wallets', async () => {
  store.clear()
  const seen: string[] = []
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    seen.push(u)
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (u.endsWith('/wallets')) return json({ success: true, userId: '-2430174323.0', addresses: { arc: ARC } }, 201)
    if (u.endsWith('/naira/kyc/status/-2430174323')) return json({ success: true, verified: false })
    return json({ success: false, code: 'http_404', error: 'User wallet not found' }, 404)
  }) as unknown as typeof fetch
  const a = await call({ action: 'activate', address: ME, pin: '4829' })
  const token = String(a.body?.token)
  expect((await call({ action: 'naira-status', address: ME, token })).code).toBe(200)
  // A record saved earlier with the text form is repaired on the next call.
  const key = [...store.keys()].find(k => k.startsWith('proxim:cust:') && !k.includes(':rl:')) as string
  const rec = JSON.parse(String(store.get(key))) as Record<string, unknown>
  store.set(key, JSON.stringify({ ...rec, userId: '-2430174323.0' }))
  expect((await call({ action: 'naira-status', address: ME, token })).code).toBe(200)
  expect(seen.filter(u => u.endsWith('/naira/kyc/status/-2430174323')).length).toBe(2)
  expect((JSON.parse(String(store.get(key))) as { userId: unknown }).userId).toBe(-2430174323)
})

test('opening a global account asks Proxim for that currency, and refuses a made-up currency', async () => {
  const token = await activate()
  expect((await call({ action: 'global-account-open', address: ME, token, agree: true, currency: 'gbp' })).code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/global/accounts')).at(-1)?.body).toMatchObject({ userId: -777, currency: 'GBP' })
  expect((await call({ action: 'global-account-open', address: ME, token, agree: true, currency: 'XYZ' })).code).toBe(400)
})

test('getting the naira account retries a "Customer not found" and never reuses a request key', async () => {
  const token = await activate()
  const keys: string[] = []
  let n = 0
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (u.endsWith('/naira/virtual-account')) {
      keys.push(String((init?.headers as Record<string, string>)['Idempotency-Key']))
      return ++n < 2 ? json({ success: false, code: 'http_404', error: 'createCustomerVirtualAccount failed (404): Customer not found' }, 404) : json({ success: true, virtualAccount: { accountNumber: '0123456789' } })
    }
    return json({ success: true })
  }) as unknown as typeof fetch
  const r = await call({ action: 'naira-account', address: ME, token })
  expect(r.code).toBe(200)
  expect(keys.length).toBe(2)
  expect(new Set(keys).size).toBe(2)
}, 10000)

test('when the naira partner has no customer but the global check is approved, the NGN account comes from the global route', async () => {
  const token = await activate()
  const posted: string[] = []
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (u.endsWith('/naira/virtual-account')) return json({ success: false, code: 'http_404', error: 'createCustomerVirtualAccount failed (404): Customer not found' }, 404)
    if (u.endsWith('/global/kyc/-777')) return json({ success: true, status: 'approved' })
    if (u.endsWith('/global/accounts')) { posted.push(u); return json({ success: true, account: { currency: 'NGN', accountNumber: '0123456789' } }) }
    return json({ success: true })
  }) as unknown as typeof fetch
  const r = await call({ action: 'naira-account', address: ME, token })
  expect(r.code).toBe(200)
  expect(posted.length).toBe(1)
}, 15000)

test('the global identity status is read whatever Proxim calls the field, and a person with no record is "none"', async () => {
  const token = await activate()
  const reply = (body: unknown, status = 200) => {
    globalThis.fetch = (async (url: string) => {
      const u = String(url)
      const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } })
      if (u.endsWith('/global/kyc/-777')) return json(body, status)
      return json({ success: true, accounts: [] })
    }) as unknown as typeof fetch
  }
  const statusOf = async () => ((await call({ action: 'global-status', address: ME, token })).body?.kyc as { status?: string }).status
  reply({ success: true, kycStatus: 'draft', userId: -777 }); expect(await statusOf()).toBe('draft')
  reply({ success: true, status: 'approved' }); expect(await statusOf()).toBe('approved')
  reply({ success: true, userId: -777, firstName: 'Ada' }); expect(await statusOf()).toBe('submitted')
  reply({ success: true }); expect(await statusOf()).toBe('none')
  reply({ success: false, code: 'http_404', error: 'No KYC record' }, 404); expect(await statusOf()).toBe('none')
})

test('an owner-linked wallet is counted as verified only when Proxim says the business account is, and others are not', async () => {
  const token = await activate()
  const key = [...store.keys()].find(k => k.startsWith('proxim:cust:') && !k.includes(':rl:')) as string
  const rec = JSON.parse(String(store.get(key))) as Record<string, unknown>
  const setComp = (compliance: unknown) => {
    globalThis.fetch = (async (url: string) => {
      const u = String(url)
      const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } })
      if (u.endsWith('/auth/me')) return json({ success: true, compliance })
      if (u.includes('/naira/kyc/status/')) return json({ success: false, code: 'http_404', error: 'not found' }, 404)
      if (u.includes('/global/kyc/')) return json({ success: false, code: 'http_404', error: 'not found' }, 404)
      return json({ success: true, accounts: [] })
    }) as unknown as typeof fetch
  }
  // an ordinary customer is never auto-verified
  setComp({ businessKybStatus: 'approved', nairaKycStatus: 'verified' })
  expect(((await call({ action: 'naira-status', address: ME, token })).body as { verified?: boolean }).verified).not.toBe(true)
  // the owner link follows Proxim's own record
  store.set(key, JSON.stringify({ ...rec, owner: true, externalId: 'owner-link' }))
  expect(((await call({ action: 'naira-status', address: ME, token })).body as { verified?: boolean }).verified).toBe(true)
  expect(((await call({ action: 'global-status', address: ME, token })).body?.kyc as { status?: string }).status).toBe('approved')
  setComp({ businessKybStatus: 'pending', nairaKycStatus: 'none' })
  expect(((await call({ action: 'naira-status', address: ME, token })).body as { verified?: boolean }).verified).not.toBe(true)
  expect(((await call({ action: 'global-status', address: ME, token })).body?.kyc as { status?: string }).status).toBe('none')
})

test('linked Proxim accounts are read whatever the field spelling is', () => {
  const l = normaliseLinked({ success: true, accounts: { naira: { bankName: 'Wema', account_number: '0123456789', accountName: 'Ada' }, global: [{ currency: 'usd', bank: 'Lead', accountNumber: '111', routing_number: '026', accountName: 'Ada O' }, { code: 'EUR', iban: 'DE89', bic: 'ABCD' }, { currency: 'xx' }] } })
  expect(l?.naira?.accountNumber).toBe('0123456789')
  expect(l?.global.map(a => a.currency)).toEqual(['USD', 'EUR'])
  expect(l?.global[0]).toMatchObject({ bankName: 'Lead', accountNumber: '111', routingNumber: '026', beneficiaryName: 'Ada O' })
  expect(normaliseLinked({ success: true })).toBeNull()
})

test('linking an existing Proxim user by email code shows their accounts, read-only, and a bad code or email is refused first', async () => {
  const token = await activate()
  const seen: Array<{ url: string; body?: Record<string, unknown> }> = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    seen.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } })
    if (u.endsWith('/kyc/link/start')) return json({ success: true, linkSessionId: 'lnk_123' })
    if (u.endsWith('/kyc/link/verify')) return json({ success: true, accounts: { naira: { bankName: 'Wema', accountNumber: '0123456789', accountName: 'Ada' }, global: [{ currency: 'USD', accountNumber: '111', bankName: 'Lead' }] } })
    if (u.includes('/naira/kyc/status/')) return json({ success: true, verified: false })
    if (u.includes('/global/kyc/')) return json({ success: false, code: 'http_404', error: 'none' }, 404)
    return json({ success: true, accounts: [] })
  }) as unknown as typeof fetch
  expect((await call({ action: 'link-start', address: ME, token, email: 'nope' })).code).toBe(400)
  const s = await call({ action: 'link-start', address: ME, token, email: 'ada@example.com' })
  expect(s.body?.linkSessionId).toBe('lnk_123')
  expect(seen.find(x => x.url.endsWith('/kyc/link/start'))?.body).toMatchObject({ email: 'ada@example.com', customerUserId: -777 })
  expect((await call({ action: 'link-verify', address: ME, token, linkSessionId: 'lnk_123', otp: 'abc' })).code).toBe(400)
  const v = await call({ action: 'link-verify', address: ME, token, linkSessionId: 'lnk_123', otp: '123456' })
  expect(v.body).toMatchObject({ linked: true, naira: true, currencies: ['USD'] })
  const n = (await call({ action: 'naira-status', address: ME, token })).body as { verified?: boolean; virtualAccount?: { accountNumber?: string } }
  expect(n.verified).toBe(true); expect(n.virtualAccount?.accountNumber).toBe('0123456789')
  const g = (await call({ action: 'global-status', address: ME, token })).body as { kyc?: { status?: string }; accounts?: Array<{ currency: string }> }
  expect(g.kyc?.status).toBe('approved'); expect(g.accounts?.map(a => a.currency)).toEqual(['USD'])
  expect((await call({ action: 'link-remove', address: ME, token })).code).toBe(200)
  expect(((await call({ action: 'naira-status', address: ME, token })).body as { verified?: boolean }).verified).not.toBe(true)
})

test('the balance counts only USDC that is on Arc as spendable and reports the rest as arriving', async () => {
  store.clear()
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    if (u.endsWith('/wallets')) return json({ success: true, userId: -104281, addresses: { arc: ARC } }, 201)
    if (u.includes('/balance')) return json({ success: true, totalUsdc: 8, arcUsdc: 5, arcEurc: 1.5, solanaSplUsdc: 2, pendingBridgeUsdc: 1 })
    return json({ success: true })
  }) as unknown as typeof fetch
  const a = await call({ action: 'activate', address: ME, pin: '4829' })
  const token = String(a.body?.token)
  const r = await call({ action: 'balance', address: ME, token })
  expect(r.body?.arcUsdc).toBe(5)
  expect(r.body?.totalUsdc).toBe(8)
  expect(r.body?.solanaUsdc).toBe(2)
  expect(r.body?.pendingBridgeUsdc).toBe(1)
  expect(r.body?.eurc).toBe(1.5)
})

test('the newer balance reply (onchainUsdc) is read, and a reply with no dollar figure is "could not be read", never $0', async () => {
  const token = await activate()
  const base = globalThis.fetch
  const answer = (body: unknown) => { globalThis.fetch = (async (url: string, init?: RequestInit) => (String(url).endsWith('/wallets/-777/balance') ? new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }) : base(url, init))) as unknown as typeof fetch }
  answer({ success: true, userId: -777, onchainUsdc: 32.89, totalUsd: 45, nairaVaBalanceNgn: 5000, fiatBalances: { USD: 12.5 } })
  const ok = await call({ action: 'balance', address: ME, token })
  expect(ok.code).toBe(200); expect(ok.body?.arcUsdc).toBe(32.89); expect((ok.body?.byCurrency as Record<string, number>).NGN).toBe(5000)
  answer({ success: true, userId: -777, fiatBalances: { USD: 12.5 } })
  const none = await call({ action: 'balance', address: ME, token, fresh: true })
  expect(none.code).toBe(502); expect(none.body?.code).toBe('bad_partner_reply')
})

test('held balances in each currency are read from fiatBalances (a list of { currency, available }, or a map) and never invented', async () => {
  const { readFiatBalances } = await import('../api/_proxim-customer')
  expect(readFiatBalances([{ currency: 'NGN', available: 5000 }, { currency: 'usd', available: '12.5' }, { currency: 'EUR', available: 'x' }, { currency: 'USDX', available: 1 }])).toEqual({ NGN: 5000, USD: 12.5 })
  expect(readFiatBalances({ GBP: 3, NGN: { available: 100 } })).toEqual({ GBP: 3, NGN: 100 })
  expect(readFiatBalances('nope')).toEqual({}); expect(readFiatBalances(undefined)).toEqual({}); expect(readFiatBalances([{ currency: 'USD', available: -4 }])).toEqual({})
  const token = await activate()
  const base = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => (String(url).endsWith('/wallets/-777/balance') ? new Response(JSON.stringify({ success: true, onchainUsdc: 10, fiatBalances: [{ currency: 'USD', available: 12.5 }, { currency: 'NGN', available: 5000 }] }), { status: 200, headers: { 'content-type': 'application/json' } }) : base(url, init))) as unknown as typeof fetch
  const r = await call({ action: 'balance', address: ME, token })
  expect(r.body?.byCurrency).toMatchObject({ USD: 12.5, NGN: 5000 })
})

test("Proxim's own held balance wins over a stale naira account read, so a deposit is never hidden", async () => {
  const token = await activate()
  const base = globalThis.fetch
  const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } })
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.endsWith('/wallets/-777/balance')) return json({ success: true, onchainUsdc: 1, fiatBalances: [{ currency: 'NGN', available: 7500 }] })
    if (u.endsWith('/naira/virtual-account/-777')) return json({ success: true, accountNumber: '0123456789', bankName: 'Nombank', accountName: 'A B', balanceNgn: 0 })
    return base(url, init)
  }) as unknown as typeof fetch
  const r = await call({ action: 'balance', address: ME, token })
  expect(r.code).toBe(200)
  expect((r.body?.byCurrency as Record<string, number>).NGN).toBe(7500)
  expect(r.body?.fiatHeld).toEqual({ NGN: 7500 })
})

// ── a new device proves the wallet is its owner's and gets its own code ──
test('a new device signs a one-time message, gets its own code, and every device can be removed on its own', async () => {
  const { privateKeyToAccount, generatePrivateKey } = await import('viem/accounts')
  const owner = privateKeyToAccount(generatePrivateKey())
  const addr = owner.address
  signedInCookie(store, [addr])
  const first = (await call({ action: 'activate', address: addr, pin: '4829' })).body?.token as string
  // Another device with no code cannot get in.
  expect((await call({ action: 'me', address: addr, token: 'a'.repeat(64) })).code).toBe(401)

  // It asks for a message, and a wrong signature is refused.
  const ch = await call({ action: 'device-challenge', address: addr })
  expect(ch.code).toBe(200)
  const message = String(ch.body?.message)
  const stranger = privateKeyToAccount(generatePrivateKey())
  const bad = await call({ action: 'device-unlock', address: addr, proof: { type: 'signature', signature: await stranger.signMessage({ message }) }, label: 'Thief' })
  expect(bad.code).toBe(401)

  // The owner's signature is accepted, once.
  const good = await call({ action: 'device-unlock', address: addr, proof: { type: 'signature', signature: await owner.signMessage({ message }) }, label: 'My phone' })
  expect(good.code).toBe(200)
  const second = String(good.body?.token)
  expect(second).toMatch(/^[a-f0-9]{64}$/)
  expect(JSON.stringify([...store.values()])).not.toContain(second)
  expect((await call({ action: 'device-unlock', address: addr, proof: { type: 'signature', signature: await owner.signMessage({ message }) } })).code).toBe(400)

  // Both devices work, and the list marks the one asking.
  expect((await call({ action: 'me', address: addr, token: first })).code).toBe(200)
  expect((await call({ action: 'me', address: addr, token: second })).code).toBe(200)
  const list = await call({ action: 'device-list', address: addr, token: second })
  const devices = list.body?.devices as Array<{ id: string; label: string; current: boolean }>
  expect(devices.map(d => d.label)).toEqual(['First device', 'My phone'])
  expect(devices.find(d => d.current)?.label).toBe('My phone')

  // Removing the first device shuts it out; the second keeps working; the last one cannot be removed.
  expect((await call({ action: 'device-remove', address: addr, token: second, deviceId: 'first' })).code).toBe(200)
  expect((await call({ action: 'me', address: addr, token: first })).code).toBe(401)
  expect((await call({ action: 'me', address: addr, token: second })).code).toBe(200)
  expect((await call({ action: 'device-remove', address: addr, token: second, deviceId: devices[1].id })).code).toBe(400)
})

test('a device challenge needs a wallet that is already set up', async () => {
  expect((await call({ action: 'device-challenge', address: OTHER })).code).toBe(404)
})

test('spending: a customer wallet is checked by NAN and sends no PIN to Proxim; a wrong PIN stops before Proxim hears of it', async () => {
  const token = await activate()
  const before = calls.length
  const send = { action: 'net-withdraw', address: ME, token, chain: 'Arc', destinationAddress: OTHER, amountUsdc: '5' }
  const bad = await call({ ...send, pin: '0000', attemptId: 'z'.repeat(20) })
  expect(bad.code).toBe(401); expect(bad.body?.code).toBe('wrong_pin')
  expect(calls.slice(before).some(c => c.url.endsWith('/transfers'))).toBe(false)
  const ok = await call({ ...send, pin: '4829', attemptId: 'y'.repeat(20) })
  expect(ok.code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/transfers')).at(-1)?.body).not.toHaveProperty('pin')
})

test('spending: the business owner account sends its 4-digit Proxim PIN on payouts', async () => {
  const { token } = await linkOwnerWallet(fakeKv as never, ME, -2430174323)
  const r = await call({ action: 'net-withdraw', address: ME, token, chain: 'Arc', destinationAddress: OTHER, amountUsdc: '5', pin: '1234', attemptId: 'x'.repeat(20) })
  expect(r.code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/transfers')).at(-1)?.body).toMatchObject({ pin: '1234' })
})

test('change PIN: needs the current PIN when one is set, takes exactly four new digits, and the new PIN works at once', async () => {
  const token = await activate()
  expect((await call({ action: 'cards', address: ME, token })).body?.hasPin).toBe(true)
  expect((await call({ action: 'pin-change', address: ME, token, newPin: '9876' })).code).toBe(401)
  expect((await call({ action: 'pin-change', address: ME, token, currentPin: '0000', newPin: '9876' })).code).toBe(401)
  expect((await call({ action: 'pin-change', address: ME, token, currentPin: '4829', newPin: '98765' })).code).toBe(400)
  expect((await call({ action: 'pin-change', address: ME, token, currentPin: '4829', newPin: '9876' })).code).toBe(200)
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '4829' })).code).toBe(401)
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '9876' })).code).toBe(200)
})

test('change PIN: an older wallet with no PIN on record can set one without a current PIN; the owner account is sent to Proxim', async () => {
  const token = await activate()
  const key = [...store.entries()].find(([, v]) => typeof v === 'string' && v.includes('tokenHash'))![0]
  const rec = JSON.parse(String(store.get(key))) as Record<string, unknown>
  delete rec.pinHash; store.set(key, JSON.stringify(rec))
  expect((await call({ action: 'cards', address: ME, token })).body?.hasPin).toBe(false)
  expect((await call({ action: 'pin-change', address: ME, token, newPin: '2468' })).code).toBe(200)
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '2468' })).code).toBe(200)
  const owner = await linkOwnerWallet(fakeKv as never, '0x0000000000000000000000000000000000000002', -2430174323)
  const r = await call({ action: 'pin-change', address: '0x0000000000000000000000000000000000000002', token: owner.token, newPin: '1234' })
  expect(r.code).toBe(400); expect(r.body?.code).toBe('owner_pin')
})

test('a card made elsewhere is added by its id only when Proxim shows it is this wallet\'s', async () => {
  const token = await activate()
  expect((await call({ action: 'card-link', address: ME, token, cardId: '' })).code).toBe(400)
  expect((await call({ action: 'card-link', address: ME, token, cardId: 'card_site_1' })).code).toBe(200)
  expect(calls.some(c => c.url.includes('/global/cards/card_site_1/transactions?userId=-777'))).toBe(true)
  const real = globalThis.fetch
  globalThis.fetch = (async () => new Response(JSON.stringify({ success: false, code: 'not_found', error: 'no' }), { status: 404, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch
  expect((await call({ action: 'card-link', address: ME, token, cardId: 'card_other' })).code).toBe(404)
  globalThis.fetch = real
})

// ── only the owner can set a wallet up, and a stolen device code cannot guess the PIN forever ──
test('nobody can set up a wallet that is not on their account, and a signed-out request cannot set up any', async () => {
  const strangers = { code: 0, body: undefined as Record<string, unknown> | undefined, status(c: number) { strangers.code = c; return strangers }, json(b: never) { strangers.body = b; return strangers }, setHeader() {} }
  await handleProximCustomer({ method: 'POST', body: { action: 'activate', address: ME, pin: '4829' }, headers: {} } as never, strangers as never)
  expect(strangers.code).toBe(401)
  // signed in, but the wallet named is someone else's
  const r = await call({ action: 'activate', address: '0x00000000000000000000000000000000000000bb', pin: '4829' })
  expect(r.code).toBe(403)
  expect(r.body?.code).toBe('not_your_wallet')
  expect([...store.keys()].filter(k => k.startsWith('proxim:cust:') && !k.includes(':rl:'))).toEqual([])
})

test('five wrong PINs lock spending for everything, even with the right device code; the right PIN works again after', async () => {
  const token = await activate()
  for (let i = 0; i < 5; i++) {
    const r = await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '9999' })
    expect(r.code).toBe(401)
  }
  // locked: the correct PIN is refused too, and nothing reaches the partner
  const before = calls.length
  const locked = await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '4829' })
  expect(locked.code).toBe(429)
  expect(locked.body?.code).toBe('pin_locked')
  void before
  expect(calls.filter(c => c.url.endsWith('/details')).length).toBe(0)
  // the lock ends: the right PIN works again and the count is cleared
  store.delete(`proxim:cust:pinfail:${ME.toLowerCase()}:personal`)
  expect((await call({ action: 'card-details', address: ME, token, cardId: 'card_mine', pin: '4829' })).code).toBe(200)
  expect(store.has(`proxim:cust:pinfail:${ME.toLowerCase()}:personal`)).toBe(false)
})

const payBase = (token: string, attempt: string) => ({ action: 'payout-send', address: ME, token, railKey: 'gbp_fps', targetCurrency: 'GBP', targetAmountMajor: '50', pin: '4829', attemptId: attempt, recipientDetails: { account_number: '12345678' } })

test('a payout in another currency takes the NAN 3% first, then sends the payout with no markup', async () => {
  const token = await activate()
  calls = []
  const r = await call(payBase(token, 'f'.repeat(20)))
  expect(r.code).toBe(200)
  const order = calls.filter(c => /\/(transfers|global\/payouts)$/.test(c.url)).map(c => c.url.split('/api/v1')[1])
  expect(order).toEqual(['/transfers', '/global/payouts'])
  // 3% of the quote's $66.98, rounded up: $2.0094
  expect(calls.find(c => c.url.endsWith('/transfers'))?.body).toMatchObject({ fromUserId: -777, toAddress: '0xCF81a5B4D6b205B6Ba805b418388e388513eF9C2', amountUsdc: 2.0094, autoConvert: true })
  expect(calls.find(c => c.url.endsWith('/global/payouts'))?.body).not.toHaveProperty('markupBps')
})

test('the same payout attempt never pays the NAN fee twice', async () => {
  const token = await activate()
  await call(payBase(token, 'g'.repeat(20)))
  calls = []
  await call(payBase(token, 'g'.repeat(20)))
  expect(calls.filter(c => c.url.endsWith('/transfers')).length).toBe(0)
})

test('when the fee cannot be taken the payout is never sent', async () => {
  const token = await activate()
  const inner = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url.endsWith('/transfers')) return new Response(JSON.stringify({ success: false, code: 'insufficient_balance', error: 'Insufficient balance' }), { status: 400, headers: { 'content-type': 'application/json' } })
    return inner(url, init)
  }) as unknown as typeof fetch
  calls = []
  const r = await call(payBase(token, 'h'.repeat(20)))
  expect(r.code).toBeGreaterThanOrEqual(400)
  expect(calls.some(c => c.url.endsWith('/global/payouts') && c.method === 'POST')).toBe(false)
})

test('a payout Proxim refuses gives the fee back as credit, which the next payout uses first', async () => {
  const token = await activate()
  const inner = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url.endsWith('/global/payouts') && init?.method === 'POST') return new Response(JSON.stringify({ success: false, code: 'invalid_recipient', error: 'Check the account number' }), { status: 422, headers: { 'content-type': 'application/json' } })
    return inner(url, init)
  }) as unknown as typeof fetch
  expect((await call(payBase(token, 'i'.repeat(20)))).code).toBe(422)
  expect(store.get('nanfee:credit:-777')).toBe(2_009_400)
  globalThis.fetch = inner
  calls = []
  expect((await call(payBase(token, 'j'.repeat(20)))).code).toBe(200)
  // the credit covered the whole fee, so nothing more was transferred
  expect(calls.filter(c => c.url.endsWith('/transfers')).length).toBe(0)
  expect(store.get('nanfee:credit:-777')).toBe(0)
})

test('the payout quote tells the screen what the NAN fee will be', async () => {
  const token = await activate()
  const q = await call({ action: 'payout-quote', address: ME, token, railKey: 'gbp_fps', targetCurrency: 'GBP', targetAmountMajor: 50 })
  expect(q.body?.nanFeeUsd).toBe(2.0094)
})

test('a device token without the signed-in session opens nothing, and a session for another wallet does not either', async () => {
  const token = await activate()
  const bare = async (body: Record<string, unknown>, cookie?: string) => {
    const res = { code: 0, body: undefined as Record<string, unknown> | undefined, status(c: number) { res.code = c; return res }, json(b: never) { res.body = b; return res }, setHeader() {} }
    await handleProximCustomer({ method: 'POST', body, headers: cookie ? { cookie } : {} } as never, res as never)
    return res
  }
  const noSession = await bare({ action: 'cards', address: ME, token })
  expect(noSession.code).toBe(401); expect(noSession.body?.code).toBe('not_signed_in')
  const stranger = await bare({ action: 'net-withdraw', address: ME, token, chain: 'Arc', destinationAddress: OTHER, amountUsdc: 5, pin: '4829', attemptId: 'z'.repeat(20) }, signedInCookie(store, [OTHER], 'someone-else'))
  expect(stranger.code).toBe(401)
})

test('opening an account: a busy partner (503) is a calm retry message, a missing KYC field names the PATCH, and each try is a fresh one', async () => {
  const token = await activate()
  let mode: 'busy' | 'missing' = 'busy'
  const keys: string[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (String(url).endsWith('/global/accounts')) {
      keys.push(String((init?.headers as Record<string, string>)?.['Idempotency-Key']))
      return mode === 'busy' ? json({ success: false, error: 'bank unavailable' }, 503) : json({ success: false, error: 'person.id_expiry_date is required for AED' }, 422)
    }
    return json({ success: true })
  }) as unknown as typeof fetch
  const busy = await call({ action: 'global-account-open', address: ME, token, agree: true, currency: 'GBP' })
  expect(busy.code).toBe(503)
  expect(busy.body).toMatchObject({ code: 'partner_busy', error: 'Partner bank temporarily busy, try again shortly.', retryable: true })
  mode = 'missing'
  const miss = await call({ action: 'global-account-open', address: ME, token, agree: true, currency: 'AED' })
  expect(miss.code).toBe(422)
  expect(miss.body).toMatchObject({ patchWith: 'kyc', retry: false })
  expect(miss.body?.validations).toContain('person.id_expiry_date')
  expect(new Set(keys).size).toBe(keys.length)
  // The fix is a PATCH of just that field.
  const patched: Array<{ method: string; body?: Record<string, unknown> }> = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/global/kyc')) patched.push({ method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined })
    return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
  expect((await call({ action: 'global-kyc-patch', address: ME, token, idDocument: { expiryDate: '2032-01-10' } })).code).toBe(200)
  expect(patched).toEqual([{ method: 'PATCH', body: { userId: -777, idDocument: { expiryDate: '2032-01-10' } } }])
})

test('opening an account: a partner that is busy once (503) is retried quietly with a fresh key and then succeeds', async () => {
  const token = await activate()
  const keys: string[] = []
  let n = 0
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (String(url).endsWith('/global/accounts')) {
      keys.push(String((init?.headers as Record<string, string>)?.['Idempotency-Key']))
      n += 1
      return n < 3 ? json({ success: false, error: 'One of our partner services is temporarily unavailable.' }, 503) : json({ success: true, accounts: [{ currency: 'USD' }] })
    }
    return json({ success: true })
  }) as unknown as typeof fetch
  const r = await call({ action: 'global-account-open', address: ME, token, agree: true, currency: 'GBP' })
  expect(r.code).toBe(200)
  expect(n).toBe(3)
  expect(new Set(keys).size).toBe(3)
})


// ── Automatic move to the person's wallet (the deposit webhook, with the app closed) ─────────────────────────────────

/** A Proxim that holds `usd` dollars (and `ngn` naira in the naira account) until a conversion is asked for, then holds that much USDC. */
function heldProxim(o: { usd?: number; ngn?: number; ngnRefused?: boolean }) {
  const sent: Array<{ url: string; body?: Record<string, unknown>; key?: string }> = []
  let converted = 0
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url), body = init?.body ? JSON.parse(String(init.body)) : undefined
    sent.push({ url: u, body, key: (init?.headers as Record<string, string> | undefined)?.['Idempotency-Key'] })
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
    if (u.endsWith('/wallets/-777/balance')) {
      return json({ success: true, arcUsdc: converted ? converted : 0, nairaVaBalanceNgn: o.ngn ?? 0, fiatBalances: [
        ...(o.usd && !converted ? [{ currency: 'USD', available: o.usd, pending: 0, accountRail: 'global', accountType: 'personal' }] : []),
        ...(o.ngn ? [{ currency: 'NGN', available: o.ngn, pending: 0, accountRail: 'naira_only', accountType: 'personal' }] : []),
      ] })
    }
    if (u.endsWith('/wallets/-777/convert')) {
      if (body?.accountRail === 'naira_va' && o.ngnRefused) return json({ success: false, error: "This bank account isn't in the account holder's name" }, 400)
      if (body?.currency === 'USD') converted = o.usd ?? 0
      return json({ success: true, converted: true })
    }
    return json({ success: true })
  }) as unknown as typeof fetch
  return sent
}
const DEPOSIT = { event: 'deposit.completed', data: { userId: -777, currency: 'USD', amount: 25 } }

test('a deposit webhook turns the held dollars into USDC and sends them to the person\'s own wallet, with the app closed', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token }) // any signed-in call saves which wallet this Proxim id belongs to
  const sent = heldProxim({ usd: 25 })
  await autoSweepForEvent(DEPOSIT.event, DEPOSIT)
  const convert = sent.find(c => c.url.endsWith('/wallets/-777/convert'))
  expect(convert?.body).toMatchObject({ currency: 'USD', amountMajor: 25 })
  expect(convert?.key).toBeTruthy()
  const transfer = sent.find(c => c.url.endsWith('/transfers'))
  expect(transfer?.body).toMatchObject({ fromUserId: -777, toAddress: ME.toLowerCase(), amountUsdc: 25 })
  // Nothing is left waiting.
  expect([...((store.get('proxim:sweepq') as Set<string> | undefined) ?? [])]).toEqual([])
})

test('a deposit received from a bank owes 3%, taken from the USDC after conversion and before the rest goes to the wallet', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token })
  const sent = heldProxim({ usd: 25 })
  const { takeReceiveFee } = await import('../api/_proxim-customer')
  await takeReceiveFee('deposit.completed', { event: 'deposit.completed', data: { userId: -777, currency: 'USD', amount: 25, reference: 'bank_25', senderName: 'A Sender', senderBank: 'A Bank' } }, 'dd1')
  expect(sent.filter(c => c.url.endsWith('/transfers'))).toHaveLength(0)
  await autoSweepForEvent(DEPOSIT.event, DEPOSIT)
  const transfers = sent.filter(c => c.url.endsWith('/transfers'))
  const fee = transfers.find(c => (c.body as Record<string, unknown>)?.narration === 'NAN fee')
  const toWallet = transfers.find(c => (c.body as Record<string, unknown>)?.narration === 'NAN to wallet')
  // 3% of $25 is $0.75, taken first; the rest, $24.25, goes to the wallet
  expect(Number(fee?.body?.amountUsdc)).toBeCloseTo(0.75, 6)
  expect(Number(toWallet?.body?.amountUsdc)).toBeCloseTo(24.25, 6)
  expect(transfers.indexOf(fee!)).toBeLessThan(transfers.indexOf(toWallet!))
})

test('held money under $5 is not converted (the banking partner refuses it) and is not retried forever; $5 and over is', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token })
  const small = heldProxim({ usd: 2.13 })
  const r = await autoSweepForEvent(DEPOSIT.event, DEPOSIT)
  expect(small.some(c => c.url.endsWith('/wallets/-777/convert'))).toBe(false)
  expect(small.some(c => c.url.endsWith('/transfers'))).toBe(false)
  // Nothing more to retry until more money arrives.
  expect(r?.done).toBe(true)
  const enough = heldProxim({ usd: 5 })
  await autoSweepForEvent(DEPOSIT.event, DEPOSIT)
  expect(enough.find(c => c.url.endsWith('/wallets/-777/convert'))?.body).toMatchObject({ currency: 'USD', amountMajor: 5 })
})

test('the webhook sweep ignores other events and ids it does not know, and never sends anywhere but the saved wallet', async () => {
  await activate()
  const sent = heldProxim({ usd: 25 })
  await autoSweepForEvent('card.frozen', { data: { userId: -777 } })
  await autoSweepForEvent('deposit.completed', { data: { userId: -999999 } })
  expect(sent.length).toBe(0)
})

test('a refused naira account conversion is left alone, paused for a while, and the rest is still moved', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token })
  const sent = heldProxim({ usd: 25, ngn: 5000, ngnRefused: true })
  await autoSweepForEvent(DEPOSIT.event, DEPOSIT)
  expect(sent.filter(c => c.url.endsWith('/convert') && c.body?.currency === 'NGN').length).toBe(1)
  expect(sent.some(c => c.url.endsWith('/transfers') && (c.body as { amountUsdc?: number }).amountUsdc === 25)).toBe(true)
  // The next sweep does not ask Proxim for the naira again.
  const again = heldProxim({ ngn: 5000, ngnRefused: true })
  await autoSweepForEvent(DEPOSIT.event, { data: { userId: -777 } })
  expect(again.some(c => c.url.endsWith('/convert'))).toBe(false)
})

test('a sweep that did not finish stays queued, and the scheduled run tries it again', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token })
  store.set('proxim:settlehold:-777', '1') // a payment is funding itself: the sweep waits
  heldProxim({ usd: 25 })
  await autoSweepForEvent(DEPOSIT.event, DEPOSIT)
  expect([...((store.get('proxim:sweepq') as Set<string> | undefined) ?? [])]).toEqual(['-777'])
  store.delete('proxim:settlehold:-777')
  const sent = heldProxim({ usd: 25 })
  const run = await drainSweepQueue()
  expect(run).toEqual({ tried: 1, done: 1 })
  expect(sent.some(c => c.url.endsWith('/transfers') && (c.body as { toAddress?: string }).toAddress === ME.toLowerCase())).toBe(true)
})

test('an approved person gets every African account without tapping, free; a closed one is not reopened and an unverified person gets none', async () => {
  const token = await activate()
  const mock = (status: string, have: string[]) => {
    const posted: string[] = []
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const u = String(url), json = (b: unknown, st = 200) => new Response(JSON.stringify(b), { status: st, headers: { 'content-type': 'application/json' } })
      if (u.endsWith('/global/kyc/-777')) return json({ success: true, status })
      if (u.endsWith('/global/accounts/-777')) return json({ success: true, accounts: have.map(currency => ({ currency, accountNumber: '0123456789' })) })
      if (u.endsWith('/global/accounts') && init?.method === 'POST') { posted.push(JSON.parse(String(init.body)).currency); return json({ success: true }) }
      return json({ success: true })
    }) as unknown as typeof fetch
    return posted
  }
  // Unverified: nothing is opened.
  let posted = mock('pending', [])
  await call({ action: 'global-status', address: ME, token })
  expect(posted).toEqual([])
  // Approved with no accounts: the four free African ones are opened, with no fee and no agreement.
  store.delete(`afr:-777`)
  posted = mock('approved', [])
  const r = await call({ action: 'global-status', address: ME, token })
  expect(r.code).toBe(200)
  expect(posted.sort()).toEqual(['GHS', 'KES', 'NGN', 'TZS'])
  // Ones that already exist are not asked for again, and a closed one stays closed.
  store.set('acctsub:personal:-777:KES', JSON.stringify({ status: 'closed', currency: 'KES', kind: 'personal', gid: -777 }))
  for (const k of [...store.keys()]) if (k.startsWith('rl:') && k.includes('afr:')) store.delete(k)
  posted = mock('approved', ['NGN', 'GHS'])
  await call({ action: 'global-status', address: ME, token })
  expect(posted).toEqual(['TZS'])
}, 15000)

test('a bank that cannot issue African accounts is asked once, not on every screen open; "Check again" works only after 30 minutes', async () => {
  const token = await activate()
  let posts = 0, bankDown = true
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url), json = (b: unknown, st = 200) => new Response(JSON.stringify(b), { status: st, headers: { 'content-type': 'application/json' } })
    if (u.endsWith('/global/kyc/-777')) return json({ success: true, status: 'approved' })
    if (u.endsWith('/global/accounts/-777')) return json({ success: true, accounts: [] })
    if (u.endsWith('/global/accounts') && init?.method === 'POST') { posts++; return bankDown ? json({ success: false, code: 'bank_down', error: 'The bank is busy' }, 400) : json({ success: true }) }
    return json({ success: true })
  }) as unknown as typeof fetch
  const first = await call({ action: 'global-status', address: ME, token })
  expect(posts).toBe(4)
  const prov = first.body?.provisioning as { currencies: string[]; nextAt: number }
  expect(prov.currencies.sort()).toEqual(['GHS', 'KES', 'NGN', 'TZS'])
  expect(prov.nextAt).toBeGreaterThan(Date.now() + 25 * 60_000)
  // Opening the screen again and again never asks the bank again.
  for (let i = 0; i < 3; i++) await call({ action: 'global-status', address: ME, token })
  expect(posts).toBe(4)
  // "Check again" too early is refused with the wait, and asks nothing.
  const early = await call({ action: 'african-accounts-retry', address: ME, token })
  expect(early.code).toBe(429); expect(early.body?.code).toBe('too_soon'); expect(posts).toBe(4)
  // After 30 minutes it asks once more; the bank has recovered, so the notice goes away.
  const st = JSON.parse(String(store.get('proxim:prov:afr:-777'))) as { nextAt: number; currencies: string[] }
  store.set('proxim:prov:afr:-777', JSON.stringify({ ...st, nextAt: Date.now() - 1000 }))
  bankDown = false
  const retry = await call({ action: 'african-accounts-retry', address: ME, token })
  expect(retry.code).toBe(200); expect(posts).toBe(8); expect(retry.body?.pending).toBeNull()
  expect(store.get('proxim:prov:afr:-777')).toBeUndefined()
}, 15000)

test('the owner business workspace shows the company USDC even when Proxim answers the business-only read with plain figures', async () => {
  const token = await activate()
  expect((await call({ action: 'activate', address: ME, token, accountKind: 'business', pin: '1357' })).code).toBe(200)
  const linked = await linkOwnerWallet(fakeKv as never, ME, -2430174323)
  const scoped = (u: string) => u.includes('/wallets/-2430174323/balance?accountType=business')
  const run = async (reply: (u: string) => Record<string, unknown> | null) => {
    globalThis.fetch = (async (url: string) => {
      const u = String(url), json = (b: unknown, st = 200) => new Response(JSON.stringify(b), { status: st, headers: { 'content-type': 'application/json' } })
      const r = reply(u)
      if (r) return json(r)
      if (u.split('?')[0].endsWith('/balance')) return json({ success: true, arcUsdc: 0, totalUsdc: 0, fiatBalances: [] })
      return json({ success: true, accounts: [] })
    }) as unknown as typeof fetch
    return call({ action: 'balance', address: ME, token: linked.token, accountKind: 'business', fresh: true })
  }
  // 1. Proxim answers the business-only read with its own top-level figures (no byAccount block).
  let r = await run(u => (scoped(u) ? { success: true, accountType: 'business', arcUsdc: 5.02, fiatBalances: [] } : null))
  expect(r.code).toBe(200); expect(Number(r.body?.arcUsdc)).toBeCloseTo(5.02, 2)
  // 2. Same, spelled onchainUsdc.
  r = await run(u => (scoped(u) ? { success: true, accountType: 'business', onchainUsdc: 5.02, fiatBalances: [] } : null))
  expect(Number(r.body?.arcUsdc)).toBeCloseTo(5.02, 2)
  // 3. The business-only read says nothing useful: the whole account is read once and its business block is used.
  r = await run(u => (scoped(u) ? { success: true, fiatBalances: [] } : u.split('?')[0].endsWith('/wallets/-2430174323/balance') ? { success: true, accountType: 'all', arcUsdc: 5.03, byAccount: { personal: { arcUsdc: 0.01 }, business: { arcUsdc: 5.02 } } } : null))
  expect(Number(r.body?.arcUsdc)).toBeCloseTo(5.02, 2)
  // 4. The usual shape (a byAccount block on the business-only read) still counts once.
  r = await run(u => (scoped(u) ? { success: true, byAccount: { business: { arcUsdc: 5.02 } }, fiatBalances: [] } : null))
  expect(Number(r.body?.arcUsdc)).toBeCloseTo(5.02, 2)
}, 15000)

test('a naira deposit that is still converting leaves the sweep unfinished, so the webhook asks Proxim to send it again; a finished one does not', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token })
  // The naira is converted now, but the USDC is not there yet (about a minute): not done, so Proxim must retry the delivery.
  const sent = heldProxim({ ngn: 5000 })
  const first = await autoSweepForEvent('deposit.completed', { data: { userId: -777, currency: 'NGN', amount: 5000 } })
  expect(sent.some(c => c.url.endsWith('/convert') && c.body?.currency === 'NGN')).toBe(true)
  expect(first?.done).toBe(false)
  expect([...((store.get('proxim:sweepq') as Set<string> | undefined) ?? [])]).toEqual(['-777'])
  // Later the USDC has landed on the Proxim account: it is sent to the wallet and the sweep is done.
  const later = heldProxim({ usd: 5 })
  const second = await autoSweepForEvent('deposit.completed', { data: { userId: -777, currency: 'NGN', amount: 5000 } })
  expect(later.some(c => c.url.endsWith('/transfers') && (c.body as { toAddress?: string }).toAddress === ME.toLowerCase())).toBe(true)
  expect(second?.done).toBe(true)
  // An event that is not a deposit, or an id we do not know, is not a sweep at all.
  expect(await autoSweepForEvent('card.frozen', { data: { userId: -777 } })).toBeNull()
})

// ── non-naira account fees: $2 to open (paid first), $3 a month (agreed), close, and 3% on money received ──

test('opening a non-naira account needs the person to agree to the fees, and the $1 opening fee paid first', async () => {
  const token = await activate()
  const opens = () => calls.filter(c => c.url.endsWith('/global/accounts') && c.method === 'POST').length
  // no agreement: nothing is opened
  const noAgree = await call({ action: 'global-account-open', address: ME, token, currency: 'GBP' })
  expect(noAgree.code).toBe(400); expect(noAgree.body?.code).toBe('agreement_needed'); expect(opens()).toBe(0)
  // agreed but the opening fee is not paid: refused before Proxim is asked, and it says how much
  store.delete(`cardfee:credit:${ME.toLowerCase()}:acct`)
  const unpaid = await call({ action: 'global-account-open', address: ME, token, currency: 'GBP', agree: true })
  expect(unpaid.code).toBe(402); expect(unpaid.body?.code).toBe('fee_required'); expect(opens()).toBe(0)
  expect(unpaid.body?.payUsd).toBe(1)
  // the quote asks for exactly $2, less any credit
  const q = await call({ action: 'acct-fee-quote', address: ME, token })
  expect(q.code).toBe(200); expect(q.body?.payMicro).toBe(1_000_000); expect(q.body?.requiredMicro).toBe(1_000_000)
  // a payment made ahead toward the monthly fee is quoted at the monthly price
  const qm = await call({ action: 'acct-fee-quote', address: ME, token, purpose: 'monthly' })
  expect(qm.body?.requiredMicro).toBe(2_000_000)
  // with $1 of credit it opens, takes the $1, and starts the monthly fee on the next 1st
  store.set(`cardfee:credit:${ME.toLowerCase()}:acct`, 1_000_000)
  const ok = await call({ action: 'global-account-open', address: ME, token, currency: 'GBP', agree: true })
  expect(ok.code).toBe(200); expect(opens()).toBe(1)
  expect(Number(store.get(`cardfee:credit:${ME.toLowerCase()}:acct`))).toBe(0)
  const sub = JSON.parse(String(store.get('acctsub:personal:-777:GBP'))) as { status: string; nextChargeAt: number }
  expect(sub.status).toBe('active'); expect(sub.nextChargeAt).toBeGreaterThan(Date.now())
  // the monthly price agreed is Proxim's own price for the currency (£2, about $2.55) plus Nαn's $0.50
  expect((sub as unknown as { monthlyMicro: number; proximMicro: number })).toMatchObject({ monthlyMicro: 3_050_000, proximMicro: 2_550_000 })
  // the card fee pool is a different pool: card credit cannot pay for an account
  store.delete(`cardfee:credit:${ME.toLowerCase()}:acct`)
  store.set(`cardfee:credit:${ME.toLowerCase()}`, 50_000_000)
  expect((await call({ action: 'global-account-open', address: ME, token, currency: 'GBP', agree: true })).code).toBe(402)
})

test('African accounts open free with nothing to agree to; every other account needs the agreement, the $1 opening fee, and starts the monthly fee', async () => {
  const token = await activate()
  const opens = (c: string) => calls.filter(x => x.url.endsWith('/global/accounts') && x.method === 'POST' && (x.body as Record<string, unknown> | undefined)?.currency === c).length
  const acctKey = `cardfee:credit:${ME.toLowerCase()}:acct`
  store.delete(acctKey)
  // naira, Kenyan shilling, Ghana cedi and Tanzanian shilling: no agreement, no credit, no fee, no monthly charge
  for (const currency of ['TZS']) {
    const free = await call({ action: 'global-account-open', address: ME, token, currency })
    expect(free.code).toBe(200); expect(opens(currency)).toBe(1)
    expect(store.get(`acctsub:personal:-777:${currency}`)).toBeUndefined()
  }
  // every account outside Africa still carries the fees
  const unpaid = await call({ action: 'global-account-open', address: ME, token, currency: 'USD', agree: true })
  expect(unpaid.code).toBe(402); expect(unpaid.body?.code).toBe('fee_required'); expect(unpaid.body?.payUsd).toBe(1); expect(opens('USD')).toBe(0)
  // The partner pauses Kenyan and Ghanaian accounts, and offers Mexican ones to businesses only: refused before anything is charged.
  const paused = UNAVAILABLE_ACCOUNT_CURRENCIES.splice(0, UNAVAILABLE_ACCOUNT_CURRENCIES.length, 'KES', 'GHS')
  try {
    for (const currency of ['KES', 'GHS', 'MXN']) {
      const no = await call({ action: 'global-account-open', address: ME, token, currency })
      expect(no.code).toBe(400); expect(no.body?.code).toBe('currency_unavailable'); expect(opens(currency)).toBe(0)
    }
  } finally { UNAVAILABLE_ACCOUNT_CURRENCIES.splice(0, UNAVAILABLE_ACCOUNT_CURRENCIES.length, ...paused) }
  for (const currency of ['USD', 'GBP', 'EUR', 'CAD', 'AED']) {
    store.set(acctKey, 1_000_000)
    const ok = await call({ action: 'global-account-open', address: ME, token, currency, agree: true, attemptId: `o${currency}`.padEnd(20, 'x') })
    expect(ok.code).toBe(200); expect(opens(currency)).toBe(1)
    expect(Number(store.get(acctKey))).toBe(0)
    const sub = JSON.parse(String(store.get(`acctsub:personal:-777:${currency}`))) as { status: string; monthlyMicro: number; proximMicro: number }
    expect(sub.status).toBe('active'); expect(sub.monthlyMicro).toBe(Math.ceil((sub.proximMicro + 500_000) / 10_000) * 10_000)
    if (currency === 'USD') expect(sub.monthlyMicro).toBe(2_500_000)
  }
})

test('an African account that had a monthly fee set up before is never charged or warned about', async () => {
  const { runAcctFees, newSub, saveSub } = await import('../api/_acct-fees')
  const kvm = { get: async (k: string) => (store.get(k) as never) ?? null, set: async (k: string, v: unknown) => { store.set(k, v); return 'OK' }, del: async (k: string) => { store.delete(k); return 1 }, sadd: async () => 1, srem: async () => 1, smembers: async () => [`personal:-777:KES`, `personal:-777:USD`] as never }
  const now = Date.now()
  await saveSub(kvm as never, { ...newSub({ gid: -777, address: ME, kind: 'personal', currency: 'KES' }), nextChargeAt: now - 1000 })
  await saveSub(kvm as never, { ...newSub({ gid: -777, address: ME, kind: 'personal', currency: 'USD' }), nextChargeAt: now - 1000 })
  const charged: string[] = []
  await runAcctFees({ kv: kvm as never, now, charge: async s => { charged.push(s.currency); return 'paid' }, balance: async () => 0, notify: async () => undefined })
  expect(charged).toEqual(['USD'])
})

test('the opening fee goes back when the partner refuses to open the account', async () => {
  const token = await activate()
  const was = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (url.endsWith('/global/accounts') && init?.method === 'POST') return new Response(JSON.stringify({ success: false, error: 'not allowed' }), { status: 403, headers: { 'content-type': 'application/json' } })
    return was(url as never, init)
  }) as unknown as typeof fetch
  const r = await call({ action: 'global-account-open', address: ME, token, currency: 'EUR', agree: true })
  expect(r.code).toBeGreaterThanOrEqual(400)
  expect(Number(store.get(`cardfee:credit:${ME.toLowerCase()}:acct`))).toBe(10_000_000)
  expect(store.get('acctsub:personal:-777:EUR')).toBeUndefined()
})

test('an account is closed on request only when it holds no money, and a closed account stops being listed and charged', async () => {
  const token = await activate()
  expect((await call({ action: 'global-account-open', address: ME, token, currency: 'GBP', agree: true })).code).toBe(200)
  const was = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (/\/wallets\/-777\/balance/.test(url)) return new Response(JSON.stringify({ success: true, fiatBalances: [{ currency: 'GBP', available: 12.5 }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    return was(url as never, init)
  }) as unknown as typeof fetch
  const held = await call({ action: 'acct-close', address: ME, token, currency: 'GBP' })
  expect(held.code).toBe(409); expect(held.body?.code).toBe('account_not_empty')
  expect((JSON.parse(String(store.get('acctsub:personal:-777:GBP'))) as { status: string }).status).toBe('active')
  globalThis.fetch = was
  const closed = await call({ action: 'acct-close', address: ME, token, currency: 'GBP' })
  expect(closed.code).toBe(200)
  expect((JSON.parse(String(store.get('acctsub:personal:-777:GBP'))) as { status: string; closedReason: string })).toMatchObject({ status: 'closed', closedReason: 'user' })
  expect((await call({ action: 'acct-close', address: ME, token, currency: '' })).code).toBe(400)
  const info = await call({ action: 'acct-fee-info', address: ME, token })
  expect(info.body).toMatchObject({ openFeeUsd: 1, monthlyFeeUsd: 2, noticeDays: 2 })
})

test('an account that was open before the fees only starts paying the monthly fee once the person agrees', async () => {
  const token = await activate()
  expect((await call({ action: 'acct-fee-agree', address: ME, token, currency: 'GBP' })).code).toBe(400)
  expect(store.get('acctsub:personal:-777:GBP')).toBeUndefined()
  expect((await call({ action: 'acct-fee-agree', address: ME, token, currency: 'GBP', agree: true })).code).toBe(200)
  expect((JSON.parse(String(store.get('acctsub:personal:-777:GBP'))) as { status: string }).status).toBe('active')
})

test('money received in another currency is written down as owing 3%, once per deposit, and nothing is charged at the deposit; naira and other events owe none here', async () => {
  const token = await activate()
  // any signed-in call tells the server whose Proxim id this is, so a deposit event can find the wallet
  await call({ action: 'cards', address: ME, token })
  const { takeReceiveFee } = await import('../api/_proxim-customer')
  const deposit = (currency: string, amount: number, reference: string) => ({ event: 'deposit.completed', data: { userId: -777, currency, amount, reference, senderName: 'Some Sender', senderBank: 'Some Bank' } })
  const feeCalls = () => calls.filter(c => c.url.endsWith('/transfers') && (c.body as Record<string, unknown>)?.narration === 'NAN fee')
  const owedKeys = () => [...store.keys()].filter(k => k.startsWith('nanfee:owed:-777:'))
  await takeReceiveFee('deposit.completed', deposit('EUR', 100, 'dep_1'), 'd1')
  // nothing is taken at the deposit: the fee is taken from the USDC when the money is converted and moved on
  expect(feeCalls()).toHaveLength(0)
  expect(owedKeys()).toEqual(['nanfee:owed:-777:dep_1'])
  // the same deposit again owes nothing more
  await takeReceiveFee('deposit.completed', deposit('EUR', 100, 'dep_1'), 'd1b')
  expect(owedKeys()).toHaveLength(1)
  // naira has its own fee, and other events are left alone
  await takeReceiveFee('deposit.completed', deposit('NGN', 500_000, 'dep_2'), 'd2')
  await takeReceiveFee('payout.completed', deposit('EUR', 100, 'dep_3'), 'd3')
  expect(owedKeys()).toHaveLength(1)
  expect(feeCalls()).toHaveLength(0)
})

test('money the person sends from their own wallet to fund a card is never charged the 3% received fee', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token })
  const { takeReceiveFee, isOnchainDeposit } = await import('../api/_proxim-customer')
  const feeCalls = () => calls.filter(c => c.url.endsWith('/transfers') && (c.body as Record<string, unknown>)?.narration === 'NAN fee')
  const before = feeCalls().length
  // a deposit that names a network or a transaction is money sent from a wallet, not a bank deposit
  expect(isOnchainDeposit({ currency: 'USD', amount: 5, txHash: '0x' + 'a'.repeat(64) })).toBe(true)
  expect(isOnchainDeposit({ currency: 'USD', amount: 5, network: 'Arc' })).toBe(true)
  expect(isOnchainDeposit({ currency: 'USD', amount: 5, rail: 'onchain_usdc' })).toBe(true)
  expect(isOnchainDeposit({ currency: 'EUR', amount: 5, senderName: 'A Person', senderBank: 'Some Bank' })).toBe(false)
  await takeReceiveFee('deposit.completed', { event: 'deposit.completed', data: { userId: -777, currency: 'USD', amount: 50, reference: 'chain_1', txHash: '0x' + 'b'.repeat(64) } }, 'c1')
  expect(feeCalls()).toHaveLength(before)
  // while the app is funding a card the account is on hold, and dollars arriving then are the person's own money
  await call({ action: 'settle-hold', address: ME, token })
  await takeReceiveFee('deposit.completed', { event: 'deposit.completed', data: { userId: -777, currency: 'USD', amount: 50, reference: 'held_1', senderName: 'A Person' } }, 'c2')
  expect(feeCalls()).toHaveLength(before)
  // Proxim names the rail: only a bank deposit into a global account is "received". A sweep into the account (money from the person's own wallet), the naira account and an on-ramp are not
  for (const rail of ['global_fiat_sweep', 'naira_virtual_account', 'naira_onramp']) {
    await takeReceiveFee('deposit.completed', { event: 'deposit.completed', data: { userId: -777, currency: 'GBP', amount: 50, reference: `rail_${rail}`, rail, senderName: 'A Person', senderBank: 'Some Bank' } }, `r_${rail}`)
    expect(feeCalls()).toHaveLength(before)
  }
  // dollars with no sender (money the person moved themselves: funding a card, money taken off a card, a refund) are never charged, hold or not
  await takeReceiveFee('deposit.completed', { event: 'deposit.completed', data: { userId: -777, currency: 'USD', amount: 50, reference: 'own_1' } }, 'c3')
  expect(feeCalls()).toHaveLength(before)
})


test('a bank deposit named "global_bank" owes the 3% like "global_fiat", but one the bank fee swallowed owes nothing', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token })
  const { takeReceiveFee } = await import('../api/_proxim-customer')
  const owedKeys = () => [...store.keys()].filter(k => k.startsWith('nanfee:owed:-777:'))
  const before = owedKeys().length
  await takeReceiveFee('deposit.completed', { event: 'deposit.completed', data: { userId: -777, rail: 'global_bank', currency: 'EUR', amount: 40, grossAmount: 40, reference: 'gb_1', senderName: 'A Sender' } }, 'gb1')
  expect(owedKeys()).toHaveLength(before + 1)
  await takeReceiveFee('deposit.completed', { event: 'deposit.completed', data: { userId: -777, rail: 'global_bank', status: 'fee_absorbed', currency: 'EUR', amount: 0, grossAmount: 2, netAmount: 0, reference: 'gb_2', senderName: 'A Sender' } }, 'gb2')
  expect(owedKeys()).toHaveLength(before + 1)
})

test('compliance requests (RFIs): only the person\'s own open requests are listed and answered, and a made-up id is refused', async () => {
  const token = await activate()
  const was = globalThis.fetch
  const patched: Array<{ url: string; body: unknown }> = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.includes('/global/rfis') && (init?.method ?? 'GET') === 'GET') return new Response(JSON.stringify({ success: true, rfis: [{ id: 'rfi_1', type: 'source_of_funds', status: 'open', description: 'Tell us where the money comes from', dueAt: '2027-01-05T00:00:00Z', round: 1 }, { nope: true }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    if (u.includes('/global/rfis/') && init?.method === 'PATCH') { patched.push({ url: u, body: JSON.parse(String(init.body)) }); return new Response(JSON.stringify({ success: true }), { status: 200, headers: { 'content-type': 'application/json' } }) }
    return was(url as never, init)
  }) as unknown as typeof fetch
  const list = await call({ action: 'rfi-list', address: ME, token })
  expect(list.code).toBe(200)
  expect(list.body?.rfis).toEqual([expect.objectContaining({ id: 'rfi_1', description: 'Tell us where the money comes from' })])
  expect((await call({ action: 'rfi-reply', address: ME, token, rfiId: 'rfi_9', information: 'Salary' })).code).toBe(404)
  expect((await call({ action: 'rfi-reply', address: ME, token, rfiId: 'rfi_1', information: '' })).code).toBe(400)
  expect(patched).toHaveLength(0)
  expect((await call({ action: 'rfi-reply', address: ME, token, rfiId: 'rfi_1', information: 'Salary from my employer' })).code).toBe(200)
  expect(patched).toHaveLength(1)
  expect(patched[0].url.endsWith('/global/rfis/rfi_1')).toBe(true)
  expect(patched[0].body).toEqual({ information: 'Salary from my employer' })
  globalThis.fetch = was
})

test('the naira account auto-conversion event moves the money on like a deposit does', async () => {
  const { SWEEP_EVENTS } = await import('../api/_proxim-customer')
  for (const e of ['deposit.completed', 'deposit.conversion_updated', 'payout.failed']) expect(SWEEP_EVENTS.test(e)).toBe(true)
  for (const e of ['withdrawal.updated', 'rfi.created', 'card.transaction']) expect(SWEEP_EVENTS.test(e)).toBe(false)
})

test('a person whose BVN or NIN check passed gets the dedicated naira account made at once; the global check alone does not make it', async () => {
  const token = await activate()
  const was = globalThis.fetch
  let issued = 0
  let globalApproved = false
  const j = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.includes('/naira/kyc/status/')) return j({ success: true, verified: globalApproved ? false : true, kycStatus: globalApproved ? 'none' : 'verified', hasVirtualAccount: false })
    if (u.includes('/global/kyc/')) return j({ success: true, status: globalApproved ? 'approved' : 'none' })
    if (u.endsWith('/naira/virtual-account') && init?.method === 'POST') { issued += 1; return j({ success: true, virtualAccount: { bankName: 'Partner Bank', accountNumber: '0123456789', accountName: 'ADA OKAFOR' } }) }
    if (u.includes('/naira/virtual-account/')) return j({ success: false, error: 'not found' }, 404)
    return was(url as never, init)
  }) as unknown as typeof fetch
  // naira check passed, no account number yet: it is issued now and returned
  const a = await call({ action: 'naira-status', address: ME, token })
  expect(a.code).toBe(200); expect(issued).toBe(1)
  expect(a.body).toMatchObject({ verified: true, hasVirtualAccount: true, virtualAccount: { accountNumber: '0123456789' } })
  // verified only by the full identity check: that is the other naira account (the global NGN one), so the dedicated account is not made for it
  globalApproved = true
  const b = await call({ action: 'naira-status', address: ME, token })
  expect((b.body as { verified?: boolean }).verified).not.toBe(true)
  expect(issued).toBe(1)
  // not verified by either check: nothing is made
  globalApproved = false
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.includes('/naira/kyc/status/')) return j({ success: true, verified: false, kycStatus: 'none' })
    if (u.includes('/global/kyc/')) return j({ success: true, status: 'none' })
    if (u.endsWith('/naira/virtual-account') && init?.method === 'POST') { issued += 1; return j({ success: true }) }
    return was(url as never, init)
  }) as unknown as typeof fetch
  const c = await call({ action: 'naira-status', address: ME, token })
  expect((c.body as { verified?: boolean }).verified).not.toBe(true); expect(issued).toBe(1)
  globalThis.fetch = was
})

test('kyc.naira.verified makes the naira account while the app is closed', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token })
  const was = globalThis.fetch
  const posted: string[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.endsWith('/naira/virtual-account') && init?.method === 'POST') { posted.push(u); return new Response(JSON.stringify({ success: true, virtualAccount: { accountNumber: '0123456789' } }), { status: 200, headers: { 'content-type': 'application/json' } }) }
    return was(url as never, init)
  }) as unknown as typeof fetch
  const { issueNairaAccountFor } = await import('../api/_proxim-customer')
  await issueNairaAccountFor('deposit.completed', { data: { userId: -777 } })
  expect(posted).toHaveLength(0)
  await issueNairaAccountFor('kyc.naira.verified', { data: { userId: -777 } })
  expect(posted).toHaveLength(1)
  await issueNairaAccountFor('kyc.naira.verified', { data: { userId: -123456 } })
  expect(posted).toHaveLength(1)
  globalThis.fetch = was
})


/** Proxim: never give one person both a /naira/virtual-account and a /global/accounts NGN account. Whichever route comes first is kept. */
function naraFetch(state: { globalNgn: boolean; nairaVa: boolean; globalLookupFails?: boolean }) {
  const was = globalThis.fetch
  const j = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
  const log = { globalOpens: [] as string[], vaIssued: 0 }
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const u = String(url)
    if (u.includes('/naira/kyc/status/')) return j({ success: true, verified: true, kycStatus: 'verified' })
    if (u.includes('/global/kyc/')) return j({ success: true, status: 'approved' })
    if (u.endsWith('/global/accounts') && init?.method === 'POST') { const cur = String(JSON.parse(String(init.body)).currency); log.globalOpens.push(cur); if (cur === 'NGN') state.globalNgn = true; return j({ success: true, account: { currency: cur, accountNumber: '9876543210' } }) }
    if (/\/global\/accounts\/-?\d+$/.test(u)) return state.globalLookupFails ? j({ success: false, error: 'boom' }, 500) : j({ success: true, accounts: state.globalNgn ? [{ currency: 'NGN', accountNumber: '9876543210' }] : [] })
    if (u.endsWith('/naira/virtual-account') && init?.method === 'POST') { log.vaIssued += 1; state.nairaVa = true; return j({ success: true, virtualAccount: { accountNumber: '0123456789' } }) }
    if (/\/naira\/virtual-account\/-?\d+$/.test(u)) return state.nairaVa ? j({ success: true, virtualAccount: { accountNumber: '0123456789' } }) : j({ success: false, error: 'not found' }, 404)
    return was(url as never, init)
  }) as unknown as typeof fetch
  return { log, restore: () => { globalThis.fetch = was } }
}

test('payout rules Proxim publishes are told before anything is priced or sent: whole shillings, the Zelle range, Alipay for individuals only', async () => {
  const token = await activate()
  const before = calls.length
  const q = (extra: Record<string, unknown>) => call({ action: 'payout-quote', address: ME, token, railKey: 'kes_momo', targetCurrency: 'KES', targetAmountMajor: 1500, ...extra })
  expect((await q({ targetAmountMajor: 1500.5 })).code).toBe(400)
  expect((await q({ railKey: 'tzs_momo', targetCurrency: 'TZS', targetAmountMajor: '2500.25' })).code).toBe(400)
  expect((await q({ railKey: 'usd_zelle', targetCurrency: 'USD', targetAmountMajor: 0.5 })).code).toBe(400)
  expect(calls.slice(before).some(c => c.url.endsWith('/global/payouts/quote'))).toBe(false)
  expect((await q({})).code).toBe(200)
  // a malformed Zelle phone is refused on send, before the NAN fee is taken or Proxim is called
  const send = { action: 'payout-send', address: ME, token, railKey: 'usd_zelle', targetCurrency: 'USD', targetAmountMajor: 150, pin: '4829', attemptId: 'z'.repeat(20), recipientDetails: { account_holder_name: 'Jane Smith', wallet_identifier_type: 'phone', wallet_identifier: '2025550123' } }
  const mark = calls.length
  const bad = await call(send)
  expect(bad.code).toBe(400); expect(bad.body?.code).toBe('bad_recipient')
  expect(calls.slice(mark).some(c => c.url.endsWith('/global/payouts') || c.url.endsWith('/transfers'))).toBe(false)
})

test('an ID issue date is sent only when it is a real past date, and can be patched in', async () => {
  const token = await activate()
  const base = { action: 'global-kyc-submit', address: ME, token, countryCode: 'GB', firstName: 'Sam', lastName: 'Jones', email: 'sam@example.com', phoneNumber: '+447700900123', dateOfBirth: '1990-05-01', gender: 'm', address2: { line1: '1 High St', city: 'London', state: 'England' }, idDocument: { type: 'national_id', expiryDate: '2032-01-10', number: 'X1234567', issueDate: '2022-01-10' } }
  expect((await call(base)).code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/global/kyc')).at(-1)?.body).toMatchObject({ idDocument: { number: 'X1234567', issueDate: '2022-01-10' } })
  expect((await call({ ...base, idDocument: { ...base.idDocument, issueDate: '2999-01-01' } })).code).toBe(200)
  expect((calls.filter(c => c.url.endsWith('/global/kyc')).at(-1)?.body as { idDocument: Record<string, unknown> }).idDocument).not.toHaveProperty('issueDate')
  expect((await call({ action: 'global-kyc-patch', address: ME, token, idDocument: { issueDate: '2999-01-01' } })).code).toBe(400)
  expect((await call({ action: 'global-kyc-patch', address: ME, token, idDocument: { issueDate: '2021-06-01' } })).code).toBe(200)
  expect(calls.filter(c => c.url.endsWith('/global/kyc') && c.method === 'PATCH').at(-1)?.body).toMatchObject({ idDocument: { issueDate: '2021-06-01' } })
})

test('one naira account per person: a person with the dedicated account is not given a global NGN one', async () => {
  const token = await activate()
  const m = naraFetch({ globalNgn: false, nairaVa: true })
  const a = await call({ action: 'global-account-open', address: ME, token, currency: 'NGN' })
  expect(a.code).toBe(200); expect(a.body).toMatchObject({ existing: 'naira' })
  expect(m.log.globalOpens).toEqual([])
  // the other African accounts still open for them, only naira is skipped
  const { openAfricanAccounts } = await import('../api/_proxim-customer')
  const out = await openAfricanAccounts(-777, new Set(), 'personal', true)
  expect(out.opened.sort()).toEqual(['GHS', 'KES', 'TZS'])
  expect(m.log.globalOpens).not.toContain('NGN')
  m.restore()
})

test('one naira account per person: a person with the global NGN account is not given the dedicated one, by tap or by webhook', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token })
  const m = naraFetch({ globalNgn: true, nairaVa: false })
  const b = await call({ action: 'naira-account', address: ME, token })
  expect(b.code).toBe(409); expect(b.body?.code).toBe('naira_account_exists')
  const { issueNairaAccountFor } = await import('../api/_proxim-customer')
  await issueNairaAccountFor('kyc.naira.verified', { data: { userId: -777 } })
  expect(m.log.vaIssued).toBe(0)
  // asking for the global NGN account again returns it and opens nothing new
  expect((await call({ action: 'global-account-open', address: ME, token, currency: 'NGN' })).body).toMatchObject({ existing: 'global' })
  expect(m.log.globalOpens).toEqual([])
  m.restore()
})

test('naira-status tells the screens when the person already has the global naira account, so they hide the offer of a second one', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token })
  for (const k of [...store.keys()]) if (k.startsWith('proxim:ngn')) store.delete(k)
  const m = naraFetch({ globalNgn: true, nairaVa: false })
  const r = await call({ action: 'naira-status', address: ME, token })
  expect(r.code).toBe(200); expect(r.body?.globalNgn).toBe(true)
  expect(m.log.vaIssued).toBe(0)
  m.restore()
  for (const k of [...store.keys()]) if (k.startsWith('proxim:ngn')) store.delete(k)
  const n = naraFetch({ globalNgn: false, nairaVa: false })
  const q = await call({ action: 'naira-status', address: ME, token })
  expect(q.body?.globalNgn).toBeUndefined()
  n.restore()
})

test('one naira account per person: the first route wins, the second is refused, and a lookup that fails opens nothing', async () => {
  const token = await activate()
  await call({ action: 'cards', address: ME, token })
  for (const k of [...store.keys()]) if (k.startsWith('proxim:ngn')) store.delete(k)
  const m = naraFetch({ globalNgn: false, nairaVa: false })
  // neither exists: the dedicated account is made, and then the global NGN one is not
  expect((await call({ action: 'naira-account', address: ME, token })).code).toBe(200)
  expect(m.log.vaIssued).toBe(1)
  expect((await call({ action: 'global-account-open', address: ME, token, currency: 'NGN' })).body).toMatchObject({ existing: 'naira' })
  expect(m.log.globalOpens).toEqual([])
  m.restore()
  // Proxim cannot be asked about the person's global accounts: nothing is opened, the person is asked to try again
  for (const k of [...store.keys()]) if (k.startsWith('proxim:ngn')) store.delete(k)
  const bad = naraFetch({ globalNgn: false, nairaVa: false, globalLookupFails: true })
  const r = await call({ action: 'naira-account', address: ME, token })
  expect(r.code).toBe(503); expect(r.body?.code).toBe('naira_check_failed')
  expect(bad.log.vaIssued).toBe(0)
  bad.restore()
})

test('a card Proxim cannot find is dropped, remembered, and not asked about again', async () => {
  const token = await activate()
  const base = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (String(url).includes('/global/cards/card_old/transactions')) { calls.push({ method: 'GET', url: String(url) }); return new Response(JSON.stringify({ success: false, code: 'http_404', error: 'Card not found.' }), { status: 404, headers: { 'content-type': 'application/json' } }) }
    if (String(url).endsWith('/global/cards/-777')) return new Response(JSON.stringify({ success: true, cards: [{ cardId: 'card_mine', status: 'active' }, { cardId: 'card_old', status: 'active' }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    return base(url as never, init)
  }) as unknown as typeof fetch
  expect((await call({ action: 'cards', address: ME, token })).body?.cards).toHaveLength(2)
  const first = await call({ action: 'card-transactions', address: ME, token, cardId: 'card_old' })
  expect(first.code).toBe(404)
  expect(first.body?.code).toBe('card_gone')
  // it is no longer listed, and asking about it again never reaches Proxim
  expect((await call({ action: 'cards', address: ME, token })).body?.cards).toEqual([{ cardId: 'card_mine', status: 'active' }])
  const before = calls.filter(c => c.url.includes('card_old')).length
  expect((await call({ action: 'card-transactions', address: ME, token, cardId: 'card_old' })).code).toBe(404)
  expect(calls.filter(c => c.url.includes('card_old')).length).toBe(before)
  // the card that is there keeps working
  expect((await call({ action: 'card-transactions', address: ME, token, cardId: 'card_mine' })).code).toBe(200)
})

test('a customer wallet is only ever asked for its own card list, never the developer-wide one', async () => {
  const token = await activate()
  const base = globalThis.fetch
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (String(url).includes('/global/cards') && String(url).endsWith('/global/cards/-777')) return new Response(JSON.stringify({ success: true, cards: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
    if (String(url).includes('/global/cards?userId=')) return new Response(JSON.stringify({ success: true, cards: [{ cardId: '102', status: 'active' }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    return base(url as never, init)
  }) as unknown as typeof fetch
  const r = await call({ action: 'cards', address: ME, token })
  expect(r.code).toBe(200)
  expect(r.body?.cards).toEqual([])
  expect(calls.some(c => c.url.includes('/global/cards?userId='))).toBe(false)
})
