/**
 * Plain-language status for an escrow order. Every label comes from the order state read from the chain,
 * never from anything the app guesses. Delivery is not tracked by NAN, so no delivery status is shown.
 */
import { CANCEL_WINDOW_S, RELEASE_AFTER_S, orderActions, type ChainOrder } from './escrow'

export type Tone = 'blue' | 'green' | 'amber' | 'red' | 'grey'
export type Role = 'buyer' | 'seller' | 'viewer'

export interface StatusInfo {
  label: string
  tone: Tone
  /** One short sentence about what happens next, or what the person should do. */
  next: string
}

export const fmtDate = (s: number) => new Date(s * 1000).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
export const fmtDay = (s: number) => new Date(s * 1000).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' })

export function roleOf(o: ChainOrder, me?: string): Role {
  if (!me) return 'viewer'
  const m = me.toLowerCase()
  if (o.buyer.toLowerCase() === m) return 'buyer'
  if (o.merchant.toLowerCase() === m) return 'seller'
  return 'viewer'
}

export function orderStatus(o: ChainOrder, role: Role, now = Math.floor(Date.now() / 1000)): StatusInfo {
  const releaseAt = o.createdAt + RELEASE_AFTER_S
  switch (o.state) {
    case 'held':
      if (now >= releaseAt) {
        return role === 'viewer'
          ? { label: 'Ready to release', tone: 'blue', next: 'The seller can now be paid out.' }
          : { label: 'Ready to release', tone: 'blue', next: role === 'seller' ? 'You can release your payment now.' : 'The seller can be paid now. Confirm or report a problem.' }
      }
      if (role === 'buyer') return { label: 'Funds held securely', tone: 'blue', next: 'Confirm once you have your item, or report a problem.' }
      if (role === 'seller') return { label: 'Funds held securely', tone: 'blue', next: `Payment received. Waiting for the buyer to confirm. Auto-release ${fmtDate(releaseAt)}.` }
      return { label: 'Funds held securely', tone: 'blue', next: `Auto-release ${fmtDate(releaseAt)}.` }
    case 'released':
      return { label: 'Payment released', tone: 'green', next: role === 'seller' ? 'The payout was sent to your wallet.' : 'The seller has been paid. This order is complete.' }
    case 'disputed':
      return { label: 'Disputed', tone: 'red', next: 'Nαn is reviewing this order. Funds stay held until a decision.' }
    case 'refunded':
      return { label: 'Refunded', tone: 'grey', next: role === 'seller' ? 'The payment was returned to the buyer.' : 'The payment was returned to the buyer wallet.' }
    default:
      return { label: 'Not found', tone: 'grey', next: '' }
  }
}

/** True when the person has something to do right now on this order. */
export function needsAction(o: ChainOrder, me?: string, now = Math.floor(Date.now() / 1000)): boolean {
  if (!me) return false
  const a = orderActions(o, me, now)
  return a.confirm || a.release || a.refund
}

export interface Step {
  title: string
  detail: string
  state: 'done' | 'current' | 'upcoming' | 'stopped'
  at?: number
}

/** The real timeline. Only the creation time is known from the chain, so later steps show rules and deadlines, not made-up times. */
export function orderTimeline(o: ChainOrder, now = Math.floor(Date.now() / 1000)): Step[] {
  const cancelUntil = o.createdAt + CANCEL_WINDOW_S
  const releaseAt = o.createdAt + RELEASE_AFTER_S
  const held = o.state === 'held'
  const steps: Step[] = [
    { title: 'Buyer paid', detail: 'The payment was sent to the Nαn escrow contract.', state: 'done', at: o.createdAt },
    { title: 'Funds entered escrow', detail: 'Confirmed on the network. The seller cannot spend the money yet.', state: 'done', at: o.createdAt },
    {
      title: 'Delivery',
      detail: 'Buyer and seller arrange delivery between themselves. Nαn does not track delivery.',
      state: held ? 'current' : 'done',
    },
  ]
  if (o.state === 'disputed') {
    steps.push({ title: 'Problem reported', detail: 'The money stays held while Nαn reviews the order.', state: 'current' })
    steps.push({ title: 'Decision', detail: 'Nαn pays the seller or refunds the buyer. If there is no decision in time, the buyer can claim a refund.', state: 'upcoming' })
    return steps
  }
  if (o.state === 'refunded') {
    steps.push({ title: 'Refunded to buyer', detail: 'The payment was returned to the buyer.', state: 'stopped' })
    return steps
  }
  steps.push({
    title: 'Buyer confirmation',
    detail: held
      ? (now >= releaseAt ? 'The confirmation window has passed. Payment is eligible for release.' : 'The buyer confirms they got the item. This releases the payment.')
      : 'The buyer confirmed, or the release time passed.',
    state: held ? 'upcoming' : 'done',
  })
  steps.push({
    title: 'Payment released',
    detail: held ? `Paid out when the buyer confirms, or from ${fmtDate(releaseAt)} if no problem is reported.` : 'The seller was paid.',
    state: held ? 'upcoming' : 'done',
    at: held ? releaseAt : undefined,
  })
  if (held && now < cancelUntil) steps[0].detail += ` The buyer can cancel for a full refund until ${fmtDate(cancelUntil)}.`
  return steps
}
