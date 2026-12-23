import { beforeEach, expect, mock, test } from 'bun:test'
import crypto from 'crypto'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'

process.env.AUTH_SECRET = 'test-secret-for-auth-handler'
process.env.GOOGLE_CLIENT_ID = 'client-1'
delete process.env.VERCEL_ENV

const store = new Map<string, unknown>()
const sets = new Map<string, Set<string>>()
const fakeKv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  getdel: async (k: string) => { const v = store.get(k) ?? null; store.delete(k); return v },
  del: async (k: string) => { store.delete(k); return 1 },
  incr: async (k: string) => { const n = Number(store.get(k) ?? 0) + 1; store.set(k, n); return n },
  expire: async () => 1,
  hget: async (h: string, f: string) => (store.get(`h:${h}`) as Record<string, unknown> | undefined)?.[f] ?? null,
  sadd: async (k: string, v: string) => { (sets.get(k) ?? sets.set(k, new Set()).get(k)!).add(v); return 1 },
  srem: async (k: string, v: string) => { sets.get(k)?.delete(v); return 1 },
  smembers: async (k: string) => [...(sets.get(k) ?? [])],
  // other test files share this module mock inside one run
  incrbyfloat: async () => 1, decr: async () => 0, lpush: async () => 1, ltrim: async () => 'OK', lrange: async () => [],
}
mock.module('../api/_redis', () => ({ getRedis: () => fakeKv, REDIS_NOT_CONFIGURED: {} }))
const { handleAuth } = await import('../api/_auth')

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' }
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
const idToken = (email: string, nonce: string, sub = 'sub-1') => {
  const now = Math.floor(Date.now() / 1000)
  const head = b64({ alg: 'RS256', kid: 'k1' }); const body = b64({ iss: 'https://accounts.google.com', aud: 'client-1', sub, email, email_verified: true, nonce, iat: now, exp: now + 600 })
  return `${head}.${body}.${crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`
}
const realFetch = globalThis.fetch

beforeEach(() => {
  store.clear(); sets.clear()
  globalThis.fetch = (async (url: string) => String(url).includes('googleapis.com/oauth2/v3/certs')
    ? new Response(JSON.stringify({ keys: [jwk] })) : realFetch(url)) as unknown as typeof fetch
})

interface Out { code: number; body: Record<string, unknown>; cookie: string }
async function call(body: Record<string, unknown>, o: { cookie?: string; origin?: string } = {}): Promise<Out> {
  const out: Out = { code: 200, body: {}, cookie: '' }
  const res = {
    status(c: number) { out.code = c; return res }, json(b: Record<string, unknown>) { out.body = b; return res }, end() { return res },
    setHeader(k: string, v: string) { if (k === 'Set-Cookie') out.cookie = v },
  }
  const origin = o.origin === undefined ? 'https://nanarc.xyz' : o.origin
  await handleAuth({
    method: 'POST', body, query: {},
    headers: { host: 'nanarc.xyz', 'x-forwarded-proto': 'https', ...(origin ? { origin } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) },
  } as never, res as never)
  return out
}
const cookieOf = (o: Out) => o.cookie.split(';')[0]

async function walletLogin(acct: ReturnType<typeof privateKeyToAccount>, mutate?: (m: string) => string) {
  const n = await call({ action: 'nonce', purpose: 'wallet', address: acct.address })
  const message = String(n.body.message)
  const signature = await acct.signMessage({ message: mutate ? mutate(message) : message })
  return { n, res: await call({ action: 'wallet-login', address: acct.address, signature, nonceId: n.body.nonceId }) , signature }
}

test('a request from another website is refused', async () => {
  expect((await call({ action: 'nonce', purpose: 'google' }, { origin: 'https://evil.example' })).code).toBe(403)
  expect((await call({ action: 'nonce', purpose: 'google' }, { origin: '' })).code).toBe(403)
})

test('a wallet nobody has seen before cannot create an account by signing', async () => {
  const acct = privateKeyToAccount(generatePrivateKey())
  const { res } = await walletLogin(acct)
  expect(res.code).toBe(403)
  expect(res.body.code).toBe('account_required')
  expect(res.cookie).toBe('')
})

