/**
 * api/_auth-core.ts - the safe parts of NAN sign-in: sealed storage, session cookies, origin checks,
 * rate limits, and the user records (one user id per verified email).
 *
 * Rules this file enforces:
 *  - The browser only ever holds a random session id in an HttpOnly cookie. Script cannot read it.
 *  - Redis stores a hash of that id, never the id itself.
 *  - Circle tokens kept for a person are sealed (AES-256-GCM) before they reach Redis.
 *  - A user id is tied to one verified email (and the email can belong to only one user id).
 */
import { alertSignup } from './_nan-bot.js'
import crypto from 'crypto'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getRedis } from './_redis.js'
import { circleKeyInfo } from './_circle-key.js'

export type Kv = NonNullable<ReturnType<typeof getRedis>>

export const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex')
export const normEmail = (e: string) => e.trim().toLowerCase()
export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
export const ADDR_RE = /^0x[0-9a-fA-F]{40}$/

/**
 * How long a signed-in session lasts without being used: 30 days. Every visit renews it (see renewSession), so a person who opens the app
 * now and then stays signed in, through reloads and long gaps, and is only asked to sign in after a month away.
 */
export const SESSION_TTL_SEC = 60 * 60 * 24 * 30
/** The longest any one session can last, however often it is used: 180 days. After that a fresh sign-in is needed. */
export const SESSION_MAX_SEC = 60 * 60 * 24 * 180
/** A session is renewed at most this often (12 hours), so opening the app is never a write on every call. */
export const SESSION_RENEW_AFTER_MS = 12 * 60 * 60 * 1000

/**
 * "Ask me to sign in again": how long a person can be away before the session ends, chosen in Settings. The values are seconds.
 * 1 means as soon as they leave, 0 means never (the 7-day limit above still applies).
 */
export const LOCK_CHOICES = [1, 60, 300, 900, 3600, 0] as const
export const DEFAULT_LOCK_CHOICE = 300
/** The shortest idle time the server enforces, so a session never ends between two heartbeats of a person who is still using the app. */
const MIN_IDLE_SEC = 120
/** How long a session may sit unused for a chosen value. 0 means no idle limit. */
export const idleLimitSec = (choice: number): number => (choice > 0 ? Math.max(choice, MIN_IDLE_SEC) : 0)

/**
 * Wallet and Circle-email sign-in work without a prior account (a Circle email login creates one tied to its wallet).
 * Setting AUTH_ALLOW_LEGACY_SIGNIN=off closes that door, so only Google or a passkey can start an account.
 */
export const legacySigninAllowed = () => (process.env.AUTH_ALLOW_LEGACY_SIGNIN ?? 'on').trim().toLowerCase() !== 'off'

/** No longer used by sign-in (kept so older settings still load). */
export const legacyCutoffMs = () => {
  const t = Date.parse((process.env.AUTH_LEGACY_CUTOFF ?? '').trim() || '2026-12-24T00:00:00Z')
  return Number.isFinite(t) ? t : Date.parse('2026-12-24T00:00:00Z')
}

/** True when this wallet address already appears in NAN's user list from before accounts. */
export async function isKnownWallet(kv: Kv, address: string): Promise<boolean> {
  const a = address.trim()
  const hit = await kv.hget('users', a).catch(() => null) ?? await kv.hget('users', a.toLowerCase()).catch(() => null)
  return !!hit
}

// ── sealed storage (AES-256-GCM) ─────────────────────────────────────────────

function sealKey(): Buffer {
  const secret = (process.env.AUTH_SECRET ?? '').trim() || circleKeyInfo()?.key || ''
  if (!secret) throw new Error('AUTH_SECRET is not set')
  return crypto.createHmac('sha256', secret).update('nan-auth-seal-v1').digest()
}

export function seal(value: unknown): string {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', sealKey(), iv)
  const ct = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()])
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.')
}

