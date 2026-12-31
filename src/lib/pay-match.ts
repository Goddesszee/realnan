/**
 * Marking a payment request or a split share as paid when the money arrives.
 *
 * Someone pays a link without an account here, so nothing on their side can tell the creator's app. The creator's app sees the money arrive in their wallet and
 * matches it to what is still open: the same amount, in the same coin, after the request was made. A payment that fits more than one open item is given to the
 * oldest, and one payment is never used twice. Nothing is marked on a guess that could be wrong in amount or coin.
 */
export interface Incoming { amount: number; token?: string; txHash?: string; timestamp: Date | string | number }
export interface OpenRequest { id: string; amount: number; currency: string; status: string; createdAt: string; creatorAddress?: string; paidTxHash?: string }
export interface OpenSplit { id: string; name: string; amount: number; status: string; paidTxHash?: string }
export interface OpenInvoice { id: string; amountDue: number; currency: string; status: string; createdAt: string; payToAddress?: string; payments?: { txHash?: string }[] }
export interface OpenGroup { id: string; title: string; currency: string; status: string; createdAt: string; creatorAddress?: string; splits: OpenSplit[] }

const COIN = (c?: string) => (c === 'EURC' ? 'EURC' : 'USDC')
const open = (s: string) => s === 'pending' || s === 'viewed'
const ms = (t: Date | string | number) => new Date(t).getTime()
const SLACK_MS = 60_000

/** The coin a request's currency is paid in: euros in EURC, everything else in USDC. */
const sameCoin = (currency: string, token?: string) => COIN(currency === 'EUR' ? 'EURC' : currency) === COIN(token)

/** Every transaction already used to mark something paid. */
export function usedHashes(requests: OpenRequest[], groups: OpenGroup[], invoices: OpenInvoice[] = []): Set<string> {
  const out = new Set<string>()
  for (const i of invoices) for (const p of i.payments ?? []) if (p.txHash) out.add(p.txHash.toLowerCase())
  for (const r of requests) if (r.paidTxHash) out.add(r.paidTxHash.toLowerCase())
  for (const g of groups) for (const s of g.splits) if (s.paidTxHash) out.add(s.paidTxHash.toLowerCase())
  return out
}

/** The open split share this payment settles, or null. */
export function matchSplit(groups: OpenGroup[], item: Incoming, used: Set<string>, own?: string): { groupId: string; splitId: string; name: string } | null {
  if (!item.txHash || used.has(item.txHash.toLowerCase())) return null
  const t = ms(item.timestamp)
  const list = [...groups].filter(g => g.status === 'active' && (!own || !g.creatorAddress || g.creatorAddress.toLowerCase() === own.toLowerCase()) && sameCoin(g.currency, item.token) && t >= ms(g.createdAt) - SLACK_MS)
    .sort((a, b) => ms(a.createdAt) - ms(b.createdAt))
  for (const g of list) {
    const s = g.splits.find(x => open(x.status) && Math.abs(x.amount - item.amount) < 0.011)
    if (s) return { groupId: g.id, splitId: s.id, name: s.name }
  }
  return null
}

/** The open payment request this payment settles, or null. A payment up to 2% short counts, because a card or a bank can take a tiny fee. */
export function matchRequest(requests: OpenRequest[], item: Incoming, used: Set<string>, own?: string): OpenRequest | null {
  if (!item.txHash || used.has(item.txHash.toLowerCase())) return null
  const t = ms(item.timestamp)
  const list = [...requests].filter(r => open(r.status) && !r.id.startsWith('inv-') && (!own || !r.creatorAddress || r.creatorAddress.toLowerCase() === own.toLowerCase())
    && sameCoin(r.currency, item.token) && t >= ms(r.createdAt) - SLACK_MS && item.amount >= r.amount * 0.98 - 0.005 && item.amount <= r.amount * 1.02 + 0.01)
    .sort((a, b) => ms(a.createdAt) - ms(b.createdAt))
  return list[0] ?? null
}

/** How far short of what is due a payment may be and still settle it. The same 2% as the server (api/_pay-tolerance.ts). */
export const SHORT_FRACTION = 0.02

/** True when `paid` is enough to settle `due`: the full amount, or up to 2% short (a card or bank can take a small fee). */
export const settles = (paid: number, due: number): boolean => due > 0 && paid >= due * (1 - SHORT_FRACTION) - 0.005

/**
 * The open invoice this payment settles, or null. It must reach the wallet the invoice was made for, in the right coin, after the invoice
 * was made, and be enough (a card fee can leave it a little short). The oldest fitting invoice gets it, and one payment is never used twice.
 * A card payer often closes the page before the money lands, so this is how the owner's app learns the invoice was paid.
 */
export function matchInvoice(invoices: OpenInvoice[], item: Incoming, used: Set<string>, own?: string): OpenInvoice | null {
  if (!item.txHash || used.has(item.txHash.toLowerCase())) return null
  const t = ms(item.timestamp)
  const list = [...invoices].filter(i => ['sent', 'viewed', 'partially_paid', 'overdue'].includes(i.status) && i.amountDue > 0
    && !!own && !!i.payToAddress && i.payToAddress.toLowerCase() === own.toLowerCase()
    && sameCoin(i.currency, item.token) && t >= ms(i.createdAt) - SLACK_MS
    && settles(item.amount, i.amountDue) && item.amount <= i.amountDue * 1.02 + 0.01)
    .sort((a, b) => ms(a.createdAt) - ms(b.createdAt))
  return list[0] ?? null
}
