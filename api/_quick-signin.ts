/**
 * api/_quick-signin.ts - "sign in again with a PIN" on a phone the person has chosen to trust.
 *
 * After a normal sign-in (Google, Circle email, wallet) the person can trust this phone with a 4-digit PIN. The server then keeps a
 * trust record and gives the phone a random token in an HttpOnly cookie (the page can never read it). Coming back, the phone sends that
 * cookie and the PIN, and gets a fresh session: no email code, no Google. Two things must both be right: the cookie from this phone
 * and the PIN. Five wrong PINs delete the trust record, so the next time is a full sign-in.
 *
 * The trust ends when the person logs out, logs out everywhere, after 90 days without use, or after 5 wrong PINs.
 * Set AUTH_QUICK_SIGNIN=off to switch the whole feature off. PINs are stored only as a salted scrypt hash.
 * This opens the app only: payments still need the person's own payment PIN or Circle PIN.
 */
import crypto from 'crypto'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import {
  cookieName, createSession, getUser, isHttps, readCookie, sha256, type Kv, type UserRec,
} from './_auth-core.js'

export const quickOn = () => (process.env.AUTH_QUICK_SIGNIN ?? '').trim().toLowerCase() !== 'off'

/** A trusted phone that is not used for this long is forgotten. */
export const TRUST_IDLE_SEC = 60 * 60 * 24 * 90
/** The phone's cookie lasts a year; the server's own idle limit above is what ends the trust. */
const TRUST_COOKIE_SEC = 60 * 60 * 24 * 365
export const MAX_PIN_TRIES = 5
const MAX_TRUSTS_PER_ACCOUNT = 5

interface Trust { uid: string; method: string; salt: string; pin: string; createdAt: number; lastUsed: number }

const trustKey = (hash: string) => `auth:trust:${hash}`
const triesKey = (hash: string) => `auth:trusttry:${hash}`
const setKey = (uid: string) => `auth:trusts:${uid}`
const TOKEN_RE = /^[A-Za-z0-9_-]{40,64}$/

export const trustCookieName = (req: VercelRequest) => (isHttps(req) ? '__Host-nan_trust' : 'nan_trust')
/** The Set-Cookie value for the trust cookie. An empty token with maxAge 0 clears it. */
export const trustCookie = (req: VercelRequest, token: string, maxAge = TRUST_COOKIE_SEC) =>
  `${trustCookieName(req)}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`

/** Four to six digits, and nothing a stranger would try first (0000, 1234, 4321...). */
export function pinProblem(pin: string): string | null {
  if (!/^\d{4,6}$/.test(pin)) return 'Choose a 4-digit PIN.'
  if (/^(\d)\1+$/.test(pin)) return 'Choose a PIN that is not the same digit repeated.'
  const d = [...pin].map(Number)
  const step = (k: number) => d.every((x, i) => i === 0 || x - d[i - 1] === k)
  if (step(1) || step(-1)) return 'Choose a PIN that is not a simple run of numbers.'
  return null
}

const hashPin = (pin: string, salt: string) => crypto.scryptSync(pin, salt, 32).toString('hex')
const sameHash = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y) }

/** The trust record this phone's cookie points at, or null. A record not used for 90 days is deleted here. */
async function thisPhone(kv: Kv, req: VercelRequest): Promise<{ hash: string; rec: Trust } | null> {
  const token = readCookie(req, trustCookieName(req))
  if (!TOKEN_RE.test(token)) return null
  const hash = sha256(token)
  const rec = await kv.get<Trust>(trustKey(hash))
  if (!rec?.uid) return null
  if (Date.now() - rec.lastUsed > TRUST_IDLE_SEC * 1000) { await dropTrust(kv, hash, rec.uid); return null }
  return { hash, rec }
}

async function dropTrust(kv: Kv, hash: string, uid: string): Promise<void> {
  await kv.del(trustKey(hash))
  await kv.del(triesKey(hash))
  await kv.srem(setKey(uid), hash)
}

