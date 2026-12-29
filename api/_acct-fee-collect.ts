/**
 * api/_acct-fee-collect.ts - takes the monthly fee of a non-naira account, from the three places it can come from, in this order:
 *   1. money the person paid ahead from their wallet ("Pay from my wallet"),
 *   2. the person's account at the payment partner (held money is converted to cover it),
 *   3. the next money that arrives in the account: when it is about to be moved to the wallet, any fee that is due or unpaid is taken out of it first.
 * Money normally sits in the person's wallet, not at the partner, so (3) is what keeps the fee collectable between the monthly runs.
 * An account is never dropped because a charge failed: it stays "past due" and is tried again, because the partner keeps billing Nαn for it until it is closed.
 */
import { ProximError, proximRequest } from './_proxim.js'
import { chargeFeeFirst, type FeeFirstKv } from './_nan-fee-first.js'
import { accountFeesOff } from './_acct-fee-waiver.js'
import { spendFee, type FeeKv } from './_card-fee.js'
import { ACCT_FEE_CURRENCIES, ACCT_MONTHLY_FEE_MICRO, cycleOf, isChargeDue, nextChargeAfter, saveSub, subsFor, type AcctKind, type AcctSub, type SubKv } from './_acct-fees.js'

export type ChargeOutcome = 'paid' | 'failed' | 'pending'
export interface ChargeResult {
  outcome: ChargeOutcome
  /** Micro-USDC that left the person's account at the partner for this charge. Zero when it was paid from money they paid ahead. */
  takenFromAccountMicro: number
}

type Kv = SubKv & FeeKv & FeeFirstKv

export const feeOf = (s: AcctSub): number => s.monthlyMicro ?? ACCT_MONTHLY_FEE_MICRO
/** The one attempt id of a month's fee, so the same month can never be charged twice, whichever path reaches it first. */
export const monthlyAttempt = (s: AcctSub, cycle: string): string => `acctm_${s.kind}_${s.currency}_${cycle}`

/** Takes one account's fee for one month. Paid-ahead money first, then the person's account at the partner. */
/** `accountMicro`, when known, is what the account at the partner holds: a fee it cannot cover is not asked for (the transfer would only be refused). */
export async function chargeSub(kv: Kv, s: AcctSub, cycle: string, accountMicro?: number): Promise<ChargeResult> {
  try {
    const attempt = monthlyAttempt(s, cycle)
    const spent = await spendFee(kv, s.address, attempt, 0, s.kind === 'business' ? 'business:acct' : 'acct', feeOf(s))
    if (spent.ok) return { outcome: 'paid', takenFromAccountMicro: 0 }
    if (accountMicro !== undefined && accountMicro < feeOf(s)) return { outcome: 'failed', takenFromAccountMicro: 0 }
    const r = await chargeFeeFirst(kv, (body, key) => proximRequest('/transfers', { method: 'POST', body, idempotencyKey: key }), { gid: s.gid, attempt, feeMicro: feeOf(s), kind: 'acct_monthly' })
    return { outcome: 'paid', takenFromAccountMicro: r.chargedMicro }
  } catch (e) {
    // The partner is still converting held money to cover the fee: it finishes by itself, so this is neither paid nor missed.
    if (e instanceof ProximError && e.status === 202) return { outcome: 'pending', takenFromAccountMicro: 0 }
    return { outcome: 'failed', takenFromAccountMicro: 0 }
  }
}

/** What a paid month does to the record: active again, no misses, and the next charge on the next 1st. */
export const paidRecord = (s: AcctSub, cycle: string, now: number): AcctSub => ({ ...s, status: 'active', fails: 0, lastChargedCycle: cycle, nextChargeAt: nextChargeAfter(now) })

/**
 * Called when money that arrived in a person's account is about to be moved to their wallet. Takes every fee that is due or unpaid first, as long as the
 * money covers it (a fee that does not fit is left for next time). Returns how much was taken from that money, so the caller moves the rest.
 */
export async function collectDueFees(kv: Kv, o: { gid: number | string; kind: AcctKind; availableMicro: number; now?: number }): Promise<{ takenMicro: number; paid: string[] }> {
  if (accountFeesOff()) return { takenMicro: 0, paid: [] }
  const now = o.now ?? Date.now()
  let left = Math.max(0, Math.floor(o.availableMicro))
  let takenMicro = 0
  const paid: string[] = []
  for (const s of await subsFor(kv, o.gid, o.kind, [...ACCT_FEE_CURRENCIES])) {
    if (s.status === 'closed' || !(s.status === 'past_due' || isChargeDue(s, now))) continue
    const cycle = cycleOf(s.nextChargeAt)
    if (s.lastChargedCycle === cycle) continue
    const r = await chargeSub(kv, s, cycle, left)
    if (r.outcome === 'paid') {
      // The money is already taken, so the amount is counted even if saving the record fails (the month's attempt id stops a second charge).
      await saveSub(kv, paidRecord(s, cycle, now)).catch(() => undefined)
      takenMicro += r.takenFromAccountMicro
      left -= r.takenFromAccountMicro
      paid.push(s.currency)
    }
  }
  return { takenMicro, paid }
}
