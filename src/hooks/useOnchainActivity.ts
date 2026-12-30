import { createPublicClient, parseAbiItem, formatUnits } from 'viem'
import { arcTransport } from '../lib/arc-rpc'
import { getUsdc, requireChain } from '@/onchain-facts'
import { ActivityItem } from '../store/appStore'

const ARC_ID = 5042
/** EURC on Arc mainnet. Same address the wallet and portfolio use. */
const EURC_ARC = '0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1' as `0x${string}`
/** Safety net only: new transfers are normally noticed within a few seconds by the watcher below. */
export const ACTIVITY_POLL_INTERVAL = 12_000

// ── Public client (module-level singleton, recreated only when needed) ────────
let _client: ReturnType<typeof createPublicClient> | null = null
function getClient() {
  if (_client) return _client
  const chain = requireChain(ARC_ID)
  _client = createPublicClient({
    chain: {
      id: ARC_ID,
      name: chain.name,
      nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: chain.nativeCurrency.decimals },
      rpcUrls: { default: { http: [chain.rpcUrls[0]] } },
    },
    transport: arcTransport(),
  })
  return _client
}

type TransferLog = { address: string; args: { from?: string; to?: string; value?: bigint }; blockNumber: bigint | null; transactionHash: string | null; logIndex: number | null }

/** Turns raw Transfer logs into activity entries, with the real time of each block. */
async function itemsFromLogs(client: ReturnType<typeof getClient>, sentLogs: TransferLog[], receivedLogs: TransferLog[], decimals: number): Promise<{ sentItems: ActivityItem[]; receivedItems: ActivityItem[] }> {
  const eurcAddr = EURC_ARC.toLowerCase()
  const blockNums = [...new Set([...sentLogs, ...receivedLogs].map(l => l.blockNumber).filter(Boolean))] as bigint[]
  const blockTimestamps = new Map<bigint, Date>()
  await Promise.all(
    blockNums.map(async (bn) => {
      try {
        const block = await client.getBlock({ blockNumber: bn })
        blockTimestamps.set(bn, new Date(Number(block.timestamp) * 1000))
      } catch {
        blockTimestamps.set(bn, new Date())
      }
    }),
  )
  const chain = requireChain(ARC_ID)
  const toItem = (log: TransferLog, isIn: boolean): ActivityItem => {
    const val = log.args.value ?? 0n
    const token: 'USDC' | 'EURC' = log.address.toLowerCase() === eurcAddr ? 'EURC' : 'USDC'
    const amount = parseFloat(formatUnits(val, token === 'EURC' ? 6 : decimals))
    const counterparty = isIn ? log.args.from : log.args.to
    const ts = log.blockNumber ? (blockTimestamps.get(log.blockNumber) ?? new Date()) : new Date()
    return {
      id: log.transactionHash ?? `${log.blockNumber}-${log.logIndex}`,
      type: isIn ? 'received' : 'sent',
      description: isIn ? `Received ${token}` : `Sent ${token}`,
      token,
      amount,
      sign: isIn ? '+' : '-',
      timestamp: ts,
      status: 'confirmed',
      // The whole address: the list shortens it for display, and a name can only be looked up from the whole address.
      counterparty: counterparty ?? undefined,
      txHash: log.transactionHash ?? undefined,
      chain: chain.name,
    }
  }
  return { sentItems: sentLogs.map(l => toItem(l, false)), receivedItems: receivedLogs.map(l => toItem(l, true)) }
}

// ── Older history, read a little at a time ───────────────────────────────────
const BACKFILL_DAYS_BLOCKS = 5_184_000n // about 30 days
const BACKFILL_PAGES_PER_RUN = 24
const FIRST_SCAN_BLOCKS = 172_800n