test('a known wallet signs in: cookie is HttpOnly and Strict, only a hash is stored, replays fail, logout ends it', async () => {
  const acct = privateKeyToAccount(generatePrivateKey())
  store.set('h:users', { [acct.address.toLowerCase()]: { key: acct.address.toLowerCase() } })
  const { res, signature } = await walletLogin(acct)
  expect(res.code).toBe(200)
  expect(res.cookie).toMatch(/^__Host-nan_sid=[A-Za-z0-9_-]{40,}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+; Secure$/)
  const sid = cookieOf(res).split('=')[1]
  expect(JSON.stringify([...store.entries()])).not.toContain(sid)
  const me = await call({ action: 'session' }, { cookie: cookieOf(res) })
  expect(me.body.authenticated).toBe(true)
  expect(JSON.stringify(me.body)).not.toContain(sid)
  expect((await call({ action: 'session' })).body.authenticated).toBe(false)
  expect((await call({ action: 'session' }, { cookie: '__Host-nan_sid=' + 'x'.repeat(43) })).body.authenticated).toBe(false)
  // the same signed message cannot be used twice
  const replay = await call({ action: 'wallet-login', address: acct.address, signature, nonceId: 'whatever-16-chars-xx' })
  expect(replay.code).toBe(401)
  expect((await call({ action: 'logout' }, { cookie: cookieOf(res) })).code).toBe(200)
  expect((await call({ action: 'session' }, { cookie: cookieOf(res) })).body.authenticated).toBe(false)
})

test('a signature for a different message or a different wallet is refused', async () => {
  const a = privateKeyToAccount(generatePrivateKey()); const b = privateKeyToAccount(generatePrivateKey())
  store.set('h:users', { [a.address.toLowerCase()]: {}, [b.address.toLowerCase()]: {} })
  expect((await walletLogin(a, m => m + ' ')).res.code).toBe(401)
  const n = await call({ action: 'nonce', purpose: 'wallet', address: a.address })
  const sigByB = await b.signMessage({ message: String(n.body.message) })
  expect((await call({ action: 'wallet-login', address: a.address, signature: sigByB, nonceId: n.body.nonceId })).code).toBe(401)
})

test('Google creates the account once; the same email signs in to the same user id with a fresh cookie', async () => {
  const first = await call({ action: 'nonce', purpose: 'google' })
  const a = await call({ action: 'google', credential: idToken('Ada@Example.com', String(first.body.nonce)), nonceId: first.body.nonceId })
  expect(a.code).toBe(200)
  expect(a.body.created).toBe(true)
  const user = a.body.user as { uid: string; email: string }
  expect(user.email).toBe('ada@example.com')
  const second = await call({ action: 'nonce', purpose: 'google' })
  const b = await call({ action: 'google', credential: idToken('ada@example.com', String(second.body.nonce)), nonceId: second.body.nonceId })
  expect((b.body.user as { uid: string }).uid).toBe(user.uid)
  expect(b.body.created).toBe(false)
  expect(cookieOf(b)).not.toBe(cookieOf(a))
  // a Google token made for another nonce is refused
  const third = await call({ action: 'nonce', purpose: 'google' })
  expect((await call({ action: 'google', credential: idToken('ada@example.com', 'someone-elses-nonce'), nonceId: third.body.nonceId })).code).toBe(401)
})

test('a passkey account is created with no email, signs in again, and can still carry a verified email', async () => {
  const acct = privateKeyToAccount(generatePrivateKey())
  const signed = async (mode: 'register' | 'login', proofId?: string, who = acct) => {
    const n = await call({ action: 'nonce', purpose: 'passkey', address: who.address })
    const signature = await who.signMessage({ message: String(n.body.message) })
    return call({ action: 'passkey', mode, address: who.address, signature, nonceId: n.body.nonceId, proofId })
  }
  // signing in before an account exists is told so, not silently created
  expect((await signed('login')).code).toBe(404)
  const made = await signed('register')
  expect(made.code).toBe(200)
  expect(made.body.created).toBe(true)
  expect((made.body.user as { email: string; legacy: boolean }).email).toBe('')
  expect(made.cookie).toContain('HttpOnly')
  // the same passkey signs in to the same user id
  const again = await signed('login')
  expect(again.code).toBe(200)
  expect((again.body.user as { uid: string }).uid).toBe((made.body.user as { uid: string }).uid)
  // a passkey that does give a verified email gets it, and that email cannot start a second account
  const other = privateKeyToAccount(generatePrivateKey())
  const sent = await call({ action: 'email-code', email: 'Zed@Example.com' })
  const proof = await call({ action: 'email-verify', email: 'zed@example.com', code: String(sent.body.devCode) })
  const withEmail = await signed('register', String(proof.body.proofId), other)
  expect((withEmail.body.user as { email: string }).email).toBe('zed@example.com')
  const third = privateKeyToAccount(generatePrivateKey())
  const sent2 = await call({ action: 'email-code', email: 'zed@example.com' })
  const proof2 = await call({ action: 'email-verify', email: 'zed@example.com', code: String(sent2.body.devCode) })
  expect((await signed('register', String(proof2.body.proofId), third)).code).toBe(409)
})
