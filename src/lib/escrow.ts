/**
 * Sell safely: helpers for the PaywellEscrow contract.
 *
 * The buyer pays into escrow, and the seller is paid when the buyer confirms, or automatically after the
 * dispute window. The contract address comes from VITE_ESCROW_ADDRESS. Until a mainnet deployment is set there,
 * the feature shows as unavailable and nothing is sent.
 */
import { arcTransport } from './arc-rpc'
import { createPublicClient, formatUnits, parseAbi, parseEventLogs, parseUnits, type PublicClient } from 'viem'
import { requireChain } from '@/onchain-facts'

const ARC_ID = 5042
export const USDC_DECIMALS = 6

const raw = ((import.meta.env.VITE_ESCROW_ADDRESS as string | undefined) ?? '').trim()
export const ESCROW_ADDRESS = (/^0x[0-9a-fA-F]{40}$/.test(raw) ? raw : '') as `0x${string}` | ''
export const escrowEnabled = ESCROW_ADDRESS !== ''

export const ESCROW_ABI = parseAbi([
  'function createOrder(address merchant, uint256 amount) returns (uint256 orderId)',
  'function confirmOrder(uint256 orderId)',
  'function disputeOrder(uint256 orderId)',
  'function cancelOrder(uint256 orderId)',
  'function releaseAfterTimeout(uint256 orderId)',
  'function claimRefundAfterDisputeTimeout(uint256 orderId)',
  'function resolveDisputeToMerchant(uint256 orderId)',
  'function resolveDisputeToBuyer(uint256 orderId)',
  'function claim()',
  'function claimTo(address to)',
  'function claimable(address) view returns (uint256)',
  'function owner() view returns (address)',
  'function nextOrderId() view returns (uint256)',
  'function orders(uint256) view returns (address buyer, address merchant, uint256 amount, uint256 fee, uint256 createdAt, uint8 status)',
  'event OrderCreated(uint256 indexed orderId, address indexed buyer, address indexed merchant, uint256 amount, uint256 fee, uint256 createdAt)',
])

/** Fee the contract keeps from the seller's payout (FEE_BPS = 100). Shown to sellers before they create a link. */
export const ESCROW_FEE_PERCENT = 1

/** Timings from the contract. */
export const CANCEL_WINDOW_S = 60 * 60
export const RELEASE_AFTER_S = 3 * 24 * 60 * 60
export const REFUND_AFTER_DISPUTE_S = CANCEL_WINDOW_S + 14 * 24 * 60 * 60

export type OrderState = 'none' | 'held' | 'released' | 'disputed' | 'refunded'
const STATES: OrderState[] = ['none', 'held', 'released', 'disputed', 'refunded']

export interface ChainOrder {
  id: bigint
  buyer: string
  merchant: string
  amount: bigint
  fee: bigint
  createdAt: number
  state: OrderState
}

let client: PublicClient | null = null
export function escrowClient(): PublicClient {
  if (client) return client
  const chain = requireChain(ARC_ID)
  client = createPublicClient({
    chain: {
      id: ARC_ID,
      name: chain.name,
      nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: chain.nativeCurrency.decimals },
      rpcUrls: { default: { http: [chain.rpcUrls[0]] } },
    },
    // Batch so reading many orders is one request, not one per order.
    transport: arcTransport(),
  })
  return client
}

export async function readOrder(id: bigint): Promise<ChainOrder | null> {
  if (!ESCROW_ADDRESS) return null
  const r = await escrowClient().readContract({ address: ESCROW_ADDRESS, abi: ESCROW_ABI, functionName: 'orders', args: [id] })
  const [buyer, merchant, amount, fee, createdAt, status] = r
  if (status === 0) return null
  return { id, buyer, merchant, amount, fee, createdAt: Number(createdAt), state: STATES[status] ?? 'none' }
}

/** How many of the newest orders the app reads when it builds a list. Older orders can still be found by number. */
export const RECENT_ORDER_WINDOW = 100

