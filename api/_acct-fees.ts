/**
 * api/_acct-fees.ts - what an account outside Africa costs, and the monthly run that charges it.
 *
 *   - Opening one costs $1, paid BEFORE the account is made (from the wallet in USDC or EURC, or from held money) (api/_proxim-customer.ts, `global-account-open`).
 *   - Keeping one costs $2 a month, charged at 12:00am (Nigerian time) on the 1st. The person agrees to this when they open the account.
 *   - Two days before each charge the person is told, so they can close the account instead.
 *   - A person can close an account at any time (this stops Nαn charging for it).
 * A fee that cannot be taken never closes an account: it stays past due and is taken from the next money that arrives in it (api/_acct-fee-collect.ts),
 * because the partner keeps billing Nαn for an account until it is closed, and it has no way to close one. Only the person closing an account stops its fee.
 * African accounts (naira, Kenyan shilling, Ghana cedi, Tanzanian shilling) are not part of this: they have no opening or monthly fee.
 * Amounts are whole micro-USDC (1e-6) integers. Time is in milliseconds; Nigeria is UTC+1 all year.
 */
import { accountIsFree } from '../src/lib/account-currencies.js'

export const ACCT_OPEN_FEE_MICRO = 1_000_000
export const ACCT_MONTHLY_FEE_MICRO = 2_000_000
/** The currencies that carry the opening and monthly fees (the African ones are free). */
export const ACCT_FEE_CURRENCIES = ['USD', 'GBP', 'EUR', 'CAD', 'AED', 'MXN'] as const
/** Days of warning before a monthly charge. */
export const NOTICE_DAYS = 2
/** The time zone the 1st of the month is counted in (Nigeria, UTC+1). */
const WAT_MS = 3_600_000
const DAY_MS = 86_400_000

export type AcctKind = 'personal' | 'business'
export type SubStatus = 'active' | 'past_due' | 'closed'

/** One non-naira account that carries the monthly fee. */
export interface AcctSub {
  /** The Proxim account the fee is taken from. */
  gid: number | string
  /** The wallet it belongs to (used to tell the person). */
  address: string
  kind: AcctKind
  currency: string
  /** When the person agreed to the monthly fee. */
  agreedAt: number
  /** The monthly fee agreed, in micro-USDC: Proxim's charge for this currency plus Nαn's $0.50. Older records have none and use the $2 default. */
  monthlyMicro?: number
  /** What Proxim bills Nαn each month for this account, in micro-USDC (for the admin's view of how it is deducted). */
  proximMicro?: number
  openedAt: number
  /** The first moment the next monthly charge may run (00:00 Nigerian time on a 1st). */
  nextChargeAt: number
  status: SubStatus
  /** The month (YYYY-MM) of the charge the person was last warned about. */
  noticeFor?: string
  /** The month (YYYY-MM) last charged, so one month is never charged twice. */
  lastChargedCycle?: string
  /** Charges that could not be taken since the last good one. */
  fails?: number
  closedAt?: number
  closedReason?: 'user' | 'unpaid'
}

/** The 00:00 (Nigerian time) of the 1st of the month after `from`, as a UTC millisecond time. */
export function nextChargeAfter(from: number): number {
  const w = new Date(from + WAT_MS)
  return Date.UTC(w.getUTCFullYear(), w.getUTCMonth() + 1, 1, 0, 0, 0) - WAT_MS
}

/** The month (YYYY-MM, Nigerian time) a charge belongs to: the month that starts at `at`. */
export function cycleOf(at: number): string {
  const w = new Date(at + WAT_MS)
  return `${w.getUTCFullYear()}-${String(w.getUTCMonth() + 1).padStart(2, '0')}`
}