/** Reads the next stretch of older payments (newest first) and remembers how far back it has got, so a long history fills in over a few minutes without hammering the network. */
export async function fetchOlderActivity(address: string): Promise<{ items: ActivityItem[]; done: boolean }> {
  const usdc = getUsdc(ARC_ID)
  if (!usdc) return { items: [], done: true }
  const client = getClient()
  const addr = address.toLowerCase() as `0x${string}`
  const key = `nan_activity_back_${addr}`
  const latest = await client.getBlockNumber()
  const floor = latest > BACKFILL_DAYS_BLOCKS ? latest - BACKFILL_DAYS_BLOCKS : 0n
  let back: bigint
  try { const saved = localStorage.getItem(key); back = saved ? BigInt(saved) : (latest > FIRST_SCAN_BLOCKS ? latest - FIRST_SCAN_BLOCKS : 0n) } catch { back = latest > FIRST_SCAN_BLOCKS ? latest - FIRST_SCAN_BLOCKS : 0n }
  if (back <= floor) return { items: [], done: true }
  const transferEvent = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)')
  const PAGE = 4_000n
  const sentLogs: TransferLog[] = [], receivedLogs: TransferLog[] = []
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
  let low = back
  for (let n = 0; n < BACKFILL_PAGES_PER_RUN && low > floor; n++) {
    const toBlock = low - 1n
    const fromBlock = toBlock - PAGE + 1n > floor ? toBlock - PAGE + 1n : floor
    let ok = false
    for (let attempt = 0; attempt < 4 && !ok; attempt++) {
      try {
        const [s, r] = await Promise.all([
          client.getLogs({ address: [usdc.address as `0x${string}`, EURC_ARC], event: transferEvent, args: { from: addr }, fromBlock, toBlock }),
          client.getLogs({ address: [usdc.address as `0x${string}`, EURC_ARC], event: transferEvent, args: { to: addr }, fromBlock, toBlock }),
        ])
        sentLogs.push(...(s as TransferLog[])); receivedLogs.push(...(r as TransferLog[]))
        ok = true
      } catch { await sleep(1000 * (attempt + 1)) }
    }
    if (!ok) break
    low = fromBlock
    await sleep(120)
  }
  // Only the pages that were read count: a page that failed is tried again next time.
  try { localStorage.setItem(key, low.toString()) } catch { /* ignore */ }
  const { sentItems, receivedItems } = await itemsFromLogs(client, sentLogs, receivedLogs, usdc.decimals)
  return { items: [...sentItems, ...receivedItems], done: low <= floor }
}

// ── Fetch onchain USDC transfers for an address ───────────────────────────────
export async function fetchOnchainActivity(
  address: string,
  /** Set of txHashes already seen — mutated in place to add new ones. */
  seenSet: Set<string>,
  /** True on the very first call: seeds seenSet without firing onNewReceived. */
  isFirst: boolean,
  /** True when the store already holds activity, so a saved scan position can be trusted. */
  resume = false,
): Promise<{ items: ActivityItem[]; newReceived: ActivityItem[] }> {
  const usdc = getUsdc(ARC_ID)
  if (!usdc) throw new Error('USDC not found for Arc')

  const client = getClient()
  const addr = address.toLowerCase() as `0x${string}`
  const usdcAddr = usdc.address as `0x${string}`
  const tokenAddrs = [usdcAddr, EURC_ARC]
  const decimals = usdc.decimals

  const latest = await client.getBlockNumber()

  // Arc produces about two blocks a second and its RPC rejects wide log ranges, so history is scanned in
  // pages. A first scan covers the last day; after that only the blocks since the last scan are read,
  // up to three days back, so money received while the app was closed is still found.
  const PAGE_SIZE = 4_000n
  const FIRST_LOOKBACK = 172_800n // about 24 hours
  const MAX_LOOKBACK = 518_400n // about 3 days
  const cursorKey = `nan_activity_cursor2_${addr}`
  let cursor: bigint | null = null
  try {
    const saved = resume ? localStorage.getItem(cursorKey) : null
    cursor = saved ? BigInt(saved) : null
  } catch { /* ignore */ }
  const floor = latest > MAX_LOOKBACK ? latest - MAX_LOOKBACK : 0n
  let startBlock = cursor !== null ? cursor + 1n : (latest > FIRST_LOOKBACK ? latest - FIRST_LOOKBACK : 0n)
  if (startBlock < floor) startBlock = floor
  const transferEvent = parseAbiItem(
    'event Transfer(address indexed from, address indexed to, uint256 value)',
  )

  const sentLogs: TransferLog[] = []
  const receivedLogs: TransferLog[] = []

  const pages: { fromBlock: bigint; toBlock: bigint }[] = []
  for (let to = latest; to >= startBlock; to -= PAGE_SIZE) {
    const from = to - PAGE_SIZE + 1n > startBlock ? to - PAGE_SIZE + 1n : startBlock
    pages.push({ fromBlock: from, toBlock: to })
  }
  let allPagesRead = true
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
  // Pages are read one at a time, newest first, and a rate-limited page is retried after a short wait.
  for (const { fromBlock, toBlock } of pages) {
    let ok = false
    for (let attempt = 0; attempt < 6 && !ok; attempt++) {
      try {
        const [s, r] = await Promise.all([
          client.getLogs({ address: tokenAddrs, event: transferEvent, args: { from: addr }, fromBlock, toBlock }),
          client.getLogs({ address: tokenAddrs, event: transferEvent, args: { to: addr },   fromBlock, toBlock }),
        ])
        sentLogs.push(...(s as TransferLog[]))
        receivedLogs.push(...(r as TransferLog[]))
        ok = true
      } catch {
        await sleep(1000 * (attempt + 1))
      }
    }
    if (!ok) { allPagesRead = false; break }
    if (pages.length > 1) await sleep(120)
  }
  // Only move the saved position forward when every page was read, so a failed page is retried next time.
  if (allPagesRead) {
    try { localStorage.setItem(cursorKey, latest.toString()) } catch { /* ignore */ }
  }

  const { sentItems, receivedItems } = await itemsFromLogs(client, sentLogs, receivedLogs, decimals)
  const newReceived: ActivityItem[] = []

  for (const item of receivedItems) {
    const key = item.txHash ?? item.id
    if (!isFirst && !seenSet.has(key)) {
      newReceived.push(item)
    }
    seenSet.add(key)
  }

  // Seed sent hashes on first run too (so old sent txs don't fire notifications)
  if (isFirst) {
    for (const log of sentLogs) {
      const key = log.transactionHash ?? `${log.blockNumber}-${log.logIndex}`
      seenSet.add(key)
    }
  }

  const items = [
    ...sentItems,
    ...receivedItems,
  ].sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())

  return { items, newReceived }
}

