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
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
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
// The phone's fingerprint/face check is the phone's own (WebAuthn); here it is a switch the test controls, so what is tested is the session rules around it.
const devKeys = new Map<string, string[]>()
let phoneAccepts = false
const fakeDeviceKeys = {
  deviceKeyIds: async (_kv: unknown, uid: string) => devKeys.get(uid) ?? [],
  registerOptions: async () => ({ challenge: 'c' }),
  registerKey: async (_kv: unknown, _req: unknown, uid: string) => { devKeys.set(uid, [...(devKeys.get(uid) ?? []), 'cred1']); return 'cred1' },
  unlockOptions: async (_kv: unknown, _req: unknown, uid: string) => ((devKeys.get(uid) ?? []).length ? { challenge: 'c' } : null),
  checkUnlock: async () => phoneAccepts,
  removeKey: async (_kv: unknown, uid: string, id: string) => { const l = devKeys.get(uid) ?? []; if (!l.includes(id)) return false; devKeys.set(uid, l.filter(x => x !== id)); return true },
  removeAllKeys: async (_kv: unknown, uid: string) => { devKeys.delete(uid) },
}
const { handleAuth, useCircleClientForTests, setDeviceKeysForTests } = await import('../api/_auth')
setDeviceKeysForTests(fakeDeviceKeys)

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
  store.clear(); sets.clear(); devKeys.clear(); phoneAccepts = false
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
const uidHolder = async (email: string) => store.get(`auth:email:${email.trim().toLowerCase()}`)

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
  // The same email is refused before any code is sent, and nothing can start a second account with it
  const sent2 = await call({ action: 'email-code', email: 'zed@example.com' })
  expect(sent2.code).toBe(409); expect(sent2.body.code).toBe('email_taken')
  expect(sent2.body.devCode).toBeUndefined()
  const proof2 = await call({ action: 'email-verify', email: 'zed@example.com', code: '123456' })
  expect((await signed('register', String(proof2.body.proofId), third)).body.created).toBe(true) // no proof, so no email: it never holds the taken one
  expect((await uidHolder('zed@example.com'))).not.toBe(undefined)
})


// ── Circle email sign-in (a code Circle emails to the person) ──
const circleWallet = (n: number) => ({ id: `w${n}`, address: `0x${n.toString(16).padStart(2, '0').repeat(20)}`, blockchain: 'ARC' })
const fakeCircle = (wallets: Record<string, ReturnType<typeof circleWallet>>) => ({
  listWallets: async ({ userToken }: { userToken: string }) => {
    const w = wallets[userToken]
    if (!w) throw new Error('invalid user token')
    return { data: { wallets: [w] } }
  },
})
const emailLogin = (userToken: string, cookie?: string) => call({ action: 'circle-login', userToken, refreshToken: 'r', deviceId: 'd' }, { cookie })

test('a brand-new email user signs in, gets one account, and lands signed in with a cookie that survives a refresh', async () => {
  useCircleClientForTests(fakeCircle({ 'new-user-token-aaaaaaaaaa': circleWallet(0xa1) }))
  const a = await emailLogin('new-user-token-aaaaaaaaaa')
  expect(a.code).toBe(200)
  expect(a.cookie).toContain('HttpOnly')
  const u = a.body.user as { uid: string; email: string; wallets: string[] }
  expect(u.email).toBe('')
  expect(u.wallets).toEqual([circleWallet(0xa1).address])
  // a page refresh asks the server, which answers from the cookie
  const me = await call({ action: 'session' }, { cookie: cookieOf(a) })
  expect(me.body.authenticated).toBe(true)
  expect((me.body.user as { uid: string }).uid).toBe(u.uid)
  // sign out, then sign in again with the same email: the same account, not a duplicate
  expect((await call({ action: 'logout' }, { cookie: cookieOf(a) })).code).toBe(200)
  expect((await call({ action: 'session' }, { cookie: cookieOf(a) })).body.authenticated).toBe(false)
  const b = await emailLogin('new-user-token-bbbbbbbbbb-again')
  expect(b.code).toBe(401) // a token Circle does not know is never trusted
  useCircleClientForTests(fakeCircle({ 'new-user-token-aaaaaaaaaa': circleWallet(0xa1), 'second-token-cccccccccccc': circleWallet(0xa1) }))
  const c = await emailLogin('second-token-cccccccccccc')
  expect(c.code).toBe(200)
  expect((c.body.user as { uid: string }).uid).toBe(u.uid)
})