/** Trusts this phone for the signed-in person: saves the PIN (hashed) and returns the cookie to set. Replaces any earlier trust of this phone. */
export async function createTrust(kv: Kv, req: VercelRequest, uid: string, method: string, pin: string): Promise<{ ok: true; cookie: string } | { ok: false; status: number; error: string; code: string }> {
  const problem = pinProblem(pin)
  if (problem) return { ok: false, status: 400, error: problem, code: 'bad_pin' }
  const old = await thisPhone(kv, req)
  if (old) await dropTrust(kv, old.hash, old.rec.uid)
  // A person can trust a handful of phones; the oldest ones go first.
  const all = ((await kv.smembers(setKey(uid))) as string[]).filter(Boolean)
  if (all.length >= MAX_TRUSTS_PER_ACCOUNT) {
    const recs = await Promise.all(all.map(async h => ({ h, r: await kv.get<Trust>(trustKey(h)) })))
    recs.sort((a, b) => (a.r?.lastUsed ?? 0) - (b.r?.lastUsed ?? 0))
    for (const { h } of recs.slice(0, all.length - MAX_TRUSTS_PER_ACCOUNT + 1)) await dropTrust(kv, h, uid)
  }
  const token = crypto.randomBytes(32).toString('base64url')
  const hash = sha256(token)
  const salt = crypto.randomBytes(16).toString('hex')
  const rec: Trust = { uid, method, salt, pin: hashPin(pin, salt), createdAt: Date.now(), lastUsed: Date.now() }
  await kv.set(trustKey(hash), rec, { ex: TRUST_IDLE_SEC })
  await kv.sadd(setKey(uid), hash)
  return { ok: true, cookie: trustCookie(req, token) }
}

export type PinSignIn = { ok: true; user: UserRec } | { ok: false; status: number; error: string; code: string; left?: number }

/** Checks the phone's cookie and the PIN. On success a fresh session is started (this sets the session cookie). */
export async function signInWithPin(kv: Kv, req: VercelRequest, res: VercelResponse, pin: string): Promise<PinSignIn> {
  const phone = await thisPhone(kv, req)
  if (!phone) return { ok: false, status: 401, error: 'Please sign in again.', code: 'no_trust' }
  const { hash, rec } = phone
  if (!/^\d{4,6}$/.test(pin)) return { ok: false, status: 400, error: 'Enter your PIN.', code: 'bad_pin' }
  // Counted first, so ten requests sent at once still only get five guesses.
  const tries = await kv.incr(triesKey(hash))
  if (tries === 1) await kv.expire(triesKey(hash), 60 * 60 * 24)
  if (tries > MAX_PIN_TRIES) {
    await dropTrust(kv, hash, rec.uid)
    res.setHeader('Set-Cookie', trustCookie(req, '', 0))
    return { ok: false, status: 401, error: 'Too many wrong PINs. Please sign in again.', code: 'trust_locked' }
  }
  if (!sameHash(hashPin(pin, rec.salt), rec.pin)) {
    const left = MAX_PIN_TRIES - tries
    if (left <= 0) {
      await dropTrust(kv, hash, rec.uid)
      res.setHeader('Set-Cookie', trustCookie(req, '', 0))
      return { ok: false, status: 401, error: 'Too many wrong PINs. Please sign in again.', code: 'trust_locked' }
    }
    return { ok: false, status: 401, error: `That PIN is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`, code: 'wrong_pin', left }
  }
  const user = await getUser(kv, rec.uid)
  if (!user) { await dropTrust(kv, hash, rec.uid); return { ok: false, status: 401, error: 'Please sign in again.', code: 'no_trust' } }
  await kv.del(triesKey(hash))
  await kv.set(trustKey(hash), { ...rec, lastUsed: Date.now() }, { ex: TRUST_IDLE_SEC })
  await startFreshSession(kv, req, res, user.uid, rec.method)
  return { ok: true, user }
}

/** Ends whatever session this browser still holds, then starts a new one. Nothing from the old one carries over. */
export async function startFreshSession(kv: Kv, req: VercelRequest, res: VercelResponse, uid: string, method: string): Promise<void> {
  const oldSid = readCookie(req, cookieName(req))
  if (/^[A-Za-z0-9_-]{40,64}$/.test(oldSid)) {
    const h = sha256(oldSid)
    const old = await kv.get<{ uid?: string }>(`auth:sess:${h}`)
    await kv.del(`auth:sess:${h}`)
    if (old?.uid) await kv.srem(`auth:sessions:${old.uid}`, h)
  }
  await createSession(kv, req, res, uid, method)
}

/** Forgets this phone (the person logged out). Returns the cookie that clears it. */
export async function forgetThisPhone(kv: Kv, req: VercelRequest): Promise<string> {
  const phone = await thisPhone(kv, req)
  if (phone) await dropTrust(kv, phone.hash, phone.rec.uid)
  return trustCookie(req, '', 0)
}

/** Forgets every trusted phone of this account (log out everywhere). */
export async function forgetAllPhones(kv: Kv, uid: string): Promise<void> {
  for (const h of ((await kv.smembers(setKey(uid))) as string[]).filter(Boolean)) await dropTrust(kv, h, uid)
  await kv.del(setKey(uid))
}

/** True when this phone is trusted for this account (used to show the right button). */
export async function phoneIsTrusted(kv: Kv, req: VercelRequest, uid: string): Promise<boolean> {
  const phone = await thisPhone(kv, req)
  return !!phone && phone.rec.uid === uid
}
