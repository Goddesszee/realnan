/**
 * Ready-made messages for pay requests and split bills: the first ask, and a polite reminder.
 * Pure text helpers, so the send and remind buttons stay one tap.
 */
import type { PaymentRequest, GroupPaymentRequest, GroupPaymentSplit } from '../store/appStore'

const money = (n: number) => Number(n || 0).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const dueText = (due?: string): string => {
  if (!due) return ''
  const t = new Date(due)
  return Number.isFinite(t.getTime()) ? t.toLocaleDateString('en', { month: 'short', day: 'numeric' }) : ''
}

/** First message for a pay request. */
export function requestMessage(req: PaymentRequest): string {
  const who = req.recipientName ? `Hi ${req.recipientName}, ` : 'Hi, '
  const what = req.title ? ` for ${req.title}` : ''
  return `${who}please pay ${money(req.amount)} ${req.currency}${what}.`
}

/** Friendly nudge for a pay request that is still open. */
export function requestReminder(req: PaymentRequest): string {
  const who = req.recipientName ? `Hi ${req.recipientName}, ` : 'Hi, '
  const what = req.title ? ` (${req.title})` : ''
  const due = dueText(req.dueDate)
  return `${who}a friendly reminder about ${money(req.amount)} ${req.currency}${what}${due ? `, due ${due}` : ''}. Thank you!`
}

/** What one person in a split bill is asked to pay. */
export function splitMessage(g: GroupPaymentRequest, sp: GroupPaymentSplit): string {
  const due = dueText(g.dueDate)
  return `Hi ${sp.name}, your share of ${g.title} is ${money(sp.amount)} ${g.currency}${due ? `, due ${due}` : ''}.`
}

/** Nudge for one person who has not paid their share yet. */
export function splitReminder(g: GroupPaymentRequest, sp: GroupPaymentSplit): string {
  return `Hi ${sp.name}, a friendly reminder about your ${money(sp.amount)} ${g.currency} share of ${g.title}. Thank you!`
}

export interface SplitProgress {
  paid: number
  total: number
  paidAmount: number
  totalAmount: number
  /** 0 to 100 */
  percent: number
  unpaid: GroupPaymentSplit[]
}

/** How far a split bill is from fully paid. */
export function splitProgress(g: GroupPaymentRequest): SplitProgress {
  const paidSplits = g.splits.filter(s => s.status === 'paid')
  const paidAmount = paidSplits.reduce((s, x) => s + x.amount, 0)
  const totalAmount = g.splits.reduce((s, x) => s + x.amount, 0)
  return {
    paid: paidSplits.length,
    total: g.splits.length,
    paidAmount,
    totalAmount,
    percent: totalAmount > 0 ? Math.min(100, Math.round((paidAmount / totalAmount) * 100)) : 0,
    unpaid: g.splits.filter(s => s.status !== 'paid'),
  }
}

/** Custom split: what is left of the total after the amounts typed for other people. Rounded to the cent. */
export function splitLeft(total: number, amounts: number[]): number {
  const used = amounts.reduce((s, a) => s + (Number.isFinite(a) ? a : 0), 0)
  return Math.round((total - used) * 100) / 100
}
