import { afterEach, beforeEach, expect, mock, test } from 'bun:test'

const ADDR = '0x1234567890abcdef1234567890abcdef12345678'
const store = new Map<string, unknown>([
  [`contact:${ADDR}`, JSON.stringify({ address: ADDR, fullName: 'Zara Fatolu', email: 'zara@example.com', phone: '+2348012345678', country: 'NG', status: 'verified', updatedAt: 1 })],
])
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  lpush: async () => 1,
  ltrim: async () => 'OK',
  // These tests share a process with others, so the fake answers what they ask of storage.
  incr: async () => 1, expire: async () => 1, del: async () => 1, incrby: async () => 1, sadd: async () => 1, lrange: async () => [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { explainOpenError, watchAccountFailed, watchAccountOpened } = await import('../api/_account-watch')
const { ProximError } = await import('../api/_proxim')

const realFetch = globalThis.fetch
let sent: string[] = []
beforeEach(() => {
  store.forEach((_, k) => { if (k.startsWith('nanbot:')) store.delete(k) })
  sent = []
  process.env.TELEGRAM_BOT_TOKEN = 'test-token'; process.env.TELEGRAM_CHAT_ID = '123'; delete process.env.NAN_BOT
  globalThis.fetch = (async (_url: string, init: RequestInit) => { sent.push(String(JSON.parse(String(init.body)).text)); return new Response('{"ok":true}', { status: 200 }) }) as unknown as typeof fetch
})
afterEach(() => { globalThis.fetch = realFetch; delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_CHAT_ID })

const ctx = { address: ADDR, kind: 'personal' as const, currency: 'GBP', userId: -104281, route: 'global' as const }

test('an opened account says who the customer is, the type of account and the currency', async () => {
  await watchAccountOpened({ ...ctx, feeText: '$1 opening + $3.05/month' }, { accounts: [{ currency: 'GBP', bankName: 'Example Bank', accountNumber: '99887766' }] })
  expect(sent).toHaveLength(1)
  const m = sent[0]
  expect(m).toContain('Account opened (GBP)')
  expect(m).toContain('Account type: Personal · GBP global account')
  expect(m).toContain('Customer: Zara Fatolu')
  expect(m).toContain('Email: zara@example.com')
  expect(m).toContain('Phone: +2348012345678')
  expect(m).toContain('Identity check: verified')
  expect(m).toContain('Fees: $1 opening + $3.05/month')
  expect(m).toContain('ending 7766')
  expect(m).not.toContain('99887766')
  expect(m).not.toContain(ADDR)
})

test('a business account names the company', async () => {
  await watchAccountOpened({ ...ctx, kind: 'business', businessName: 'Fatolu Ltd', currency: 'USD' })
  expect(sent[0]).toContain('Account type: Business · USD global account')
  expect(sent[0]).toContain('Business: Fatolu Ltd')
})

test('a failed opening names the customer, the type, the error type, the message and the likely reasons', async () => {
  await watchAccountFailed(ctx, new ProximError(403, 'kyc_required', 'Customer KYC is not approved'))
  expect(sent).toHaveLength(1)
  const m = sent[0]
  expect(m).toContain('Account NOT opened (GBP)')
  expect(m).toContain('Customer: Zara Fatolu')
  expect(m).toContain('Account type: Personal · GBP global account')
  expect(m).toContain('Error type: Identity check not approved (403)')
  expect(m).toContain('Customer KYC is not approved [HTTP 403, kyc_required]')
  expect(m).toContain('Possible reasons:')
})

test('the same failure for the same person is sent once in five minutes', async () => {
  await watchAccountFailed(ctx, new ProximError(503, 'partner_busy', 'busy'))
  await watchAccountFailed(ctx, new ProximError(503, 'partner_busy', 'busy'))
  expect(sent).toHaveLength(1)
})

test('errors are sorted into plain types', () => {
  const t = (e: unknown) => explainOpenError(e, 'USD').type
  expect(t(new ProximError(503, 'partner_busy', 'Partner bank temporarily busy'))).toMatch(/busy/i)
  expect(t(new ProximError(0, 'timeout', 'timed out'))).toMatch(/timeout/i)
  expect(t(new ProximError(429, 'rate', 'too many'))).toMatch(/429/)
  expect(t(new ProximError(404, 'nf', 'Customer not found'))).toMatch(/not found/i)
  expect(t(new ProximError(401, 'auth', 'bad key'))).toMatch(/key/i)
  expect(t(new ProximError(422, 'bad', 'accountType is invalid'))).toMatch(/refused/i)
  expect(t(new ProximError(500, 'x', 'boom'))).toMatch(/Partner error/)
  expect(t(new Error('linked_read_only: read-only'))).toMatch(/read-only/i)
  expect(t(new Error('something odd'))).toBe('Unknown error')
})

test('nothing is sent, and nothing breaks, when the bot is not set up', async () => {
  delete process.env.TELEGRAM_BOT_TOKEN
  await watchAccountOpened(ctx)
  await watchAccountFailed(ctx, new Error('x'))
  expect(sent).toHaveLength(0)
})

test('a wallet session that cannot be renewed tells the owner who it is and why, once an hour', async () => {
  const { watchCircleSession } = await import('../api/_account-watch')
  await watchCircleSession({ reason: 'missing_refresh_token', address: ADDR, hasRefreshToken: false, hasDeviceId: true, savedDaysAgo: 2, activeDaysAgo: 0 })
  await watchCircleSession({ reason: 'missing_refresh_token', address: ADDR })
  expect(sent).toHaveLength(1)
  const m = sent[0]
  expect(m).toContain('Wallet session needs a new sign-in')
  expect(m).toContain('Customer: Zara Fatolu')
  expect(m).toContain('Reason: missing_refresh_token')
  expect(m).toContain('Saved refresh token: NO · device id: yes')
  expect(m).toContain('Possible reasons:')
})