/** The number the next order will get, so every order so far has a lower number. */
export async function readNextOrderId(): Promise<bigint> {
  if (!ESCROW_ADDRESS) return 0n
  return escrowClient().readContract({ address: ESCROW_ADDRESS, abi: ESCROW_ABI, functionName: 'nextOrderId' })
}

/**
 * Payments waiting for this wallet to claim (6 decimals), or null when the escrow contract has no claim step.
 * Newer escrow contracts credit sellers and fees instead of sending them, so a seller collects with one tap.
 */
export async function readClaimable(address: string): Promise<bigint | null> {
  if (!ESCROW_ADDRESS) return null
  try { return await escrowClient().readContract({ address: ESCROW_ADDRESS, abi: ESCROW_ABI, functionName: 'claimable', args: [address as `0x${string}`] }) } catch { return null }
}

/** The wallet allowed to rule on disputes. */
export async function readOwner(): Promise<string | null> {
  if (!ESCROW_ADDRESS) return null
  return escrowClient().readContract({ address: ESCROW_ADDRESS, abi: ESCROW_ABI, functionName: 'owner' })
}

/** Orders numbered from `from` up to (not including) `to`, newest first. Throws if the network cannot be read. */
export async function readOrders(from: bigint, to: bigint): Promise<ChainOrder[]> {
  if (!ESCROW_ADDRESS || to <= from) return []
  const ids: bigint[] = []
  for (let i = to - 1n; i >= from; i--) ids.push(i)
  const rows = await Promise.all(ids.map(readOrder))
  return rows.filter((o): o is ChainOrder => o !== null)
}

/** The newest orders and the number the next order will get, read straight from the chain. */
export async function readRecentOrdersWithNext(limit = RECENT_ORDER_WINDOW): Promise<{ orders: ChainOrder[]; next: bigint }> {
  let lastError: unknown
  // The public network endpoint can drop a request now and then, so try a few times before giving up.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const next = await readNextOrderId()
      const from = next > BigInt(limit) ? next - BigInt(limit) : 0n
      return { orders: await readOrders(from, next), next }
    } catch (e) {
      lastError = e
      await new Promise(r => setTimeout(r, 800 * (attempt + 1)))
    }
  }
  throw lastError
}

/** The newest orders, read straight from the chain, so a list is the same on every device. */
export async function readRecentOrders(limit = RECENT_ORDER_WINDOW): Promise<ChainOrder[]> {
  return (await readRecentOrdersWithNext(limit)).orders
}

/** Combines a list with newer reads of its orders. Newest first, at most `limit` orders. */
export function mergeOrders(previous: ChainOrder[], updates: ChainOrder[], limit = RECENT_ORDER_WINDOW): ChainOrder[] {
  const byId = new Map(previous.map(o => [o.id.toString(), o]))
  for (const o of updates) byId.set(o.id.toString(), o)
  return [...byId.values()].sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0)).slice(0, limit)
}

/**
 * Brings a loaded list up to date reading far less than a full reload: only orders created since `lastNext`,
 * and orders that can still change (held or disputed). Released and refunded orders are final, so they are kept as they are.
 */
export async function refreshOrders(previous: ChainOrder[], lastNext: bigint, limit = RECENT_ORDER_WINDOW): Promise<{ orders: ChainOrder[]; next: bigint }> {
  const next = await readNextOrderId()
  const created = await readOrders(lastNext, next)
  const open = previous.filter(o => o.state === 'held' || o.state === 'disputed')
  const reread = (await Promise.all(open.map(o => readOrder(o.id)))).filter((o): o is ChainOrder => o !== null)
  return { orders: mergeOrders(previous, [...created, ...reread], limit), next }
}

/** A short, readable reason for a failed network read. */
export function readFailureReason(e: unknown): string {
  const m = e as { shortMessage?: string; message?: string } | null
  return String(m?.shortMessage ?? m?.message ?? 'unknown error').split('\n')[0].slice(0, 90)
}

/** The order number created by a transaction, read from its receipt. */
export async function orderIdFromTx(hash: `0x${string}`): Promise<bigint | null> {
  const receipt = await escrowClient().waitForTransactionReceipt({ hash, timeout: 90_000 })
  const logs = parseEventLogs({ abi: ESCROW_ABI, eventName: 'OrderCreated', logs: receipt.logs })
  return logs[0]?.args.orderId ?? null
}