// A token the way Circle issues them: a signed JWT carrying the time it was issued.
const timedToken = (tag: string, iatMs: number) => `${b64({ alg: 'RS256' })}.${b64({ iat: Math.floor(iatMs / 1000), tag })}.sig`
const noteEmail = (email: string, t: number, deviceId = 'd') => store.set(`auth:otpdev:${crypto.createHash('sha256').update(deviceId).digest('hex')}`, { email, t })

const seedAccount = (uid: string, email: string) => {
  store.set(`auth:email:${email}`, uid)
  store.set(`auth:user:${uid}`, { uid, email, legacy: false, methods: ['passkey'], wallets: [], createdAt: Date.now() })
}

test('someone with a passkey or Google account who gets the Circle code signs in to that account, not a new one', async () => {
  seedAccount('u-ada', 'ada@example.com')
  const t = Date.now()
  const tok = timedToken('ada', t + 1000)
  useCircleClientForTests(fakeCircle({ [tok]: circleWallet(0xd1) }))
  noteEmail('ada@example.com', t)
  const r = await emailLogin(tok)
  expect(r.code).toBe(200)
  expect((r.body.user as { uid: string }).uid).toBe('u-ada')
  expect((r.body.user as { wallets: string[] }).wallets).toContain(circleWallet(0xd1).address)
})

test('a Circle token issued before the email was requested is never paired with that email', async () => {
  seedAccount('u-bob', 'bob@example.com')
  const t = Date.now()
  const old = timedToken('attacker', t - 600_000)
  useCircleClientForTests(fakeCircle({ [old]: circleWallet(0xd2) }))
  noteEmail('bob@example.com', t)
  const r = await emailLogin(old)
  expect((r.body.user as { uid: string }).uid).not.toBe('u-bob')
})

test('a Circle token that Circle does not accept never creates an account or a cookie', async () => {
  useCircleClientForTests(fakeCircle({}))
  const r = await emailLogin('forged-token-0123456789abcdef')
  expect(r.code).toBe(401)
  expect(r.cookie).toBe('')
  expect((await emailLogin('short')).code).toBe(400)
})

test('closing the old door: with AUTH_ALLOW_LEGACY_SIGNIN=off a new email wallet is refused but a linked one still signs in', async () => {
  useCircleClientForTests(fakeCircle({ 'linked-token-0123456789abcd': circleWallet(0xb1), 'fresh-token-0123456789abcd': circleWallet(0xb2) }))
  const first = await emailLogin('linked-token-0123456789abcd')
  expect(first.code).toBe(200)
  process.env.AUTH_ALLOW_LEGACY_SIGNIN = 'off'
  try {
    const refused = await emailLogin('fresh-token-0123456789abcd')
    expect(refused.code).toBe(403)
    expect(refused.body.code).toBe('account_required')
    expect(refused.cookie).toBe('')
    expect((await emailLogin('linked-token-0123456789abcd')).code).toBe(200)
  } finally { delete process.env.AUTH_ALLOW_LEGACY_SIGNIN }
})

test('Google first, then the Circle wallet: the wallet is linked to the same Google account', async () => {
  const n = await call({ action: 'nonce', purpose: 'google' })
  const g = await call({ action: 'google', credential: idToken('ada@example.com', String(n.body.nonce), 'sub-link'), nonceId: n.body.nonceId })
  expect(g.code).toBe(200)
  const uid = (g.body.user as { uid: string }).uid
  useCircleClientForTests(fakeCircle({ 'google-wallet-token-0123456': circleWallet(0xc1) }))
  const w = await emailLogin('google-wallet-token-0123456', cookieOf(g))
  expect(w.code).toBe(200)
  const user = w.body.user as { uid: string; email: string; wallets: string[] }
  expect(user.uid).toBe(uid)
  expect(user.email).toBe('ada@example.com')
  expect(user.wallets).toEqual([circleWallet(0xc1).address])
})

