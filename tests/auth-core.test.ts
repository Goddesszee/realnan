import { beforeEach, expect, test } from 'bun:test'
import crypto from 'crypto'
import type { VercelRequest } from '@vercel/node'
import {
  attachEmailToLegacy, createUser, issueNonce, linkWallet, readCookie, sameOrigin, seal, takeNonce, uidByEmail, uidByWallet, unseal,
  verifyGoogleIdToken, signInMessage, type Kv,
} from '../api/_auth-core'

process.env.AUTH_SECRET = 'test-secret-for-auth-core'

const store = new Map<string, unknown>()
const kv = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  getdel: async (k: string) => { const v = store.get(k) ?? null; store.delete(k); return v },
  del: async (k: string) => { store.delete(k); return 1 },
} as unknown as Kv

const req = (headers: Record<string, string>) => ({ headers } as unknown as VercelRequest)

beforeEach(() => store.clear())

test('sealed values round-trip and cannot be read or altered without the key', () => {
  const blob = seal({ userToken: 'secret-token' })
  expect(blob.includes('secret-token')).toBe(false)
  expect(unseal<{ userToken: string }>(blob)?.userToken).toBe('secret-token')
  const parts = blob.split('.')
  parts[3] = Buffer.from('tampered').toString('base64url')
  expect(unseal(parts.join('.'))).toBeNull()
  expect(unseal('garbage')).toBeNull()
})

test('cookie reader finds the named cookie only', () => {
  const r = req({ cookie: 'a=1; __Host-nan_sid=abc123; b=2' })
  expect(readCookie(r, '__Host-nan_sid')).toBe('abc123')
  expect(readCookie(r, 'nan_sid')).toBe('')
})

test('origin check accepts this site and refuses other sites and missing origins', () => {
  expect(sameOrigin(req({ origin: 'https://nanarc.xyz', host: 'nanarc.xyz' }))).toBe(true)
  expect(sameOrigin(req({ origin: 'https://evil.example', host: 'nanarc.xyz' }))).toBe(false)
  expect(sameOrigin(req({ host: 'nanarc.xyz' }))).toBe(false)
  expect(sameOrigin(req({ origin: 'https://nanarc.xyz', host: 'nanarc.xyz', 'sec-fetch-site': 'cross-site' }))).toBe(false)
})

test('a nonce works once and is burned', async () => {
  const n = await issueNonce(kv, { purpose: 'wallet', address: '0xabc', host: 'nanarc.xyz' }, c => signInMessage('wallet', '0xabc', c, 'nanarc.xyz'))
  expect(n.message).toContain('Site: nanarc.xyz')
  expect((await takeNonce(kv, n.nonceId))?.nonce).toBe(n.nonce)
  expect(await takeNonce(kv, n.nonceId)).toBeNull()
  expect(await takeNonce(kv, 'not-a-real-id')).toBeNull()
})

test('one email can belong to only one user id', async () => {
  const a = await createUser(kv, { email: 'Ada@Example.com', method: 'google', googleSub: 's1' })
  expect(a?.email).toBe('ada@example.com')
  expect(await createUser(kv, { email: 'ada@example.com', method: 'passkey', wallet: '0x1111111111111111111111111111111111111111' })).toBeNull()
  expect(await uidByEmail(kv, 'ADA@example.com')).toBe(a?.uid)
})

test('a wallet cannot be linked to two users', async () => {
  const a = await createUser(kv, { email: 'a@example.com', method: 'google' })
  const b = await createUser(kv, { email: 'b@example.com', method: 'google' })
  const w = '0x2222222222222222222222222222222222222222'
  expect(await linkWallet(kv, a!.uid, w, 'wallet')).toBe('ok')
  expect(await linkWallet(kv, b!.uid, w, 'wallet')).toBe('taken')
  expect(await uidByWallet(kv, w)).toBe(a!.uid)
})

test('an older user without an email keeps its user id and wallet when a verified email is attached', async () => {
  const w = '0x3333333333333333333333333333333333333333'
  const old = await createUser(kv, { method: 'wallet', wallet: w })
  expect(old?.legacy).toBe(true)
  const up = await attachEmailToLegacy(kv, old!.uid, 'Me@Example.com', 'google', 'sub9')
  expect(up?.uid).toBe(old!.uid)
  expect(up?.email).toBe('me@example.com')
  expect(up?.legacy).toBe(false)
  expect(up?.wallets).toEqual([w])
  // a second user cannot take the same email
  const other = await createUser(kv, { method: 'wallet', wallet: '0x4444444444444444444444444444444444444444' })
  expect(await attachEmailToLegacy(kv, other!.uid, 'me@example.com', 'google')).toBeNull()
})

// ── Google ID token ──────────────────────────────────────────────────────────
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' }
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
function token(claims: Record<string, unknown>, key = privateKey) {
  const head = b64({ alg: 'RS256', kid: 'k1', typ: 'JWT' })
  const body = b64(claims)
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url')
  return `${head}.${body}.${sig}`
}
const now = Math.floor(Date.now() / 1000)
const good = { iss: 'https://accounts.google.com', aud: 'client-1', sub: '123', email: 'Ada@Example.com', email_verified: true, nonce: 'n1', iat: now, exp: now + 600 }
const opts = { clientId: 'client-1', nonce: 'n1', keys: [jwk] }

test('Google token: a good token gives the verified email', async () => {
  const c = await verifyGoogleIdToken(token(good), opts)
  expect(c?.email).toBe('ada@example.com')
  expect(c?.sub).toBe('123')
})

test('Google token: wrong app, wrong nonce, unverified email, expired, and forged tokens are all refused', async () => {
  expect(await verifyGoogleIdToken(token({ ...good, aud: 'other' }), opts)).toBeNull()
  expect(await verifyGoogleIdToken(token(good), { ...opts, nonce: 'n2' })).toBeNull()
  expect(await verifyGoogleIdToken(token({ ...good, email_verified: false }), opts)).toBeNull()
  expect(await verifyGoogleIdToken(token({ ...good, exp: now - 3600 }), opts)).toBeNull()
  expect(await verifyGoogleIdToken(token({ ...good, iss: 'https://evil.example' }), opts)).toBeNull()
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
  expect(await verifyGoogleIdToken(token(good, other), opts)).toBeNull()
  expect(await verifyGoogleIdToken('a.b.c', opts)).toBeNull()
})
