/**
 * api/_txverify.ts — verify a transaction on Arc before it counts toward volume.
 *
 * The caller can claim anything; only the chain is trusted. A transaction is
 * "verified" when its receipt exists with status success AND the claimed wallet
 * (if any) actually took part in it. The counted amount is derived from the
 * USDC Transfer logs the wallet sent or received, never from the request.
 */

const ARC_CHAIN_ID = 5042
export const USDC_ARC = '0x3600000000000000000000000000000000000000' // arc-studio-allow-onchain-literal
const TRANSFER_SIG = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef' // arc-studio-allow-onchain-literal
const USDC_DECIMALS = 6
const NATIVE_TO_USDC = 10n ** 12n // native gas view is 18 decimals, ERC-20 view is 6

export const TX_HASH_RE = /^0x[0-9a-fA-F]{64}$/
const ADDR_RE = /^0x[0-9a-fA-F]{40}$/

export interface TxVerification {
  verified: boolean
  reason?: 'bad_hash' | 'not_found' | 'reverted' | 'wallet_not_in_tx' | 'rpc_error'
  /** USDC moved by/to the wallet in this tx, from chain logs. 0 when none. */
  amount: number
  from?: string
  blockNumber?: number
}

export function arcRpcUrl(): string {
  // A dedicated provider URL for this chain wins when set (needed for sustained reads once deployed; never VITE_-prefixed).
  if (process.env.RPC_URL_Arc) return process.env.RPC_URL_Arc
  const base   = process.env.RPC_PROXY_BASE_URL
  const token  = process.env.RPC_PROXY_TOKEN
  const chains = process.env.RPC_PROXY_CHAINS ?? ''
  if (base && token && chains.split(',').map(s => s.trim()).includes(String(ARC_CHAIN_ID)))
    return `${base}/api/rpc/${ARC_CHAIN_ID}?_rpc_token=${token}`
  return 'https://rpc.mainnet.arc.io' // arc-studio-allow-onchain-literal
}

export async function rpc(method: string, params: unknown[]): Promise<unknown> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const r = await fetch(arcRpcUrl(), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    const j = await r.json() as { result?: unknown; error?: { message: string } }
    if (j.error) throw new Error(j.error.message)
    return j.result
  } finally { clearTimeout(timer) }
}

interface Log { address: string; topics: string[]; data: string }
interface Receipt { status?: string; from?: string; to?: string | null; blockNumber?: string; logs?: Log[] }
interface Tx { from?: string; to?: string | null; value?: string }

const topicAddr = (t: string | undefined) => (t ? '0x' + t.slice(-40).toLowerCase() : '')

export async function verifyArcTx(hash: string, claimedWallet = ''): Promise<TxVerification> {
  if (!TX_HASH_RE.test(hash)) return { verified: false, reason: 'bad_hash', amount: 0 }
  let receipt: Receipt | null, tx: Tx | null
  try {
    ;[receipt, tx] = await Promise.all([
      rpc('eth_getTransactionReceipt', [hash]) as Promise<Receipt | null>,
      rpc('eth_getTransactionByHash', [hash]) as Promise<Tx | null>,
    ])
  } catch { return { verified: false, reason: 'rpc_error', amount: 0 } }
  if (!receipt || !tx) return { verified: false, reason: 'not_found', amount: 0 }
  if (receipt.status !== '0x1') return { verified: false, reason: 'reverted', amount: 0 }

  const from = String(receipt.from ?? tx.from ?? '').toLowerCase()
  const wallet = ADDR_RE.test(claimedWallet) ? claimedWallet.toLowerCase() : ''

  const transfers = (receipt.logs ?? [])
    .filter(l => l.address?.toLowerCase() === USDC_ARC && l.topics?.[0] === TRANSFER_SIG && l.topics.length >= 3)
    .map(l => ({ from: topicAddr(l.topics[1]), to: topicAddr(l.topics[2]), raw: BigInt(l.data && l.data !== '0x' ? l.data : '0x0') }))

  // Attribution: the claimed wallet must be a real participant of this tx.
  if (wallet) {
    const participants = new Set<string>([from, String(tx.to ?? '').toLowerCase(), ...transfers.flatMap(t => [t.from, t.to])])
    if (!participants.has(wallet)) return { verified: false, reason: 'wallet_not_in_tx', amount: 0 }
  }

  const subject = wallet || from
  const erc20 = transfers.filter(t => t.from === subject || t.to === subject).reduce((s, t) => s + t.raw, 0n)
  // Native USDC value sent by the subject. May overlap with the ERC-20 log on Arc, so take the larger, never the sum.
  let native = 0n
  try { if (from === subject && tx.value) native = BigInt(tx.value) / NATIVE_TO_USDC } catch { /* ignore */ }
  const raw = erc20 > native ? erc20 : native

  return {
    verified: true,
    amount: Number(raw) / 10 ** USDC_DECIMALS,
    from,
    blockNumber: receipt.blockNumber ? Number(receipt.blockNumber) : undefined,
  }
}

