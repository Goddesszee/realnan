/**
 * Money in motion: everything that is on its way to or from a person's accounts, in plain words, for the Balance page.
 *
 *   clearing    a bank transfer Proxim has but has not released yet (`fiatBalances[].pending`)
 *   converting  held money Proxim is turning into USDC (`pendingConversions[]`)
 *   review      a conversion the bank is checking
 *   action      a conversion waiting for the person's reply to a compliance request
 *   sending     a payout that has left the account but is not confirmed yet
 *   refund      money Proxim gave back (a failed payout, a reversed withdrawal, a card refund)
 *
 * Clearing and converting money is already part of the Unified balance (it is counted as "Arriving"), and a refund is already back in the balance:
 * this list explains the total, it never adds to it.
 */

export type MotionKind = 'clearing' | 'converting' | 'review' | 'action' | 'sending' | 'refund'
export interface MotionItem {
  id: string
  kind: MotionKind
  /** The account it belongs to (NGN, USD, EUR, ...). */
  code: string
  /** In the account's own currency, when known. */
  amount?: number
  title: string
  text: string
  at?: string
  /** wait: still moving. act: the person must do something. done: finished (a refund). */
  tone: 'wait' | 'act' | 'done'
}

export interface MotionInput {
  fiatBalances?: Array<{ currency: string; pending: number }>
  conversions?: Array<{ currency: string; amountMajor?: number; amountUsd?: number; status?: string; inReview: boolean; actionNeeded: boolean; rfiDescription?: string }>
  transactions?: Array<{ id: string; code: string; kind: 'credit' | 'debit'; amount: number; status: string; note?: string; at: string }>
  refunds?: Array<{ code: string; amount: number; what: 'payout' | 'withdrawal' | 'card'; at: string; ref: string; merchant?: string }>
  now?: number
}

const DAY = 86_400_000
/** A refund stays in the list this long, a payout in flight this long (an older "pending" row is stale, not in flight). */
const REFUND_DAYS = 14
const FLIGHT_DAYS = 3
const PENDING = /pend|process|initiat|queue|await|wait|hold|review|submitted|in[_ ]?progress/i
const REFUNDED = /refund|revers/i

export const money = (code: string, n: number) => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' }).format(n) } catch { return `${n.toFixed(2)} ${code}` } }
const ageDays = (at: string, now: number) => { const t = Date.parse(at); return Number.isFinite(t) ? (now - t) / DAY : Infinity }
const acct = (code: string) => (code === 'NGN' ? 'naira' : code)

export function buildMotion(i: MotionInput): MotionItem[] {
  const now = i.now ?? Date.now()
  const out: MotionItem[] = []

  for (const c of i.conversions ?? []) {
    const code = String(c.currency || '').toUpperCase()
    if (!/^[A-Z]{3}$/.test(code)) continue
    const amount = Number(c.amountMajor) > 0 ? Number(c.amountMajor) : undefined
    const shown = amount ? money(code, amount) : `${acct(code)} money`
    if (c.actionNeeded) out.push({ id: `act:${code}:${amount ?? ''}`, kind: 'action', code, amount, title: `${shown} needs your reply`, text: `${c.rfiDescription ? `${c.rfiDescription} ` : ''}The bank asked for more information before it can turn this into USDC. Open the account to answer.`, tone: 'act' })
    else if (c.inReview) out.push({ id: `rev:${code}:${amount ?? ''}`, kind: 'review', code, amount, title: `${shown} is being checked`, text: 'The bank is checking this conversion. It finishes by itself, usually within a few hours.', tone: 'wait' })
    else out.push({ id: `conv:${code}:${amount ?? ''}`, kind: 'converting', code, amount, title: `${shown} is turning into USDC`, text: `It leaves your account now and reaches your wallet in about a minute.${code === 'NGN' ? '' : ' Nαn\'s 3% fee is taken from it as it converts.'}`, tone: 'wait' })
  }

  for (const p of i.fiatBalances ?? []) {
    const code = String(p.currency || '').toUpperCase()
    if (/^[A-Z]{3}$/.test(code) && p.pending > 0) out.push({ id: `clear:${code}`, kind: 'clearing', code, amount: p.pending, title: `${money(code, p.pending)} is still clearing`, text: `The bank has the transfer but has not released it yet. It joins your ${acct(code)} balance as soon as it does.`, tone: 'wait' })
  }

  for (const t of i.transactions ?? []) {
    if (t.kind !== 'debit' || !PENDING.test(t.status) || ageDays(t.at, now) > FLIGHT_DAYS || !(t.amount > 0)) continue
    out.push({ id: `send:${t.id}`, kind: 'sending', code: t.code, amount: t.amount, title: `${money(t.code, t.amount)} is on its way`, text: t.note ? `${t.note}. It has left your ${acct(t.code)} account and is not confirmed yet. If it fails, it comes straight back.` : `It has left your ${acct(t.code)} account and is not confirmed yet. If it fails, it comes straight back.`, at: t.at, tone: 'wait' })
  }

  const seen = new Set<string>()
  const refund = (code: string, amount: number, at: string, text: string, id: string) => {
    if (ageDays(at, now) > REFUND_DAYS || !(amount > 0)) return
    // The same refund can arrive from the event and from the bank history: it is listed once.
    const sig = `${code}|${amount.toFixed(2)}|${at.slice(0, 10)}`
    if (seen.has(sig)) return
    seen.add(sig)
    out.push({ id, kind: 'refund', code, amount, title: `${money(code, amount)} refunded`, text, at, tone: 'done' })
  }
  for (const r of i.refunds ?? []) {
    const what = r.what === 'card' ? `A card purchase${r.merchant ? ` at ${r.merchant}` : ''} was returned` : r.what === 'withdrawal' ? 'A withdrawal that did not go through was returned' : 'A payout that did not go through was returned'
    refund(r.code, r.amount, r.at, `${what} to your ${acct(r.code)} account. It is already in your balance.`, `ref:${r.ref}`)
  }
  for (const t of i.transactions ?? []) {
    if (t.kind === 'credit' && (REFUNDED.test(t.status) || REFUNDED.test(t.note ?? ''))) refund(t.code, t.amount, t.at, `Returned to your ${acct(t.code)} account. It is already in your balance.`, `reftx:${t.id}`)
  }
  return out
}

/** The items that belong to one account. */
export const motionFor = (items: MotionItem[], code: string) => items.filter(x => x.code === code)
/** What is still moving (refunds are finished, so they are not counted). */
export const movingCount = (items: MotionItem[]) => items.filter(x => x.tone !== 'done').length
/** Whether anything waits for the person. */
export const needsAnswer = (items: MotionItem[]) => items.some(x => x.tone === 'act')
