/**
 * /api/community — Vercel serverless function
 * Handles: feedback, suggestions, support tickets, notifications
 *
 * Requires Upstash Redis (KV_REST_API_URL + KV_REST_API_TOKEN).
 * Add a Vercel KV / Upstash Redis store in the Vercel dashboard → Storage.
 *
 * Route dispatch:
 *   Simple routes:    ?route=feedback          (no :id)
 *   Parameterised:    ?route=support/tickets/item&_id=TKT-xxx
 *                     ?route=support/tickets/reply&_id=TKT-xxx
 *   (Vercel cannot interpolate :id into query strings, so vercel.json passes
 *   the real id as a separate ?_id= param and uses a simplified route name.)
 */
import { countCardHolders } from './_card-stats.js'
import { ProximError, proximRequest } from './_proxim.js'
import { backfillNairaFees } from './_proxim-offramp.js'
import { backfillDepositFees } from './_proxim-onramp.js'
import { rpc as arcRpc, USDC_ARC } from './_txverify.js'
import { feeWalletAddress } from './_card-fee.js'
import { readFeeLog, readFeeTotals } from './_fee-ledger.js'
import { INTL_FEE_BPS, NAIRA_FEE_BPS, NAIRA_FEE_CAP_NGN, NETWORK_FEE_BPS, ngnPerUsd } from './_nan-fees.js'
import { DEFAULT_PARTNER_FEES, markupWarning, partnerFeeText, partnerFees } from './_proxim-fees.js'
import { cardFeeBps } from './_card-fee.js'
import { onrampFeeBps } from './_onramp-fee.js'
import { bridgeFeeConfig, swapFeeConfig } from './_fee-config.js'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import crypto from 'crypto'
import { getRedis, REDIS_NOT_CONFIGURED } from './_redis.js'
import { listKyc, decideKyc } from './_kyc.js'
import { cleanLogo } from './_logo.js'
import { buildAdminUsers, countUsers, listContacts, notifyVerified } from './_contacts.js'
import { accountTypeFor, loadRoleRecords } from './_admin-roles.js'
import { syncVerification } from './_verify-sync.js'
import { handleSpendingGuardRoute } from './spending-guard.js'
import { getCaller, limit, owns, sameSiteOnly } from './_caller.js'
import { ADMIN_TTL_MS, adminSecret, cleanSecret, signAdminToken, verifyAdminToken } from './_admin-token.js'
import { verifyArcTx, verifyPaymentTo, findRecentPaymentTo, TX_HASH_RE } from './_txverify.js'
import { ESCROW_ADDRESS, readChainOrder, readRecentDisputed } from './_escrow.js'
import { scanSoon } from './_pushscan.js'
import { handleProximAdmin } from './_proxim-admin.js'
import { convertPartnerHeld, partnerBalance, partnerId, savePartnerId } from './_fees-wallet.js'
import { addWithdrawn, partnerFeesUsd } from './_fee-ledger.js'
import { ACCT_MONTHLY_FEE_MICRO, allSubs, type SubKv } from './_acct-fees.js'
import { monthlyFeeMicro } from './_acct-prices.js'
import { getSession, getUser } from './_auth-core.js'
import { supportAi, type SupportTurn } from './_support-ai.js'

// No wildcard origin: these routes use the signed-in cookie, so only the app's own pages may call them from a browser.
const CORS = {
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
}

// ── types ─────────────────────────────────────────────────────────────────────

/** `verified` is true only for sessions the server itself issued (found in Redis). Decoded/guessed tokens are never verified. */
interface Session { email: string; walletAddress: string; walletId: string; createdAt: number; verified?: boolean }

interface FeedbackEntry {
  id: string; userEmail: string; rating: number; comment: string
  category: string; reviewed: boolean; createdAt: string
}

type SuggestionStatus = 'new' | 'reviewing' | 'planned' | 'implemented' | 'closed'
interface SuggestionEntry {
  id: string; userEmail: string; title: string; description: string
  category: string; status: SuggestionStatus; adminNote: string
  createdAt: string; updatedAt: string
}

interface SupportMessage { id: string; author: 'customer' | 'admin'; content: string; timestamp: string }
interface SupportTicket {
  id: string; userEmail: string; subject: string; status: 'open' | 'in_progress' | 'resolved'
  messages: SupportMessage[]; createdAt: string; updatedAt: string
  hasUnreadAdmin: boolean; hasUnreadCustomer: boolean
  /** 'chat' when the person asked for live support from the support chat. */
  source?: 'chat'
}

interface AppNotification {
  id: string; userEmail: string
  type: 'support' | 'support_reply' | 'system' | 'payment'
  title: string; body: string; read: boolean; createdAt: string; ticketId?: string
}

type RedisClient = NonNullable<ReturnType<typeof getRedis>>

// ── helpers ───────────────────────────────────────────────────────────────────

function genId(prefix: string) {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`
}

async function resolveSession(authHeader: string | undefined, kv: RedisClient, req?: VercelRequest): Promise<Session | null> {
  // 0. The signed-in cookie (set by /api/auth). Script in the page cannot read it or forge it, so this is the only fully verified source.
  if (req) {
    try {
      const s = await getSession(kv, req)
      const u = s ? await getUser(kv, s.uid) : null
      if (s && u) return { email: u.email || u.wallets[0] || '', walletAddress: u.wallets[0] ?? '', walletId: '', createdAt: s.createdAt, verified: true }
    } catch { /* fall through to the older token checks */ }
  }
  if (!authHeader) return null
  const token = authHeader.replace(/^Bearer\s+/i, '')
  if (!token) return null

  // 1. Try Redis (works for OTP tokens stored at login time)
  try {
    const stored = await kv.get<Session>(`session:${token}`)
    if (stored?.email) return { ...stored, verified: true }
  } catch { /* fall through */ }

  // Nothing else counts as proof of who is calling. A token the server did not issue, a decoded JWT, or an address or email
  // wrapped in base64 can all be made by anyone, so they get no identity.
  return null
}

async function pushNotif(kv: RedisClient, email: string, n: Omit<AppNotification, 'id' | 'userEmail' | 'read' | 'createdAt'>) {
  const entry: AppNotification = { ...n, id: genId('notif'), userEmail: email, read: false, createdAt: new Date().toISOString() }
  await kv.lpush(`notifs:${email}`, entry)
  await kv.ltrim(`notifs:${email}`, 0, 99)
}


// ── admin auth ────────────────────────────────────────────────────────────────
// Set ADMIN_PASSWORD in Vercel (falls back to VITE_ADMIN_PASSWORD so existing
// setups keep working). Tokens are HMAC-signed and expire after 8 hours.

function adminPassword(): string { return cleanSecret(process.env.ADMIN_PASSWORD) }

function sha256(v: string) { return crypto.createHash('sha256').update(v).digest() }

function adminGate(req: VercelRequest): { status: number; error: string } | null {
  if (!adminPassword()) return { status: 503, error: 'Admin is not configured. Set ADMIN_PASSWORD in your Vercel environment variables and redeploy.' }
  const token = ((req.headers['x-admin-token'] as string | undefined) ?? '').trim()
  if (!token || !verifyAdminToken(token)) return { status: 401, error: 'Admin session expired. Please sign in again.' }
  return null
}

async function auditLog(kv: RedisClient, action: string, detail: string, recordId?: string) {
  try {
    await kv.lpush('admin:audit', { id: genId('aud'), action, detail, actor: 'admin', recordId, createdAt: new Date().toISOString() })
    await kv.ltrim('admin:audit', 0, 499)
  } catch { /* never block the action on audit failure */ }
}

// ── user registry + counters ──────────────────────────────────────────────────
// users           hash  key -> UserProfile (JSON)
// u:txs / u:vol   hash  key -> counters (atomic, so they are not capped by the ledger size)
// u:last          hash  key -> ISO timestamp of last activity
// stats           hash  global counters (txCount, volume, mainVolume, agentVolume, type:<t>:count/volume)
// stats:day:<d>   hash  per-day counters (txCount, volume, newUsers)
// active:<d>      set   user keys active that day

interface UserProfile {
  key: string; email: string; loginType: 'email' | 'passkey' | 'wallet' | 'unknown'
  mainWallet: string; circleWallet: string; agentWallet: string
  firstSeen: string; lastSeen: string; sessions: number
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ADDR_RE = /^0x[0-9a-fA-F]{40}$/

function validKey(v: unknown): string {
  const s = String(v ?? '').trim().toLowerCase()
  if (!s) return ''
  if (EMAIL_RE.test(s) || ADDR_RE.test(s) || s.startsWith('passkey:') || s.startsWith('wallet:')) return s.slice(0, 120)
  return ''
}

function pickUserKey(...candidates: unknown[]): string {
  for (const c of candidates) { const k = validKey(c); if (k) return k }
  return ''
}

const dayKey = (d = new Date()) => d.toISOString().slice(0, 10)
const addr = (v: unknown) => { const s = String(v ?? '').trim(); return ADDR_RE.test(s) ? s : '' }

async function upsertUser(
  kv: RedisClient, key: string,
  patch: Partial<Pick<UserProfile, 'loginType' | 'mainWallet' | 'circleWallet' | 'agentWallet'>> & { email?: string },
  opts: { session?: boolean } = {},
) {
  const nowIso = new Date().toISOString()
  const existing = await kv.hget<UserProfile>('users', key)
  const clean = <T extends string>(v: T | undefined, fallback: string) => (v ? v : fallback)
  const user: UserProfile = {
    key,
    email: clean(patch.email, existing?.email ?? (EMAIL_RE.test(key) ? key : '')),
    loginType: patch.loginType && patch.loginType !== 'unknown' ? patch.loginType : (existing?.loginType ?? 'unknown'),
    mainWallet: clean(patch.mainWallet, existing?.mainWallet ?? (ADDR_RE.test(key) ? key : '')),
    circleWallet: clean(patch.circleWallet, existing?.circleWallet ?? ''),
    agentWallet: clean(patch.agentWallet, existing?.agentWallet ?? ''),
    firstSeen: existing?.firstSeen ?? nowIso,
    lastSeen: nowIso,
    sessions: (existing?.sessions ?? 0) + (opts.session ? 1 : 0),
  }
  await kv.hset('users', { [key]: user })
  await kv.hset('u:last', { [key]: nowIso })
  const day = dayKey()
  await kv.sadd(`active:${day}`, key)
  await kv.expire(`active:${day}`, 60 * 86400)
  if (!existing) {
    await kv.hincrby(`stats:day:${day}`, 'newUsers', 1)
    await kv.expire(`stats:day:${day}`, 120 * 86400)
  }
  return user
}

async function countTx(kv: RedisClient, key: string, walletType: string, type: string, amount: number) {
  const day = dayKey()
  const ops: Promise<unknown>[] = [
    kv.hincrby('stats', 'txCount', 1),
    kv.hincrby('stats', `type:${type}:count`, 1),
    kv.hincrby(`stats:day:${day}`, 'txCount', 1),
    kv.expire(`stats:day:${day}`, 120 * 86400),
  ]
  if (amount > 0) {
    ops.push(
      kv.hincrbyfloat('stats', 'volume', amount),
      kv.hincrbyfloat('stats', walletType === 'agent' ? 'agentVolume' : 'mainVolume', amount),
      kv.hincrbyfloat('stats', `type:${type}:volume`, amount),
      kv.hincrbyfloat(`stats:day:${day}`, 'volume', amount),
    )
  }
  if (key) {
    ops.push(kv.hincrby('u:txs', key, 1))
    if (amount > 0) ops.push(kv.hincrbyfloat('u:vol', key, amount))
  }
  await Promise.all(ops)
}

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const r2 = (n: number) => Math.round(n * 100) / 100


// ── escrow cases ──────────────────────────────────────────────────────────────
// When a buyer reports a problem with a protected order, they (and the seller) can leave a statement.
//   escrow:case:<orderId>   JSON EscrowCase (statements, contacts, public note)
//   escrow:cases            set of order ids that have a case
//   escrow:photo:<pid>      one JPEG data URL, kept 90 days
// Statements and contacts are private to the admin. The public status only exposes counts and the admin's public note.
// The chain is the source of truth for who got paid; the server never moves money.

interface CaseMessage { id: string; side: 'buyer' | 'seller'; text: string; contact: string; wallet: string; photoId?: string; at: string }
interface EscrowCase { orderId: string; createdAt: string; updatedAt: string; messages: CaseMessage[]; publicNote: string; status: 'open' | 'closed' }

const MAX_TEXT = 800
const MAX_PHOTO_CHARS = 350_000
const MAX_STATEMENTS_PER_SIDE = 6

const orderRefOf = (id: string) => `NAN-${id.padStart(6, '0')}`

function htmlEscape(v: string) { return v.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string)) }

/** Best-effort email to the admin when a statement arrives. Never blocks or fails the request. */
async function alertAdmin(subject: string, text: string) {
  const to = cleanSecret(process.env.ALERT_EMAIL_TO)
  if (!to) return
  const html = `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.5"><pre style="white-space:pre-wrap;font-family:inherit">${htmlEscape(text)}</pre></div>`
  try {
    if (process.env.RESEND_API_KEY && process.env.RESEND_FROM) {
      await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: process.env.RESEND_FROM, to, subject, html }) })
    } else if (process.env.SMTP_HOST) {
      const nm = await import('nodemailer')
      const t = nm.default.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 587), secure: process.env.SMTP_PORT === '465', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
      await t.sendMail({ from: process.env.SMTP_USER, to, subject, html })
    }
  } catch (e) { console.error('[escrow] admin alert failed:', e) }
}