export function unseal<T>(blob: string | null | undefined): T | null {
  try {
    const [v, iv, tag, ct] = String(blob ?? '').split('.')
    if (v !== 'v1' || !iv || !tag || !ct) return null
    const d = crypto.createDecipheriv('aes-256-gcm', sealKey(), Buffer.from(iv, 'base64url'))
    d.setAuthTag(Buffer.from(tag, 'base64url'))
    return JSON.parse(Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8')) as T
  } catch { return null }
}

// ── cookies and request checks ───────────────────────────────────────────────

const hdr = (req: VercelRequest, name: string): string => {
  const v = req.headers[name]
  return (Array.isArray(v) ? v[0] : v) ?? ''
}

export const isHttps = (req: VercelRequest) =>
  hdr(req, 'x-forwarded-proto').split(',')[0].trim() === 'https' || process.env.NODE_ENV === 'production'

export const cookieName = (req: VercelRequest) => (isHttps(req) ? '__Host-nan_sid' : 'nan_sid')

export function readCookie(req: VercelRequest, name: string): string {
  for (const part of hdr(req, 'cookie').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
  return ''
}

/** The Set-Cookie value for the session cookie. */
export const sessionCookie = (req: VercelRequest, sid: string, maxAge = SESSION_TTL_SEC) =>
  `${cookieName(req)}=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`
export function setSessionCookie(req: VercelRequest, res: VercelResponse, sid: string, maxAge = SESSION_TTL_SEC) {
  res.setHeader('Set-Cookie', sessionCookie(req, sid, maxAge))
}
export const clearSessionCookie = (req: VercelRequest, res: VercelResponse) => setSessionCookie(req, res, '', 0)

/** The request came from this site's own pages (never from another website). */
export function sameOrigin(req: VercelRequest): boolean {
  if (hdr(req, 'sec-fetch-site') === 'cross-site') return false
  const origin = hdr(req, 'origin')
  if (!origin) return false
  const host = hdr(req, 'x-forwarded-host').split(',')[0].trim() || hdr(req, 'host')
  try { if (new URL(origin).host === host) return true } catch { return false }
  // Local and preview servers sit behind a dev proxy that rewrites Host, so the browser's own same-origin marker is trusted there only.
  if (!process.env.VERCEL && process.env.NODE_ENV !== 'production' && hdr(req, 'sec-fetch-site') === 'same-origin') return true
  return (process.env.AUTH_ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean).includes(origin)
}

export const siteHost = (req: VercelRequest) => hdr(req, 'x-forwarded-host').split(',')[0].trim() || hdr(req, 'host')
export const clientIp = (req: VercelRequest) => hdr(req, 'x-forwarded-for').split(',')[0].trim() || 'unknown'

export function noStore(res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store, max-age=0')
  res.setHeader('Pragma', 'no-cache')
}

/** True while the caller is under the limit. Counts every call, so hammering never gets cheaper. */
export async function rateLimit(kv: Kv, scope: string, key: string, max: number, windowSec: number): Promise<boolean> {
  const k = `auth:rl:${scope}:${sha256(key).slice(0, 24)}`
  const n = await kv.incr(k)
  if (n === 1) await kv.expire(k, windowSec)
  return n <= max
}

// ── one-time nonces ──────────────────────────────────────────────────────────

export interface NonceRec { purpose: string; nonce: string; message: string; address: string; host: string }

export async function issueNonce(kv: Kv, rec: Omit<NonceRec, 'nonce' | 'message'>, build: (nonce: string) => string): Promise<{ nonceId: string; nonce: string; message: string }> {
  const nonceId = crypto.randomBytes(16).toString('base64url')
  const nonce = crypto.randomBytes(16).toString('hex')
  const message = build(nonce)
  await kv.set(`auth:nonce:${nonceId}`, { ...rec, nonce, message } satisfies NonceRec, { ex: 300 })
  return { nonceId, nonce, message }
}

/** Reads a nonce and burns it in the same step, so a signed message can never be replayed. */
export async function takeNonce(kv: Kv, nonceId: unknown): Promise<NonceRec | null> {
  if (typeof nonceId !== 'string' || !/^[A-Za-z0-9_-]{16,40}$/.test(nonceId)) return null
  const key = `auth:nonce:${nonceId}`
  const rec = await kv.getdel<NonceRec>(key)
  return rec && rec.nonce ? rec : null
}

export const signInMessage = (purpose: string, address: string, nonce: string, host: string) =>
  `NAN sign-in\nSite: ${host}\nPurpose: ${purpose}\nWallet: ${address.toLowerCase()}\nCode: ${nonce}\nSign this only if you just asked to sign in. It costs nothing.`

// ── users: one user id per verified email ────────────────────────────────────

export interface UserRec {
  uid: string
  email: string            // '' only for older accounts that have not linked Google or a passkey yet
  legacy: boolean          // true until a verified email is attached
  createdAt: number
  wallets: string[]        // lower-case addresses this user signs in with
  methods: string[]        // 'google' | 'passkey' | 'wallet' | 'circle'
  googleSub?: string
}

const uKey = (uid: string) => `auth:user:${uid}`
export const getUser = (kv: Kv, uid: string) => kv.get<UserRec>(uKey(uid))
export const uidByWallet = async (kv: Kv, a: string) => kv.get<string>(`auth:wallet:${a.toLowerCase()}`)
export const uidByEmail = async (kv: Kv, e: string) => kv.get<string>(`auth:email:${normEmail(e)}`)
export const uidByGoogle = async (kv: Kv, sub: string) => kv.get<string>(`auth:google:${sub}`)

/** Creates a user. The email key is set only if free, so two people can never end up with one email. */
export async function createUser(kv: Kv, o: { email?: string; method: string; googleSub?: string; wallet?: string }): Promise<UserRec | null> {
  const email = o.email ? normEmail(o.email) : ''
  const uid = `u_${crypto.randomBytes(12).toString('hex')}`
  if (email) {
    const ok = await kv.set(`auth:email:${email}`, uid, { nx: true })
    if (!ok) return null
  }
  if (o.wallet) {
    const ok = await kv.set(`auth:wallet:${o.wallet.toLowerCase()}`, uid, { nx: true })
    if (!ok) { if (email) await kv.del(`auth:email:${email}`); return null }
  }
  if (o.googleSub) await kv.set(`auth:google:${o.googleSub}`, uid)
  const rec: UserRec = { uid, email, legacy: !email, createdAt: Date.now(), wallets: o.wallet ? [o.wallet.toLowerCase()] : [], methods: [o.method], ...(o.googleSub ? { googleSub: o.googleSub } : {}) }
  await kv.set(uKey(uid), rec)
  alertSignup(o.method, email, o.wallet)
  return rec
}

/** Adds a wallet to a user. Refuses a wallet that already belongs to someone else. */
export async function linkWallet(kv: Kv, uid: string, address: string, method: string): Promise<'ok' | 'taken'> {
  const a = address.toLowerCase()
  const ok = await kv.set(`auth:wallet:${a}`, uid, { nx: true })
  if (!ok && (await uidByWallet(kv, a)) !== uid) return 'taken'
  const u = await getUser(kv, uid)
  if (!u) return 'taken'
  if (!u.wallets.includes(a)) u.wallets.push(a)
  if (!u.methods.includes(method)) u.methods.push(method)
  await kv.set(uKey(uid), u)
  return 'ok'
}

/**
 * Gives an older, email-less user (wallet or Circle sign-in) a verified email, keeping its user id and wallets.
 * The email key is claimed first; if another user already holds it, nothing changes.
 */
export async function attachEmailToLegacy(kv: Kv, uid: string, email: string, method: string, googleSub?: string): Promise<UserRec | null> {
  const e = normEmail(email)
  const u = await getUser(kv, uid)
  if (!u || u.email) return null
  const ok = await kv.set(`auth:email:${e}`, uid, { nx: true })
  if (!ok) return null
  u.email = e
  u.legacy = false
  if (!u.methods.includes(method)) u.methods.push(method)
  if (googleSub) { u.googleSub = googleSub; await kv.set(`auth:google:${googleSub}`, uid) }
  await kv.set(uKey(uid), u)
  return u
}

export const publicUser = (u: UserRec) => ({ uid: u.uid, email: u.email, legacy: u.legacy, methods: u.methods, wallets: u.wallets })

// ── sessions ─────────────────────────────────────────────────────────────────

export interface SessionRec { uid: string; method: string; createdAt: number; /** When the session was last renewed by a visit (ms). Absent on sessions made before renewal existed. */ renewedAt?: number; ipHash: string; /** Locked: the person must prove it is them again (device unlock) before any request is served. */ locked?: boolean; /** Seconds of no activity after which the session ends. Absent or 0: no idle limit. */ idleSec?: number; /** When the person was last seen using the app. */ seen?: number }

/** The person's saved lock choice, or null if they never set one. */
export async function loadLockChoice(kv: Kv, uid: string): Promise<number | null> {
  const raw = await kv.get(`auth:idle:${uid}`)
  if (raw === null || raw === undefined) return null
  const v = Number(raw)
  return (LOCK_CHOICES as readonly number[]).includes(v) ? v : null
}

export async function createSession(kv: Kv, req: VercelRequest, res: VercelResponse, uid: string, method: string): Promise<void> {
  // A fresh random id on every sign-in: nothing an attacker planted earlier can survive a login.
  const sid = crypto.randomBytes(32).toString('base64url')
  const choice = (await loadLockChoice(kv, uid)) ?? DEFAULT_LOCK_CHOICE
  const rec: SessionRec = { uid, method, createdAt: Date.now(), ipHash: sha256(clientIp(req)).slice(0, 16), ...(idleLimitSec(choice) ? { idleSec: idleLimitSec(choice), seen: Date.now() } : {}) }
  await kv.set(`auth:sess:${sha256(sid)}`, rec, { ex: SESSION_TTL_SEC })
  await kv.sadd(`auth:sessions:${uid}`, sha256(sid))
  setSessionCookie(req, res, sid)
}

export async function getSession(kv: Kv, req: VercelRequest, opts: { allowLocked?: boolean } = {}): Promise<(SessionRec & { sidHash: string }) | null> {
  const sid = readCookie(req, cookieName(req))
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(sid)) return null
  const sidHash = sha256(sid)
  const rec = await kv.get<SessionRec>(`auth:sess:${sidHash}`)
  if (!rec?.uid) return null
  // A locked session serves nothing until it is unlocked (only the unlock and sign-out routes ask for it).
  if (rec.locked && !opts.allowLocked) return null
  // Away for longer than the person's chosen time: the session is over, not just hidden.
  if (!rec.locked && rec.idleSec && Date.now() - (rec.seen ?? rec.createdAt) > rec.idleSec * 1000) {
    await kv.del(`auth:sess:${sidHash}`)
    await kv.srem(`auth:sessions:${rec.uid}`, sidHash)
    return null
  }
  return { ...rec, sidHash }
}

/** Seconds the session has left: 30 days from its last renewal, but never past 180 days from when it began. Pure, so it can be tested. */
export const sessionSecondsLeft = (rec: Pick<SessionRec, 'createdAt' | 'renewedAt'>, now = Date.now()): number => {
  const idleEnd = (rec.renewedAt ?? rec.createdAt) + SESSION_TTL_SEC * 1000
  const hardEnd = rec.createdAt + SESSION_MAX_SEC * 1000
  return Math.max(60, Math.ceil((Math.min(idleEnd, hardEnd) - now) / 1000))
}
const remainingSec = (rec: SessionRec) => sessionSecondsLeft(rec)

/**
 * The person has opened the app again: their session lasts another 30 days (up to 180 in all) and the cookie is renewed to match.
 * Done at most every 12 hours. A locked session is not renewed (it is waiting for the phone's lock), and one past its hard end is left to finish.
 */
export async function renewSession(kv: Kv, req: VercelRequest, res: VercelResponse, s: SessionRec & { sidHash: string }, now = Date.now()): Promise<boolean> {
  if (s.locked) return false
  if (now - (s.renewedAt ?? s.createdAt) < SESSION_RENEW_AFTER_MS) return false
  if (now >= s.createdAt + SESSION_MAX_SEC * 1000) return false
  const sid = readCookie(req, cookieName(req))
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(sid)) return false
  const { sidHash, ...rec } = s
  const next: SessionRec = { ...rec, renewedAt: now }
  const left = sessionSecondsLeft(next, now)
  await kv.set(`auth:sess:${sidHash}`, next, { ex: left })
  setSessionCookie(req, res, sid, left)
  return true
}