export const toUnits = (amount: string) => parseUnits(amount, USDC_DECIMALS)
export const fromUnits = (v: bigint) => formatUnits(v, USDC_DECIMALS)
export const money = (v: bigint) => Number(fromUnits(v)).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// ── Sale link: who is selling, how much, for what. Public details only, never a secret. ──
/** `n` is the price the seller typed in naira, when they priced in naira. The USDC amount `a` is what is charged. */
/** `x` is an optional short description and `v` optional delivery information, both public text the seller typed. */
export interface SaleLink { m: string; a: string; d: string; n?: number; x?: string; v?: string }

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64url = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))

export function encodeSale(s: SaleLink): string { return b64url(JSON.stringify(s)) }
export function decodeSale(payload: string): SaleLink | null {
  try {
    const o = JSON.parse(unb64url(payload)) as Partial<SaleLink>
    if (!o.m || !/^0x[0-9a-fA-F]{40}$/.test(o.m)) return null
    const amt = Number(o.a)
    if (!Number.isFinite(amt) || amt <= 0 || amt > 1_000_000) return null
    const n = Number(o.n)
    const x = String(o.x ?? '').slice(0, 240)
    const v = String(o.v ?? '').slice(0, 160)
    return { m: o.m, a: String(o.a), d: String(o.d ?? '').slice(0, 80), ...(Number.isFinite(n) && n > 0 && n < 1e12 ? { n } : {}), ...(x ? { x } : {}), ...(v ? { v } : {}) }
  } catch { return null }
}

/** The order reference people see and quote, for example NAN-000012. It always maps back to the order number on the contract. */
export const orderRef = (id: string | bigint) => `NAN-${id.toString().padStart(6, '0')}`

/** Reads what someone typed: "NAN-000012", "nan 12", "#12" or just "12". Returns the order number, or null. */
export function parseOrderRef(input: string): string | null {
  const m = input.trim().replace(/^#/, '').match(/^(?:nan[\s-]*)?(\d{1,12})$/i)
  return m ? BigInt(m[1]).toString() : null
}

/** The public link a buyer opens to pay for an item. */
export const saleUrl = (s: SaleLink) => `${window.location.origin}/?safe=${encodeSale(s)}`
/** A link to one order, so a buyer can come back to it from any device. */
export const orderUrl = (id: string | bigint) => `${window.location.origin}/?order=${id.toString()}`

// ── The buyer's own list of protected purchases, kept on this device ──
export interface BookEntry { id: string; merchant: string; amount: string; note: string; hash: string; at: number }
const bookKey = (a: string) => `nan_safe_orders_${a.toLowerCase()}`
export function readBook(address: string): BookEntry[] {
  try { return JSON.parse(localStorage.getItem(bookKey(address)) ?? '[]') as BookEntry[] } catch { return [] }
}
export function addToBook(address: string, e: BookEntry) {
  try { localStorage.setItem(bookKey(address), JSON.stringify([e, ...readBook(address).filter(x => x.id !== e.id)].slice(0, 100))) } catch { /* ignore */ }
}

/** What the person can do with an order right now. */
export function orderActions(o: ChainOrder, me: string, now = Math.floor(Date.now() / 1000)) {
  const mine = o.buyer.toLowerCase() === me.toLowerCase()
  const seller = o.merchant.toLowerCase() === me.toLowerCase()
  return {
    confirm: mine && o.state === 'held',
    dispute: mine && o.state === 'held',
    cancel: mine && o.state === 'held' && now < o.createdAt + CANCEL_WINDOW_S,
    release: o.state === 'held' && now >= o.createdAt + RELEASE_AFTER_S && (mine || seller),
    refund: mine && o.state === 'disputed' && now >= o.createdAt + REFUND_AFTER_DISPUTE_S,
    releaseAt: o.createdAt + RELEASE_AFTER_S,
    cancelUntil: o.createdAt + CANCEL_WINDOW_S,
    refundAt: o.createdAt + REFUND_AFTER_DISPUTE_S,
  }
}
