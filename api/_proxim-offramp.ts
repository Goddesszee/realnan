/**
 * api/_proxim-offramp.ts - the "send USDC, the receiver gets naira" backend, behind /api/naira-ramp (see misc.ts).
 * Proxim pays the Nigerian bank. Orders are created in Proxim's self-funded mode: Proxim returns an Arc address
 * and an exact USDC amount, the person's wallet sends that USDC on Arc, and Proxim pays the bank.
 *
 *   GET  ?action=status               is Proxim connected, and the limits
 *   GET  ?action=banks                Nigerian banks Proxim can pay
 *   POST ?action=verify               { institution, accountIdentifier } -> account holder name
 *   POST ?action=quote                { amountUsdc | amountNgn } -> rate and both amounts
 *   GET  ?action=order&id=&address=   one order, re-read from Proxim while it is still open
 *   GET  ?action=orders&address=      this wallet's recent orders
 */
import { recordFee, recordFeeOnce, recordWaived } from './_fee-ledger.js'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getRedis } from './_redis.js'
import { getCaller, owns } from './_caller.js'
import { ProximError, proximEnvironment, proximConfigured, proximRequest } from './_proxim.js'
import { readFiatPockets } from './_proxim-balance.js'
import { FEE_UNAVAILABLE_MESSAGE, nairaFee, nairaMarkupBps, ngnPerUsd, withMarkup } from './_nan-fees.js'
import { chargeFeeFirst, creditFeeBack, nairaFeeMicro, requestFingerprint, type FeeFirstKv } from './_nan-fee-first.js'

const ADDR = /^0x[0-9a-fA-F]{40}$/
const BANK_CODE = /^[A-Za-z0-9]{3,16}$/
const ORDER_ID = /^[A-Za-z0-9_:-]{1,128}$/
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : NaN }
const envNum = (name: string, fallback: number) => { const n = Number(process.env[name]); return Number.isFinite(n) && n > 0 ? n : fallback }

const MIN_NGN = () => envNum('RAMP_MIN_NGN', 1000)
const MAX_USDC = () => envNum('RAMP_MAX_USDC', 50_000)
const DAILY_USDC = () => envNum('RAMP_DAILY_USDC', 250_000)
const QUOTE_MINUTES = () => envNum('RAMP_QUOTE_MINUTES', 15)
/**
 * What a payout refusal from Proxim means for the person. Proxim answers 401 for a wrong PIN on an outbound route (a 401 about our own key says
 * invalid_api_key), so that is a wrong PIN. A 403 names its reason, which is shown; only a problem with our own key or an unapproved partner account
 * is "unavailable".
 */
function refused(e: ProximError, what: string): { ok: false; status: number; error: string; code?: string } {
  if (e.status === 401 && e.code !== 'invalid_api_key') return { ok: false, status: 403, error: 'That PIN is not right.', code: 'bad_pin' }
  if (e.status === 403 && !/^developer_|invalid_api_key|forbidden$/i.test(e.code) && e.message && !/^The payment service/.test(e.message)) {
    return { ok: false, status: 403, error: /kyc|verif|compliance/i.test(`${e.code} ${e.message}`) ? 'Identity verification is needed first.' : e.message.slice(0, 160), code: e.code }
  }
  return { ok: false, status: 503, error: `${what} is temporarily unavailable. Please try again later.`, code: e.code }
}

/** Proxim's own minimum for a bank payout. */
const PROXIM_MIN_USDC = 0.5

/** How many likely banks Proxim may probe for one account number. */
export const SMART_RESOLVE_PROBE = 4

export type FraudLevel = 'clear' | 'caution' | 'high_risk' | 'blocked'
export interface SmartMatch { institution: string; accountName: string; bankName?: string; fraudLevel?: FraudLevel; fraudReasons?: string[] }
export interface SmartCandidate { institution: string; bankName?: string }

const first = (o: Record<string, unknown>, ...keys: string[]): string => { for (const k of keys) { const v = o[k]; if (typeof v === 'string' && v.trim()) return v.trim() } return '' }
const objs = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)) : [])
const LEVELS: FraudLevel[] = ['clear', 'caution', 'high_risk', 'blocked']

/**
 * What POST /naira/banks/smart-resolve answers: `matches[]` (verified bank, holder name and `fraudCheck`) and `candidates[]` (banks to choose from when
 * nothing was verified). Field names are read in their usual spellings; a row without a valid bank code is dropped, never guessed.
 */
export function readSmartResolve(data: unknown): { matches: SmartMatch[]; candidates: SmartCandidate[] } {
  const d = data && typeof data === 'object' ? data as Record<string, unknown> : {}
  const matches: SmartMatch[] = []
  for (const m of objs(d.matches)) {
    const institution = first(m, 'bankCode', 'code', 'institution'), accountName = first(m, 'accountName', 'account_name', 'name')
    if (!BANK_CODE.test(institution) || !accountName || matches.some(x => x.institution === institution)) continue
    const fc = (m.fraudCheck && typeof m.fraudCheck === 'object' ? m.fraudCheck : d.fraudCheck && typeof d.fraudCheck === 'object' ? d.fraudCheck : {}) as Record<string, unknown>
    const level = LEVELS.find(l => l === fc.riskLevel)
    const reasons = Array.isArray(fc.reasons) ? fc.reasons.filter((x): x is string => typeof x === 'string').slice(0, 3) : []
    matches.push({ institution, accountName: accountName.slice(0, 120), ...(first(m, 'bankName', 'bank', 'bank_name') ? { bankName: first(m, 'bankName', 'bank', 'bank_name').slice(0, 80) } : {}), ...(level && level !== 'clear' ? { fraudLevel: level, ...(reasons.length ? { fraudReasons: reasons } : {}) } : {}) })
  }
  const candidates: SmartCandidate[] = []
  for (const c of objs(d.candidates)) {
    const institution = first(c, 'bankCode', 'code', 'institution')
    if (!BANK_CODE.test(institution) || matches.some(x => x.institution === institution) || candidates.some(x => x.institution === institution)) continue
    candidates.push({ institution, ...(first(c, 'bankName', 'name', 'bank', 'bank_name') ? { bankName: first(c, 'bankName', 'name', 'bank', 'bank_name').slice(0, 80) } : {}) })
  }
  return { matches, candidates: candidates.slice(0, 8) }
}

/** `cancelled` is a payment Proxim cancelled before it was processed (`cancelled_before_processing`): the money did not leave its account. It is not a failed payout, and it is never sent again on its own. */
export type RampPhase = 'awaiting_deposit' | 'processing' | 'paid' | 'refunding' | 'refunded' | 'expired' | 'failed' | 'cancelled'

export interface RampOrder {
  id: string
  address: string
  status: string
  phase: RampPhase
  network: string
  receiveAddress: string
  validUntil: string
  amountToTransfer: string
  amountUsdc: string
  naira: string
  rate: string
  institution: string
  bankName: string
  accountLast4: string
  accountName: string
  paymentReference: string | null
  /** Set to "business" for a payout from the person's business account. Left out for personal ones. */
  kind?: 'business'
  /** True for an order made with a test key. */
  sandbox?: boolean
  createdAt: number
  updatedAt: number
}

/** Maps whatever status word Proxim uses onto the few states the screen shows. Under-claims when unsure. */
export function phaseOf(status: unknown): RampPhase {
  const s = String(status ?? '').toLowerCase()
  // "unpaid", "partially_paid" and "incomplete" contain a paid word but mean the payout has not been made.
  if (/un[_ -]?paid|not[_ -]?(paid|complete)|in[_ -]?complete|partial/.test(s)) return 'awaiting_deposit'
  if (/cancel/.test(s)) return 'cancelled'
  if (/refunding/.test(s)) return 'refunding'
  if (/refund|revers/.test(s)) return 'refunded'
  if (/complete|paid|success|settled|disburs|deliver/.test(s)) return 'paid'
  if (/fail|reject|declin|cancel|error/.test(s)) return 'failed'
  if (/expire/.test(s)) return 'expired'
  if (/fund|receiv|process|progress|payout|confirm|sending|transit/.test(s) && !/await|waiting|pending_fund/.test(s)) return 'processing'
  return 'awaiting_deposit'
}

const isBurnAddress = (a: string) => { const h = a.toLowerCase().replace(/^0x/, ''); return /^0*$/.test(h) || /^0*dead$/.test(h) || /^0{30,}[0-9a-f]{1,10}$/.test(h) }