/** The person is using the app: moves "last seen" forward (at most every 30 seconds). Only sessions with an idle limit need it. */
export async function touchSession(kv: Kv, s: SessionRec & { sidHash: string }): Promise<void> {
  if (!s.idleSec) return
  const now = Date.now()
  if (now - (s.seen ?? 0) < 30_000) return
  const { sidHash, ...rec } = s
  await kv.set(`auth:sess:${sidHash}`, { ...rec, seen: now }, { ex: remainingSec(rec) })
}

/** Locks or unlocks a session. Unlocking counts as being seen now. */
export async function setSessionLocked(kv: Kv, s: SessionRec & { sidHash: string }, locked: boolean): Promise<void> {
  const { sidHash, ...rec } = s
  const next: SessionRec = { ...rec, seen: Date.now() }
  if (locked) next.locked = true; else delete next.locked
  await kv.set(`auth:sess:${sidHash}`, next, { ex: remainingSec(rec) })
}

/** Saves the person's lock choice and applies it to the session they are using now. */
export async function saveLockChoice(kv: Kv, s: SessionRec & { sidHash: string }, choice: number): Promise<void> {
  await kv.set(`auth:idle:${s.uid}`, choice)
  const { sidHash, ...rec } = s
  const next: SessionRec = { ...rec, seen: Date.now() }
  if (idleLimitSec(choice)) next.idleSec = idleLimitSec(choice); else delete next.idleSec
  await kv.set(`auth:sess:${sidHash}`, next, { ex: remainingSec(rec) })
}