/** "1 February 2027" for a charge time, in Nigerian time. */
export function chargeDateText(at: number): string {
  return new Date(at + WAT_MS).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export const isChargeDue = (s: AcctSub, now: number) => s.status !== 'closed' && now >= s.nextChargeAt
/** True from two days before the charge until it runs, once per month. */
export const isNoticeDue = (s: AcctSub, now: number) =>
  s.status !== 'closed' && now < s.nextChargeAt && now >= s.nextChargeAt - NOTICE_DAYS * DAY_MS && s.noticeFor !== cycleOf(s.nextChargeAt)

/** A new subscription, as made when the account opens. The first monthly charge is on the next 1st. */
export function newSub(a: { gid: number | string; address: string; kind: AcctKind; currency: string; now?: number; monthlyMicro?: number; proximMicro?: number }): AcctSub {
  const now = a.now ?? Date.now()
  return { gid: a.gid, address: a.address.toLowerCase(), kind: a.kind, currency: a.currency.toUpperCase(), agreedAt: now, openedAt: now, nextChargeAt: nextChargeAfter(now), status: 'active', ...(a.monthlyMicro ? { monthlyMicro: a.monthlyMicro } : {}), ...(a.proximMicro ? { proximMicro: a.proximMicro } : {}) }
}

// ── storage ─────────────────────────────────────────────────────────────────

/** The slice of Redis this needs. */
export interface SubKv {
  get: <T = unknown>(k: string) => Promise<T | null>
  set: (k: string, v: unknown, o?: { nx?: boolean; ex?: number }) => Promise<unknown>
  sadd: (k: string, ...v: string[]) => Promise<number>
  smembers: <T = string>(k: string) => Promise<T[]>
}
const INDEX = 'acctsub:index'
const subKey = (gid: number | string, currency: string, kind: AcctKind) => `acctsub:${kind}:${gid}:${currency.toUpperCase()}`
const read = (raw: unknown): AcctSub | null => {
  if (!raw) return null
  try { return (typeof raw === 'string' ? JSON.parse(raw) : raw) as AcctSub } catch { return null }
}

export async function getSub(kv: SubKv, gid: number | string, currency: string, kind: AcctKind): Promise<AcctSub | null> {
  return read(await kv.get<unknown>(subKey(gid, currency, kind)))
}
export async function saveSub(kv: SubKv, s: AcctSub): Promise<void> {
  await kv.set(subKey(s.gid, s.currency, s.kind), JSON.stringify(s))
  await kv.sadd(INDEX, `${s.kind}:${s.gid}:${s.currency}`)
}
/** The person's accounts that carry the monthly fee (closed ones included, marked as closed). */
export async function subsFor(kv: SubKv, gid: number | string, kind: AcctKind, currencies: string[]): Promise<AcctSub[]> {
  const out: AcctSub[] = []
  for (const c of currencies) { const s = await getSub(kv, gid, c, kind); if (s) out.push(s) }
  return out
}
export async function allSubs(kv: SubKv): Promise<AcctSub[]> {
  const ids = await kv.smembers<string>(INDEX).catch(() => [] as string[])
  const out: AcctSub[] = []
  for (const id of ids) {
    const [kind, gid, currency] = id.split(':')
    if ((kind !== 'personal' && kind !== 'business') || !gid || !currency) continue
    const s = await getSub(kv, /^-?\d+$/.test(gid) ? Number(gid) : gid, currency, kind)
    if (s) out.push(s)
  }
  return out
}
export async function closeSub(kv: SubKv, s: AcctSub, reason: 'user' | 'unpaid', now = Date.now()): Promise<AcctSub> {
  const closed: AcctSub = { ...s, status: 'closed', closedAt: now, closedReason: reason }
  await saveSub(kv, closed)
  return closed
}

// ── the monthly run ─────────────────────────────────────────────────────────

export interface RunDeps {
  kv: SubKv
  now: number
  /** Takes the monthly fee for one account. 'paid'; 'failed' when the money could not be taken (nothing was taken); 'pending' while a conversion is still settling (try again next pass, never close). */
  charge: (s: AcctSub, cycle: string) => Promise<'paid' | 'failed' | 'pending'>
  /** Tells the person. Never throws. */
  notify: (s: AcctSub, kind: 'notice' | 'charged' | 'failed' | 'closed') => Promise<void>
  /** True while account fees are switched off: nothing is warned about or charged, and a month that comes due is skipped (never charged later). */
  feesOff?: boolean
}
export interface RunResult { notified: number; charged: number; failed: number; closed: number }

/**
 * One pass over every account: warns the ones due in two days and charges the ones due now. An account that cannot be charged is never closed for it:
 * it stays past due and is tried again on the next pass.
 */
export async function runAcctFees(d: RunDeps): Promise<RunResult> {
  const r: RunResult = { notified: 0, charged: 0, failed: 0, closed: 0 }
  for (const s of await allSubs(d.kv)) {
    // African accounts are free: one that was set up with a monthly fee before is never charged or warned about.
    if (accountIsFree(s.currency)) continue
    if (d.feesOff) {
      if (s.status !== 'closed' && isChargeDue(s, d.now)) await saveSub(d.kv, { ...s, status: 'active', fails: 0, nextChargeAt: nextChargeAfter(d.now) }).catch(() => undefined)
      continue
    }
    try {
      if (isChargeDue(s, d.now)) {
        const cycle = cycleOf(s.nextChargeAt)
        if (s.lastChargedCycle === cycle) { await saveSub(d.kv, { ...s, nextChargeAt: nextChargeAfter(d.now), status: 'active' }); continue }
        const outcome = await d.charge(s, cycle)
        if (outcome === 'pending') continue
        if (outcome === 'paid') {
          await saveSub(d.kv, { ...s, status: 'active', fails: 0, lastChargedCycle: cycle, nextChargeAt: nextChargeAfter(d.now) })
          r.charged++
          await d.notify(s, 'charged')
          continue
        }
        r.failed++
        // Stays past due and is tried again on every pass, and taken from the next money that arrives. Told on the first miss and then once a week, not every day.
        await saveSub(d.kv, { ...s, status: 'past_due', fails: (s.fails ?? 0) + 1 })
        if ((s.fails ?? 0) % 7 === 0) await d.notify(s, 'failed')
      } else if (isNoticeDue(s, d.now)) {
        await saveSub(d.kv, { ...s, noticeFor: cycleOf(s.nextChargeAt) })
        r.notified++
        await d.notify(s, 'notice')
      }
    } catch { /* one account never stops the others; it is tried again on the next pass */ }
  }
  return r
}