const key = (id: string) => `proxim:payout:${id}`
const TTL = 60 * 60 * 24 * 30

async function loadOrder(id: string): Promise<RampOrder | null> {
  const kv = getRedis(); if (!kv) return null
  const raw = await kv.get<unknown>(key(id))
  if (!raw) return null
  const o = (typeof raw === 'string' ? JSON.parse(raw) : raw) as RampOrder & { sandbox?: boolean }
  // Orders kept from the old test key are not shown to anyone.
  return o.sandbox === true ? null : o
}

async function saveOrder(o: RampOrder): Promise<void> {
  const kv = getRedis(); if (!kv) return
  await kv.set(key(o.id), JSON.stringify(o), { ex: TTL })
  await countOutcome(o)
  await trackNairaFee(o)
}

// ── bank success rate ─────────────────────────────────────────────────────────
// Every finished payout adds one to its bank's tally: paid is a success; failed or refunded is not. A payout that only expired (the person never
// sent the USDC) says nothing about the bank, so it is not counted. Tallies are kept per month, and the rate reads this month and the one before.
const monthOf = (d = new Date()) => d.toISOString().slice(0, 7)
const prevMonth = () => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return monthOf(d) }
const statKey = (month: string, bank: string, kind: 'ok' | 'bad') => `ramp:stat:${month}:${bank}:${kind}`

async function countOutcome(o: RampOrder): Promise<void> {
  const kind = o.phase === 'paid' ? 'ok' : o.phase === 'failed' || o.phase === 'refunded' ? 'bad' : null
  if (!kind || !BANK_CODE.test(o.institution ?? '')) return
  const kv = getRedis(); if (!kv) return
  try {
    // One order is counted once, however many times it is saved.
    if (!(await kv.set(`ramp:counted:${o.id}`, '1', { nx: true, ex: 60 * 60 * 24 * 90 }))) return
    const m = monthOf()
    await Promise.all([kv.incr(statKey(m, o.institution, kind)), kv.incr(statKey(m, 'all', kind)), kv.sadd('ramp:stat:banks', o.institution)])
    if (kind === 'ok') await countNairaFee(o)
  } catch { /* a missed tally never blocks a payout */ }
}

/** The fee Nαn's markup earns on a payout paid from the wallet: in naira and in millionths of a dollar. Null for orders that carry no markup (test orders, payouts paid from held money). */
function nairaFeeOf(o: RampOrder): { ngn: number; micro: number } | null {
  const ngn = nairaFee(Number(o.naira))
  const rate = Number(o.rate) > 0 ? Number(o.rate) : Number(o.amountUsdc) > 0 ? Number(o.naira) / Number(o.amountUsdc) : 0
  // A payout paid from money held at Proxim has no funding address: its fee was taken first and is counted as such, so it is not counted again here.
  if (o.sandbox || o.network === 'ngn' || !o.receiveAddress || !(ngn > 0) || !(rate > 0)) return null
  return { ngn, micro: Math.round((ngn / rate) * 1e6) }
}

/**
 * For the admin Fees tab: Nαn's markup on a payout that was paid from the wallet (an estimate: Proxim settles it). It is counted once per order.
 * Test orders and payouts paid from the naira account (their fee is taken first and counted there) are left out.
 */
async function countNairaFee(o: RampOrder, at?: number): Promise<boolean> {
  const kv = getRedis()
  const f = nairaFeeOf(o)
  if (!kv || !f) return false
  return recordFeeOnce(kv as unknown as Parameters<typeof recordFeeOnce>[0], 'naira_markup', o.id, f.micro, f.ngn, at)
}

/**
 * The fee shows on the Fees tab as soon as the person's USDC has arrived and the payout is under way, not only when the bank has paid. If the payout then
 * fails or is refunded, the fee Proxim returns is taken off again (once). A payout nobody funded (still waiting, or expired) is never counted.
 */
export async function trackNairaFee(o: RampOrder): Promise<void> {
  const kv = getRedis(); if (!kv) return
  try {
    if (o.phase === 'processing' || o.phase === 'refunding' || o.phase === 'paid') { await countNairaFee(o); return }
    if (o.phase !== 'failed' && o.phase !== 'refunded') return
    const f = nairaFeeOf(o)
    if (!f) return
    const counted = Number(await kv.sismember('nan:feeled:seen', `naira_markup:${o.id}`).catch(() => 0)) === 1
    if (!counted) return
    if (!(await kv.set(`nan:feeled:reversed:${o.id}`, '1', { nx: true, ex: 60 * 60 * 24 * 400 }))) return
    await recordFee(kv as unknown as Parameters<typeof recordFee>[0], 'naira_markup', -f.micro, `refund ${o.id}`, -f.ngn)
  } catch { /* the tally is for reporting only */ }
}

/** Counts the naira payouts still kept (30 days) that were paid before the fee tally existed. Safe to run again: each order is counted once. */
export async function backfillNairaFees(): Promise<{ counted: number; seen: number }> {
  const kv = getRedis(); if (!kv) return { counted: 0, seen: 0 }
  let counted = 0, seen = 0
  const lists = ((await kv.keys('proxim:payout:wallet:*').catch(() => [])) ?? []) as string[]
  for (const l of lists) {
    for (const id of ((await kv.lrange<string>(l, 0, 49).catch(() => [])) ?? [])) {
      const o = await loadOrder(String(id)); if (!o || o.phase !== 'paid') continue
      seen++
      if (await countNairaFee(o, o.updatedAt || o.createdAt)) counted++
    }
  }
  return { counted, seen }
}

// A bank that answers the account-name check is up; one that errors or times out is not. Every check made in the app (finding a bank from an account
// number, confirming a name) adds to this, so a bank's health shows long before enough transfers have gone to it. A "not found" answer says nothing
// about the bank, so it is not counted.
const lookKey = (month: string, bank: string, kind: 'ok' | 'bad') => `ramp:look:${month}:${bank}:${kind}`
async function countLookup(bank: string, outcome: 'ok' | 'bad' | null): Promise<void> {
  if (!outcome || !BANK_CODE.test(bank)) return
  const kv = getRedis(); if (!kv) return
  try {
    const m = monthOf()
    await Promise.all([kv.incr(lookKey(m, bank, outcome)), kv.incr(lookKey(m, 'all', outcome)), kv.sadd('ramp:stat:banks', bank)])
  } catch { /* a missed tally never blocks a check */ }
}
/** How a failed name check reflects on the bank: only a server error or a timeout counts against it. */
const lookupFault = (e: unknown): 'bad' | null => (e instanceof ProximError && (e.status === 0 || e.status >= 500) ? 'bad' : null)

/** Successful and unsuccessful payouts, and answered and unanswered name checks, for one bank (or all banks), this month and last. */
async function readRate(bank: string): Promise<{ ok: number; bad: number; lookOk: number; lookBad: number }> {
  const kv = getRedis(); if (!kv) return { ok: 0, bad: 0, lookOk: 0, lookBad: 0 }
  const months = [monthOf(), prevMonth()]
  const sum = async (k: (m: string) => string) => (await Promise.all(months.map(async m => Number(await kv.get(k(m)).catch(() => 0)) || 0))).reduce((a, b) => a + b, 0)
  const [ok, bad, lookOk, lookBad] = await Promise.all([sum(m => statKey(m, bank, 'ok')), sum(m => statKey(m, bank, 'bad')), sum(m => lookKey(m, bank, 'ok')), sum(m => lookKey(m, bank, 'bad'))])
  return { ok, bad, lookOk, lookBad }
}

const OPEN: RampPhase[] = ['awaiting_deposit', 'processing', 'refunding']

/** A webhook named this id: if it is one of our open payouts, re-read it from Proxim now instead of waiting for a screen to ask. */
export async function reconcilePayout(id: string): Promise<boolean> {
  if (!ORDER_ID.test(id)) return false
  const o = await loadOrder(id)
  if (!o || !OPEN.includes(o.phase)) return false
  await refresh(o)
  return true
}

/**
 * The list of a wallet's payouts is asked for by address alone, and addresses are public. So the list shows only initials of the account holder;
 * the full order (needed for a receipt) is read by its own id, which only the owner has.
 */
