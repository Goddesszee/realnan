/**
 * api/_caller.ts - who is calling, and which wallets are theirs.
 *
 * Every route that keeps a person's data (invoices, payment requests, profile, activity, bank payouts, notifications)
 * must identify the caller with this, never with a wallet address or email sent in the request: those are public or
 * guessable, so they prove nothing. The only proof is the signed-in session (HttpOnly cookie) set by /api/auth.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { ADDR_RE, getSession, getUser, loadBizCircleCreds, loadCircleCreds, rateLimit, sameOrigin, type Kv } from './_auth-core.js'

export interface Caller { uid: string; email: string; /** Lower-case addresses of every wallet on the account. */ wallets: string[] }

const lower = (a: string) => a.trim().toLowerCase()

/** The signed-in person, or null. A locked or expired session is null. */
export async function getCaller(kv: Kv, req: VercelRequest): Promise<Caller | null> {
  const s = await getSession(kv, req)
  if (!s) return null
  const u = await getUser(kv, s.uid)
  if (!u) return null
  const wallets = new Set<string>(u.wallets.filter(w => ADDR_RE.test(w)).map(lower))
  const main = await loadCircleCreds(kv, u.uid).catch(() => null)
  if (main?.address && ADDR_RE.test(main.address)) wallets.add(lower(main.address))
  const biz = await loadBizCircleCreds(kv, u.uid).catch(() => null)
  if (biz?.address && ADDR_RE.test(biz.address)) wallets.add(lower(biz.address))
  // The business wallet of an email or Google sign-in is a second wallet on the same Circle account. It was registered by this signed-in person
  // (api/_proxim-customer.ts, register-biz-wallet), so it is theirs too: their bank details, activity and push for it are allowed.
  for (const w of [...wallets]) {
    const biz = await kv.get<string>(`bizwallet:${w}`).catch(() => null)
    if (typeof biz === 'string' && ADDR_RE.test(biz)) wallets.add(lower(biz))
  }
  return { uid: u.uid, email: u.email || '', wallets: [...wallets] }
}

/** True when this address is one of the caller's own wallets. */
export const owns = (c: Caller | null, address: string | undefined | null): boolean =>
  !!c && !!address && ADDR_RE.test(address) && c.wallets.includes(lower(address))

/**
 * Answers 401 when nobody is signed in. Returns the caller otherwise.
 * `kv` missing means storage is off; callers decide what that means for their route.
 */
export async function requireCaller(kv: Kv, req: VercelRequest, res: VercelResponse): Promise<Caller | null> {
  const c = await getCaller(kv, req)
  if (!c) { res.status(401).json({ success: false, error: 'Please sign in.', code: 'no_session' }); return null }
  return c
}

/**
 * The wallet a request is about, proven to be the caller's. Uses the wallet the page named when it is on the caller's account,
 * otherwise the account's first wallet. Answers 403 when the page named a wallet that is not theirs.
 */
export function walletFor(c: Caller, named: string | undefined, res: VercelResponse): string | null {
  const n = (named ?? '').trim()
  if (n) {
    if (!owns(c, n)) { res.status(403).json({ success: false, error: 'That wallet is not on your account.', code: 'not_your_wallet' }); return null }
    return lower(n)
  }
  const first = c.wallets[0]
  if (!first) { res.status(403).json({ success: false, error: 'Add a wallet to your account first.', code: 'no_wallet' }); return null }
  return first
}

/**
 * CORS for routes that use the signed-in cookie: only the app's own origin may call them from a browser page, and only it gets
 * the answer. No `*`. Returns false (and answers 403) for a cross-site browser request.
 */
export function sameSiteOnly(req: VercelRequest, res: VercelResponse): boolean {
  const origin = String(req.headers.origin ?? '')
  const fetchSite = String(req.headers['sec-fetch-site'] ?? '')
  if (fetchSite === 'cross-site') { res.status(403).json({ success: false, error: 'Request blocked.' }); return false }
  if (origin) {
    if (!sameOrigin(req)) { res.status(403).json({ success: false, error: 'Request blocked.' }); return false }
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Vary', 'Origin')
  }
  return true
}

/** A per-address/per-IP limiter that fails closed when storage is down. True means the request may go on. */
export async function limit(kv: Kv | null, scope: string, key: string, max: number, windowSec: number): Promise<boolean> {
  if (!kv) return false
  try { return await rateLimit(kv, scope, key, max, windowSec) } catch { return false }
}

export const clientIpOf = (req: VercelRequest): string => String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || 'unknown'

/** Escapes a value for HTML. */
export const esc = (v: unknown): string => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