/**
 * Older entries kept only a shortened address ("0x3A68…2372"), which no name can be found from. This reads the whole address back from the
 * transaction itself, so they show the person's name too. Returns the full address for each entry id it could recover.
 */
export async function recoverCounterparties(items: Array<{ id: string; txHash?: string; counterparty?: string; sign: '+' | '-'; token?: string }>, own: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  const usdc = getUsdc(ARC_ID)
  if (!usdc) return out
  const client = getClient()
  const me = own.toLowerCase()
  const tokens = [usdc.address.toLowerCase(), EURC_ARC.toLowerCase()]
  for (const it of items.slice(0, 15)) {
    const cp = it.counterparty ?? ''
    const m = /^(0x[0-9a-fA-F]{4})…([0-9a-fA-F]{4})$/.exec(cp)
    if (!m || !it.txHash) continue
    try {
      const receipt = await client.getTransactionReceipt({ hash: it.txHash as `0x${string}` })
      for (const log of receipt.logs) {
        if (!tokens.includes(log.address.toLowerCase()) || log.topics.length < 3) continue
        const from = `0x${String(log.topics[1]).slice(26)}`.toLowerCase()
        const to = `0x${String(log.topics[2]).slice(26)}`.toLowerCase()
        const other = it.sign === '+' ? (to === me ? from : '') : (from === me ? to : '')
        if (other && other.startsWith(m[1].toLowerCase()) && other.endsWith(m[2].toLowerCase())) { out[it.id] = other; break }
      }
    } catch { /* the next scan tries again */ }
  }
  return out
}


/**
 * Tells you within a few seconds when USDC or EURC moves in or out of this address on Arc.
 * Reads only new transfers (one small request every 3 seconds) and stops while the app is hidden.
 * Returns a function that stops the watcher.
 */
export function watchArcTransfers(address: string, onChange: () => void): () => void {
  const usdc = getUsdc(ARC_ID)
  if (!usdc) return () => undefined
  const client = getClient()
  const addr = address.toLowerCase() as `0x${string}`
  const event = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)')
  const tokens = [usdc.address as `0x${string}`, EURC_ARC]
  let stops: (() => void)[] = []

  const start = () => {
    if (stops.length) return
    const base = { address: tokens, event, pollingInterval: 3_000, onLogs: () => onChange() } as const
    stops = [
      client.watchEvent({ ...base, args: { to: addr } }),
      client.watchEvent({ ...base, args: { from: addr } }),
    ]
  }
  const stop = () => { stops.forEach(s => s()); stops = [] }
  const onVisibility = () => {
    if (document.visibilityState === 'visible') { start(); onChange() } else stop()
  }

  if (document.visibilityState === 'visible') start()
  document.addEventListener('visibilitychange', onVisibility)
  return () => { document.removeEventListener('visibilitychange', onVisibility); stop() }
}