const maskedName = (o: RampOrder): RampOrder => {
  const parts = o.accountName.trim().split(/\s+/).filter(Boolean)
  const short = parts.length <= 1 ? (parts[0] ?? '') : `${parts[0]} ${parts.slice(1).map(p => `${p[0]}.`).join(' ')}`
  return { ...o, accountName: short }
}

async function refresh(o: RampOrder): Promise<RampOrder> {
  // Payouts from the naira account have no /offramp/status record: asking for one would only fail, so they keep the state they were made with.
  if (!OPEN.includes(o.phase) || o.id.startsWith(ACCOUNT_ORDER_PREFIX)) return o
  try {
    const r = await proximRequest<{ expired?: boolean; order?: { status?: string; reference?: string; bankReference?: string } }>(`/offramp/status/${encodeURIComponent(o.id)}`)
    const p = r.data.order
    if (!p?.status) return o
    // Terminal for good: completed, failed, error, cancelled or expired (by status word), or `expired: true` on an order still waiting to be funded.
    const word = phaseOf(p.status)
    const seen: RampPhase = r.data.expired === true && word === 'awaiting_deposit' ? 'expired' : word
    // An order paid from the NAN balance has no funding address and nothing to wait for.
    const next: RampOrder = { ...o, status: p.status, phase: !o.receiveAddress && seen === 'awaiting_deposit' ? 'processing' : seen, paymentReference: p.bankReference ?? p.reference ?? o.paymentReference, updatedAt: Date.now() }
    if (next.status !== o.status || next.phase !== o.phase || next.paymentReference !== o.paymentReference) await saveOrder(next)
    // A self-funded order that was never funded and has now died did not use any of the person's daily allowance.
    if (o.phase === 'awaiting_deposit' && o.receiveAddress && (next.phase === 'expired' || next.phase === 'failed')) {
      const kv = getRedis()
      const amt = Number(o.amountUsdc)
      if (kv && amt > 0) {
        const dayKey = `ramp:day:${o.address.toLowerCase()}${o.kind === 'business' ? ':business' : ''}:${new Date(o.createdAt).toISOString().slice(0, 10)}`
        await kv.incrbyfloat(dayKey, -amt).catch(() => undefined)
      }
    }
    return next
  } catch (e) {
    // A hiccup while checking must never look like a failed payout: keep the last known state.
    console.warn('[proxim-offramp] status check failed:', e instanceof Error ? e.message : e)
    return o
  }
}

function clientIp(req: VercelRequest): string {
  const f = req.headers['x-forwarded-for']
  return (Array.isArray(f) ? f[0] : f ?? '').split(',')[0].trim() || 'unknown'
}

/** One more call in this window? false when the limit is already used up. */
async function allow(bucket: string, max: number, seconds: number): Promise<boolean> {
  // Without storage the limits cannot be counted. Live money never runs without them.
  const kv = getRedis(); if (!kv) return proximEnvironment() !== 'live'
  const k = `ramp:rl:${bucket}`
  const n = await kv.incr(k)
  if (n === 1) await kv.expire(k, seconds)
  return n <= max
}

const fail = (res: VercelResponse, status: number, error: string, extra: Record<string, unknown> = {}) => res.status(status).json({ success: false, error, ...extra })

/** Customer-safe reply for a Proxim failure. 401 / 403 are about OUR key, so they are logged, not shown. */
function proximFail(res: VercelResponse, e: unknown, fallback: string) {
  const err = e instanceof ProximError ? e : new ProximError(500, 'internal_error', fallback)
  if (err.status === 429) {
    res.setHeader('Retry-After', String(err.retryAfterSeconds ?? 1))
    return fail(res, 429, 'The payment partner is busy. Please try again in a moment.', { code: err.code, retryAfterSeconds: err.retryAfterSeconds })
  }
  if (err.status === 401 || err.status === 403) {
    console.warn(`[proxim-offramp] ${err.status} ${err.code}: ${err.message}`)
    return fail(res, 503, 'Sending to a bank is temporarily unavailable. Please try again later.', { code: err.code })
  }
  if (err.status === 0) return fail(res, 504, 'The payment partner took too long to answer. Please try again.', { code: err.code })
  // A rejected request body ("property x should not exist") is a fault between NAN and the partner, never something the person typed wrong.
  if (err.status >= 400 && err.status < 500 && /should not exist|should not be empty|must be (a|an|one of)|\bproperty\b/i.test(err.message)) {
    console.warn(`[proxim-offramp] request rejected ${err.status} ${err.code}: ${err.message.slice(0, 300)}`)
    return fail(res, 502, 'The payout service could not accept this payment. Nothing was sent. Please try again later or contact support.', { code: err.code })
  }
  if (err.status >= 400 && err.status < 500) return fail(res, err.status === 404 ? 422 : err.status, err.message, { code: err.code })
  return fail(res, 502, fallback, { code: err.code })
}

let marketCache: { at: number; rate: number } | null = null
/** Live USD to NGN market rate (no key needed). Cached for a minute. Used only when Proxim gives no rate. */
async function marketRate(): Promise<number | null> {
  if (marketCache && Date.now() - marketCache.at < 60_000) return marketCache.rate
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(6000) })
    const j = await r.json() as { result?: string; rates?: { NGN?: number } }
    const n = Number(j.rates?.NGN)
    if (j.result === 'success' && Number.isFinite(n) && n > 0) { marketCache = { at: Date.now(), rate: n }; return n }
  } catch { /* fall through */ }
  return marketCache?.rate ?? null
}

/** Naira paid out per 1 USDC, from Proxim. Null when it cannot be read. */
async function payoutRate(): Promise<number | null> {
  try {
    const r = await proximRequest<{ offRampRate?: number; ngnPerUsdc?: number }>('/offramp/rates')
    const n = Number(r.data.offRampRate ?? r.data.ngnPerUsdc)
    return Number.isFinite(n) && n > 0 ? n : null
  } catch { return null }
}


/**
 * A wallet address is public, so it proves nothing. Starting a payout against a wallet, or reading its payouts, needs the signed-in
 * person whose account owns that wallet. Answers the request itself and returns false when that is not so.
 */
async function ownerOnly(req: VercelRequest, res: VercelResponse, address: string): Promise<boolean> {
  const kv = getRedis()
  const who = kv ? await getCaller(kv, req) : null
  if (!who) { fail(res, 401, 'Please sign in.'); return false }
  if (!owns(who, address)) { fail(res, 403, 'That wallet is not on your account.'); return false }
  return true
}

type IdentityCheck = (address: string, kind: 'personal' | 'business') => Promise<'verified' | 'not_verified' | 'unknown'>
let identityCheck: IdentityCheck | null = null
/** Tests only: replaces the identity check so a payout can be tried without a partner connection. */
export const setIdentityCheckForTests = (f: IdentityCheck | null) => { identityCheck = f }

