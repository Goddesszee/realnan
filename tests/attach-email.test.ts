import { beforeEach, expect, mock, test } from 'bun:test'
import { signedInCookie } from './_signed-in'

process.env.AUTH_SECRET = 'test-secret-for-attach-email'
delete process.env.AUTH_QUICK_SIGNIN

const store = new Map<string, unknown>()
const sets = new Map<string, Set<string>>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  getdel: async (k: string) => { const v = store.get(k) ?? null; store.delete(k); return v },
  del: async (k: string) => { store.delete(k); return 1 },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  expire: async () => 1,
  sadd: async (k: string, v: string) => { (sets.get(k) ?? sets.set(k, new Set()).get(k)!).add(v); return 1 },
  srem: async (k: string, v: string) => { sets.get(k)?.delete(v); return 1 },
  smembers: async (k: string) => [...(sets.get(k) ?? [])],
  incrbyfloat: async () => 1, decr: async () => 0, lpush: async () => 1, ltrim: async () => 'OK', lrange: async () => [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))

// The phone's own lock is the phone's job; here it is a switch the test controls, so what is tested is the server rules around it.
let phoneAccepts = true
const fakeKeys = {
  deviceKeyIds: async () => ['cred-known-1234567890'],
  registerOptions: async () => ({ challenge: 'c' }), registerKey: async () => 'cred-known-1234567890',
  unlockOptions: async () => ({ challenge: 'c' }), checkUnlock: async () => phoneAccepts,
  removeKey: async (_k: unknown, _u: string, id: string) => id === 'cred-known-1234567890', removeAllKeys: async () => undefined,
  signinOptions: async (_k: unknown, _r: unknown, id: string) => (id === 'cred-known-1234567890' ? { challenge: 'c' } : null),
  checkSignin: async () => (phoneAccepts ? { uid: 'test-user', method: 'google' } : null),
}
const { handleAuth, setDeviceKeysForTests } = await import('../api/_auth')

const ME = '0x742d35Cc6634C0532925a3b844Bc454e4438f44e'
interface Out { code: number; body: Record<string, unknown>; cookies: string[] }

async function call(body: Record<string, unknown>, cookie = ''): Promise<Out> {
  const out: Out = { code: 200, body: {}, cookies: [] }
  const res = {
    status(c: number) { out.code = c; return res }, json(b: Record<string, unknown>) { out.body = b; return res }, end() { return res },
    setHeader(k: string, v: string | string[]) { if (k === 'Set-Cookie') out.cookies = Array.isArray(v) ? v : [v] },
  }
  await handleAuth({ method: 'POST', body, query: {}, headers: { host: 'nanarc.xyz', origin: 'https://nanarc.xyz', ...(cookie ? { cookie } : {}) } } as never, res as never)
  return out
}

let session = ''
beforeEach(() => {
  store.clear(); sets.clear(); phoneAccepts = true
  setDeviceKeysForTests(fakeKeys)
  delete process.env.AUTH_QUICK_SIGNIN
  session = signedInCookie(store, [ME], 'test-user')
})


const proof = (email: string) => { store.set('auth:eproof:abcdefghijklmnopqrstuvwxyz1234', { email }) }

test('a signed-in account with no email gets a confirmed one, and NAN keeps the email and phone against the wallet', async () => {
  proof('Zara@Example.com')
  const r = await call({ action: 'attach-email', proofId: 'abcdefghijklmnopqrstuvwxyz1234', phone: '+234 803 000 0000' }, session)
  expect(r.code).toBe(200)
  expect((r.body.user as { email: string }).email).toBe('zara@example.com')
  expect((store.get('auth:user:test-user') as { email: string }).email).toBe('zara@example.com')
  const c = JSON.parse(String(store.get(`contact:${ME.toLowerCase()}`))) as { email: string; phone: string }
  expect(c.email).toBe('zara@example.com')
  expect(c.phone).toBe('+2348030000000')
  // The confirmation is single use.
  expect(store.has('auth:eproof:abcdefghijklmnopqrstuvwxyz1234')).toBe(false)
})

test('a phone number that is not a phone number is ignored, not stored', async () => {
  proof('a@example.com')
  const r = await call({ action: 'attach-email', proofId: 'abcdefghijklmnopqrstuvwxyz1234', phone: 'call me' }, session)
  expect(r.code).toBe(200)
  const c = JSON.parse(String(store.get(`contact:${ME.toLowerCase()}`))) as { phone?: string }
  expect(c.phone).toBeUndefined()
})

test('signing in is required, the confirmation must be real, and an email already on another account is refused', async () => {
  expect((await call({ action: 'attach-email', proofId: 'abcdefghijklmnopqrstuvwxyz1234' })).code).toBe(401)
  expect((await call({ action: 'attach-email', proofId: 'short' }, session)).code).toBe(400)
  expect((await call({ action: 'attach-email', proofId: 'abcdefghijklmnopqrstuvwxyz1234' }, session)).code).toBe(400)
  store.set('auth:email:taken@example.com', 'someone-else')
  proof('taken@example.com')
  const r = await call({ action: 'attach-email', proofId: 'abcdefghijklmnopqrstuvwxyz1234' }, session)
  expect(r.code).toBe(409)
  expect((store.get('auth:user:test-user') as { email: string }).email).toBe('')
})

test('an account that already has an email cannot be changed this way', async () => {
  const u = store.get('auth:user:test-user') as Record<string, unknown>
  store.set('auth:user:test-user', { ...u, email: 'mine@example.com' })
  proof('other@example.com')
  expect((await call({ action: 'attach-email', proofId: 'abcdefghijklmnopqrstuvwxyz1234' }, session)).code).toBe(409)
})
