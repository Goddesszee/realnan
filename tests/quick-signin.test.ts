import { beforeEach, expect, mock, test } from 'bun:test'
import { signedInCookie } from './_signed-in'

process.env.AUTH_SECRET = 'test-secret-for-quick-signin'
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
/** "name=value" pairs from Set-Cookie lines, ready to send back as a Cookie header. */
const jar = (...outs: Out[]) => outs.flatMap(o => o.cookies).map(c => c.split(';')[0]).filter(c => !c.endsWith('=')).join('; ')

let session = ''
beforeEach(() => {
  store.clear(); sets.clear(); phoneAccepts = true
  setDeviceKeysForTests(fakeKeys)
  delete process.env.AUTH_QUICK_SIGNIN
  session = signedInCookie(store, [ME], 'test-user')
})

async function trust(pin = '4829') {
  const r = await call({ action: 'trust-create', pin }, session)
  expect(r.code).toBe(200)
  return jar(r)
}

test('a signed-in person trusts this phone with a PIN: a cookie the page cannot read, and only a hash of the PIN is kept', async () => {
  const r = await call({ action: 'trust-create', pin: '4829' }, session)
  expect(r.code).toBe(200)
  expect(r.cookies[0]).toContain('nan_trust=')
  expect(r.cookies[0]).toContain('HttpOnly')
  expect(r.cookies[0]).toContain('SameSite=Strict')
  const saved = JSON.stringify([...store.entries()].filter(([k]) => k.startsWith('auth:trust:')))
  expect(saved).not.toContain('4829')
  expect(saved).not.toContain(r.cookies[0].split(';')[0].split('=')[1])
})

test('a stranger cannot trust a phone, and a weak PIN is refused', async () => {
  expect((await call({ action: 'trust-create', pin: '4829' })).code).toBe(401)
  for (const pin of ['0000', '1234', '4321', '7777', '12', 'abcd', '']) expect((await call({ action: 'trust-create', pin }, session)).code).toBe(400)
})

test('the right PIN on the trusted phone opens a fresh session with no session needed, and the old one is gone', async () => {
  const cookie = await trust()
  const old = [...store.keys()].filter(k => k.startsWith('auth:sess:')).length
  expect(old).toBe(1)
  const r = await call({ action: 'quick-signin', pin: '4829' }, `${cookie}; ${session}`)
  expect(r.code).toBe(200)
  expect(r.body.ok).toBe(true)
  expect(r.cookies[0]).toContain('nan_sid=')
  // the old session was replaced, not kept beside the new one
  expect([...store.keys()].filter(k => k.startsWith('auth:sess:')).length).toBe(1)
  // and with no session cookie at all, the trusted phone still gets in
  expect((await call({ action: 'quick-signin', pin: '4829' }, cookie)).code).toBe(200)
})

test('a PIN without the phone cookie, or a phone cookie that is made up, gets nothing', async () => {
  await trust()
  expect((await call({ action: 'quick-signin', pin: '4829' })).body.code).toBe('no_trust')
  expect((await call({ action: 'quick-signin', pin: '4829' }, `nan_trust=${'a'.repeat(43)}`)).body.code).toBe('no_trust')
})

test('wrong PINs are counted, the fifth ends the trust, and then even the right PIN needs a full sign-in', async () => {
  const cookie = await trust()
  const first = await call({ action: 'quick-signin', pin: '1111' }, cookie)
  expect(first.code).toBe(401); expect(first.body.code).toBe('wrong_pin'); expect(first.body.left).toBe(4)
  for (let i = 0; i < 3; i++) await call({ action: 'quick-signin', pin: '2222' }, cookie)
  const last = await call({ action: 'quick-signin', pin: '3333' }, cookie)
  expect(last.body.code).toBe('trust_locked')
  expect((await call({ action: 'quick-signin', pin: '4829' }, cookie)).body.code).toBe('no_trust')
})

test('a right PIN in between does not hand out more guesses than five wrong ones', async () => {
  const cookie = await trust()
  for (let i = 0; i < 3; i++) await call({ action: 'quick-signin', pin: '1111' }, cookie)
  expect((await call({ action: 'quick-signin', pin: '4829' }, cookie)).code).toBe(200)
  // a good sign-in starts the count again
  expect((await call({ action: 'quick-signin', pin: '1111' }, cookie)).body.left).toBe(4)
})

test('a phone not used for 90 days is forgotten', async () => {
  const cookie = await trust()
  const key = [...store.keys()].find(k => k.startsWith('auth:trust:'))!
  const rec = store.get(key) as { lastUsed: number }
  store.set(key, { ...rec, lastUsed: Date.now() - 91 * 24 * 3600 * 1000 })
  expect((await call({ action: 'quick-signin', pin: '4829' }, cookie)).body.code).toBe('no_trust')
})

test('logging out forgets this phone; locking does not', async () => {
  const cookie = await trust()
  // a plain logout (the app locked) keeps the trust
  await call({ action: 'logout' }, `${cookie}; ${session}`)
  session = signedInCookie(store, [ME], 'test-user')
  expect((await call({ action: 'quick-signin', pin: '4829' }, cookie)).code).toBe(200)
  // a real log out removes it, and clears the cookie
  session = jar(await call({ action: 'quick-signin', pin: '4829' }, cookie))
  const out = await call({ action: 'logout', forget: true }, `${cookie}; ${session}`)
  expect(out.cookies.some(c => c.startsWith('nan_trust=;') && c.includes('Max-Age=0'))).toBe(true)
  expect((await call({ action: 'quick-signin', pin: '4829' }, cookie)).body.code).toBe('no_trust')
})

test('logging out everywhere forgets every trusted phone', async () => {
  const a = await trust('4829')
  const b = await trust('5927')
  await call({ action: 'logout-all' }, session)
  expect((await call({ action: 'quick-signin', pin: '4829' }, a)).body.code).toBe('no_trust')
  expect((await call({ action: 'quick-signin', pin: '5927' }, b)).body.code).toBe('no_trust')
})

test('turning the PIN off removes the trust', async () => {
  const cookie = await trust()
  await call({ action: 'trust-remove' }, `${cookie}; ${session}`)
  expect((await call({ action: 'quick-signin', pin: '4829' }, cookie)).body.code).toBe('no_trust')
})

test('the whole feature can be switched off on the server', async () => {
  const cookie = await trust()
  process.env.AUTH_QUICK_SIGNIN = 'off'
  expect((await call({ action: 'quick-signin', pin: '4829' }, cookie)).code).toBe(404)
  expect((await call({ action: 'trust-create', pin: '4829' }, session)).code).toBe(404)
  expect((await call({ action: 'quick-device-options', credentialId: 'cred-known-1234567890' })).code).toBe(404)
})

test('the phone lock signs in with no session: only for a key the server knows, and only when the phone proves it', async () => {
  expect((await call({ action: 'quick-device-options', credentialId: 'cred-unknown-123456789' })).body.code).toBe('no_device_key')
  expect((await call({ action: 'quick-device-options', credentialId: 'cred-known-1234567890' })).code).toBe(200)
  phoneAccepts = false
  expect((await call({ action: 'quick-device-signin', response: {} })).body.code).toBe('unlock_failed')
  phoneAccepts = true
  const ok = await call({ action: 'quick-device-signin', response: {} })
  expect(ok.code).toBe(200)
  expect(ok.cookies[0]).toContain('nan_sid=')
})