export async function handleProximOfframp(req: VercelRequest, res: VercelResponse) {
  const action = String(req.query.action ?? req.body?.action ?? '')
  const body = (req.body ?? {}) as Record<string, unknown>
  const configured = proximConfigured()

  if (action === 'status') {
    return res.status(200).json({ success: true, configured, environment: proximEnvironment(), network: 'arc', minNgn: MIN_NGN(), maxUsdc: MAX_USDC() })
  }

  if (action === 'quote') {
    const usdc = num(body.amountUsdc), ngn = num(body.amountNgn)
    if (!(usdc > 0) && !(ngn > 0)) return fail(res, 400, 'Enter an amount.')
    if (!configured) return fail(res, 503, 'Bank payouts are not available right now. Please try again later.')
    const partnerRate = await payoutRate()
    const market = await marketRate()
    const rate = partnerRate ?? market
    if (!rate) return fail(res, 502, 'The exchange rate is not available right now. Please try again.')
    const amountUsdc = usdc > 0 ? usdc : ngn / rate
    const amountNgn = ngn > 0 ? ngn : usdc * rate
    res.setHeader('Cache-Control', 'no-store')
    return res.status(200).json({ success: true, rate, ...(market ? { marketRate: market } : {}), source: partnerRate ? 'partner' : 'market', at: Date.now(), amountUsdc: Number(amountUsdc.toFixed(6)), amountNgn: Math.round(amountNgn), minNgn: MIN_NGN(), maxUsdc: MAX_USDC() })
  }

  if (!configured) return fail(res, 503, 'Sending to a bank is not available right now. Please try again later.')

  if (action === 'banks') {
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
    const kv = getRedis()
    const ck = 'proxim:banks:NGN'
    if (kv) {
      const hit = await kv.get<unknown>(ck).catch(() => null)
      const list = typeof hit === 'string' ? JSON.parse(hit) : hit
      if (Array.isArray(list) && list.length) return res.status(200).json({ success: true, banks: list })
    }
    try {
      const r = await proximRequest<{ banks?: Array<{ code?: string; name?: string }> }>('/naira/banks')
      const banks = (r.data.banks ?? []).filter(b => b.code && b.name && BANK_CODE.test(b.code)).map(b => ({ name: String(b.name), code: String(b.code) })).sort((a, b) => a.name.localeCompare(b.name))
      if (banks.length === 0) return fail(res, 502, 'Could not load the bank list. Please try again.')
      if (kv) await kv.set(ck, JSON.stringify(banks), { ex: 6 * 3600 }).catch(() => undefined)
      return res.status(200).json({ success: true, banks })
    } catch (e) { return proximFail(res, e, 'Could not load the bank list. Please try again.') }
  }

  if (action === 'verify') {
    const institution = String(body.institution ?? '')
    const account = String(body.accountIdentifier ?? '')
    if (!BANK_CODE.test(institution) || !/^\d{10}$/.test(account)) return fail(res, 400, 'Enter a bank and a 10-digit account number.')
    if (!(await allow(`verify:${clientIp(req)}`, 40, 3600))) return fail(res, 429, 'Too many checks. Please wait a bit and try again.')
    try {
      const r = await proximRequest<{ accountName?: string }>('/naira/banks/resolve', { method: 'POST', body: { accountNumber: account, bankCode: institution } })
      const name = typeof r.data.accountName === 'string' ? r.data.accountName.trim() : ''
      void countLookup(institution, 'ok')
      return res.status(200).json({ success: true, accountName: name || null })
    } catch (e) {
      void countLookup(institution, lookupFault(e))
      if (e instanceof ProximError && (e.status === 400 || e.status === 404 || e.status === 422)) return fail(res, 422, 'We could not verify that account. Check the bank and account number.')
      return proximFail(res, e, 'Could not verify that account. Please try again.')
    }
  }

  // How often payouts to a bank (or to all banks) have gone through lately. Only counts, no names or accounts.
  if (action === 'rates') {
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=900')
    // Every bank with a tally, for the success rate monitor.
    if (req.query.all === '1') {
      const kv = getRedis()
      let codes: string[] = []
      try { codes = kv ? ((await kv.smembers('ramp:stat:banks')) as string[]).filter(c => BANK_CODE.test(String(c))).slice(0, 200) : [] } catch { /* no tallies yet */ }
      const banks: Record<string, { ok: number; bad: number; lookOk: number; lookBad: number }> = {}
      await Promise.all(codes.map(async c => { banks[c] = await readRate(c) }))
      return res.status(200).json({ success: true, banks, ...(await readRate('all')) })
    }
    const bank = String(req.query.institution ?? 'all')
    if (bank !== 'all' && !BANK_CODE.test(bank)) return fail(res, 400, 'Unknown bank.')
    return res.status(200).json({ success: true, ...(await readRate(bank)) })
  }

  // Which bank an account number belongs to: ONE smart-resolve call. Proxim probes the likeliest banks itself (up to `maxProbe`), and answers with the
  // verified matches (holder name and a fraud check) and, when it cannot be sure, a short list of candidate banks to choose from. Nothing is sent or saved here.
  if (action === 'detect') {
    if (req.method !== 'POST') return fail(res, 405, 'POST only')
    const account = String(body.accountIdentifier ?? '')
    if (!/^\d{10}$/.test(account)) return fail(res, 400, 'Enter a 10-digit account number.')
    if (!(await allow(`detect:${clientIp(req)}`, 60, 3600))) return fail(res, 429, 'Too many checks. Please choose the bank yourself, or wait a bit and try again.')
    try {
      const r = await proximRequest<Record<string, unknown>>('/naira/banks/smart-resolve', { method: 'POST', body: { accountNumber: account, maxProbe: SMART_RESOLVE_PROBE } })
      const found = readSmartResolve(r.data)
      for (const m of found.matches) void countLookup(m.institution, 'ok')
      return res.status(200).json({ success: true, ...found })
    } catch (e) {
      // A failed guess is never an error for the person: they choose the bank themselves (the manual lookup below runs once they do).
      if (e instanceof ProximError && e.status !== 429) console.warn(`[proxim-offramp] smart-resolve ${e.status} ${e.code}`)
      return res.status(200).json({ success: true, matches: [], candidates: [] })
    }
  }

  // Bank payouts are funded from the person's own wallet on Arc: this creates the order and returns the Arc address and exact USDC amount the wallet then
  // sends. Proxim holds no USDC for the person. (Paying from held naira in the naira account goes through /api/proxim-customer with a PIN.)
  if (action === 'create') {
    if (req.method !== 'POST') return fail(res, 405, 'POST only')
    const address = String(body.address ?? '')
    const institution = String(body.institution ?? '')
    const account = String(body.accountIdentifier ?? '')
    const memo = String(body.memo ?? '').replace(/[^\w .,'-]/g, '').slice(0, 40)
    if (!ADDR.test(address)) return fail(res, 400, 'A valid wallet address is required.')
    if (!(await ownerOnly(req, res, address))) return
    if (!BANK_CODE.test(institution) || !/^\d{10}$/.test(account)) return fail(res, 400, 'Enter a bank and a 10-digit account number.')
    const usdcIn = num(body.amountUsdc), ngnIn = num(body.amountNgn)
    if (!(usdcIn > 0) && !(ngnIn > 0)) return fail(res, 400, 'Enter an amount.')
    // A business has its own daily allowance and its own history, apart from the person's.
    const isBusiness = body.accountKind === 'business'

    // The person must have passed the identity check before NAN starts a payout. The partner does not ask for it on a wallet-funded order,
    // so NAN does. If the check cannot be read, the payout is not started (nothing is sent, and trying again is safe).
    {
      const nairaIdentity = identityCheck ?? (await import('./_proxim-customer.js')).nairaIdentity
      const idStatus = await nairaIdentity(address.toLowerCase(), isBusiness ? 'business' : 'personal')
      if (idStatus === 'not_verified') return fail(res, 403, isBusiness ? 'Finish your business check first. Then you can send money to a bank.' : 'Please verify your identity first. Then you can send money to a bank.', { code: isBusiness ? 'kyb_required' : 'kyc_required' })
      if (idStatus === 'unknown') return fail(res, 503, 'We could not check your identity status just now. Please try again in a moment.')
    }

    if (!(await allow(`create:ip:${clientIp(req)}`, 20, 3600)) || !(await allow(`create:addr:${address.toLowerCase()}`, 10, 3600))) {
      return fail(res, 429, 'Too many payouts started. Please wait a while and try again.')
    }

    // The bank name lookup and the rate are independent, so both start now and the order waits for whichever is slower, not for both in turn.
    const holderRead = proximRequest<{ accountName?: string }>('/naira/banks/resolve', { method: 'POST', body: { accountNumber: account, bankCode: institution } }).then(r => ({ r }), (e: unknown) => ({ e }))
    const rate = await payoutRate()
    if (!rate) return fail(res, 502, 'The payout rate is not available right now. Please try again.')
    // Proxim takes the amount in USDC. A naira amount is rounded UP to the cent so the receiver gets at least that much.
    const amountUsdc = usdcIn > 0 ? Math.round(usdcIn * 1e6) / 1e6 : Math.ceil((ngnIn / rate) * 100) / 100
    const estNgn = ngnIn > 0 && !(usdcIn > 0) ? ngnIn : amountUsdc * rate
    if (amountUsdc < PROXIM_MIN_USDC || estNgn < MIN_NGN()) return fail(res, 400, `The smallest payout is ₦${MIN_NGN().toLocaleString('en')}.`)
    if (amountUsdc > MAX_USDC()) return fail(res, 400, `The largest single payout is ${MAX_USDC().toLocaleString('en')} USDC.`)

    // Daily allowance per wallet
    const kv = getRedis()
    const dayKey = `ramp:day:${address.toLowerCase()}${isBusiness ? ':business' : ''}:${new Date().toISOString().slice(0, 10)}`
    const usedToday = kv ? Number(await kv.get<number>(dayKey)) || 0 : 0
    if (usedToday + amountUsdc > DAILY_USDC()) return fail(res, 429, `You can send up to ${DAILY_USDC().toLocaleString('en')} USDC to banks per day. Try a smaller amount or come back tomorrow.`)

    // Use the name the bank holds, never the one typed by the user
    let accountName = ''
    const holder = await holderRead
    if ('e' in holder) {
      const e = holder.e
      if (e instanceof ProximError && (e.status === 400 || e.status === 404 || e.status === 422)) return fail(res, 422, 'We could not verify that account. Check the bank and account number.')
      return proximFail(res, e, 'Could not verify that account. Please try again.')
    }
    accountName = typeof holder.r.data.accountName === 'string' ? holder.r.data.accountName.trim() : ''
    const typedName = String(body.accountName ?? '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 60)
    const finalName = accountName || typedName
    if (!finalName) return fail(res, 400, 'Enter the account holder name.')

    try {
      // No userId: Proxim returns an Arc address to fund, and nothing is debited from anyone's Proxim wallet.
      // NAN's fee (0.6% of the naira the bank receives, at most N15,000) rides on the order as Proxim's markup.
      const r = await withMarkup(nairaMarkupBps(estNgn), (markupBps) => proximRequest<{
        orderId?: string; mode?: string; sandbox?: boolean; status?: string
        fundingAddress?: string; fundingChain?: string; fundingAmountUsdc?: number | string; estimatedNgn?: number; rate?: number
      }>('/offramp/bank-transfer', {
        method: 'POST',
        body: { amountUsdc, bankCode: institution, accountNumber: account, accountName: finalName, narration: memo || 'NAN payout', ...(markupBps ? { markupBps } : {}) },
      }))
      const p = r.data
      const sandbox = p.sandbox === true || proximEnvironment() === 'test'
      const fundAmount = Number(p.fundingAmountUsdc)
      const bad = (why: string) => { console.warn(`[proxim-offramp] refused order ${String(p.orderId)}: ${why}`); return fail(res, 502, `The payout could not be created safely. Nothing was sent. Please try again. (${why})`, { code: 'order_refused' }) }
      if (!p.orderId || !ORDER_ID.test(p.orderId)) return bad('missing order id')
      if (p.mode !== 'awaiting_funding') return bad(`unexpected mode ${String(p.mode)}`)
      if (String(p.fundingChain ?? '').toUpperCase() !== 'ARC') return bad(`funding chain ${String(p.fundingChain)}`)
      if (!ADDR.test(String(p.fundingAddress ?? ''))) return bad('bad funding address')
      // Sandbox orders point at a burn address on purpose. A live order must never.
      if (!sandbox && isBurnAddress(String(p.fundingAddress))) return bad('funding address is a burn address')
      // The wallet will be asked to send exactly this amount, so it must be close to what the person agreed to. The partner's own price can sit a little
      // above the quote (its fee and rate on a small payout), so a small allowance is fine. Anything beyond it is refused and nothing is sent.
      if (!Number.isFinite(fundAmount) || fundAmount <= 0 || fundAmount > amountUsdc * 1.08 + 0.05) return bad(`funding amount ${String(p.fundingAmountUsdc)} vs ${amountUsdc}`)

      const orderRate = Number(p.rate) > 0 ? Number(p.rate) : rate
      const now = Date.now()
      const order: RampOrder = {
        id: p.orderId, address: address.toLowerCase(), status: String(p.status ?? 'awaiting_funding'), phase: 'awaiting_deposit',
        network: 'arc', receiveAddress: String(p.fundingAddress), validUntil: new Date(now + QUOTE_MINUTES() * 60_000).toISOString(),
        amountToTransfer: fundAmount.toFixed(6), amountUsdc: String(amountUsdc),
        naira: String(Math.round(Number(p.estimatedNgn) > 0 ? Number(p.estimatedNgn) : estNgn)), rate: String(orderRate),
        institution, bankName: String(body.bankName ?? '').slice(0, 60), accountLast4: account.slice(-4), accountName: finalName,
        paymentReference: null, sandbox, ...(isBusiness ? { kind: 'business' as const } : {}), createdAt: now, updatedAt: now,
      }
      await saveOrder(order)
      if (kv) {
        await kv.lpush(`proxim:payout:wallet:${order.address}`, order.id).catch(() => undefined)
        await kv.ltrim(`proxim:payout:wallet:${order.address}`, 0, 49).catch(() => undefined)
        // Test orders never count against the daily allowance.
        if (!sandbox) {
          await kv.incrbyfloat(dayKey, amountUsdc).catch(() => undefined)
          await kv.expire(dayKey, 60 * 60 * 36).catch(() => undefined)
        }
      }
      return res.status(200).json({ success: true, order })
    } catch (e) { return proximFail(res, e, 'The payout could not be created. Please try again.') }
  }

  if (action === 'order') {
    const id = String(req.query.id ?? ''), address = String(req.query.address ?? '').toLowerCase()
    if (!ORDER_ID.test(id) || !ADDR.test(address)) return fail(res, 400, 'id and address required')
    if (!(await ownerOnly(req, res, address))) return
    const o = await loadOrder(id)
    if (!o || o.address !== address) return fail(res, 404, 'Order not found')
    return res.status(200).json({ success: true, order: await refresh(o) })
  }

  if (action === 'orders') {
    const address = String(req.query.address ?? '').toLowerCase()
    if (!ADDR.test(address)) return fail(res, 400, 'address required')
    if (!(await ownerOnly(req, res, address))) return
    const kv = getRedis()
    if (!kv) return res.status(200).json({ success: true, orders: [] })
    const ids = (await kv.lrange<string>(`proxim:payout:wallet:${address}`, 0, 19)) ?? []
    const orders: RampOrder[] = []
    for (const id of ids) {
      const o = await loadOrder(String(id))
      if (o && o.address === address) {
        const fresh = await refresh(o)
        // Transfers finished before the success rate existed are counted the first time they are listed (each is counted once).
        await countOutcome(fresh)
        orders.push(maskedName(fresh))
      }
    }
    return res.status(200).json({ success: true, orders })
  }

  return fail(res, 400, 'Unknown action')
}

/**
 * Pays a Nigerian bank straight from a person's NAN balance (their Proxim account), with their PIN. Proxim takes the USDC from that balance
 * and pays the bank, so nothing has to be signed in a wallet. The same attempt id always means the same Idempotency-Key, so a retried tap
 * can never pay twice.
 */
export interface CustodialPayoutArgs {
  address: string
  kind?: 'personal' | 'business'
  userId: number | string
  pin: string
  institution: string
  account: string
  bankName: string
  typedName?: string
  memo?: string
  amountUsdc?: number
  amountNgn?: number
  /** Let Proxim convert held fiat to USDC when the on-chain balance is short. Proxim may answer 202 `bridge_settling` while it converts. */
  autoConvert?: boolean
  attempt: string
  /** The developer's own account pays no NAN fee (it would be a transfer to itself). */
  ownerAccount?: boolean
}
export type CustodialPayoutResult = { ok: true; order: RampOrder } | { ok: false; status: number; error: string; code?: string }

export async function createCustodialPayout(a: CustodialPayoutArgs): Promise<CustodialPayoutResult> {
  const bad = (status: number, error: string, code?: string): CustodialPayoutResult => ({ ok: false, status, error, code })
  if (!BANK_CODE.test(a.institution) || !/^\d{10}$/.test(a.account)) return bad(400, 'Enter a bank and a 10-digit account number.')
  const usdcIn = num(a.amountUsdc), ngnIn = num(a.amountNgn)
  if (!(usdcIn > 0) && !(ngnIn > 0)) return bad(400, 'Enter an amount.')
  const rate = await payoutRate()
  if (!rate) return bad(502, 'The payout rate is not available right now. Please try again.')
  const amountUsdc = usdcIn > 0 ? Math.round(usdcIn * 1e6) / 1e6 : Math.ceil((ngnIn / rate) * 100) / 100
  const estNgn = ngnIn > 0 && !(usdcIn > 0) ? ngnIn : amountUsdc * rate
  if (amountUsdc < PROXIM_MIN_USDC || estNgn < MIN_NGN()) return bad(400, `The smallest payout is ₦${MIN_NGN().toLocaleString('en')}.`)
  if (amountUsdc > MAX_USDC()) return bad(400, `The largest single payout is ${MAX_USDC().toLocaleString('en')} USDC.`)

  const kv = getRedis()
  // The business account has its own daily allowance, separate from the personal one.
  const dayKey = `ramp:day:${a.address.toLowerCase()}${a.kind === 'business' ? ':business' : ''}:${new Date().toISOString().slice(0, 10)}`
  const usedToday = kv ? Number(await kv.get<number>(dayKey)) || 0 : 0
  if (usedToday + amountUsdc > DAILY_USDC()) return bad(429, `You can send up to ${DAILY_USDC().toLocaleString('en')} USDC to banks per day. Try a smaller amount or come back tomorrow.`)

  let accountName = ''
  try {
    const r = await proximRequest<{ accountName?: string }>('/naira/banks/resolve', { method: 'POST', body: { accountNumber: a.account, bankCode: a.institution } })
    accountName = typeof r.data.accountName === 'string' ? r.data.accountName.trim() : ''
  } catch (e) {
    if (e instanceof ProximError && (e.status === 400 || e.status === 404 || e.status === 422)) return bad(422, 'We could not verify that account. Check the bank and account number.')
    if (e instanceof ProximError) return bad(e.status === 0 ? 504 : 502, 'Could not verify that account. Please try again.', e.code)
    throw e
  }
  const typed = String(a.typedName ?? '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 60)
  const finalName = accountName || typed
  if (!finalName) return bad(400, 'Enter the account holder name.')
  const memo = String(a.memo ?? '').replace(/[^\w .,'-]/g, '').slice(0, 40)

  let feeTaken = false
  try {
    // NAN's fee (0.6% of the naira the bank receives, at most N15,000) is taken FIRST, by a transfer of USDC from the person's account to NAN's account.
    // Only then is the payout sent to Proxim, with no markup (so the fee is never taken twice). The developer's own account pays none.
    if (!a.ownerAccount) {
      const feeMicro = nairaFeeMicro(estNgn, rate)
      if (!(feeMicro > 0)) return bad(502, FEE_UNAVAILABLE_MESSAGE, 'nan_fee_unavailable')
      if (!kv) return bad(503, 'Sending to a bank is temporarily unavailable. Please try again later.', 'storage_not_configured')
      await chargeFeeFirst(kv as unknown as FeeFirstKv, (body, key) => proximRequest('/transfers', { method: 'POST', body, idempotencyKey: key }), { gid: a.userId, attempt: a.attempt, feeMicro, pin: a.pin || undefined, kind: 'naira_first', fingerprint: requestFingerprint('payout', a.institution, a.account, a.amountUsdc ?? 0, a.amountNgn ?? 0) })
      feeTaken = true
    }
    const r = await proximRequest<{ orderId?: string; mode?: string; status?: string; txHash?: string; estimatedNgn?: number; rate?: number; feeUsdc?: number }>('/offramp/bank-transfer', {
      method: 'POST',
      idempotencyKey: `ngn_nan_${a.userId}_${a.attempt}`,
      body: { userId: a.userId, ...(a.pin ? { pin: a.pin } : {}), amountUsdc, bankCode: a.institution, accountNumber: a.account, accountName: finalName, narration: memo || 'NAN payout', ...(a.autoConvert === true ? { autoConvert: true } : {}) },
    })
    const p = r.data
    if (!p.orderId || !ORDER_ID.test(p.orderId)) { console.warn('[proxim-offramp] custodial payout without an order id'); return bad(502, 'We could not confirm the payout. Check History before trying again.') }
    // "awaiting_funding" means Proxim did NOT take the money from the balance (for example the PIN was not applied). Never show that as paid.
    if (p.mode === 'awaiting_funding') { console.warn(`[proxim-offramp] custodial payout ${p.orderId} came back awaiting_funding`); return bad(502, 'The payout was not taken from your balance, so nothing was sent. Please try again.') }
    const now = Date.now()
    // The money is already taken, so "waiting for a deposit" can never be right here: that state reads as processing.
    const seen = phaseOf(p.status ?? 'executed')
    const order: RampOrder = {
      id: p.orderId, address: a.address.toLowerCase(), status: String(p.status ?? 'executed'), phase: seen === 'awaiting_deposit' ? 'processing' : seen,
      network: 'arc', receiveAddress: '', validUntil: new Date(now + QUOTE_MINUTES() * 60_000).toISOString(),
      amountToTransfer: amountUsdc.toFixed(6), amountUsdc: String(amountUsdc),
      naira: String(Math.round(Number(p.estimatedNgn) > 0 ? Number(p.estimatedNgn) : estNgn)), rate: String(Number(p.rate) > 0 ? Number(p.rate) : rate),
      institution: a.institution, bankName: String(a.bankName ?? '').slice(0, 60), accountLast4: a.account.slice(-4), accountName: finalName,
      paymentReference: null, ...(a.kind === 'business' ? { kind: 'business' as const } : {}), createdAt: now, updatedAt: now,
    }
    await saveOrder(order)
    if (a.ownerAccount) await recordWaived(kv as never, 'naira_first', order.id, `Naira payout of ₦${Number(order.naira).toLocaleString('en')} from your own account`, nairaFee(Number(order.naira)))
    if (kv) {
      await kv.lpush(`proxim:payout:wallet:${order.address}`, order.id).catch(() => undefined)
      await kv.ltrim(`proxim:payout:wallet:${order.address}`, 0, 49).catch(() => undefined)
      await kv.incrbyfloat(dayKey, amountUsdc).catch(() => undefined)
      await kv.expire(dayKey, 60 * 60 * 36).catch(() => undefined)
    }
    return { ok: true, order }
  } catch (e) {
    // Proxim refused the payout (or it is still converting) after the fee was taken: nothing was sent, so the fee comes back as credit.
    if (feeTaken && e instanceof ProximError && ([400, 401, 402, 403, 404, 422].includes(e.status) || e.code === 'bridge_settling')) await creditFeeBack(kv as unknown as FeeFirstKv, a.userId, a.attempt).catch(() => undefined)
    if (e instanceof ProximError) {
      // Held fiat is still converting: nothing was sent. The screen says so and tries again shortly with a fresh attempt.
      if (e.code === 'bridge_settling') return bad(202, 'Converting your funds. This takes a few seconds.', 'bridge_settling')
      if (e.status === 422) return bad(422, `${e.message.replace(/\s*\([^)]*\)\s*$/, '')}${e.fields?.length ? ` Missing: ${e.fields.join(', ')}.` : ''}`.trim(), e.code)
      if (e.status === 429) return bad(429, 'The payment partner is busy. Please try again in a moment.', e.code)
      if (e.status === 0) return bad(504, 'The payment partner took too long to answer. Check History before trying again.', e.code)
      if (e.code !== 'invalid_api_key' && /\bpin\b/i.test(`${e.code} ${e.message}`.replace(/_/g, ' '))) return bad(403, 'That PIN is not right.', 'bad_pin')
      if (/insufficient|balance/i.test(`${e.code} ${e.message}`)) return bad(402, 'Your Nαn balance is not enough for this payout.', 'insufficient_balance')
      if (e.status === 401 || e.status === 403) { console.warn(`[proxim-offramp] ${e.status} ${e.code}: ${e.message}`); return refused(e, 'Sending to a bank') }
      return bad(e.status >= 400 && e.status < 500 ? e.status : 502, e.message || 'The payout could not be created. Please try again.', e.code)
    }
    throw e
  }
}

/**
 * Naira held for a person is paid out by where it sits (Proxim: "route by where the balance lives"):
 *   - the dedicated naira account (`nairaVaBalanceNgn`, pocket rail `naira_only`)  -> POST /naira/virtual-account/withdraw (POST /payouts/naira with preferRail naira_virtual_account only when the fee rides on it as a markup)
 *   - a held NGN global account (pocket rail `global`)                             -> POST /payouts/naira with preferRail global_held_fiat
 * Never through /offramp/bank-transfer, which spends on-chain USDC. Proxim verifies any `pin` it receives and answers 401 on a wrong one, so the
 * route is on by default. PROXIM_VA_WITHDRAW=off switches it off.
 */
export const accountWithdrawEnabled = (): boolean => process.env.PROXIM_VA_WITHDRAW !== 'off'
/** Orders paid from the naira account carry this prefix. Proxim gives no status route for them, so they are never re-read from /offramp/status. */
export const ACCOUNT_ORDER_PREFIX = 'vawd_'

/** Where a person's held naira sits: the dedicated naira account (pocket rail "naira_only", or no rail named) or a held NGN global account (rail "global"). */
async function heldNgnWhere(userId: number | string): Promise<{ va: number; global: number; known: boolean }> {
  try {
    const r = await proximRequest<Record<string, unknown>>(`/wallets/${userId}/balance`)
    let va = 0, global = 0
    const pockets = readFiatPockets(r.data.fiatBalances).filter(p => p.currency === 'NGN')
    for (const p of pockets) { if (/global/i.test(p.accountRail ?? '') && !/naira/i.test(p.accountRail ?? '')) global += p.available; else va += p.available }
    // An older reply names only the dedicated naira account's figure.
    if (!pockets.length) { const v = Number(r.data.nairaVaBalanceNgn); if (Number.isFinite(v) && v > 0) va = v }
    return { va, global, known: true }
  } catch { return { va: 0, global: 0, known: false } }
}

/**
 * A webhook about a payout from held naira (payout.completed / payout.failed / withdrawal.updated): updates our order from the event, matched by the
 * reference we stored when the payout was made. Proxim refunds a failed payout itself, so a failed order only says so.
 */
export async function applyHeldPayoutEvent(event: string, data: unknown): Promise<boolean> {
  const kv = getRedis(); if (!kv || !data || typeof data !== 'object') return false
  const d = data as Record<string, unknown>
  for (const c of [d.reference, d.withdrawalId, d.transferId, d.orderId]) {
    if ((typeof c !== 'string' && typeof c !== 'number') || !ORDER_ID.test(String(c))) continue
    const id = await kv.get<string>(`proxim:vawref:${c}`)
    if (!id) continue
    const o = await loadOrder(String(id))
    if (!o || !OPEN.includes(o.phase)) return false
    const phase: RampPhase = /failed$/.test(event) ? 'failed' : event === 'payout.completed' || event === 'offramp.completed' ? 'paid' : phaseOf(d.status) === 'awaiting_deposit' ? 'processing' : phaseOf(d.status)
    await saveOrder({ ...o, status: typeof d.status === 'string' ? d.status : event, phase, updatedAt: Date.now() })
    return true
  }
  return false
}

export interface AccountWithdrawArgs {
  /** Set on the second try, after the naira account refused a bank account that is not in the holder's name: pay from the held naira instead. */
  rail?: 'global_held_fiat'
  address: string
  kind?: 'personal' | 'business'
  userId: number | string
  pin: string
  institution: string
  account: string
  bankName: string
  typedName?: string
  memo?: string
  amountNgn: number
  attempt: string
  /** The developer's own account pays no NAN fee (it would be a transfer to itself). */
  ownerAccount?: boolean
}

export async function createAccountWithdrawal(a: AccountWithdrawArgs): Promise<CustodialPayoutResult> {
  const bad = (status: number, error: string, code?: string): CustodialPayoutResult => ({ ok: false, status, error, code })
  if (!accountWithdrawEnabled()) return bad(503, 'Paying from your naira account is not switched on yet.', 'not_enabled')
  if (!BANK_CODE.test(a.institution) || !/^\d{10}$/.test(a.account)) return bad(400, 'Enter a bank and a 10-digit account number.')
  if (!/^[A-Za-z0-9]{16,64}$/.test(a.attempt)) return bad(400, 'Please try again.')
  const amountNgn = Math.round(num(a.amountNgn))
  if (!(amountNgn > 0)) return bad(400, 'Enter an amount.')
  if (amountNgn < MIN_NGN()) return bad(400, `The smallest payout is ₦${MIN_NGN().toLocaleString('en')}.`)
  const maxNgn = envNum('RAMP_MAX_NGN', 50_000_000)
  if (amountNgn > maxNgn) return bad(400, `The largest single payout is ₦${maxNgn.toLocaleString('en')}.`)

  const kv = getRedis()
  const dayKey = `ramp:dayngn:${a.address.toLowerCase()}${a.kind === 'business' ? ':business' : ''}:${new Date().toISOString().slice(0, 10)}`
  const dailyNgn = envNum('RAMP_DAILY_NGN', 100_000_000)
  const usedToday = kv ? Number(await kv.get<number>(dayKey)) || 0 : 0
  if (usedToday + amountNgn > dailyNgn) return bad(429, `You can send up to ₦${dailyNgn.toLocaleString('en')} to banks per day. Try a smaller amount or come back tomorrow.`)

  let accountName = ''
  try {
    const r = await proximRequest<{ accountName?: string }>('/naira/banks/resolve', { method: 'POST', body: { accountNumber: a.account, bankCode: a.institution } })
    accountName = typeof r.data.accountName === 'string' ? r.data.accountName.trim() : ''
  } catch (e) {
    if (e instanceof ProximError && (e.status === 400 || e.status === 404 || e.status === 422)) return bad(422, 'We could not verify that account. Check the bank and account number.')
    if (e instanceof ProximError) return bad(e.status === 0 ? 504 : 502, 'Could not verify that account. Please try again.', e.code)
    throw e
  }
  const typed = String(a.typedName ?? '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 60)
  const finalName = accountName || typed
  if (!finalName) return bad(400, 'Enter the account holder name.')

  // Proxim does not list this route among the ones that replay a repeated Idempotency-Key, so NAN guards the attempt itself: one attempt reaches
  // Proxim once. A repeat of an attempt that finished returns its order; a repeat of one that never answered is stopped, because it may have gone through.
  if (kv) {
    const first = await kv.set(`proxim:vaw:attempt:${a.attempt}`, '1', { nx: true, ex: 60 * 60 * 24 })
    if (!first) {
      const done = await loadOrder(`${ACCOUNT_ORDER_PREFIX}${a.attempt.slice(0, 40)}`)
      if (done && done.address === a.address.toLowerCase()) return { ok: true, order: done }
      return bad(409, 'We could not confirm whether this payment went through. Check your naira balance and History before trying again.', 'check_first')
    }
  } else if (proximEnvironment() === 'live') return bad(503, 'Paying from your naira account is temporarily unavailable. Please try again later.', 'storage_not_configured')

  let heldGlobal = 0
  let feeTaken = false
  try {
    // Where does the naira sit? Proxim lists every held pocket with its rail.
    const where = await heldNgnWhere(a.userId)
    if (where.known) heldGlobal = where.global
    const have = where.va + where.global
    if (where.known && amountNgn > have) { if (kv) await kv.del(`proxim:vaw:attempt:${a.attempt}`).catch(() => undefined); return bad(402, 'Your naira balance does not hold enough for this payout.', 'insufficient_balance') }
    // One smart payout route. The rail is named from where the naira sits, never left on "auto", which could fall through to the person's USDC.
    const preferRail = a.rail ?? (where.known && amountNgn > where.va && amountNgn <= where.global ? 'global_held_fiat' : 'naira_virtual_account')
    const narration = String(a.memo ?? '').replace(/[^\w .,'#-]/g, '').slice(0, 80)
    // NAN's fee (0.6% of the naira, at most N15,000) is taken FIRST, by a transfer from the person's account to NAN's account (Proxim converts held
    // fiat to cover it). Only then is the payout sent, with no markup. If Proxim cannot cover the fee that way (the naira sits where a transfer cannot
    // reach it), the fee rides on the payout as Proxim's markup instead, and the payout stops if Proxim refuses that. The developer's own account pays none.
    let useMarkup = !a.ownerAccount
    if (!a.ownerAccount) {
      const feeMicro = nairaFeeMicro(amountNgn, (await payoutRate()) ?? 0)
      if (!(feeMicro > 0)) { if (kv) await kv.del(`proxim:vaw:attempt:${a.attempt}`).catch(() => undefined); return bad(502, FEE_UNAVAILABLE_MESSAGE, 'nan_fee_unavailable') }
      if (!kv) return bad(503, 'Paying from your naira account is temporarily unavailable. Please try again later.', 'storage_not_configured')
      try {
        await chargeFeeFirst(kv as unknown as FeeFirstKv, (body, key) => proximRequest('/transfers', { method: 'POST', body, idempotencyKey: key }), { gid: a.userId, attempt: a.attempt, feeMicro, pin: a.pin || undefined, kind: 'naira_first', fingerprint: requestFingerprint('withdraw', a.institution, a.account, amountNgn, a.rail ?? '') })
        feeTaken = true; useMarkup = false
      } catch (e) {
        if (!(e instanceof ProximError && e.status >= 400 && e.status < 500 && /insufficient|balance/i.test(`${e.code} ${e.message}`))) throw e
        console.warn('[proxim-offramp] fee transfer could not be covered from the balance; using the markup instead')
      }
    }
    // Naira that sits in the dedicated naira account is paid with POST /naira/virtual-account/withdraw, which debits only that account (it can never fall through to
    // the person's USDC). Naira held as global fiat goes through POST /payouts/naira with its rail named (ngn_nip from held fiat). When the fee has to ride on the
    // payout as Proxim's markup, only /payouts/naira carries one, so that case stays on it.
    const direct = preferRail === 'naira_virtual_account' && !useMarkup && amountNgn >= 100 && /^\d{10}$/.test(a.account)
    const send = (markupBps: number | undefined, sfx: string) => direct
      ? proximRequest<Record<string, unknown>>('/naira/virtual-account/withdraw', {
        method: 'POST',
        idempotencyKey: `vaw_nan_${a.userId}_${a.attempt}${sfx}`,
        body: { userId: a.userId, amountNgn, bankCode: a.institution, accountNumber: a.account, accountName: finalName, ...(a.bankName ? { bankName: String(a.bankName).slice(0, 60) } : {}), ...(a.pin ? { pin: a.pin } : {}), ...(narration ? { narration: narration.slice(0, 120) } : {}) },
      })
      : proximRequest<Record<string, unknown>>('/payouts/naira', {
        method: 'POST',
        idempotencyKey: `vaw_nan_${a.userId}_${a.attempt}${a.rail ? '_g' : ''}${sfx}`,
        body: { userId: a.userId, amountNgn, bankCode: a.institution, accountNumber: a.account, accountName: finalName, preferRail, ...(a.pin ? { pin: a.pin } : {}), ...(narration ? { narration } : {}), ...(markupBps ? { markupBps } : {}) },
      })
    const r = useMarkup ? await withMarkup(nairaMarkupBps(amountNgn), send) : await send(undefined, '')
    // The fee rode on the payout as Proxim's markup (the fee-first transfer could not be covered): count it, once, as an estimate.
    if (useMarkup && !a.ownerAccount && kv) { const nr = await ngnPerUsd(); if (nr) await recordFeeOnce(kv as unknown as Parameters<typeof recordFeeOnce>[0], 'naira_markup', a.attempt, Math.round((nairaFee(amountNgn) / nr) * 1e6), nairaFee(amountNgn)) }
    const p = r.data
    const inner = p.withdrawal && typeof p.withdrawal === 'object' ? p.withdrawal as Record<string, unknown> : p.payout && typeof p.payout === 'object' ? p.payout as Record<string, unknown> : p
    // A reply that says it did not work is never shown as paid.
    if (p.success === false) return bad(502, 'The payout was not accepted, so nothing was sent. Please try again.')
    const ref = [inner.reference, inner.withdrawalId, inner.transactionId, inner.id, p.reference].find((v): v is string | number => (typeof v === 'string' && v.trim() !== '') || typeof v === 'number')
    const status = typeof inner.status === 'string' ? inner.status : typeof p.status === 'string' ? p.status : 'submitted'
    const seen = phaseOf(status)
    const now = Date.now()
    const order: RampOrder = {
      // The same attempt always maps to the same id, so a replayed request overwrites its own record instead of adding a second one.
      id: `${ACCOUNT_ORDER_PREFIX}${a.attempt.slice(0, 40)}`, address: a.address.toLowerCase(), status,
      // The money has left the account, so "waiting for a deposit" can never be right: it reads as processing.
      phase: seen === 'awaiting_deposit' ? 'processing' : seen,
      network: 'ngn', receiveAddress: '', validUntil: new Date(now + QUOTE_MINUTES() * 60_000).toISOString(),
      amountToTransfer: '0', amountUsdc: '0', naira: String(amountNgn), rate: '0',
      institution: a.institution, bankName: String(a.bankName ?? '').slice(0, 60), accountLast4: a.account.slice(-4), accountName: finalName,
      paymentReference: ref !== undefined ? String(ref).slice(0, 80) : null, ...(a.kind === 'business' ? { kind: 'business' as const } : {}), createdAt: now, updatedAt: now,
    }
    await saveOrder(order)
    if (a.ownerAccount) await recordWaived(kv as never, 'naira_first', order.id, `Naira payout of ₦${amountNgn.toLocaleString('en')} from your own account`, nairaFee(amountNgn))
    if (kv && order.paymentReference) await kv.set(`proxim:vawref:${order.paymentReference}`, order.id, { ex: 60 * 60 * 24 * 30 }).catch(() => undefined)
    if (kv) {
      await kv.lpush(`proxim:payout:wallet:${order.address}`, order.id).catch(() => undefined)
      await kv.ltrim(`proxim:payout:wallet:${order.address}`, 0, 49).catch(() => undefined)
      await kv.incrbyfloat(dayKey, amountNgn).catch(() => undefined)
      await kv.expire(dayKey, 60 * 60 * 36).catch(() => undefined)
    }
    return { ok: true, order }
  } catch (e) {
    // The bank could not find the account when the partner looked it up before paying (it can come back as a 503). Nothing was sent, so it counts as a refusal.
    const notFound = e instanceof ProximError && /bank\/lookup|account not found/i.test(e.message)
    if (feeTaken && e instanceof ProximError && ((e.status >= 400 && e.status < 500 && e.status !== 429) || notFound || e.code === 'bridge_settling')) await creditFeeBack(kv as unknown as FeeFirstKv, a.userId, a.attempt).catch(() => undefined)
    if (e instanceof ProximError) {
      // Proxim answered with a refusal, so nothing was sent: the attempt is released. A timeout or a server fault keeps it held (see above).
      if (kv && ((e.status >= 400 && e.status < 500) || notFound || e.code === 'bridge_settling')) await kv.del(`proxim:vaw:attempt:${a.attempt}`).catch(() => undefined)
      if (notFound) {
        if (!a.rail && heldGlobal >= amountNgn) return createAccountWithdrawal({ ...a, rail: 'global_held_fiat' })
        return bad(422, "The bank could not find that account for a payout from your naira account. Check the bank and account number, or send from your USDC balance with Send to bank.", 'account_not_found')
      }
      if (e.code === 'bridge_settling') return bad(202, 'Converting your funds. This takes a few seconds.', 'bridge_settling')
      if (e.status === 422) return bad(422, `${e.message.replace(/\s*\([^)]*\)\s*$/, '')}${e.fields?.length ? ` Missing: ${e.fields.join(', ')}.` : ''}`.trim(), e.code)
      if (e.status === 429) return bad(429, 'The payment partner is busy. Please try again in a moment.', e.code)
      if (e.status === 0) return bad(504, 'The payment partner took too long to answer. Check your balance before trying again.', e.code)
      if (e.code !== 'invalid_api_key' && /\bpin\b/i.test(`${e.code} ${e.message}`.replace(/_/g, ' '))) return bad(403, 'That PIN is not right.', 'bad_pin')
      if (/insufficient|balance/i.test(`${e.code} ${e.message}`)) return bad(402, 'Your naira account does not hold enough for this payout.', 'insufficient_balance')
      // The naira account only pays a bank account in the holder's own name. If the money is also held as global naira, pay from that; otherwise say so.
      if (e.status === 400 && /holder'?s name|account holder|own name|your name/i.test(e.message)) {
        if (!a.rail && heldGlobal >= amountNgn) return createAccountWithdrawal({ ...a, rail: 'global_held_fiat' })
        return bad(400, "Your naira account can only pay a bank account in your own name. To pay someone else, send from your USDC balance with Send to bank.", 'own_account_only')
      }
      if (e.status === 401 || e.status === 403) { console.warn(`[proxim-offramp] withdraw ${e.status} ${e.code}: ${e.message}`); return refused(e, 'Paying from your naira account') }
      return bad(e.status >= 400 && e.status < 500 ? e.status : 502, e.message || 'The payout could not be created. Please try again.', e.code)
    }
    throw e
  }
}