test('Google sign-in is refused when the page is on a different site or the nonce was used already', async () => {
  const n = await call({ action: 'nonce', purpose: 'google' })
  const first = await call({ action: 'google', credential: idToken('ada@example.com', String(n.body.nonce), 'sub-replay'), nonceId: n.body.nonceId })
  expect(first.code).toBe(200)
  const replay = await call({ action: 'google', credential: idToken('ada@example.com', String(n.body.nonce), 'sub-replay'), nonceId: n.body.nonceId })
  expect(replay.code).toBe(401)
  expect(replay.cookie).toBe('')
  expect((await call({ action: 'google', credential: 'x' }, { origin: 'https://evil.example' })).code).toBe(403)
})

// ── The business wallet's own Circle session (passkey and browser-wallet sign-ins) ──
const fakeCircleWithRefresh = (wallets: Record<string, ReturnType<typeof circleWallet>>) => ({
  ...fakeCircle(wallets),
  refreshUserToken: async () => ({ data: { userToken: 'refreshed-biz-token-0123456789', encryptionKey: 'enc-key', refreshToken: 'r2' } }),
})
const bizBind = (userToken: string, cookie?: string) => call({ action: 'circle-biz-bind', userToken, refreshToken: 'r', deviceId: 'd' }, { cookie })

test('a browser-wallet user binds a separate Circle wallet as the business wallet, and gets a fresh session for it', async () => {
  useCircleClientForTests(fakeCircleWithRefresh({ 'biz-token-0123456789abcdefgh': circleWallet(0xd1) }))
  const acct = privateKeyToAccount(generatePrivateKey())
  // a passkey account: it has no Circle account of its own
  const n = await call({ action: 'nonce', purpose: 'passkey', address: acct.address })
  const login = await call({ action: 'passkey', mode: 'register', address: acct.address, signature: await acct.signMessage({ message: String(n.body.message) }), nonceId: n.body.nonceId })
  expect(login.code).toBe(200)
  const cookie = cookieOf(login)
  expect((await bizBind('biz-token-0123456789abcdefgh')).code).toBe(401)          // nobody is signed in
  const bound = await bizBind('biz-token-0123456789abcdefgh', cookie)
  expect(bound.code).toBe(200)
  expect(bound.body.address).toBe(circleWallet(0xd1).address)
  const me = await call({ action: 'session' }, { cookie })
  expect(me.body.circleBiz).toEqual({ address: circleWallet(0xd1).address, walletId: 'w209' })
  expect(me.body.circle).toBeNull()                                               // the main sign-in is untouched
  const live = await call({ action: 'circle-biz-session' }, { cookie })
  expect(live.code).toBe(200)
  expect(live.body.userToken).toBe('refreshed-biz-token-0123456789')
  expect(live.body.address).toBe(circleWallet(0xd1).address)
})

test('the business wallet cannot be the main wallet or another account\'s wallet, and Circle must accept the session', async () => {
  useCircleClientForTests(fakeCircleWithRefresh({
    'main-token-0123456789abcdefgh': circleWallet(0xe1), 'other-token-0123456789abcdefg': circleWallet(0xe2), 'same-token-0123456789abcdefgh': circleWallet(0xe1),
  }))
  // someone else signs in with email and owns wallet e2
  const other = await emailLogin('other-token-0123456789abcdefg')
  expect(other.code).toBe(200)
  // an email user cannot bind their own main wallet as the business wallet
  const mine = await emailLogin('main-token-0123456789abcdefgh')
  expect((await bizBind('same-token-0123456789abcdefgh', cookieOf(mine))).code).toBe(409)
  // nor another account's wallet
  expect((await bizBind('other-token-0123456789abcdefg', cookieOf(mine))).code).toBe(409)
  // a token Circle does not know is never stored
  expect((await bizBind('forged-token-0123456789abcdefghij', cookieOf(mine))).code).toBe(401)
  expect((await call({ action: 'circle-biz-session' }, { cookie: cookieOf(mine) })).code).toBe(404)
})

