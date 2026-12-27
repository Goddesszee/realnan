import { beforeEach, expect, mock, test } from 'bun:test'
import { signedInCookie } from './_signed-in'

process.env.AUTH_SECRET = 'test-secret-email-and-wallets'
const store = new Map<string, unknown>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  expire: async () => 1,
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const wallet = (await import('../api/wallet')).default
const { claimWallet, claimMessage } = await import('../api/_auth-core')

beforeEach(() => store.clear())

function otp(email: string, cookie?: string, purpose?: string) {
  const out = { status: 0, body: undefined as unknown }
  const res = { setHeader() { /* none */ }, status(n: number) { out.status = n; return this }, json(b: unknown) { out.body = b; return this }, end() { return this } } as never
  const req = { method: 'POST', query: {}, body: { action: 'request-otp', deviceId: 'dev-1', email, ...(purpose ? { purpose } : {}) }, headers: { host: 'nanarc.xyz', 'x-forwarded-for': '9.9.9.9', ...(cookie ? { cookie } : {}) } }
  return wallet(req as never, res).then(() => out)
}
const account = (uid: string, email: string, methods: string[]) => {
  store.set(`auth:email:${email}`, uid)
  store.set(`auth:user:${uid}`, { uid, email, legacy: false, methods, wallets: [], createdAt: Date.now() })
}

test('an email tied to a Google or passkey account cannot start a Circle email sign-in for someone else', async () => {
  account('u-google', 'owner@example.com', ['google'])
  const r = await otp('owner@example.com')
  expect(r.status).toBe(409)
  expect((r.body as { code?: string }).code).toBe('email_taken')
  // The case of the letters does not matter.
  expect((await otp('Owner@Example.com')).status).toBe(409)
})

test('signing in: an email tied to a Google or passkey account is not turned away, the code proves who owns it', async () => {
  account('u-google', 'owner@example.com', ['google'])
  expect((await otp('owner@example.com', undefined, 'login')).status).not.toBe(409)
  // it is noted against this device so the sign-in lands in the right account
  expect([...store.keys()].some(k => k.startsWith('auth:otpdev:'))).toBe(true)
})

test('the owner of the account, signed in, may use their own email for a second Circle wallet', async () => {
  account('u-google', 'owner@example.com', ['google'])
  const cookie = signedInCookie(store, ['0x1111111111111111111111111111111111111111'], 'u-google')
  const r = await otp('owner@example.com', cookie)
  expect(r.status).not.toBe(409)
})

test('an account that already signs in with Circle keeps its own email sign-in', async () => {
  account('u-circle', 'circle@example.com', ['circle'])
  expect((await otp('circle@example.com')).status).not.toBe(409)
})

test('one wallet address has one job: it cannot be both the business wallet and the Agent Wallet, and not two people\'s', async () => {
  const kv = fakeKv as never
  const A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
  expect(await claimWallet(kv, 'business', 'u1', A)).toBe('ok')
  expect(await claimWallet(kv, 'business', 'u1', A)).toBe('ok')
  expect(await claimWallet(kv, 'agent', 'u1', A)).toBe('other_role')
  expect(await claimWallet(kv, 'business', 'u2', A)).toBe('taken')
  expect(await claimWallet(kv, 'agent', 'u1', B)).toBe('ok')
  expect(await claimWallet(kv, 'business', 'u1', B)).toBe('has_other')
  expect(claimMessage('other_role', 'agent')).toContain('business wallet')
})