export async function destroySession(kv: Kv, req: VercelRequest, res: VercelResponse): Promise<string | null> {
  const s = await getSession(kv, req, { allowLocked: true })
  if (s) {
    await kv.del(`auth:sess:${s.sidHash}`)
    await kv.srem(`auth:sessions:${s.uid}`, s.sidHash)
  }
  clearSessionCookie(req, res)
  return s?.uid ?? null
}

// ── Circle credentials kept on the server for a user ─────────────────────────

export interface CircleCreds {
  userToken: string; refreshToken?: string; deviceId?: string; walletId: string; address: string
  /** When the person last signed in or opened the app (ms). The background refresh never moves this. */
  activeAt?: number
  /** When the Circle session was last renewed, by the person or in the background (ms). */
  refreshedAt?: number
}

/**
 * How long the server keeps a person's saved Circle session: 90 days. Circle itself ends a session that is not renewed within 14 days, and the
 * daily background renewal keeps it alive well inside that, so this only decides how long a record outlives a stretch of failed renewals.
 */
export const CIRCLE_CREDS_TTL_SEC = 60 * 60 * 24 * 90

/** Everyone who has a saved Circle session, so the background refresh knows whom to look at. */
export const CIRCLE_INDEX_KEY = 'auth:circle:index'

/**
 * Saves a person's Circle session. A person's own sign-in or refresh counts as activity; the background refresh passes
 * `background: true` so it renews the session without making an absent person look active.
 */
