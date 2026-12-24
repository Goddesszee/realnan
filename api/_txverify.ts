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

export interface ArrivalResult extends PaymentToVerification { txHash?: string }

/** The widest block range one filtered log read covers. 5000 worked and 20000 was refused when measured. */
const ARRIVAL_CHUNK = 5000
const ARRIVAL_CHUNKS = 4

/**
 * Looks for a USDC payment to `to` of at least `minUsdc` that arrived after `sinceMs`. Used for card and cross-chain
 * payments, where the payer has no Arc transaction hash to paste. It proves that money arrived, not who sent it.
 * Reads at most ARRIVAL_CHUNK * ARRIVAL_CHUNKS blocks back, so an old payment will not be found.
 */
export async function findRecentPaymentTo(to: string, minUsdc: number, sinceMs: number): Promise<ArrivalResult> {
  if (!ADDR_RE.test(to)) return { verified: false, reason: 'bad_address', amount: 0 }
  const recipient = to.toLowerCase()
  try {
    const hexNum = (v: string) => Number(BigInt(v))
    const head = hexNum(await rpc('eth_blockNumber', []) as string)
    const oldest = Math.max(1, head - ARRIVAL_CHUNK * ARRIVAL_CHUNKS + 1)
    // Work out roughly how many blocks ago `sinceMs` was, from the real block times.
    const [headBlock, oldBlock] = await Promise.all([
      rpc('eth_getBlockByNumber', ['0x' + head.toString(16), false]) as Promise<{ timestamp?: string } | null>,
      rpc('eth_getBlockByNumber', ['0x' + oldest.toString(16), false]) as Promise<{ timestamp?: string } | null>,
    ])
    const tHead = headBlock?.timestamp ? hexNum(headBlock.timestamp) : 0
    const tOld = oldBlock?.timestamp ? hexNum(oldBlock.timestamp) : 0
    const secPerBlock = head > oldest && tHead > tOld ? (tHead - tOld) / (head - oldest) : 0.5
    const blocksBack = Math.ceil(Math.max(0, tHead - sinceMs / 1000) / secPerBlock) + 30
    const startBlock = Math.max(oldest, head - blocksBack)

    const topicTo = '0x' + recipient.slice(2).padStart(64, '0')
    let best: { block: number; idx: number; hash: string; from: string; raw: bigint } | null = null
    for (let hi = head; hi >= startBlock && !best; hi -= ARRIVAL_CHUNK) {
      const lo = Math.max(startBlock, hi - ARRIVAL_CHUNK + 1)
      const logs = await rpc('eth_getLogs', [{ fromBlock: '0x' + lo.toString(16), toBlock: '0x' + hi.toString(16), address: USDC_ARC, topics: [TRANSFER_SIG, null, topicTo] }]) as (Log & { transactionHash: string; blockNumber: string; logIndex?: string })[]
      for (const l of logs) {
        const raw = BigInt(l.data && l.data !== '0x' ? l.data : '0x0')
        const from = topicAddr(l.topics[1])
        if (from === recipient || Number(raw) / 10 ** USDC_DECIMALS < minUsdc) continue
        const block = hexNum(l.blockNumber), idx = l.logIndex ? hexNum(l.logIndex) : 0
        if (!best || block > best.block || (block === best.block && idx > best.idx)) best = { block, idx, hash: l.transactionHash, from, raw }
      }
    }
    if (!best) return { verified: false, reason: 'not_found', amount: 0 }
    const block = await rpc('eth_getBlockByNumber', ['0x' + best.block.toString(16), false]) as { timestamp?: string } | null
    const at = block?.timestamp ? new Date(hexNum(block.timestamp) * 1000).toISOString() : undefined
    return { verified: true, amount: Number(best.raw) / 10 ** USDC_DECIMALS, from: best.from, blockNumber: best.block, at, txHash: best.hash }
  } catch { return { verified: false, reason: 'rpc_error', amount: 0 } }
}

export interface UsdcTransferVerification {
  ok: boolean
  reason?: 'bad_hash' | 'bad_address' | 'not_found' | 'reverted' | 'no_transfer' | 'rpc_error'
  /** USDC (6 decimals, whole units of 1e-6) that `from` sent to `to` in this transaction, from the chain's Transfer logs. */
  micro: bigint
  /** Unix seconds of the block that holds the transaction, 0 when it could not be read. */
  blockTime: number
}

/**
 * Did `from` send USDC to `to` in this transaction? Only the chain is trusted. The payer is the `from` of the ERC-20 Transfer log
 * (so a smart wallet or a Circle wallet is found, even though a bundler or relayer sent the transaction itself), and the amount
 * is the sum of those logs, never a number from the request.
 */
export async function verifyUsdcTransfer(hash: string, from: string, to: string): Promise<UsdcTransferVerification> {
  const none = (reason: UsdcTransferVerification['reason']): UsdcTransferVerification => ({ ok: false, reason, micro: 0n, blockTime: 0 })
  if (!TX_HASH_RE.test(hash)) return none('bad_hash')
  if (!ADDR_RE.test(from) || !ADDR_RE.test(to)) return none('bad_address')
  let receipt: Receipt | null
  try { receipt = await rpc('eth_getTransactionReceipt', [hash]) as Receipt | null } catch { return none('rpc_error') }
  if (!receipt) return none('not_found')
  if (receipt.status !== '0x1') return none('reverted')
  const payer = from.toLowerCase(), payee = to.toLowerCase()
  const micro = (receipt.logs ?? [])
    .filter(l => l.address?.toLowerCase() === USDC_ARC && l.topics?.[0] === TRANSFER_SIG && l.topics.length >= 3 && topicAddr(l.topics[1]) === payer && topicAddr(l.topics[2]) === payee)
    .reduce((s, l) => s + BigInt(l.data && l.data !== '0x' ? l.data : '0x0'), 0n)
  if (micro <= 0n) return none('no_transfer')
  let blockTime = 0
  try {
    const block = await rpc('eth_getBlockByNumber', [receipt.blockNumber, false]) as { timestamp?: string } | null
    if (block?.timestamp) blockTime = Number(BigInt(block.timestamp))
  } catch { return none('rpc_error') }
  if (!blockTime) return none('rpc_error')
  return { ok: true, micro, blockTime }
}