function parseOrderId(v: unknown): bigint | null {
  const s = String(v ?? '').trim()
  return /^\d{1,12}$/.test(s) ? BigInt(s) : null
}

async function loadCase(kv: RedisClient, orderId: string): Promise<EscrowCase | null> {
  return (await kv.get<EscrowCase>(`escrow:case:${orderId}`)) ?? null
}

// ── handler ───────────────────────────────────────────────────────────────────

/** Where Nαn's earnings sit: the partner account that fiat fees settle into, and the fee wallet on Arc that card and buy-USDC fees are paid to. */
const developerId = partnerId
/** Waits at most `ms` for a slow outside call, then gives `fallback`, so one slow service never keeps a whole admin page loading. */
const within = <T,>(p: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([p.catch(() => fallback), new Promise<T>(r => setTimeout(() => r(fallback), ms))])
async function feeEarnings(kv: RedisClient) {
  const wallet = feeWalletAddress()
  // Everything is read at the same time, each with its own time limit, so one slow service can never push the page past the server's limit.
  const [walletUsdc, partner, fees, rate] = await Promise.all([
    within((async () => {
      const hex = await arcRpc('eth_call', [{ to: USDC_ARC, data: `0x70a08231${wallet.slice(2).toLowerCase().padStart(64, '0')}` }, 'latest']) as string
      return hex ? Number(BigInt(hex)) / 1e6 : null
    })(), 5000, null as number | null),
    within((async () => {
      const id = await developerId()
      if (id === null) return { id: null as number | null, b: null as Awaited<ReturnType<typeof partnerBalance>> | null, slow: false }
      return { id, b: await partnerBalance(id).catch(() => null), slow: false }
    })(), 9000, { id: null as number | null, b: null as Awaited<ReturnType<typeof partnerBalance>> | null, slow: true }),
    partnerFeesUsd(kv as unknown as Parameters<typeof partnerFeesUsd>[0]).catch(() => ({ earned: 0, withdrawn: 0, remaining: 0 })),
    within(ngnPerUsd(), 3000, null as number | null),
  ])
  const id = partner.id
  const partnerUsdc = partner.b?.usdc ?? null
  const partnerHeld = partner.b?.held ?? {}
  const nairaVa = partner.b?.nairaVa ?? 0
  // Fees are kept apart from everything else the partner account holds. The fees are what the tally says arrived there, less what was withdrawn;
  // the rest (its own USDC, other currencies, anything else) is shown as "other money" and is never moved by Withdraw or the nightly run.
  const r = rate || 0
  let totalUsd: number | null = null
  if (partnerUsdc !== null) {
    totalUsd = partnerUsdc + (partnerHeld.USD ?? 0) + (r > 0 ? ((partnerHeld.NGN ?? 0) + nairaVa) / r : 0)
  }
  const feesUsd = totalUsd === null ? fees.remaining : Math.min(fees.remaining, Math.max(0, totalUsd))
  const withdrawable = partnerUsdc === null ? 0 : Math.floor(Math.min(feesUsd, partnerUsdc) * 100) / 100
  return {
    feeWallet: wallet, feeWalletUsdc: walletUsdc, partnerUsdc, partnerHeld, canWithdraw: id !== null, partnerId: id, autoSweep: /^\d{4,8}$/.test((process.env.FEES_SWEEP_PIN ?? '').trim()),
    /** True when the partner account did not answer in time, so its balance is unknown right now (not zero). */
    partnerSlow: partner.slow || (id !== null && partner.b === null),
    partnerFees: { earnedUsd: fees.earned, withdrawnUsd: fees.withdrawn, waitingUsd: Math.round(feesUsd * 100) / 100, withdrawableUsd: withdrawable },
    otherUsd: totalUsd === null ? null : Math.round(Math.max(0, totalUsd - feesUsd) * 100) / 100,
  }
}

/**
 * How Proxim's monthly account charge lines up with what Nαn collects. Proxim bills the partner account each month for every active non-naira account
 * (its published rate for the currency); the person pays that plus $0.50. Counts the accounts opened through Nαn since these fees began, so older accounts are not in it.
 */
async function acctBilling(kv: RedisClient) {
  const subs = (await allSubs(kv as unknown as SubKv).catch(() => [])).filter(s => s.status !== 'closed')
  const rows = new Map<string, { currency: string; accounts: number; proximUsd: number; nanUsd: number }>()
  // The partner's monthly price is looked up once for each currency, all at the same time.
  const prices = new Map<string, number>()
  await Promise.all([...new Set(subs.filter(x => x.proximMicro === undefined).map(x => x.currency))].map(async c => { prices.set(c, (await within(monthlyFeeMicro(c), 5000, { proximMicro: 0 } as Awaited<ReturnType<typeof monthlyFeeMicro>>)).proximMicro) }))
  for (const s of subs) {
    const r = rows.get(s.currency) ?? { currency: s.currency, accounts: 0, proximUsd: 0, nanUsd: 0 }
    r.accounts += 1
    r.proximUsd += (s.proximMicro ?? prices.get(s.currency) ?? 0) / 1e6
    r.nanUsd += (s.monthlyMicro ?? ACCT_MONTHLY_FEE_MICRO) / 1e6
    rows.set(s.currency, r)
  }
  const list = [...rows.values()].map(r => ({ ...r, proximUsd: Math.round(r.proximUsd * 100) / 100, nanUsd: Math.round(r.nanUsd * 100) / 100 }))
  // What actually left the partner account for these charges, as its own history shows it (empty when Proxim words them differently).
  let recent: Array<{ at: string; text: string; amount: number }> = []
  try {
    const id = await partnerId()
    if (id !== null) {
      const t = (await within(proximRequest<{ transactions?: Array<Record<string, unknown>> }>(`/wallets/${id}/transactions?limit=100`), 8000, null))?.data.transactions ?? []
      recent = t.filter(x => /maint|monthly|virtual account|billing|account fee/i.test(`${x.type ?? ''} ${x.narration ?? ''} ${x.description ?? ''}`))
        .slice(0, 10).map(x => ({ at: String(x.createdAt ?? ''), text: String(x.narration ?? x.description ?? x.type ?? 'Account fee').slice(0, 80), amount: Number(x.amountUsdc ?? x.amount ?? 0) || 0 }))
    }
  } catch { /* shown as nothing found */ }
  return { accounts: subs.length, rows: list, proximUsd: Math.round(list.reduce((n, r) => n + r.proximUsd, 0) * 100) / 100, nanUsd: Math.round(list.reduce((n, r) => n + r.nanUsd, 0) * 100) / 100, recent }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  Object.entries(CORS).forEach(([k, v]) => res.setHeader(k, v))
  if (req.method === 'OPTIONS') return res.status(204).end()
  if (!sameSiteOnly(req, res)) return

  try {
    return await routeHandler(req, res)
  } catch (e) {
    console.error('[community] unhandled error:', e)
    return res.status(500).json({ success: false, error: e instanceof Error ? e.message : 'Internal server error' })
  }
}

async function routeHandler(req: VercelRequest, res: VercelResponse) {
  // route comes from vercel.json destination query string
  const routeParam = ((req.query.route ?? req.query.path ?? '') as string)
  const route = routeParam.replace(/^\/+/, '')

  // ── admin login: deliberately handled BEFORE the Redis check and fully defensive,
  // so a storage problem can never lock the owner out of the dashboard.
  if (route === 'admin/login') {
    if (req.method === 'GET') {
      // Diagnostic: open /api/admin/login in a browser to see whether the server is set up
      return res.status(200).json({ success: true })
    }
    if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' })
    if (!adminSecret()) return res.status(503).json({ success: false, error: 'Admin is not configured. Set ADMIN_SESSION_SECRET (or AUTH_SECRET) in your environment variables and redeploy.' })
    if (!adminPassword()) return res.status(503).json({ success: false, error: 'Admin is not configured. Set ADMIN_PASSWORD in your Vercel environment variables and redeploy.' })
    const rk = getRedis()
    const ip = String(req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim()
    const failKey = `admin:fail:${ip}`
    try { if (rk && num(await rk.get(failKey)) >= 5) return res.status(429).json({ success: false, error: 'Too many attempts. Try again in 15 minutes.' }) } catch { /* rate limit is best-effort */ }
    let body: { password?: unknown } = {}
    try { body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body ?? {}) as { password?: unknown } } catch { /* bad body → treated as empty */ }
    const ok = crypto.timingSafeEqual(sha256(String(body.password ?? '').trim()), sha256(adminPassword()))
    if (!ok) {
      if (rk) { try { await rk.incr(failKey); await rk.expire(failKey, 900); await auditLog(rk, 'login_failed', `Failed admin login from ${ip}`) } catch { /* ignore */ } }
      return res.status(401).json({ success: false, error: 'Incorrect password.' })
    }
    if (rk) { try { await rk.del(failKey); await auditLog(rk, 'login', `Admin signed in from ${ip}`) } catch { /* ignore */ } }
    return res.status(200).json({ success: true, token: signAdminToken(), expiresInMs: ADMIN_TTL_MS })
  }

  const kv = getRedis()
  if (!kv) return res.status(503).json(REDIS_NOT_CONFIGURED)
  // _id is the interpolated :id param from Vercel rewrites (cannot be put inline in query strings)
  const id = (req.query._id as string | undefined) ?? ''
  const auth = req.headers.authorization as string | undefined
  const sess = await resolveSession(auth, kv, req)
  // The signed-in account and the wallets on it. Anything that is about "this person" is decided from this, never from an address or email in the request.
  const caller = await getCaller(kv, req)

  // ── admin: gate ──────────────────────────────────────────────────────────────
  if (route.startsWith('admin/')) {
    const denied = adminGate(req)
    if (denied) return res.status(denied.status).json({ success: false, error: denied.error })
  }

  // ── admin: Proxim tools (bank lookup, test checkout, webhook events) ───────────
  if (route === 'admin/proxim') return handleProximAdmin(req, res, kv)

  // Count the naira deposits and payouts paid before the fee tally existed (the ones still kept). Each order is counted once, so it is safe to run again.
  if (route === 'admin/fees/backfill' && req.method === 'POST') {
    const [a, b] = await Promise.all([backfillNairaFees().catch(() => ({ counted: 0, seen: 0 })), backfillDepositFees().catch(() => ({ counted: 0, seen: 0 }))])
    await auditLog(kv, 'fees_backfill', `Counted ${a.counted + b.counted} past naira orders (${a.seen + b.seen} paid orders checked)`)
    return res.status(200).json({ success: true, counted: a.counted + b.counted, checked: a.seen + b.seen })
  }

  // Turn what the partner account holds in naira and other currencies into USDC, so it can be withdrawn to the fee wallet. The partner account PIN is needed.
  if (route === 'admin/fees/convert' && req.method === 'POST') {
    const b = (req.body ?? {}) as Record<string, unknown>
    const pin = String(b.pin ?? '')
    if (!/^\d{4,8}$/.test(pin)) return res.status(400).json({ success: false, error: 'Enter the partner account PIN (4 to 8 digits).' })
    const hour = new Date().toISOString().slice(0, 13)
    const tries = await kv.incr(`admin:feecv:${hour}`)
    if (tries === 1) await kv.expire(`admin:feecv:${hour}`, 7200)
    if (tries > 10) return res.status(429).json({ success: false, error: 'Too many conversions this hour. Please try again later.' })
    const id = await partnerId()
    if (id === null) return res.status(502).json({ success: false, error: 'The partner account could not be found. Enter its Proxim user id below.' })
    const r = await convertPartnerHeld(id, pin)
    await auditLog(kv, 'fees_convert', `Converted partner holdings to USDC: ${r.converted.join(', ') || 'nothing'}${r.problems.length ? `; problems: ${r.problems.join(' | ').slice(0, 200)}` : ''}`)
    if (!r.converted.length && r.problems.length) return res.status(400).json({ success: false, error: r.problems.join(' ') })
    return res.status(200).json({ success: true, converted: r.converted, problems: r.problems })
  }
  // The partner account's own id, when Proxim does not say it for the key. Saved once it is confirmed readable.
  if (route === 'admin/fees/owner-id' && req.method === 'POST') {
    const b = (req.body ?? {}) as Record<string, unknown>
    const r = await savePartnerId(b.userId)
    if (!r.ok) return res.status(400).json({ success: false, error: r.error })
    await auditLog(kv, 'fees_owner_id', `Partner account id saved: ${r.id}`)
    return res.status(200).json({ success: true, id: r.id })
  }

  // Move USDC from the partner account that fiat fees settle into, to the fee wallet. The destination is fixed here and never comes from the request,
  // the partner account's own PIN is needed every time, and the same amount tapped twice within ten minutes is one transfer.
  if (route === 'admin/fees/withdraw' && req.method === 'POST') {
    const b = (req.body ?? {}) as Record<string, unknown>
    const amount = Math.floor(Number(b.amountUsdc) * 100) / 100
    const pin = String(b.pin ?? '')
    if (!Number.isFinite(amount) || amount < 1 || amount > 100_000) return res.status(400).json({ success: false, error: 'Enter an amount from 1 USDC.' })
    if (!/^\d{4,8}$/.test(pin)) return res.status(400).json({ success: false, error: 'Enter the partner account PIN (4 to 8 digits).' })
    const hour = new Date().toISOString().slice(0, 13)
    const tries = await kv.incr(`admin:feewd:${hour}`)
    if (tries === 1) await kv.expire(`admin:feewd:${hour}`, 7200)
    if (tries > 6) return res.status(429).json({ success: false, error: 'Too many withdrawals this hour. Please try again later.' })
    const id = await developerId()
    if (id === null) return res.status(502).json({ success: false, error: 'The partner account could not be found. Check the Proxim key.' })
    const to = feeWalletAddress()
    // Only fees can be withdrawn here. Anything else the partner account holds stays where it is.
    const fees = await partnerFeesUsd(kv as unknown as Parameters<typeof partnerFeesUsd>[0])
    if (amount > fees.remaining + 0.005) return res.status(400).json({ success: false, error: `Only fees can be withdrawn here. $${fees.remaining.toFixed(2)} of fees is waiting in the partner account. The rest of its money is not fees.` })
    try {
      await proximRequest('/transfers', {
        method: 'POST', idempotencyKey: `feewd_${id}_${Math.round(amount * 100)}_${Math.floor(Date.now() / 600_000)}`,
        body: { fromUserId: id, toAddress: to, amountUsdc: amount, pin, autoConvert: true, narration: 'NAN fees to wallet' },
      })
    } catch (e) {
      await auditLog(kv, 'fees_withdraw_failed', `${amount} USDC to the fee wallet was refused`)
      const status = e instanceof ProximError && e.status >= 400 && e.status < 500 ? e.status : 502
      return res.status(status === 401 ? 400 : status).json({ success: false, error: e instanceof ProximError ? e.message : 'The withdrawal did not go through.' })
    }
    await addWithdrawn(kv as unknown as Parameters<typeof addWithdrawn>[0], amount)
    await auditLog(kv, 'fees_withdraw', `${amount} USDC from the partner account to the fee wallet ${to}`)
    return res.status(200).json({ success: true, amountUsdc: amount, to })
  }

  // The slower half of the fees page: where the money is (the partner account and the fee wallet) and the partner's monthly billing. Loaded when it is opened.
  if (route === 'admin/fees/wallets' && req.method === 'GET') {
    // Each half has its own time limit and its own fallback, so this page always answers within a few seconds, with whatever could be read.
    const noBilling = { accounts: 0, rows: [], proximUsd: 0, nanUsd: 0, recent: [] as Array<{ at: string; text: string; amount: number }> }
    const [earnings, billing] = await Promise.all([
      feeEarnings(kv).catch(() => null),
      within(acctBilling(kv), 11_000, noBilling),
    ])
    res.setHeader('Cache-Control', 'no-store')
    if (!earnings) return res.status(200).json({ success: false, error: 'The balances could not be read just now. Tap Try again.' })
    return res.status(200).json({ success: true, earnings, acctBilling: billing })
  }

  // The fees NAN earns on fiat, cards and international payouts: the rates in force and what has been collected.
  if (route === 'admin/fees' && req.method === 'GET') {
    const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`
    const dayKey2 = new Date().toISOString().slice(0, 10)
    // Everything here is quick and read at the same time. The partner account and wallet balances are slower and load separately (admin/fees/wallets).
    const [refusedRaw, totals, log, rate, partner] = await Promise.all([
      kv.get(`nan:fees:markup_refused:${dayKey2}`).catch(() => 0),
      readFeeTotals(kv as unknown as Parameters<typeof readFeeTotals>[0]),
      readFeeLog(kv as unknown as Parameters<typeof readFeeLog>[0]),
      within(ngnPerUsd(), 4000, null),
      within(partnerFees(), 4000, { fees: DEFAULT_PARTNER_FEES, live: false }),
    ])
    const refused = Number(refusedRaw) || 0
    return res.status(200).json({
      success: true,
      totals,
      log,
      ngnPerUsd: rate,
      markupRefusedToday: refused,
      schedule: [
        { id: 'naira_deposit', group: 'Fiat', label: 'Naira deposit (bank transfer to USDC)', rate: `${pct(NAIRA_FEE_BPS)}, at most ₦${NAIRA_FEE_CAP_NGN.toLocaleString('en')}`, how: 'Markup on the Proxim order. Proxim settles it into the developer account.' },
        { id: 'naira_payout', group: 'Fiat', label: 'Naira payout to a bank', rate: `${pct(NAIRA_FEE_BPS)}, at most ₦${NAIRA_FEE_CAP_NGN.toLocaleString('en')}`, how: 'Markup on the order when paid from the wallet. Taken first as a USDC transfer when paid from held balances.' },
        { id: 'intl_payout', group: 'International', label: 'Payout in another currency', rate: `${pct(INTL_FEE_BPS)} of the payout in USD`, how: 'Taken first as a USDC transfer to the fee account, then the payout is sent.' },
        { id: 'card', group: 'Cards', label: 'Card creation and top-ups', rate: `${pct(cardFeeBps())} of every load (at least $0.10, at most $50)`, how: 'Paid in USDC to the fee wallet (checked on chain) when the card is funded from the wallet, or taken first into the partner account when it is funded from held money. Proxim\'s own card fees are separate.' },
        { id: 'acct', group: 'Accounts', label: 'Accounts outside Africa (African accounts are free)', rate: '$1 to open; monthly: Proxim\'s charge for the currency plus $0.50 (USD $2.50)', how: 'The opening fee is paid before the account is made, from the wallet (checked on chain) or from held money. The monthly fee matches what Proxim bills the partner account for that account, plus $0.50. It is charged at 12:00am (Nigerian time) on the 1st, from a payment the person made from their wallet or from their account at the partner. People are told 2 days before.' },
        { id: 'receive', group: 'Accounts', label: 'Money received in another currency', rate: '3% of its dollar value', how: 'Taken from the person\'s account at the partner when the deposit completes, then the rest is moved on to their wallet.' },
        { id: 'buy', group: 'Fiat', label: 'Buying USDC with a card or bank', rate: pct(onrampFeeBps()), how: 'Owed after the deposit and paid in USDC to the fee wallet.' },
        { id: 'swap', group: 'Crypto', label: 'Swap', rate: pct(swapFeeConfig().customFee.percentageBps), how: 'Taken in the same transaction by Circle App Kit.' },
        { id: 'network', group: 'Crypto', label: 'Withdraw to another network (through Proxim)', rate: `${pct(NETWORK_FEE_BPS)} of the amount`, how: 'Taken first as a USDC transfer to the fee account, then the rest is bridged. The owner\'s own account pays none.' },
        { id: 'bridge', group: 'Crypto', label: 'Bridge', rate: pct(Math.round(Number(bridgeFeeConfig(10_000).customFee?.value ?? 0))), how: 'Added on top of the bridge amount by Circle App Kit.' },
      ],
      proximOwn: partnerFeeText(partner.fees),
      proximOwnLive: partner.live,
      markupWarning: markupWarning(partner.fees, Math.max(INTL_FEE_BPS, NAIRA_FEE_BPS)),
    })
  }

  // ── identify: register / refresh a user + their wallets ──────────────────────
  if (route === 'identify' && req.method === 'POST') {
    // Only for a signed-in person, and only for their own account and wallets. Anyone else's address or email is ignored.
    if (!caller) return res.status(200).json({ success: true, skipped: true })
    const b = (req.body ?? {}) as Record<string, unknown>
    const mine = (v: unknown) => (owns(caller, String(v ?? '')) ? addr(v) : '')
    const key = pickUserKey(caller.email, caller.wallets[0])
    if (!key) return res.status(200).json({ success: true, skipped: true })
    const lt = String(b.loginType ?? '')
    await upsertUser(kv, key, {
      email: EMAIL_RE.test(caller.email) ? caller.email : undefined,
      loginType: (['email', 'passkey', 'wallet'].includes(lt) ? lt : 'unknown') as UserProfile['loginType'],
      mainWallet: mine(b.walletAddress), circleWallet: mine(b.circleWalletAddress), agentWallet: addr(b.agentWalletAddress),
    }, { session: b.newSession === true })
    return res.status(200).json({ success: true })
  }

  // ── account/profile: name, bio and photo saved to the account so they survive a cleared browser or a new device ──
  // The person is found by their signed-in email when the session is real, otherwise by their wallet address.
  if (route === 'account/profile' && (req.method === 'GET' || req.method === 'PATCH' || req.method === 'POST')) {
    // A profile belongs to the signed-in account. The address the page sends is used only when it is one of that account's own wallets.
    if (!caller) return res.status(401).json({ success: false, error: 'Please sign in.' })
    const src = (req.method === 'GET' ? req.query : (req.body ?? {})) as Record<string, unknown>
    const named = [src.address, src.circleWalletAddress].map(v => String(v ?? '')).filter(v => owns(caller, v))
    // Older profiles were saved under the wallet address, newer ones under the email: use whichever already has a profile.
    // The account's own id is the last resort, so an account with no email and no wallet yet still keeps its name (it used to be dropped without a word).
    const candidates = [caller.email, ...named, ...caller.wallets, `wallet:uid-${caller.uid}`].map(validKey).filter(Boolean)
    let key = candidates[0] ?? ''
    for (const c of candidates) { if (await kv.get<unknown>(`profile:${c}`).catch(() => null)) { key = c; break } }
    if (!key) return res.status(200).json({ success: true, profile: null })
    const ip = String(req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim()
    try { const rl = `rl:profile:${ip}`; const n = num(await kv.incr(rl)); if (n === 1) await kv.expire(rl, 3600); if (n > 60) return res.status(429).json({ success: false, error: 'Too many requests. Try again later.' }) } catch { /* best effort */ }
    const pk = `profile:${key}`
    type Saved = { displayName?: string; bio?: string; avatarUrl?: string; logoUrl?: string; updatedAt?: number }
    const read = async (): Promise<Saved> => {
      const raw = await kv.get<unknown>(pk).catch(() => null)
      if (!raw) return {}
      try { return (typeof raw === 'string' ? JSON.parse(raw) : raw) as Saved } catch { return {} }
    }
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(200).json({ success: true, profile: await read() })
    }
    const b = (req.body ?? {}) as Record<string, unknown>
    const cur = await read()
    const next: Saved = { ...cur, updatedAt: Date.now() }
    if (typeof b.displayName === 'string') next.displayName = b.displayName.trim().slice(0, 60)
    if (typeof b.bio === 'string') next.bio = b.bio.slice(0, 300)
    if (typeof b.avatarUrl === 'string') {
      const a = b.avatarUrl
      if (a === '') next.avatarUrl = ''
      else if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(a) && a.length <= 150_000) next.avatarUrl = a
      else return res.status(400).json({ success: false, error: 'That photo is too large or not a supported image.' })
    }
    // The business logo is shown on pay links and receipts. An empty string removes it; anything that is not a small image is refused.
    if (typeof b.logoUrl === 'string') {
      if (b.logoUrl === '') next.logoUrl = ''
      else if (cleanLogo(b.logoUrl)) next.logoUrl = b.logoUrl
      else return res.status(400).json({ success: false, error: 'That logo is too large or not a supported image.' })
    }
    await kv.set(pk, JSON.stringify(next))
    return res.status(200).json({ success: true, profile: next })
  }

  // ── pay-proof: did this transaction pay this wallet? (public, read-only, chain-verified) ──────
  // Used by NAN name pay links so a payer can prove a payment and show the recipient a link that anyone can check.
  if (route === 'pay-proof' && (req.method === 'GET' || req.method === 'POST')) {
    const src = (req.method === 'GET' ? req.query : (req.body ?? {})) as Record<string, unknown>
    const txHash = String(src.txHash ?? '').trim()
    const to = addr(src.to)
    const ip = String(req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim()
    try { const rl = `rl:payproof:${ip}`; const n = num(await kv.incr(rl)); if (n === 1) await kv.expire(rl, 60); if (n > 30) return res.status(429).json({ success: false, error: 'Too many checks. Try again in a minute.' }) } catch { /* best effort */ }
    const v = await verifyPaymentTo(txHash, to)
    // A verified payment just landed: let the recipient's phone alert go out now rather than on the next scan.
    if (v.verified) await scanSoon()
    return res.status(200).json({ success: true, ...v })
  }

  // ── pay-arrival: did a payment of at least `min` USDC reach this wallet since `since`? (public, read-only) ──
  // For card and cross-chain payments, where the payer has no Arc transaction hash to paste.
  if (route === 'pay-arrival' && (req.method === 'GET' || req.method === 'POST')) {
    const src = (req.method === 'GET' ? req.query : (req.body ?? {})) as Record<string, unknown>
    const to = addr(src.to)
    const min = Math.max(0, num(src.min))
    const since = num(src.since)
    if (!to || !(min > 0)) return res.status(400).json({ success: false, error: 'to and min are required' })
    // Never look further back than about two and a half hours, and never into the future.
    const sinceMs = Math.min(Date.now(), Math.max(since, Date.now() - 150 * 60 * 1000))
    const ip = String(req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim()
    try { const rl = `rl:payarrival:${ip}`; const n = num(await kv.incr(rl)); if (n === 1) await kv.expire(rl, 60); if (n > 10) return res.status(429).json({ success: false, error: 'Too many checks. Try again in a minute.' }) } catch { /* best effort */ }
    const found = await findRecentPaymentTo(to, min, sinceMs)
    return res.status(200).json({ success: true, ...found })
  }

  // ── escrow cases ─────────────────────────────────────────────────────────────

  // Public: is there a case for this order, and what has NAN said about it? No statements or contacts leave the server.
  if (route === 'escrow/case' && req.method === 'GET') {
    const oid = parseOrderId(req.query.orderId)
    if (oid === null) return res.status(400).json({ success: false, error: 'orderId required' })
    const c = await loadCase(kv, oid.toString())
    return res.status(200).json({
      success: true, exists: Boolean(c), status: c?.status ?? null, publicNote: c?.publicNote ?? '',
      buyerStatements: c?.messages.filter(m => m.side === 'buyer').length ?? 0,
      sellerStatements: c?.messages.filter(m => m.side === 'seller').length ?? 0,
    })
  }

  // Public: a buyer or seller leaves a statement about an order that is in dispute.
  if (route === 'escrow/issue' && req.method === 'POST') {
    if (!ESCROW_ADDRESS) return res.status(503).json({ success: false, error: 'Safe payments are not switched on.' })
    const b = (req.body ?? {}) as Record<string, unknown>
    const oid = parseOrderId(b.orderId)
    const side = b.side === 'seller' ? 'seller' : b.side === 'buyer' ? 'buyer' : null
    const text = String(b.text ?? '').trim().slice(0, MAX_TEXT)
    const contact = String(b.contact ?? '').trim().slice(0, 80)
    const wallet = addr(b.wallet)
    const photo = typeof b.photo === 'string' ? b.photo : ''
    if (oid === null || !side) return res.status(400).json({ success: false, error: 'orderId and side are required.' })
    if (text.length < 10) return res.status(400).json({ success: false, error: 'Please explain what went wrong in a few words.' })
    if (contact.length < 5) return res.status(400).json({ success: false, error: 'Please add an email or phone number so we can reach you.' })
    if (photo && (!photo.startsWith('data:image/jpeg;base64,') || photo.length > MAX_PHOTO_CHARS)) return res.status(400).json({ success: false, error: 'The photo is too large. Try a smaller one.' })

    const ip = String(req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim()
    const rlKey = `escrow:rl:${ip}`
    try { const n = await kv.incr(rlKey); if (n === 1) await kv.expire(rlKey, 3600); if (n > 12) return res.status(429).json({ success: false, error: 'Too many messages. Try again later.' }) } catch { /* best effort */ }

    let order
    try { order = await readChainOrder(oid) } catch { return res.status(503).json({ success: false, error: 'Could not check the order right now. Please try again.' }) }
    if (!order) return res.status(404).json({ success: false, error: 'Order not found.' })
    // Only orders that are really in dispute can have a case, so this cannot be used to spam random orders.
    if (order.state !== 'disputed') return res.status(409).json({ success: false, error: 'This order has no problem reported on it.' })
    // The statement counts for the side it names only when the signed-in person's own wallet is that side of the order.
    if (!caller) return res.status(401).json({ success: false, error: 'Please sign in to send a statement.' })
    if (!owns(caller, side === 'buyer' ? order.buyer : order.merchant)) return res.status(403).json({ success: false, error: `Only the ${side} of this order can send a statement for it.` })

    const orderId = oid.toString()
    const existing = await loadCase(kv, orderId)
    const nowIso = new Date().toISOString()
    const c: EscrowCase = existing ?? { orderId, createdAt: nowIso, updatedAt: nowIso, messages: [], publicNote: '', status: 'open' }
    if (c.messages.filter(m => m.side === side).length >= MAX_STATEMENTS_PER_SIDE) return res.status(429).json({ success: false, error: 'You have sent the maximum number of messages for this order.' })

    let photoId: string | undefined
    if (photo) { photoId = genId('ph'); await kv.set(`escrow:photo:${photoId}`, photo, { ex: 90 * 86400 }) }
    c.messages.push({ id: genId('msg'), side, text, contact, wallet, photoId, at: nowIso })
    c.updatedAt = nowIso
    if (c.status === 'closed') c.status = 'open'
    await kv.set(`escrow:case:${orderId}`, c)
    await kv.sadd('escrow:cases', orderId)

    await alertAdmin(
      `Order ${orderRefOf(orderId)}: ${side} sent a statement`,
      `A ${side} left a statement on order ${orderRefOf(orderId)} ($${order.amount.toFixed(2)}).\n\n"${text}"\n\nContact: ${contact}\n\nOpen the admin dashboard, Disputes tab, to review it.`,
    )
    return res.status(200).json({ success: true })
  }

  // Admin: every case, plus disputed orders nobody has written about yet.
  if (route === 'admin/escrow/cases' && req.method === 'GET') {
    const ids = ((await kv.smembers('escrow:cases')) ?? []).map(String)
    const cases = (await Promise.all(ids.map(id => loadCase(kv, id)))).filter((c): c is EscrowCase => c !== null)
    const chain = new Map<string, Awaited<ReturnType<typeof readChainOrder>>>()
    let chainError = ''
    await Promise.all(cases.slice(0, 100).map(async c => {
      try { chain.set(c.orderId, await readChainOrder(BigInt(c.orderId))) } catch { chainError = 'Some order states could not be read.' }
    }))
    let bareDisputes: Awaited<ReturnType<typeof readRecentDisputed>> = []
    try { bareDisputes = (await readRecentDisputed(100)).filter(o => !ids.includes(o.id)) } catch { chainError = 'Recent orders could not be read.' }
    const out = cases
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(c => ({
        ...c,
        order: chain.get(c.orderId) ?? null,
        messages: c.messages.map(m => ({ ...m, hasPhoto: Boolean(m.photoId) })),
      }))
    return res.status(200).json({ success: true, cases: out, noStatement: bareDisputes, chainError })
  }

  // Admin: one statement photo.
  if (route === 'admin/escrow/photo' && req.method === 'GET') {
    const pid = String(req.query.pid ?? '')
    if (!/^ph-[0-9a-f]{12}$/.test(pid)) return res.status(400).json({ success: false, error: 'Bad photo id' })
    const photo = await kv.get<string>(`escrow:photo:${pid}`)
    return photo ? res.status(200).json({ success: true, photo }) : res.status(404).json({ success: false, error: 'Photo expired or not found' })
  }

  // Admin: set the note both sides can see, and open or close the case.
  if (route === 'admin/escrow/note' && req.method === 'POST') {
    const b = (req.body ?? {}) as Record<string, unknown>
    const oid = parseOrderId(b.orderId)
    if (oid === null) return res.status(400).json({ success: false, error: 'orderId required' })
    const orderId = oid.toString()
    const nowIso = new Date().toISOString()
    const c = (await loadCase(kv, orderId)) ?? { orderId, createdAt: nowIso, updatedAt: nowIso, messages: [], publicNote: '', status: 'open' as const }
    c.publicNote = String(b.publicNote ?? '').trim().slice(0, 300)
    if (b.status === 'closed' || b.status === 'open') c.status = b.status
    c.updatedAt = nowIso
    await kv.set(`escrow:case:${orderId}`, c)
    await kv.sadd('escrow:cases', orderId)
    await auditLog(kv, 'escrow_note', `Order ${orderId}: ${c.status}${c.publicNote ? `, note: ${c.publicNote.slice(0, 80)}` : ''}`, orderId)
    return res.status(200).json({ success: true })
  }

  // Admin: identity checks for bigger naira payouts (waiting ones first).
  if (route === 'admin/kyc' && req.method === 'GET') {
    return res.status(200).json({ success: true, items: await listKyc() })
  }

  if (route === 'admin/kyc/decision' && req.method === 'POST') {
    const b = (req.body ?? {}) as Record<string, unknown>
    const address = String(b.address ?? '').toLowerCase()
    if (!/^0x[0-9a-f]{40}$/.test(address)) return res.status(400).json({ success: false, error: 'address required' })
    const approve = b.decision === 'approve'
    if (!approve && b.decision !== 'reject') return res.status(400).json({ success: false, error: 'decision must be approve or reject' })
    const next = await decideKyc(address, approve, String(b.note ?? '').trim())
    if (!next) return res.status(404).json({ success: false, error: 'No identity check found for that wallet' })
    if (approve) await notifyVerified(address)
    await auditLog(kv, approve ? 'kyc_approved' : 'kyc_rejected', `${address.slice(0, 8)}…${address.slice(-4)}${approve ? '' : `: ${next.note ?? ''}`}`, address)
    return res.status(200).json({ success: true, item: next })
  }

  // ── feedback ─────────────────────────────────────────────────────────────────

  if (route === 'feedback' && req.method === 'POST') {
    if (!(await limit(kv, 'feedback', caller?.uid ?? String(req.headers['x-forwarded-for'] ?? 'x').split(',')[0].trim(), 10, 3600))) return res.status(429).json({ success: false, error: 'Too many messages. Please try again later.' })
    const { rating, comment = '', category = 'general' } = req.body as { rating: number; comment?: string; category?: string }
    if (!rating || rating < 1 || rating > 5) return res.status(400).json({ success: false, error: 'rating 1-5 required' })
    const entry: FeedbackEntry = {
      id: genId('fb'), userEmail: sess?.email ?? 'anonymous',
      rating: Math.round(rating), comment: String(comment).slice(0, 1000),
      category, reviewed: false, createdAt: new Date().toISOString(),
    }
    await kv.lpush('feedback:all', entry)
    await kv.ltrim('feedback:all', 0, 499)
    return res.status(200).json({ success: true, id: entry.id })
  }

  if (route === 'admin/feedback' && req.method === 'GET') {
    const all = (await kv.lrange<FeedbackEntry>('feedback:all', 0, 199)) ?? []
    const avg = all.length ? all.reduce((s, f) => s + f.rating, 0) / all.length : 0
    return res.status(200).json({ success: true, feedback: all, averageRating: Math.round(avg * 10) / 10, total: all.length })
  }

  // route=admin/feedback/review&_id=fb-xxx
  if (route === 'admin/feedback/review' && req.method === 'POST') {
    if (!id) return res.status(400).json({ success: false, error: 'id required' })
    const all = (await kv.lrange<FeedbackEntry>('feedback:all', 0, 499)) ?? []
    const idx = all.findIndex(f => f.id === id)
    if (idx === -1) return res.status(404).json({ success: false, error: 'Not found' })
    all[idx].reviewed = true
    await kv.del('feedback:all')
    if (all.length) await kv.rpush('feedback:all', ...all)
    await auditLog(kv, 'review', `Marked feedback ${id} as reviewed`, id)
    return res.status(200).json({ success: true })
  }

  // ── suggestions ──────────────────────────────────────────────────────────────

  if (route === 'suggestions' && req.method === 'POST') {
    if (!(await limit(kv, 'suggest', caller?.uid ?? String(req.headers['x-forwarded-for'] ?? 'x').split(',')[0].trim(), 10, 3600))) return res.status(429).json({ success: false, error: 'Too many messages. Please try again later.' })
    const { title, description = '', category = 'general' } = req.body as { title: string; description?: string; category?: string }
    if (!title?.trim()) return res.status(400).json({ success: false, error: 'title required' })
    const entry: SuggestionEntry = {
      id: genId('sug'), userEmail: sess?.email ?? 'anonymous',
      title: String(title).slice(0, 200), description: String(description).slice(0, 2000),
      category, status: 'new', adminNote: '',
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    }
    await kv.lpush('suggestions:all', entry)
    await kv.ltrim('suggestions:all', 0, 499)
    return res.status(200).json({ success: true, id: entry.id })
  }

  if (route === 'suggestions' && req.method === 'GET') {
    if (!sess) return res.status(401).json({ success: false, error: 'Unauthorized' })
    const all = (await kv.lrange<SuggestionEntry>('suggestions:all', 0, 499)) ?? []
    return res.status(200).json({ success: true, suggestions: all.filter(s => s.userEmail === sess.email) })
  }

  if (route === 'admin/suggestions' && req.method === 'GET') {
    const all = (await kv.lrange<SuggestionEntry>('suggestions:all', 0, 499)) ?? []
    return res.status(200).json({ success: true, suggestions: all })
  }

  // route=admin/suggestions/item&_id=sug-xxx
  if (route === 'admin/suggestions/item' && req.method === 'PATCH') {
    if (!id) return res.status(400).json({ success: false, error: 'id required' })
    const all = (await kv.lrange<SuggestionEntry>('suggestions:all', 0, 499)) ?? []
    const idx = all.findIndex(s => s.id === id)
    if (idx === -1) return res.status(404).json({ success: false, error: 'Not found' })
    const { status, adminNote } = req.body as { status?: SuggestionStatus; adminNote?: string }
    if (status) all[idx].status = status
    if (adminNote !== undefined) all[idx].adminNote = String(adminNote).slice(0, 1000)
    all[idx].updatedAt = new Date().toISOString()
    await kv.del('suggestions:all')
    if (all.length) await kv.rpush('suggestions:all', ...all)
    await auditLog(kv, 'suggestion', `Suggestion ${id} → ${all[idx].status}${adminNote !== undefined ? ' (note updated)' : ''}`, id)
    return res.status(200).json({ success: true, suggestion: all[idx] })
  }

  // ── support tickets ───────────────────────────────────────────────────────────

  // Tickets belong to the signed-in account. A wallet address in a header is not proof of anything, so it is not used.
  // Tickets made before this change were filed under "wallet:<address>"; the signed-in owner of that wallet still sees them.
  const ticketOwners = (): string[] => {
    if (!sess?.verified) return []
    const out = new Set<string>()
    if (sess.email) out.add(sess.email)
    for (const w of caller?.wallets ?? []) out.add(`wallet:${w}`)
    return [...out]
  }

  // The support chat: the assistant answers first and says when a person should take over.
  if (route === 'support/ai' && req.method === 'POST') {
    const owners = ticketOwners()
    if (!owners.length) return res.status(401).json({ success: false, error: 'Sign in to contact support.' })
    if (!(await limit(kv, 'support-ai', caller?.uid ?? owners[0], 60, 3600))) return res.status(429).json({ success: false, error: 'Too many messages. Please try again later.' })
    const body = (req.body ?? {}) as { messages?: SupportTurn[] }
    const turns = Array.isArray(body.messages) ? body.messages : []
    return res.status(200).json({ success: true, ...(await supportAi(turns)) })
  }

  if (route === 'support/tickets' && req.method === 'POST') {
    const owners = ticketOwners()
    if (!owners.length) return res.status(401).json({ success: false, error: 'Sign in to contact support.' })
    if (!(await limit(kv, 'ticket', caller?.uid ?? owners[0], 10, 3600))) return res.status(429).json({ success: false, error: 'Too many requests. Please try again later.' })
    const identity = owners[0]
    const { subject, message, source } = (req.body ?? {}) as { subject: string; message: string; source?: string }
    if (!subject || !message) return res.status(400).json({ success: false, error: 'subject and message required' })
    const now = new Date().toISOString()
    const ticket: SupportTicket = {
      id: `TKT-${Date.now().toString(36).toUpperCase()}`,
      userEmail: identity, subject: String(subject).slice(0, 200), status: 'open',
      messages: [{ id: genId('msg'), author: 'customer', content: String(message).slice(0, 4000), timestamp: now }],
      createdAt: now, updatedAt: now, hasUnreadAdmin: false, hasUnreadCustomer: true,
      ...(source === 'chat' ? { source: 'chat' as const } : {}),
    }
    await kv.set(`ticket:${ticket.id}`, ticket)
    await kv.lpush(`tickets:user:${identity}`, ticket.id)
    await kv.lpush('tickets:all', ticket.id)
    await pushNotif(kv, identity, {
      type: 'support', title: 'Support request received',
      body: `Your request "${ticket.subject}" has been submitted. We'll get back to you shortly.`,
      ticketId: ticket.id,
    })
    // Tell the owner a person is waiting. Best effort: it never fails the request.
    void alertAdmin(`${source === 'chat' ? 'Live support request' : 'Support request'}: ${ticket.subject}`.slice(0, 120), `${ticket.id} from ${identity}\n\n${String(message).slice(0, 1500)}`)
    return res.status(200).json({ success: true, ticket })
  }

  if (route === 'support/tickets' && req.method === 'GET') {
    const owners = ticketOwners()
    if (!owners.length) return res.status(401).json({ success: false, error: 'Unauthorized' })
    const idLists = await Promise.all(owners.map(o => kv.lrange<string>(`tickets:user:${o}`, 0, 49)))
    const ids = [...new Set(idLists.flatMap(l => l ?? []))]
    const tickets = (await Promise.all(ids.map(tid => kv.get<SupportTicket>(`ticket:${tid}`)))).filter(Boolean) as SupportTicket[]
    return res.status(200).json({ success: true, tickets: tickets.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()) })
  }

  // route=support/tickets/item&_id=TKT-xxx  (GET a single ticket)
  if (route === 'support/tickets/item' && req.method === 'GET') {
    const owners = ticketOwners()
    if (!owners.length) return res.status(401).json({ success: false, error: 'Unauthorized' })
    if (!id) return res.status(400).json({ success: false, error: 'id required' })
    const ticket = await kv.get<SupportTicket>(`ticket:${id}`)
    if (!ticket) return res.status(404).json({ success: false, error: 'Not found' })
    if (!owners.includes(ticket.userEmail)) return res.status(403).json({ success: false, error: 'Forbidden' })
    ticket.hasUnreadAdmin = false
    await kv.set(`ticket:${id}`, ticket)
    return res.status(200).json({ success: true, ticket })
  }

  // route=support/tickets/reply&_id=TKT-xxx  (customer replies)
  if (route === 'support/tickets/reply' && req.method === 'POST') {
    const owners = ticketOwners()
    if (!owners.length) return res.status(401).json({ success: false, error: 'Unauthorized' })
    if (!id) return res.status(400).json({ success: false, error: 'id required' })
    const ticket = await kv.get<SupportTicket>(`ticket:${id}`)
    if (!ticket) return res.status(404).json({ success: false, error: 'Not found' })
    if (!owners.includes(ticket.userEmail)) return res.status(403).json({ success: false, error: 'Forbidden' })
    const { message } = (req.body ?? {}) as { message: string }
    if (!message) return res.status(400).json({ success: false, error: 'message required' })
    const now = new Date().toISOString()
    ticket.messages.push({ id: genId('msg'), author: 'customer', content: String(message).slice(0, 4000), timestamp: now })
    ticket.updatedAt = now
    if (ticket.status === 'resolved') ticket.status = 'open'
    ticket.hasUnreadCustomer = true
    await kv.set(`ticket:${id}`, ticket)
    return res.status(200).json({ success: true, ticket })
  }

  if (route === 'admin/support/tickets' && req.method === 'GET') {
    const ids = (await kv.lrange<string>('tickets:all', 0, 199)) ?? []
    const tickets = (await Promise.all(ids.map(tid => kv.get<SupportTicket>(`ticket:${tid}`)))).filter(Boolean) as SupportTicket[]
    return res.status(200).json({ success: true, tickets: tickets.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()) })
  }

  // route=admin/support/tickets/reply&_id=TKT-xxx  (admin replies)
  if (route === 'admin/support/tickets/reply' && req.method === 'POST') {
    if (!id) return res.status(400).json({ success: false, error: 'id required' })
    const ticket = await kv.get<SupportTicket>(`ticket:${id}`)
    if (!ticket) return res.status(404).json({ success: false, error: 'Not found' })
    const { message, status } = req.body as { message?: string; status?: SupportTicket['status'] }
    const now = new Date().toISOString()
    if (message) {
      ticket.messages.push({ id: genId('msg'), author: 'admin', content: message, timestamp: now })
      ticket.hasUnreadAdmin = true
      ticket.hasUnreadCustomer = false
      await pushNotif(kv, ticket.userEmail, {
        type: 'support_reply', title: 'Support response received',
        body: `An admin replied to your request "${ticket.subject}".`,
        ticketId: ticket.id,
      })
    }
    if (status) ticket.status = status
    ticket.updatedAt = now
    await kv.set(`ticket:${id}`, ticket)
    await auditLog(kv, 'ticket', `${message ? 'Replied to' : 'Updated'} ticket ${id}${status ? ` → ${status}` : ''}`, id)
    return res.status(200).json({ success: true, ticket })
  }

  // ── notifications ─────────────────────────────────────────────────────────────

  if (route === 'notifications' && req.method === 'GET') {
    if (!sess) return res.status(401).json({ success: false, error: 'Unauthorized' })
    const list = (await kv.lrange<AppNotification>(`notifs:${sess.email}`, 0, 99)) ?? []
    return res.status(200).json({ success: true, notifications: list })
  }

  if (route === 'notifications/read' && req.method === 'POST') {
    if (!sess) return res.status(401).json({ success: false, error: 'Unauthorized' })
    const { id: notifId, all } = req.body as { id?: string; all?: boolean }
    const key = `notifs:${sess.email}`
    const list = (await kv.lrange<AppNotification>(key, 0, 99)) ?? []
    const updated = all
      ? list.map(n => ({ ...n, read: true }))
      : list.map(n => (!notifId || n.id === notifId) ? { ...n, read: true } : n)
    await kv.del(key)
    if (updated.length) await kv.rpush(key, ...updated)
    return res.status(200).json({ success: true })
  }

  // ── admin: mark ticket read ───────────────────────────────────────────────────
  if (route === 'admin/support/tickets/read' && req.method === 'POST') {
    if (!id) return res.status(400).json({ success: false, error: 'id required' })
    const ticket = await kv.get<SupportTicket>(`ticket:${id}`)
    if (ticket) { ticket.hasUnreadCustomer = false; await kv.set(`ticket:${id}`, ticket) }
    return res.status(200).json({ success: true })
  }

  // ── tx tracking ───────────────────────────────────────────────────────────────
  if (route === 'tx-track' && req.method === 'POST') {
    const b = (req.body ?? {}) as Record<string, unknown>
    if (!b.type) return res.status(400).json({ success: false, error: 'type required' })

    // Best-effort per-IP rate limit (60/min) so the endpoint can't be used to spam the ledger.
    const ip = String(req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim()
    try {
      const rlKey = `rl:txtrack:${ip}`
      const hits = num(await kv.incr(rlKey))
      if (hits === 1) await kv.expire(rlKey, 60)
      if (hits > 60) return res.status(429).json({ success: false, error: 'Too many requests' })
    } catch { /* rate limit is best-effort */ }

    const type = String(b.type).slice(0, 40)
    const walletType = b.walletType === 'agent' ? 'agent' : 'main'
    // Which space the entry belongs to (personal, business or agent), so a restored history keeps them apart.
    const scope = b.scope === 'business' || b.scope === 'agent' ? b.scope : 'personal'
    const claimedWallet = addr(b.walletAddress ?? sess?.walletAddress)
    const description = String(b.description ?? type).slice(0, 300)
    const txHash = String(b.txHash ?? '').trim()
    const timestamp = new Date().toISOString()

    // Only the chain is trusted. Without a hash that verifies on Arc, the entry is parked
    // in a separate capped list for review and never touches volume, fees or user history.
    // A report can arrive a moment before the chain shows the transaction, or while the public node is busy. Those two are asked again a couple of times
    // before the report is parked, so a good payment is not lost to a blink.
    let v: Awaited<ReturnType<typeof verifyArcTx>> | { verified: false; reason: 'no_hash'; amount: number } = { verified: false, reason: 'no_hash', amount: 0 }
    if (TX_HASH_RE.test(txHash)) {
      for (let attempt = 0; attempt < 3; attempt++) {
        v = await verifyArcTx(txHash, claimedWallet)
        if (v.verified || (v.reason !== 'rpc_error' && v.reason !== 'not_found')) break
        if (attempt < 2) await new Promise(r => setTimeout(r, 1200))
      }
    }
    if (!v.verified) {
      // A signed-in user's own activity (no verifiable hash, e.g. a Circle wallet id) is still kept in THEIR history so it
      // restores on another device. It is flagged unverified and never counted toward volume, fees or user stats.
      // Only a server-issued session whose wallet matches the claimed wallet may write here, so nobody can plant entries in another wallet's history.
      try {
        const own = sess?.verified && claimedWallet && addr(sess.walletAddress).toLowerCase() === claimedWallet.toLowerCase()
        if (own) {
          const entry = {
            id: genId('tx'), walletType, walletAddress: claimedWallet, userEmail: sess.email, type,
            amount: Math.abs(num(b.amount)), description, counterparty: b.counterparty,
            txHash: txHash || undefined, chain: 'Arc', verified: false, timestamp, scope,
          }
          const seen = await kv.set(`txw:${claimedWallet.toLowerCase()}:${(txHash || `${type}:${timestamp.slice(0, 16)}:${description}`).toLowerCase()}`, 1, { nx: true, ex: 60 * 60 * 24 * 180 })
          if (seen !== null) {
            const walletKey = `activity:${claimedWallet.toLowerCase()}`
            await kv.lpush(walletKey, entry)
            await kv.ltrim(walletKey, 0, 499)
            await kv.expire(walletKey, 60 * 60 * 24 * 180)
          }
        }
      } catch { /* history restore is best-effort */ }
      try {
        await kv.lpush('tx:unverified', { id: genId('utx'), type, walletType, walletAddress: claimedWallet, claimedAmount: Math.abs(num(b.amount)), txHash: txHash.slice(0, 80), reason: v.reason, ip, description, timestamp })
        await kv.ltrim('tx:unverified', 0, 499)
        await kv.expire('tx:unverified', 60 * 60 * 24 * 30)
      } catch { /* parking is best-effort */ }
      return res.status(200).json({ success: true, verified: false, reason: v.reason })
    }

    const walletAddress = claimedWallet || ('from' in v && v.from ? String(v.from) : '')
    // Identity comes only from a server-issued session or the chain-verified wallet, never from the request body.
    const userKey = pickUserKey(sess?.verified ? sess.email : '', walletAddress)
    const record = {
      id: genId('tx'),
      walletType, walletAddress,
      userEmail: userKey || 'anonymous',
      type, amount: v.amount,
      description,
      counterparty: b.counterparty, txHash,
      chain: 'Arc', verified: true,
      timestamp, scope,
    }
    const hashKey = txHash.toLowerCase()
    const YEAR = 60 * 60 * 24 * 400
    // Count each hash once for stats/ledger, no matter how many parties report it.
    const firstForStats = (await kv.set(`txcounted:${hashKey}`, 1, { nx: true, ex: YEAR })) !== null
    if (firstForStats) {
      await kv.lpush('tx:ledger', record)
      await kv.ltrim('tx:ledger', 0, 1999)
    }
    // Per-wallet index so /api/activity-feed can restore history on any device (once per wallet+hash)
    // Only the wallet's own signed-in owner may write to its history. A chain-verified hash proves the money moved, not who is reporting it, so anyone else's
    // report counts toward the ledger above and nothing more (otherwise a 0.000001 USDC send could plant text in a stranger's feed).
    const mayWriteFeed = !!walletAddress && (owns(caller, walletAddress) || (!!sess?.verified && !!sess.walletAddress && addr(sess.walletAddress).toLowerCase() === walletAddress.toLowerCase()))
    if (mayWriteFeed && (await kv.set(`txw:${walletAddress.toLowerCase()}:${hashKey}`, 1, { nx: true, ex: YEAR })) !== null) {
      const walletKey = `activity:${walletAddress.toLowerCase()}`
      await kv.lpush(walletKey, record)
      await kv.ltrim(walletKey, 0, 499)          // keep last 500 per wallet
      await kv.expire(walletKey, 60 * 60 * 24 * 180) // 180 days TTL
    }
    try {
      if (userKey) await upsertUser(kv, userKey, walletType === 'agent' ? { agentWallet: addr(walletAddress) } : { mainWallet: addr(walletAddress) })
      if (firstForStats) await countTx(kv, userKey, walletType, type, v.amount)
    } catch (e) { console.error('[community] registry update failed:', e) }
    // A verified transaction just landed: alert any wallet that received money in the newest blocks. Bounded wait, never fails the request.
    await scanSoon()
    return res.status(200).json({ success: true, verified: true, id: record.id })
  }

  type LedgerTx = { id: string; walletType: string; amount: number; type: string; timestamp: string; walletAddress: string; userEmail: string; description: string; txHash?: string; chain?: string }

  if (route === 'admin/tx-report' && req.method === 'GET') {
    const all = (await kv.lrange<LedgerTx>('tx:ledger', 0, 1999)) ?? []
    const stats = (await kv.hgetall<Record<string, number | string>>('stats')) ?? {}
    // Lifetime counters come from the atomic stats hash; fall back to the (capped) ledger if it was never populated.
    const hasStats = num(stats.txCount) > 0
    const sum = (f: (t: LedgerTx) => boolean) => all.filter(f).reduce((s, t) => s + num(t.amount), 0)
    const byType: Record<string, { count: number; volume: number }> = {}
    if (hasStats) {
      for (const [k, v] of Object.entries(stats)) {
        const m = k.match(/^type:(.+):(count|volume)$/)
        if (!m) continue
        byType[m[1]] ??= { count: 0, volume: 0 }
        if (m[2] === 'count') byType[m[1]].count = num(v); else byType[m[1]].volume = r2(num(v))
      }
    } else {
      for (const t of all) { byType[t.type] ??= { count: 0, volume: 0 }; byType[t.type].count++; byType[t.type].volume += num(t.amount) }
    }
    return res.status(200).json({
      success: true,
      totalVolume: r2(hasStats ? num(stats.volume) : sum(() => true)),
      mainVolume:  r2(hasStats ? num(stats.mainVolume) : sum(t => t.walletType === 'main')),
      agentVolume: r2(hasStats ? num(stats.agentVolume) : sum(t => t.walletType === 'agent')),
      txCount: hasStats ? num(stats.txCount) : all.length,
      // Reports that could not be verified on Arc. They are parked for review and excluded from every figure above.
      unverifiedCount: num(await kv.llen('tx:unverified')),
      // Why the newest parked reports were not counted (for example the chain could not be reached, or no transaction hash came with the report).
      unverifiedReasons: await (async () => {
        const out: Record<string, number> = {}
        try { for (const u of (await kv.lrange<{ reason?: string }>('tx:unverified', 0, 99)) ?? []) { const k = String(u?.reason ?? 'unknown'); out[k] = (out[k] ?? 0) + 1 } } catch { /* shown as nothing */ }
        return out
      })(),
      byType,
      recent: all.slice(0, 200),
    })
  }

  // ── admin: overview (everything on one screen) ────────────────────────────────
  if (route === 'admin/overview' && req.method === 'GET') {
    const days = Array.from({ length: 14 }, (_, i) => dayKey(new Date(Date.now() - (13 - i) * 86400000)))
    const [stats, usersHash, txs, vols, lastMap, feedback, suggestions, ticketIds, ledger, dayStats, dayActive, auditCount] = await Promise.all([
      kv.hgetall<Record<string, number | string>>('stats'),
      kv.hgetall<Record<string, UserProfile>>('users'),
      kv.hgetall<Record<string, number>>('u:txs'),
      kv.hgetall<Record<string, number>>('u:vol'),
      kv.hgetall<Record<string, string>>('u:last'),
      kv.lrange<FeedbackEntry>('feedback:all', 0, 499),
      kv.lrange<SuggestionEntry>('suggestions:all', 0, 499),
      kv.lrange<string>('tickets:all', 0, 499),
      kv.lrange<LedgerTx>('tx:ledger', 0, 19),
      Promise.all(days.map(d => kv.hgetall<Record<string, number | string>>(`stats:day:${d}`))),
      Promise.all(days.map(d => kv.scard(`active:${d}`))),
      kv.llen('admin:audit'),
    ])
    const users = Object.values(usersHash ?? {})
    const st = stats ?? {}
    const tids = ticketIds ?? []
    const tickets = tids.length ? ((await kv.mget<(SupportTicket | null)[]>(...tids.map(t => `ticket:${t}`))).filter(Boolean) as SupportTicket[]) : []
    const fb = feedback ?? [], sug = suggestions ?? []
    const dayAgo = Date.now() - 86400000, weekAgo = Date.now() - 7 * 86400000
    const lm = lastMap ?? {}
    const lastTs = (u: UserProfile) => new Date(lm[u.key] ?? u.lastSeen).getTime()
    const walletSet = new Set<string>()
    let agentWallets = 0
    for (const u of users) {
      for (const w of [u.mainWallet, u.circleWallet]) if (w) walletSet.add(w.toLowerCase())
      if (u.agentWallet) { agentWallets++; walletSet.add(u.agentWallet.toLowerCase()) }
    }
    const byLogin = users.reduce<Record<string, number>>((a, u) => { a[u.loginType] = (a[u.loginType] ?? 0) + 1; return a }, {})
    const rating = fb.length ? fb.reduce((x, f) => x + f.rating, 0) / fb.length : 0
    const ratingDist = [1, 2, 3, 4, 5].map(r => fb.filter(f => f.rating === r).length)
    return res.status(200).json({
      success: true,
      generatedAt: new Date().toISOString(),
      users: {
        total: users.length,
        wallets: walletSet.size,
        agentWallets,
        active24h: users.filter(u => lastTs(u) >= dayAgo).length,
        active7d: users.filter(u => lastTs(u) >= weekAgo).length,
        new7d: users.filter(u => new Date(u.firstSeen).getTime() >= weekAgo).length,
        byLogin,
        recent: [...users].sort((a, b) => new Date(b.firstSeen).getTime() - new Date(a.firstSeen).getTime()).slice(0, 8),
        top: [...users].map(u => ({ key: u.key, email: u.email, mainWallet: u.mainWallet, volume: r2(num(vols?.[u.key])), txCount: num(txs?.[u.key]) }))
          .filter(u => u.volume > 0).sort((a, b) => b.volume - a.volume).slice(0, 8),
      },
      volume: { total: r2(num(st.volume)), main: r2(num(st.mainVolume)), agent: r2(num(st.agentVolume)), txCount: num(st.txCount) },
      fees: (() => {
        // Estimated from reported volume using the fee schedule in src/lib/fees.ts (env-overridable).
        const bps = (name: string, d: number) => { const v = Number(process.env[name] ?? process.env[`VITE_${name}`] ?? d); return Number.isFinite(v) ? v : d }
        const swapVol = num(st['type:swap:volume']), swapN = num(st['type:swap:count'])
        const brVol = num(st['type:bridge:volume']), brN = num(st['type:bridge:count'])
        const nameRev = num(st['type:name_registration:volume']), nameN = num(st['type:name_registration:count'])
        const swapFees = swapVol * bps('FEE_SWAP_BPS', 30) / 10000
        const bridgeFees = Math.max(brVol * bps('FEE_BRIDGE_BPS', 50) / 10000, brN * bps('FEE_BRIDGE_MIN_USDC', 0.1))
        return {
          swap: { volume: r2(swapVol), count: swapN, fees: r2(swapFees) },
          bridge: { volume: r2(brVol), count: brN, fees: r2(bridgeFees) },
          names: { count: nameN, revenue: r2(nameRev) },
          total: r2(swapFees + bridgeFees + nameRev),
        }
      })(),
      series: days.map((d, i) => ({ date: d, volume: r2(num(dayStats[i]?.volume)), txCount: num(dayStats[i]?.txCount), newUsers: num(dayStats[i]?.newUsers), activeUsers: num(dayActive[i]) })),
      support: {
        total: tickets.length,
        open: tickets.filter(t => t.status === 'open').length,
        inProgress: tickets.filter(t => t.status === 'in_progress').length,
        resolved: tickets.filter(t => t.status === 'resolved').length,
        unread: tickets.filter(t => t.hasUnreadCustomer).length,
      },
      feedback: { total: fb.length, avgRating: Math.round(rating * 10) / 10, unreviewed: fb.filter(f => !f.reviewed).length, ratingDist },
      suggestions: { total: sug.length, open: sug.filter(s => s.status === 'new' || s.status === 'reviewing').length, planned: sug.filter(s => s.status === 'planned').length, implemented: sug.filter(s => s.status === 'implemented').length },
      // People with a card (made through NAN), counted from the saved partner records and kept for five minutes.
      cards: await countCardHolders(kv as never).catch(() => null),
      auditEntries: num(auditCount),
      recentTx: ledger ?? [],
      registryEmpty: users.length === 0,
    })
  }

  // ── admin: users / wallets ────────────────────────────────────────────────────
  if (route === 'admin/users' && req.method === 'GET') {
    const [usersHash, txs, vols, lastMap] = await Promise.all([
      kv.hgetall<Record<string, UserProfile>>('users'),
      kv.hgetall<Record<string, number>>('u:txs'),
      kv.hgetall<Record<string, number>>('u:vol'),
      kv.hgetall<Record<string, string>>('u:last'),
    ])
    const registry = Object.values(usersHash ?? {}).map(u => ({
      ...u, txCount: num(txs?.[u.key]), volume: r2(num(vols?.[u.key])), lastSeen: lastMap?.[u.key] ?? u.lastSeen,
    }))
    // Each person once, with email, phone, name and where their identity check stands. Admin only.
    const [contacts, kycRows] = await Promise.all([listContacts(kv).catch(() => []), listKyc().catch(() => [])])
    const built = buildAdminUsers(registry, contacts, kycRows).sort((a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime())
    // Account type (personal, business or owner) read from the saved partner records. If it cannot be read, everyone shows as personal.
    const roles = await loadRoleRecords(kv as never).catch(() => new Map())
    const list = built.map(u => ({ ...u, ...accountTypeFor([u.mainWallet, u.circleWallet, u.agentWallet], roles) }))
    const byType = { owner: 0, business: 0, personal: 0 }
    for (const u of list) byType[u.accountType] += 1
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({ success: true, total: list.length, counts: { ...countUsers(list), byType }, users: list.slice(0, 2000) })
  }

  // route=admin/users/sync: asks the payment partner where each not-yet-verified person's identity check stands, a batch at a time, and saves it.
  if (route === 'admin/users/sync' && req.method === 'POST') {
    const [usersHash, contacts, kycRows] = await Promise.all([kv.hgetall<Record<string, UserProfile>>('users'), listContacts(kv).catch(() => []), listKyc().catch(() => [])])
    const registry = Object.values(usersHash ?? {}).map(u => ({ ...u, txCount: 0, volume: 0, lastSeen: u.lastSeen }))
    const people = buildAdminUsers(registry, contacts, kycRows).filter(u => u.verification !== 'verified')
    // One address per person (their main wallet, else the Circle wallet): the partner customer is saved against the wallet they signed in with.
    const addrs = people.flatMap(u => [u.mainWallet, u.circleWallet].filter(Boolean))
    const BATCH = 30
    const result = await syncVerification(addrs, BATCH)
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({ success: true, ...result, remaining: Math.max(0, addrs.length - BATCH) })
  }

  // route=admin/business: every business account and where its company check and wallet stand. Read from NAN's own records (no Proxim call per row).
  if (route === 'admin/business' && req.method === 'GET') {
    const found: Array<{ key: string; env: string; address: string }> = []
    let cursor: string | number = 0
    for (let i = 0; i < 50; i++) {
      const [next, keys] = await kv.scan(cursor, { match: 'proxim:cust:*:business', count: 300 })
      for (const k of keys) {
        const m = /^proxim:cust:([a-z]+):(0x[0-9a-f]{40}):business$/.exec(k)
        if (m && m[1] !== 'pinfail' && m[1] !== 'rl') found.push({ key: k, env: m[1], address: m[2] })
      }
      cursor = next
      if (String(cursor) === '0' || found.length >= 1000) break
    }
    const rows = found.length ? await kv.mget<unknown[]>(...found.map(f => f.key)) : []
    const checks = found.length ? await kv.mget<(string | null)[]>(...found.map(f => `bizkyb:${f.env}:${f.address}`)) : []
    const wallets = found.length ? await kv.mget<(string | null)[]>(...found.map(f => `bizwallet:${f.address}`)) : []
    const accounts = found.map((f, i) => {
      const raw = rows[i]
      let rec: { businessName?: string; createdAt?: number } = {}
      try { rec = (typeof raw === 'string' ? JSON.parse(raw) : raw) as typeof rec ?? {} } catch { rec = {} }
      return {
        address: f.address, environment: f.env, businessName: rec.businessName ?? '',
        openedAt: rec.createdAt ? new Date(rec.createdAt).toISOString() : '',
        // Only an approved company check is remembered, so anything else reads "not confirmed" until the person next uses the account.
        companyCheck: checks[i] === 'approved' ? 'approved' : 'not_confirmed',
        businessWallet: typeof wallets[i] === 'string' ? wallets[i] : '',
      }
    }).sort((a, b) => b.openedAt.localeCompare(a.openedAt))
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({ success: true, total: accounts.length, approved: accounts.filter(a => a.companyCheck === 'approved').length, accounts })
  }

  // route=admin/users/item&_id=<user key>
  if (route === 'admin/users/item' && req.method === 'GET') {
    const key = id.toLowerCase()
    if (!key) return res.status(400).json({ success: false, error: 'id required' })
    const [user, txCount, volume, ledger, ticketIds, feedback, suggestions] = await Promise.all([
      kv.hget<UserProfile>('users', key), kv.hget<number>('u:txs', key), kv.hget<number>('u:vol', key),
      kv.lrange<LedgerTx>('tx:ledger', 0, 1999),
      kv.lrange<string>(`tickets:user:${key}`, 0, 49),
      kv.lrange<FeedbackEntry>('feedback:all', 0, 499),
      kv.lrange<SuggestionEntry>('suggestions:all', 0, 499),
    ])
    if (!user) return res.status(404).json({ success: false, error: 'User not found' })
    const wallets = [user.mainWallet, user.circleWallet, user.agentWallet].filter(Boolean).map(w => w.toLowerCase())
    const mine = (ledger ?? []).filter(t => (t.userEmail ?? '').toLowerCase() === key || wallets.includes((t.walletAddress ?? '').toLowerCase()))
    const tIds = ticketIds ?? []
    const tickets = tIds.length ? ((await kv.mget<(SupportTicket | null)[]>(...tIds.map(t => `ticket:${t}`))).filter(Boolean) as SupportTicket[]) : []
    return res.status(200).json({
      success: true,
      user: { ...user, txCount: num(txCount), volume: r2(num(volume)) },
      transactions: mine.slice(0, 100),
      tickets,
      feedback: (feedback ?? []).filter(f => (f.userEmail ?? '').toLowerCase() === key),
      suggestions: (suggestions ?? []).filter(s => (s.userEmail ?? '').toLowerCase() === key),
    })
  }

  // ── admin: audit log ──────────────────────────────────────────────────────────
  // ── admin: record a treasury withdrawal in the audit log ─────────────────────
  // The withdrawal itself is signed by the contract owner's wallet in the browser; this only records it.
  if (route === 'admin/treasury/log' && req.method === 'POST') {
    const b = (req.body ?? {}) as { contract?: string; address?: string; to?: string; amount?: string; txHash?: string }
    const hash = String(b.txHash ?? '')
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) return res.status(400).json({ success: false, error: 'valid txHash required' })
    await auditLog(kv, 'treasury_withdraw', `Withdrew ${String(b.amount ?? '?').slice(0, 24)} USDC from ${String(b.contract ?? 'contract').slice(0, 60)} (${String(b.address ?? '').slice(0, 44)}) to ${String(b.to ?? '').slice(0, 44)}`, hash)
    return res.status(200).json({ success: true })
  }

  // ── admin: referral reward payout requests ───────────────────────────────────
  // GET  admin/rewards/claims                       list requests (newest first)
  // POST admin/rewards/claims/update {id,status,txHash?,note?}
  //      pending  → approved | rejected
  //      approved → paid (admin sent the USDC; optional txHash) | rejected
  // Rejected requests release the amount back to the user's available balance.
  if (route === 'admin/rewards/claims' && req.method === 'GET') {
    const ids = (await kv.lrange<string>('rewards:claims:all', 0, 199)) ?? []
    const claims = (await Promise.all(ids.map(async cid => {
      const c = await kv.get<Record<string, unknown> | string>(`rewards:claim:${cid}`)
      return c ? (typeof c === 'string' ? JSON.parse(c) : c) : null
    }))).filter(Boolean)
    return res.status(200).json({ success: true, claims })
  }

  if (route === 'admin/rewards/claims/update' && req.method === 'POST') {
    const b = (req.body ?? {}) as { id?: string; status?: string; txHash?: string; note?: string }
    const cid = String(b.id ?? '')
    const next = String(b.status ?? '')
    if (!cid || !['approved', 'rejected', 'paid'].includes(next)) return res.status(400).json({ success: false, error: 'id and a valid status are required' })
    const raw = await kv.get<Record<string, unknown> | string>(`rewards:claim:${cid}`)
    if (!raw) return res.status(404).json({ success: false, error: 'Claim not found' })
    const claim = (typeof raw === 'string' ? JSON.parse(raw) : raw) as { id: string; wallet: string; amount: number; status: string; txHash?: string; note?: string; updatedAt?: string }
    const ok = (claim.status === 'pending' && (next === 'approved' || next === 'rejected')) || (claim.status === 'approved' && (next === 'paid' || next === 'rejected'))
    if (!ok) return res.status(409).json({ success: false, error: `Cannot move a ${claim.status} request to ${next}` })
    if (next === 'rejected') {
      const req0 = Number(await kv.get(`rewards:requested:${claim.wallet}`)) || 0
      await kv.set(`rewards:requested:${claim.wallet}`, String(Math.max(0, req0 - claim.amount)))
    }
    if (next === 'paid') {
      const paid0 = Number(await kv.get(`rewards:paid:${claim.wallet}`)) || 0
      await kv.set(`rewards:paid:${claim.wallet}`, String(paid0 + claim.amount))
      if (b.txHash) claim.txHash = String(b.txHash).trim().slice(0, 100)
    }
    claim.status = next
    claim.updatedAt = new Date().toISOString()
    if (b.note) claim.note = String(b.note).slice(0, 300)
    await kv.set(`rewards:claim:${cid}`, JSON.stringify(claim))
    await auditLog(kv, `reward_${next}`, `Reward payout ${next}: $${claim.amount} → ${claim.wallet}`, cid)
    return res.status(200).json({ success: true, claim })
  }

  if (route === 'admin/audit' && req.method === 'GET') {
    const log = (await kv.lrange('admin:audit', 0, 499)) ?? []
    return res.status(200).json({ success: true, log })
  }

  // ── admin: one-time backfill of the registry from existing sessions + ledger ──
  if (route === 'admin/backfill' && req.method === 'POST') {
    if (await kv.get('stats:backfilled')) return res.status(409).json({ success: false, error: 'Backfill already ran. Running it again would double-count volume.' })
    if (num(await kv.hget('stats', 'txCount')) > 0) return res.status(409).json({ success: false, error: 'Live counters already exist, so backfill was skipped to avoid double-counting.' })
    let imported = 0, txCounted = 0
    try {
      const keys = (await kv.keys('session:*')) ?? []
      for (const k of keys) {
        const sv = await kv.get<Session>(k)
        const uk = pickUserKey(sv?.email, sv?.walletAddress)
        if (!uk) continue
        await upsertUser(kv, uk, { email: EMAIL_RE.test(sv?.email ?? '') ? sv?.email : undefined, mainWallet: addr(sv?.walletAddress), loginType: EMAIL_RE.test(uk) ? 'email' : 'unknown' })
        imported++
      }
    } catch { /* keys() unsupported — ledger import still runs */ }
    const ledger = ((await kv.lrange<LedgerTx>('tx:ledger', 0, 1999)) ?? []).reverse()
    for (const t of ledger) {
      const uk = pickUserKey(t.userEmail, t.walletAddress)
      if (uk) await upsertUser(kv, uk, t.walletType === 'agent' ? { agentWallet: addr(t.walletAddress) } : { mainWallet: addr(t.walletAddress) })
      await countTx(kv, uk, t.walletType, t.type, num(t.amount))
      txCounted++
    }
    await kv.set('stats:backfilled', new Date().toISOString())
    await auditLog(kv, 'backfill', `Imported ${imported} sessions and ${txCounted} ledger transactions`)
    return res.status(200).json({ success: true, imported, txCounted })
  }

  // ── admin: analytics (kept for older clients) ─────────────────────────────────
  if (route === 'admin/analytics' && req.method === 'GET') {
    const [feedback, suggestions, ticketIds, stats, userCount] = await Promise.all([
      kv.lrange<FeedbackEntry>('feedback:all', 0, 499), kv.lrange<SuggestionEntry>('suggestions:all', 0, 499),
      kv.lrange<string>('tickets:all', 0, 499), kv.hgetall<Record<string, number | string>>('stats'), kv.hlen('users'),
    ])
    const fb = feedback ?? [], sug = suggestions ?? [], tids = ticketIds ?? [], st = stats ?? {}
    const tickets = tids.length ? ((await kv.mget<(SupportTicket | null)[]>(...tids.map(t => `ticket:${t}`))).filter(Boolean) as SupportTicket[]) : []
    return res.status(200).json({
      success: true, totalUsers: num(userCount),
      totalFeedback: fb.length, avgRating: fb.length ? Math.round(fb.reduce((x, f) => x + f.rating, 0) / fb.length * 10) / 10 : 0,
      totalSuggestions: sug.length, openSuggestions: sug.filter(s => s.status === 'new' || s.status === 'reviewing').length,
      auditEntries: 0, totalTickets: tickets.length, openTickets: tickets.filter(t => t.status !== 'resolved').length,
      totalTxCount: num(st.txCount), totalVolume: r2(num(st.volume)), mainVolume: r2(num(st.mainVolume)), agentVolume: r2(num(st.agentVolume)),
    })
  }

  // ── spending-guard (proxied here to stay under Vercel's 12-function limit) ───
  if (route === 'spending-guard') {
    if (!caller) return res.status(401).json({ success: false, error: 'Please sign in.' })
    return handleSpendingGuardRoute(req, res, caller.uid)
  }

  return res.status(404).json({ success: false, error: `Unknown route: ${route}` })
}