export const saveCircleCreds = async (kv: Kv, uid: string, c: CircleCreds, o: { background?: boolean; now?: number } = {}) => {
  const now = o.now ?? Date.now()
  const rec: CircleCreds = { ...c, refreshedAt: now, activeAt: o.background ? c.activeAt ?? now : now }
  await kv.set(`auth:circle:${uid}`, seal(rec), { ex: CIRCLE_CREDS_TTL_SEC })
  await Promise.resolve().then(() => kv.sadd(CIRCLE_INDEX_KEY, uid)).catch(() => undefined)
}
export const loadCircleCreds = async (kv: Kv, uid: string) => unseal<CircleCreds>(await kv.get<string>(`auth:circle:${uid}`))
export const dropCircleCreds = async (kv: Kv, uid: string) => {
  await kv.del(`auth:circle:${uid}`)
  await Promise.resolve().then(() => kv.srem(CIRCLE_INDEX_KEY, uid)).catch(() => undefined)
}

// ── The business wallet's own Circle session ─────────────────────────────────
// People who sign in with a passkey or a browser wallet have no Circle account of their own. The business wallet is a separate Circle user
// (email code and PIN), kept here beside the account, sealed, and refreshed the same way. Same-shaped record, different key.
/** How long a saved wallet session is kept without being used. Every use renews it, so it only ends when the person logs out (or Circle refuses to refresh it). */
const WALLET_SESSION_TTL = 60 * 60 * 24 * 90
export const saveBizCircleCreds = (kv: Kv, uid: string, c: CircleCreds) => kv.set(`auth:circlebiz:${uid}`, seal(c), { ex: WALLET_SESSION_TTL })
export const loadBizCircleCreds = async (kv: Kv, uid: string) => unseal<CircleCreds>(await kv.get<string>(`auth:circlebiz:${uid}`))
export const dropBizCircleCreds = (kv: Kv, uid: string) => kv.del(`auth:circlebiz:${uid}`)

// ── The Agent Wallet's own Circle session ────────────────────────────────────
// Same idea as the business wallet: the Agent Wallet has its own Circle login, kept here sealed beside the account and refreshed, so the person
// is not signed out of it when the tab closes or the token ages. It ends only when they log out of it.
export const saveAgentCircleCreds = (kv: Kv, uid: string, c: CircleCreds) => kv.set(`auth:circleagent:${uid}`, seal(c), { ex: WALLET_SESSION_TTL })
export const loadAgentCircleCreds = async (kv: Kv, uid: string) => unseal<CircleCreds>(await kv.get<string>(`auth:circleagent:${uid}`))
export const dropAgentCircleCreds = (kv: Kv, uid: string) => kv.del(`auth:circleagent:${uid}`)

