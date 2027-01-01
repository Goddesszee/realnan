/**
 * business-checklist - the "get your business ready" steps shown at the top of the business account,
 * worked out from what the account already has. Pure: no network, no storage.
 */
import type { BusinessCheck } from '../hooks/useBusinessVerified'

export interface ChecklistInput {
  /** This sign-in can have a business wallet (Circle email, Google, passkey or browser wallet with an account). */
  canHaveWallet: boolean
  /** The business wallet exists. */
  hasWallet: boolean
  /** What the company check says now. */
  check: BusinessCheck
  /** At least one bank account is open for the business. */
  hasBankAccount: boolean
  /** The business has received at least one payment. */
  hasReceived: boolean
}

export interface ChecklistItem {
  id: 'pin' | 'wallet' | 'verify' | 'bank' | 'first-payment'
  title: string
  sub: string
  done: boolean
  /** Where the step is done. Absent when the step is finished or is done on this very page. */
  view?: string
}

export function buildChecklist(i: ChecklistInput): ChecklistItem[] {
  const verified = i.check === 'verified'
  const items: ChecklistItem[] = [
    { id: 'pin', title: 'Payment PIN set', sub: 'Your business has its own PIN, separate from your personal one.', done: true },
  ]
  if (i.canHaveWallet) {
    items.push({ id: 'wallet', title: 'Business wallet', sub: i.hasWallet ? 'Holds your USDC and EURC on Arc.' : 'Create the wallet that holds your USDC and EURC.', done: i.hasWallet })
  }
  items.push({
    id: 'verify', title: 'Company check',
    sub: verified ? 'Approved. Bank accounts, cards and payouts are open.' : i.check === 'pending' ? 'We are checking your company. This usually takes a short while.' : 'Add company details, one director and documents.',
    done: verified,
  })
  items.push({ id: 'bank', title: 'A bank account to get paid into', sub: i.hasBankAccount ? 'Customers can pay you by bank transfer.' : verified ? 'Open a dollar, euro, pound or naira account below.' : 'Opens once your company is approved.', done: i.hasBankAccount })
  items.push({ id: 'first-payment', title: 'Get your first payment', sub: i.hasReceived ? 'You have been paid.' : 'Send an invoice or share a payment link.', done: i.hasReceived, ...(i.hasReceived ? {} : { view: 'invoices' }) })
  return items
}

/** Whole percent of steps done, 0 to 100. */
export function checklistProgress(items: ChecklistItem[]): number {
  if (items.length === 0) return 0
  return Math.round((items.filter(i => i.done).length / items.length) * 100)
}