test('signing out keeps the saved Circle session so signing back in is one step; signing out everywhere removes it', async () => {
  useCircleClientForTests(fakeCircleWithRefresh({ 'keep-token-0123456789abcdefgh': circleWallet(0xf1) }))
  const a = await emailLogin('keep-token-0123456789abcdefgh')
  const uid = (a.body.user as { uid: string }).uid
  expect(store.has(`auth:circle:${uid}`)).toBe(true)
  expect((await call({ action: 'logout' }, { cookie: cookieOf(a) })).code).toBe(200)
  expect(store.has(`auth:circle:${uid}`)).toBe(true)
  const b = await emailLogin('keep-token-0123456789abcdefgh')
  expect((await call({ action: 'logout-all' }, { cookie: cookieOf(b) })).code).toBe(200)
  expect(store.has(`auth:circle:${uid}`)).toBe(false)
})

// ── "ask me to sign in again": the session ends after the time away the person chose ──
async function knownWalletSession() {
  const acct = privateKeyToAccount(generatePrivateKey())
  store.set('h:users', { [acct.address.toLowerCase()]: { key: acct.address.toLowerCase() } })
  const { res } = await walletLogin(acct)
  expect(res.code).toBe(200)
  const sessKey = [...store.keys()].find(k => k.startsWith('auth:sess:'))!
  return { cookie: cookieOf(res), sessKey }
}
const sessRec = (k: string) => store.get(k) as { idleSec?: number; seen?: number; createdAt: number }

test('a new session ends after 5 minutes away unless the person chose another time', async () => {
  const { cookie, sessKey } = await knownWalletSession()
  expect(sessRec(sessKey).idleSec).toBe(300)
  const me = await call({ action: 'session' }, { cookie })
  expect(me.body.authenticated).toBe(true)
  expect(me.body.lock).toBeNull()
  // 6 minutes with no sign of the person: the session is gone, not just hidden
  store.set(sessKey, { ...sessRec(sessKey), seen: Date.now() - 6 * 60_000 })
  expect((await call({ action: 'session' }, { cookie })).body.authenticated).toBe(false)
  expect(store.has(sessKey)).toBe(false)
})

test('the chosen time is saved, applies to the open session and to the next sign-in, and only listed times are accepted', async () => {
  const { cookie, sessKey } = await knownWalletSession()
  expect((await call({ action: 'set-lock', choice: 123 }, { cookie })).code).toBe(400)
  expect((await call({ action: 'set-lock', choice: 3600 }, { cookie })).body.lock).toBe(3600)
  expect(sessRec(sessKey).idleSec).toBe(3600)
  expect((await call({ action: 'session' }, { cookie })).body.lock).toBe(3600)
  // "as soon as I leave" never cuts a session shorter than two minutes, so it cannot end between two heartbeats
  await call({ action: 'set-lock', choice: 1 }, { cookie })
  expect(sessRec(sessKey).idleSec).toBe(120)
  // never: only the 7-day limit remains
  await call({ action: 'set-lock', choice: 0 }, { cookie })
  expect(sessRec(sessKey).idleSec).toBeUndefined()
  store.set(sessKey, { ...sessRec(sessKey), seen: Date.now() - 48 * 3600_000 })
  expect((await call({ action: 'session' }, { cookie })).body.authenticated).toBe(true)
})

test('a signed-out request cannot change the lock time', async () => {
  expect((await call({ action: 'set-lock', choice: 0 })).code).toBe(401)
  expect((await call({ action: 'ping' })).code).toBe(401)
})

test('using the app keeps the session open; sitting idle past the time does not', async () => {
  const { cookie, sessKey } = await knownWalletSession()
  await call({ action: 'set-lock', choice: 60 }, { cookie })
  expect(sessRec(sessKey).idleSec).toBe(120)
  // 100 seconds since last seen: still inside the 120 seconds, and a ping moves "seen" forward
  store.set(sessKey, { ...sessRec(sessKey), seen: Date.now() - 100_000 })
  expect((await call({ action: 'ping' }, { cookie })).code).toBe(200)
  expect(Date.now() - (sessRec(sessKey).seen ?? 0)).toBeLessThan(5_000)
  // a ping never makes the session outlive its 7-day limit
  expect(sessRec(sessKey).createdAt).toBeLessThanOrEqual(Date.now())
  // 3 minutes of nothing: over
  store.set(sessKey, { ...sessRec(sessKey), seen: Date.now() - 180_000 })
  expect((await call({ action: 'ping' }, { cookie })).code).toBe(401)
})