// ── One owner for every business and agent wallet ────────────────────────────
// A business or agent wallet belongs to the one account that first set it up. Nobody else can add it, and the account cannot swap it for another.
// Logging out of the wallet keeps this record (it only ends the session), so the wallet stays that person's. A lost account is released by hand:
// delete `auth:walletowner:<address>` and `auth:bound:<kind>:<uid>` (see docs/nan-wallet-model.md).
export type OwnedKind = 'business' | 'agent'
export const walletOwner = (kv: Kv, address: string) => kv.get<string>(`auth:walletowner:${address.toLowerCase()}`)
export async function claimWallet(kv: Kv, kind: OwnedKind, uid: string, address: string): Promise<'ok' | 'taken' | 'has_other' | 'other_role'> {
  const a = address.toLowerCase()
  const mine = await kv.get<string>(`auth:bound:${kind}:${uid}`)
  if (mine && mine !== a) return 'has_other'
  const won = await kv.set(`auth:walletowner:${a}`, uid, { nx: true })
  if (!won && (await walletOwner(kv, a)) !== uid) return 'taken'
  // One address has one job: the business wallet and the Agent Wallet can never be the same wallet, even for the same person.
  const role = await kv.get<string>(`auth:walletrole:${a}`)
  if (role && role !== kind) return 'other_role'
  if (!role) await kv.set(`auth:walletrole:${a}`, kind, { nx: true })
  await kv.set(`auth:bound:${kind}:${uid}`, a)
  return 'ok'
}
/** What to tell the person when a wallet cannot be claimed. */
export const claimMessage = (r: 'taken' | 'has_other' | 'other_role', kind: OwnedKind) => r === 'taken'
  ? `This ${kind} wallet belongs to another user.`
  : r === 'other_role'
    ? `This wallet is already your ${kind === 'business' ? 'Agent' : 'business'} wallet. Your business wallet and Agent Wallet must be two different wallets.`
    : `Your account already has a ${kind} wallet. Sign in to the one you first set up.`

// ── Google ID token check (RS256, Google's public keys) ──────────────────────

export interface GoogleClaims { sub: string; email: string; emailVerified: boolean; nonce?: string }
type Jwk = crypto.JsonWebKey & { kid?: string }

let jwksCache: { keys: Jwk[]; at: number } | null = null
async function googleKeys(): Promise<Jwk[]> {
  if (jwksCache && Date.now() - jwksCache.at < 3_600_000) return jwksCache.keys
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs')
  const j = await r.json() as { keys?: Jwk[] }
  jwksCache = { keys: j.keys ?? [], at: Date.now() }
  return jwksCache.keys
}

/** Returns the claims only if Google signed the token for this app, it is fresh, and the email is verified. */
export async function verifyGoogleIdToken(token: string, opts: { clientId: string; nonce: string; keys?: Jwk[]; now?: number }): Promise<GoogleClaims | null> {
  try {
    if (!opts.clientId || typeof token !== 'string' || token.length > 4000) return null
    const [h, p, s] = token.split('.')
    if (!h || !p || !s) return null
    const head = JSON.parse(Buffer.from(h, 'base64url').toString()) as { alg?: string; kid?: string }
    if (head.alg !== 'RS256') return null
    const jwk = (opts.keys ?? await googleKeys()).find(k => k.kid === head.kid)
    if (!jwk) return null
    const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'))
    if (!ok) return null
    const c = JSON.parse(Buffer.from(p, 'base64url').toString()) as Record<string, unknown>
    const now = Math.floor((opts.now ?? Date.now()) / 1000)
    if (c.aud !== opts.clientId) return null
    if (c.iss !== 'https://accounts.google.com' && c.iss !== 'accounts.google.com') return null
    if (typeof c.exp !== 'number' || c.exp < now - 30) return null
    if (typeof c.iat === 'number' && c.iat > now + 120) return null
    if (typeof c.nonce !== 'string' || c.nonce !== opts.nonce) return null
    if (typeof c.sub !== 'string' || typeof c.email !== 'string') return null
    if (c.email_verified !== true && c.email_verified !== 'true') return null
    return { sub: c.sub, email: normEmail(c.email), emailVerified: true, nonce: c.nonce }
  } catch { return null }
}