export interface PaymentToVerification {
  verified: boolean
  reason?: 'bad_hash' | 'bad_address' | 'not_found' | 'reverted' | 'no_payment_to_recipient' | 'rpc_error'
  /** USDC this transaction delivered to the recipient, from chain logs and native value. 0 when none. */
  amount: number
  from?: string
  blockNumber?: number
  /** ISO time of the block that contains the transaction. */
  at?: string
}

/**
 * Did this transaction pay `to`? Only the chain is trusted: the amount is the USDC the transaction delivered to that wallet,
 * never a number from the request. Used to prove a payment to a NAN name.
 */
export async function verifyPaymentTo(hash: string, to: string): Promise<PaymentToVerification> {
  if (!TX_HASH_RE.test(hash)) return { verified: false, reason: 'bad_hash', amount: 0 }
  if (!ADDR_RE.test(to)) return { verified: false, reason: 'bad_address', amount: 0 }
  const recipient = to.toLowerCase()
  let receipt: Receipt | null, tx: Tx | null
  try {
    ;[receipt, tx] = await Promise.all([
      rpc('eth_getTransactionReceipt', [hash]) as Promise<Receipt | null>,
      rpc('eth_getTransactionByHash', [hash]) as Promise<Tx | null>,
    ])
  } catch { return { verified: false, reason: 'rpc_error', amount: 0 } }
  if (!receipt || !tx) return { verified: false, reason: 'not_found', amount: 0 }
  if (receipt.status !== '0x1') return { verified: false, reason: 'reverted', amount: 0 }

  const from = String(receipt.from ?? tx.from ?? '').toLowerCase()
  const toRecipient = (receipt.logs ?? [])
    .filter(l => l.address?.toLowerCase() === USDC_ARC && l.topics?.[0] === TRANSFER_SIG && l.topics.length >= 3 && topicAddr(l.topics[2]) === recipient)
    .reduce((s, l) => s + BigInt(l.data && l.data !== '0x' ? l.data : '0x0'), 0n)
  // A native USDC send straight to the wallet. On Arc this can also appear as an ERC-20 log, so take the larger, never the sum.
  let native = 0n
  try { if (String(tx.to ?? '').toLowerCase() === recipient && tx.value) native = BigInt(tx.value) / NATIVE_TO_USDC } catch { /* ignore */ }
  const raw = toRecipient > native ? toRecipient : native
  if (raw <= 0n) return { verified: false, reason: 'no_payment_to_recipient', amount: 0, from }

  let at: string | undefined
  try {
    const block = await rpc('eth_getBlockByNumber', [receipt.blockNumber, false]) as { timestamp?: string } | null
    if (block?.timestamp) at = new Date(Number(BigInt(block.timestamp)) * 1000).toISOString()
  } catch { /* the time is a nice-to-have */ }

  return { verified: true, amount: Number(raw) / 10 ** USDC_DECIMALS, from, blockNumber: receipt.blockNumber ? Number(receipt.blockNumber) : undefined, at }
}
