/**
 * api/_escrow.ts — read PaywellEscrow orders from the chain on the server.
 *
 * Used to check that a problem report is about an order that really is in dispute, and to list
 * disputed orders for the admin. The contract address comes from VITE_ESCROW_ADDRESS (public).
 * Reads only; the server never signs anything.
 */
import { decodeFunctionResult, encodeFunctionData, parseAbi } from 'viem'
import { arcRpcUrl, rpc } from './_txverify.js'

const ABI = parseAbi([
  'function orders(uint256) view returns (address buyer, address merchant, uint256 amount, uint256 fee, uint256 createdAt, uint8 status)',
  'function nextOrderId() view returns (uint256)',
])

const raw = (process.env.VITE_ESCROW_ADDRESS ?? '').trim()
export const ESCROW_ADDRESS = (/^0x[0-9a-fA-F]{40}$/.test(raw) ? raw : '') as `0x${string}` | ''

export type EscrowState = 'held' | 'released' | 'disputed' | 'refunded'
const STATES: (EscrowState | 'none')[] = ['none', 'held', 'released', 'disputed', 'refunded']

export interface ChainOrder {
  id: string
  buyer: string
  merchant: string
  /** USDC, from the 6-decimal ERC-20 amount. */
  amount: number
  createdAt: number
  state: EscrowState
}

const ordersCall = (id: bigint) => encodeFunctionData({ abi: ABI, functionName: 'orders', args: [id] })

function parseOrder(id: bigint, data: string): ChainOrder | null {
  const [buyer, merchant, amount, , createdAt, status] = decodeFunctionResult({ abi: ABI, functionName: 'orders', data: data as `0x${string}` })
  const state = STATES[status] ?? 'none'
  if (state === 'none') return null
  return { id: id.toString(), buyer, merchant, amount: Number(amount) / 1e6, createdAt: Number(createdAt), state }
}

/** One order, or null when it does not exist. Throws when the network cannot be read. */
export async function readChainOrder(id: bigint): Promise<ChainOrder | null> {
  if (!ESCROW_ADDRESS) throw new Error('escrow_not_configured')
  const data = await rpc('eth_call', [{ to: ESCROW_ADDRESS, data: ordersCall(id) }, 'latest']) as string
  return parseOrder(id, data)
}

/** Orders in the newest `limit` that are currently in dispute. Uses one batched request. */
export async function readRecentDisputed(limit = 100): Promise<ChainOrder[]> {
  if (!ESCROW_ADDRESS) return []
  const nextHex = await rpc('eth_call', [{ to: ESCROW_ADDRESS, data: encodeFunctionData({ abi: ABI, functionName: 'nextOrderId' }) }, 'latest']) as string
  const next = BigInt(nextHex)
  const from = next > BigInt(limit) ? next - BigInt(limit) : 0n
  const ids: bigint[] = []
  for (let i = next - 1n; i >= from && i >= 0n; i--) ids.push(i)
  if (ids.length === 0) return []
  const body = ids.map((id, n) => ({ jsonrpc: '2.0', id: n, method: 'eth_call', params: [{ to: ESCROW_ADDRESS, data: ordersCall(id) }, 'latest'] }))
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 10_000)
  try {
    const r = await fetch(arcRpcUrl(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal })
    const rows = await r.json() as { id: number; result?: string }[]
    const out: ChainOrder[] = []
    for (const row of Array.isArray(rows) ? rows : []) {
      if (!row.result) continue
      const o = parseOrder(ids[row.id], row.result)
      if (o?.state === 'disputed') out.push(o)
    }
    return out
  } finally { clearTimeout(timer) }
}