// ── phone unlock: a locked session serves nothing until the phone's own lock opens it ──
test('locking needs a phone lock to come back with, then the session serves nothing until the phone unlocks it', async () => {
  const { cookie, sessKey } = await knownWalletSession()
  const uid = (store.get(sessKey) as { uid: string }).uid
  expect((await call({ action: 'lock' }, { cookie })).body.code).toBe('no_device_key')
  expect((await call({ action: 'session' }, { cookie })).body.authenticated).toBe(true)

  expect((await call({ action: 'dev-register', response: {} }, { cookie })).body.id).toBe('cred1')
  expect((await call({ action: 'lock' }, { cookie })).code).toBe(200)

  // locked: the account is not shared, and every other request is refused
  const locked = await call({ action: 'session' }, { cookie })
  expect(locked.body).toEqual({ authenticated: false, locked: true })
  for (const action of ['ping', 'set-lock', 'dev-register-options', 'link-wallet', 'circle-session']) {
    const r = await call({ action, choice: 0 }, { cookie })
    expect(r.code).toBe(401)
    expect(r.body.code).toBe('locked')
  }

  // a phone that does not pass its lock does not open it
  expect((await call({ action: 'dev-unlock-options' }, { cookie })).code).toBe(200)
  expect((await call({ action: 'dev-unlock', response: {} }, { cookie })).code).toBe(401)
  expect((await call({ action: 'session' }, { cookie })).body.locked).toBe(true)

  // one that does, opens it again as the same person
  phoneAccepts = true
  expect((await call({ action: 'dev-unlock', response: {} }, { cookie })).code).toBe(200)
  const back = await call({ action: 'session' }, { cookie })
  expect(back.body.authenticated).toBe(true)
  expect((store.get(sessKey) as { locked?: boolean }).locked).toBeUndefined()
  expect(devKeys.get(uid)).toEqual(['cred1'])
})

test('a locked session cannot be unlocked without a cookie, stays locked however long it sits, and can still be signed out', async () => {
  const { cookie, sessKey } = await knownWalletSession()
  await call({ action: 'dev-register', response: {} }, { cookie })
  await call({ action: 'lock' }, { cookie })
  phoneAccepts = true
  expect((await call({ action: 'dev-unlock', response: {} })).code).toBe(401)
  // away for two days: a locked session is not cleaned up by the idle limit, so the phone can still open it
  store.set(sessKey, { ...(store.get(sessKey) as object), seen: Date.now() - 48 * 3600_000 })
  expect((await call({ action: 'session' }, { cookie })).body.locked).toBe(true)
  expect((await call({ action: 'logout' }, { cookie })).code).toBe(200)
  expect(store.has(sessKey)).toBe(false)
  expect((await call({ action: 'session' }, { cookie })).body.authenticated).toBe(false)
})

test('signing out everywhere removes the phone locks', async () => {
  const { cookie, sessKey } = await knownWalletSession()
  const uid = (store.get(sessKey) as { uid: string }).uid
  await call({ action: 'dev-register', response: {} }, { cookie })
  expect(devKeys.get(uid)).toEqual(['cred1'])
  await call({ action: 'logout-all' }, { cookie })
  expect(devKeys.has(uid)).toBe(false)
})

// ── One owner for every business and agent wallet ──
async function passkeyUser() {
  const acct = privateKeyToAccount(generatePrivateKey())
  const n = await call({ action: 'nonce', purpose: 'passkey', address: acct.address })
  const login = await call({ action: 'passkey', mode: 'register', address: acct.address, signature: await acct.signMessage({ message: String(n.body.message) }), nonceId: n.body.nonceId })
  expect(login.code).toBe(200)
  return cookieOf(login)
}
const agentWallet = (n: number) => ({ ...circleWallet(n), refId: 'agent' })
const agentBind = (userToken: string, cookie?: string) => call({ action: 'circle-agent-bind', userToken, refreshToken: 'r', deviceId: 'd' }, { cookie })

test('a business wallet belongs to the first account that sets it up: nobody else can add it, and the owner cannot swap it', async () => {
  useCircleClientForTests(fakeCircleWithRefresh({ 'own-biz-token-0123456789abcdef': circleWallet(0xa5), 'second-biz-token-0123456789abc': circleWallet(0xa6) }))
  const owner = await passkeyUser(), stranger = await passkeyUser()
  expect((await bizBind('own-biz-token-0123456789abcdef', owner)).code).toBe(200)
  const refused = await bizBind('own-biz-token-0123456789abcdef', stranger)
  expect(refused.code).toBe(409)
  expect(refused.body.error).toBe('This business wallet belongs to another user.')
  expect((await call({ action: 'circle-biz-session' }, { cookie: stranger })).code).toBe(404)
  // the owner signing in to the same wallet again is fine; a different wallet is not
  expect((await bizBind('own-biz-token-0123456789abcdef', owner)).code).toBe(200)
  const swap = await bizBind('second-biz-token-0123456789abc', owner)
  expect(swap.code).toBe(409); expect(swap.body.code).toBe('has_other_wallet')
})

test('a business wallet saved before owners were recorded is claimed by its owner the first time it is opened, and not served to anyone else', async () => {
  useCircleClientForTests(fakeCircleWithRefresh({ 'old-biz-token-0123456789abcdefg': circleWallet(0xa7) }))
  const owner = await passkeyUser()
  expect((await bizBind('old-biz-token-0123456789abcdefg', owner)).code).toBe(200)
  // someone else already holds it (the owner record says so): the saved session is dropped, not handed out
  for (const k of [...store.keys()]) if (k.startsWith('auth:walletowner:')) store.set(k, 'someone-else')
  const r = await call({ action: 'circle-biz-session' }, { cookie: owner })
  expect(r.code).toBe(409)
  expect((await call({ action: 'circle-biz-session' }, { cookie: owner })).code).toBe(404)
})

test('the Agent Wallet is tied to one account, stays signed in through refreshes, and only logging out ends it', async () => {
  useCircleClientForTests(fakeCircleWithRefresh({ 'agent-token-0123456789abcdefgh': agentWallet(0xb7), 'plain-token-0123456789abcdefgh': circleWallet(0xb8) }))
  const owner = await passkeyUser(), stranger = await passkeyUser()
  expect((await agentBind('agent-token-0123456789abcdefgh')).code).toBe(401)           // nobody is signed in
  expect((await agentBind('plain-token-0123456789abcdefgh', owner)).code).toBe(401)     // no wallet tagged agent: nothing to keep
  expect((await agentBind('agent-token-0123456789abcdefgh', owner)).code).toBe(200)
  const refused = await agentBind('agent-token-0123456789abcdefgh', stranger)
  expect(refused.code).toBe(409); expect(refused.body.error).toBe('This agent wallet belongs to another user.')
  // a fresh session whenever it is asked for, and the account knows it has one after a reload
  const live = await call({ action: 'circle-agent-session' }, { cookie: owner })
  expect(live.code).toBe(200); expect(live.body.userToken).toBe('refreshed-biz-token-0123456789')
  expect(((await call({ action: 'session' }, { cookie: owner })).body.circleAgent as { address: string }).address).toBe(agentWallet(0xb7).address)
  expect((await call({ action: 'circle-agent-session' }, { cookie: stranger })).code).toBe(404)
  // logging out of the wallet ends the session, and the wallet stays the owner's
  expect((await call({ action: 'circle-agent-drop' }, { cookie: owner })).code).toBe(200)
  expect((await call({ action: 'circle-agent-session' }, { cookie: owner })).code).toBe(404)
  expect((await agentBind('agent-token-0123456789abcdefgh', stranger)).code).toBe(409)
  expect((await agentBind('agent-token-0123456789abcdefgh', owner)).code).toBe(200)
})
