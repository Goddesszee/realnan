/**
 * usePortfolioBalances
 *
 * Aggregates USDC, EURC, and USDT balances across every NAN-supported mainnet
 * chain, converts them to USD using live FX rates, and returns a clean portfolio
 * summary with Gateway deduplication.
 *
 * Gateway deduplication rule:
 *   - Gateway balance represents USDC that has already been deposited FROM one
 *     of the supported chains. It is NOT an additional asset — it is the same
 *     underlying USDC re-counted via Circle's unified pool.
 *   - We expose it separately as "available via Gateway" without adding it to
 *     the portfolio total.
 */

import { rpcCandidates } from '../lib/arc-rpc'
import { BALANCES_REFRESH_EVENT } from '../lib/balance-refresh'
import { useMemo, useEffect, useState, useCallback } from 'react'
import { useReadContracts } from 'wagmi'
import { erc20Abi } from 'viem'
import { ONCHAIN_CHAINS } from '../onchain-facts'
import { useFxRates } from './useFxRates'

// ── Direct RPC reads — works for ALL user types, no wallet required ───────────
// keccak256("balanceOf(address)")[0..4] = 0x70a08231
function balanceOfCalldata(address: string): string {
  return '0x70a08231' + '000000000000000000000000' + address.slice(2).toLowerCase()
}

/** A public node that stops answering must not hold up the whole balance, so every read gives up after this long. */
const READ_TIMEOUT_MS = 6_000

/** fetch that gives up after `ms` (works on older phone browsers that lack AbortSignal.timeout). */
async function fetchWithTimeout(url: string, init: RequestInit, ms = READ_TIMEOUT_MS): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try { return await fetch(url, { ...init, signal: ctrl.signal }) } finally { clearTimeout(timer) }
}

/** Returns null when the read failed, so a failed read is never mistaken for a zero balance. */
async function ethCallDirect(rpc: string, to: string, data: string): Promise<bigint | null> {
  // Arc has several public endpoints: when one is busy or silent, the next one answers.
  for (const url of rpcCandidates(rpc)) {
    try {
      const res = await fetchWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }),
      })
      if (!res.ok) continue
      const json = await res.json() as { result?: string; error?: unknown }
      if (json.error) continue
      const hex = json.result
      if (!hex || hex === '0x' || hex === '0x0') return 0n
      return BigInt(hex)
    } catch { /* try the next endpoint */ }
  }
  return null
}

/** One entry per (chainId, symbol) pair we want to read directly */
interface DirectCall {
  chainId: number
  chainName: string
  symbol: 'USDC' | 'EURC' | 'USDT'
  rpc: string
  contractAddress: string
}

/** Result keyed as `${chainId}:${symbol}` */
type DirectResults = Record<string, bigint | null>

/** Reads every chain at once. `onEach` is called the moment a chain answers, so the balance fills in as results arrive instead of waiting for the slowest chain. */
async function fetchAllBalancesDirect(
  address: string,
  calls: DirectCall[],
  onEach?: (key: string, value: bigint | null) => void,
): Promise<DirectResults> {
  const out: DirectResults = {}
  await Promise.all(calls.map(async c => {
    const val = await ethCallDirect(c.rpc, c.contractAddress, balanceOfCalldata(address)).catch(() => null)
    const key = `${c.chainId}:${c.symbol}`
    out[key] = val
    onEach?.(key, val)
  }))
  return out
}

// ── Supported chains for NAN (must have USDC) ────────────────────────────────
export const PORTFOLIO_CHAINS = ONCHAIN_CHAINS.filter(
  (c) => !c.isTestnet && !!c.usdc,
)

// ── EURC mainnet addresses (verified from Circle docs) ───────────────────────
// Source: https://developers.circle.com/stablecoins/eurc-contract-addresses.md
const EURC_BY_CHAIN: Record<number, `0x${string}`> = {
  5042:  '0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1', // Arc mainnet
  1:     '0x1aBaEA1f7C830bD89Acc67eC4af516284b1bC33c', // Ethereum mainnet
  8453:  '0x60a3E35Cc302bFA44Cb288Bc5a4F316Fdb1adb42', // Base mainnet
  43114: '0xC891EB4cbdEFf6e073e859e987815Ed1505c2ACD', // Avalanche mainnet
  480:   '0x1C60ba0A0eD1019e8Eb035E6daF4155A5cE2380B', // World Chain mainnet
}

// USDT — not widely deployed on Circle-supported chains; left empty so we
// never show a 0.00 placeholder for a non-existent contract.
const USDT_BY_CHAIN: Record<number, `0x${string}`> = {}

export interface TokenPosition {
  symbol: 'USDC' | 'EURC' | 'USDT'
  chainId: number
  chainName: string
  /** Human-readable quantity, e.g. "12.50" */
  quantity: string
  /** USD value, e.g. "13.62" */
  usdValue: string
  /** Raw bigint from the contract */
  raw: bigint
  /** Whether the RPC call succeeded */
  status: 'confirmed' | 'pending' | 'unavailable'
}

export interface NetworkSummary {
  chainId: number
  chainName: string
  /** Explorer base URL */
  explorerBase: string
  /** Total USD value of all tokens on this chain */
  totalUsd: string
  positions: TokenPosition[]
  hasBalance: boolean
}

export interface PortfolioSummary {
  /**
   * Total portfolio USD value.
   * = Arc USDC (ERC-20) + Arc EURC (converted to USD) + all non-Arc chain balances.
   * Arc is counted via byToken (which is Arc-only for USDC/EURC since those cards
   * show Arc balances), plus nonArcTotalUsd for every other supported chain.
   * Gateway is excluded — it is the same underlying USDC, not an additional asset.
   */
  totalUsd: string
  /** Total USDC quantity across all chains */
  totalUsdc: string
  /** Total EURC quantity across all chains */
  totalEurc: string
  /** Total USDT quantity across all chains */
  totalUsdt: string
  /** Per-chain summaries, sorted: chains with balances first */
  networks: NetworkSummary[]
  /**
   * Per-token roll-up scoped to Arc only.
   * Used by the USDC and EURC home-screen cards.
   */
  byToken: Record<'USDC' | 'EURC' | 'USDT', { quantity: string; usdValue: string }>
  /**
   * Total USD value held on non-Arc chains (all tokens).
   * Used by the Cross-chain card so it doesn't double-count what's already
   * shown in the USDC and EURC cards (which display Arc balances).
   */
  nonArcTotalUsd: string
  /** Number of non-Arc chains that have at least one non-zero balance */
  nonArcNetworksWithBalance: number
  /** Gateway unified USDC balance (NOT added to totalUsd — same underlying funds) */
  gatewayAvailable: string
  gatewayPending: string
  /** ISO timestamp of last successful balance refresh */
  lastUpdated: Date | null
  isLoading: boolean
  /** EUR/USD rate used for EURC conversion */
  eurUsdRate: number
  /** When the FX rate was last fetched */
  fxUpdatedAt: Date | null
  /** Manually re-fetch everything */
  refetch: () => void
}

const GATEWAY_API = 'https://gateway-api.circle.com/v1'

async function fetchGatewayBalance(address: string): Promise<{ available: string; pending: string }> {
  try {
    const res = await fetchWithTimeout(`${GATEWAY_API}/balances`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: 'USDC', sources: [{ depositor: address }] }),
    })
    if (!res.ok) return { available: '0', pending: '0' }
    const json = await res.json() as { balances?: { balance?: string; pendingBatch?: string }[] }
    let available = 0; let pending = 0
    for (const b of json.balances ?? []) {
      available += parseFloat(b.balance ?? '0')
      pending   += parseFloat(b.pendingBatch ?? '0')
    }
    return { available: available.toFixed(6), pending: pending.toFixed(6) }
  } catch {
    return { available: '0', pending: '0' }
  }
}

// ── Keep the total steady ─────────────────────────────────────────────────────
// A balance that dips and recovers looks like lost money. Two things used to cause that: a read that failed or was
// rate limited counted as zero, and the euro rate counted as zero while it refreshed. So the last good reading of
// each balance is remembered and used when a new read fails, and the euro rate only moves when it really changes.
const lastGoodKey = (address: string) => `nan_last_balances_${address.toLowerCase()}`
function readLastGood(address: string | undefined): Record<string, string> {
  if (!address) return {}
  try { return JSON.parse(localStorage.getItem(lastGoodKey(address)) ?? '{}') as Record<string, string> } catch { return {} }
}
function writeLastGood(address: string, fresh: Record<string, bigint>) {
  try {
    const merged = { ...readLastGood(address) }
    for (const [k, v] of Object.entries(fresh)) merged[k] = v.toString()
    localStorage.setItem(lastGoodKey(address), JSON.stringify(merged))
  } catch { /* ignore */ }
}

const EUR_RATE_KEY = 'nan_eur_usd'
/** The euro rate to value EURC with: the saved one, replaced only when the live rate differs by more than 0.5%. */
function useStableEurRate(live: number): number {
  const [stable, setStable] = useState<number>(() => { try { return Number(localStorage.getItem(EUR_RATE_KEY)) || 0 } catch { return 0 } })
  useEffect(() => {
    if (!live) return
    if (!stable || Math.abs(live - stable) / stable > 0.005) {
      // oxlint-disable-next-line react/set-state-in-effect -- adopts the new rate only after it moves past the threshold
      setStable(live)
      try { localStorage.setItem(EUR_RATE_KEY, String(live)) } catch { /* ignore */ }
    }
  }, [live, stable])
  return stable || live
}

export function usePortfolioBalances(address: string | undefined): PortfolioSummary {
  const { rates: fxRates, updatedAt: fxUpdatedAt, refetch: refetchFx } = useFxRates()
  const liveEur = fxRates['EUR'] ? 1 / fxRates['EUR'] : 0

  // ── Build contract call list: USDC + EURC on every supported chain ─────────
  const contracts = useMemo(() => {
    if (!address) return []
    const calls: {
      address: `0x${string}`; abi: typeof erc20Abi
      functionName: 'balanceOf'; args: [`0x${string}`]
      chainId: number
      _meta: { symbol: 'USDC' | 'EURC' | 'USDT'; chainId: number; chainName: string }
    }[] = []

    for (const chain of PORTFOLIO_CHAINS) {
      // USDC
      calls.push({
        address: chain.usdc!.address as `0x${string}`,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [address as `0x${string}`],
        chainId: chain.chainId,
        _meta: { symbol: 'USDC', chainId: chain.chainId, chainName: chain.name },
      })
      // EURC (only chains where it's deployed)
      if (EURC_BY_CHAIN[chain.chainId]) {
        calls.push({
          address: EURC_BY_CHAIN[chain.chainId],
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: [address as `0x${string}`],
          chainId: chain.chainId,
          _meta: { symbol: 'EURC', chainId: chain.chainId, chainName: chain.name },
        })
      }
      // USDT (only chains where it's deployed)
      if (USDT_BY_CHAIN[chain.chainId]) {
        calls.push({
          address: USDT_BY_CHAIN[chain.chainId],
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: [address as `0x${string}`],
          chainId: chain.chainId,
          _meta: { symbol: 'USDT', chainId: chain.chainId, chainName: chain.name },
        })
      }
    }
    return calls
  }, [address])

  const { data, isLoading: contractsLoading, refetch: refetchContracts } = useReadContracts({
    contracts,
    query: {
      enabled: !!address && contracts.length > 0,
      refetchInterval: 8_000,
    },
  })

  // ── Direct RPC reads for ALL chains — works for every user type ──────────
  // Build the call list from PORTFOLIO_CHAINS + EURC_BY_CHAIN so we cover
  // every chain without a wagmi connection requirement.
  const directCalls = useMemo<DirectCall[]>(() => {
    return PORTFOLIO_CHAINS.flatMap(chain => {
      const rpc = chain.rpcUrls[0]
      if (!rpc) return []
      const calls: DirectCall[] = []
      if (chain.usdc) {
        calls.push({ chainId: chain.chainId, chainName: chain.name, symbol: 'USDC', rpc, contractAddress: chain.usdc.address })
      }
      if (EURC_BY_CHAIN[chain.chainId]) {
        calls.push({ chainId: chain.chainId, chainName: chain.name, symbol: 'EURC', rpc, contractAddress: EURC_BY_CHAIN[chain.chainId] })
      }
      return calls
    })
  }, [])

  const [directResults, setDirectResults] = useState<DirectResults>({})
  const [directLoading, setDirectLoading] = useState(true)

  const fetchDirect = useCallback(async () => {
    if (!address || directCalls.length === 0) return
    setDirectLoading(true)
    // A chain that answered with a real number is shown straight away; one that failed never overwrites a number already on screen.
    const results = await fetchAllBalancesDirect(address, directCalls, (key, value) => {
      if (value !== null) { setDirectResults(prev => ({ ...prev, [key]: value })); setDirectLoading(false) }
    })
    setDirectResults(prev => ({ ...prev, ...results }))
    setDirectLoading(false)
  }, [address, directCalls])

  /* oxlint-disable react(set-state-in-effect) */
  useEffect(() => {
    void fetchDirect()
    // Nobody is looking at a hidden tab, so it does not keep reading every chain in the background.
    const id = setInterval(() => { if (document.visibilityState === 'visible') void fetchDirect() }, 12_000)
    return () => clearInterval(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchDirect])
  /* oxlint-enable react(set-state-in-effect) */

  // Read the balances again the moment money moves (or the app comes back into view), not on the next timer.
  useEffect(() => {
    const now = () => { void refetchContracts(); void fetchDirect() }
    const onVisible = () => { if (document.visibilityState === 'visible') now() }
    window.addEventListener(BALANCES_REFRESH_EVENT, now)
    document.addEventListener('visibilitychange', onVisible)
    return () => { window.removeEventListener(BALANCES_REFRESH_EVENT, now); document.removeEventListener('visibilitychange', onVisible) }
  }, [refetchContracts, fetchDirect])

  // ── Gateway balance ───────────────────────────────────────────────────────
  const [gatewayAvailable, setGatewayAvailable] = useState('0')
  const [gatewayPending,   setGatewayPending]   = useState('0')
  const [lastUpdated, setLastUpdated]            = useState<Date | null>(null)

  const fetchGateway = useCallback(async () => {
    if (!address) return
    const gw = await fetchGatewayBalance(address)
    setGatewayAvailable(gw.available)
    setGatewayPending(gw.pending)
  }, [address])

  /* oxlint-disable react(set-state-in-effect) */
  useEffect(() => {
    void fetchGateway()
    const id = setInterval(() => { if (document.visibilityState === 'visible') void fetchGateway() }, 60_000)
    return () => clearInterval(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchGateway])
  /* oxlint-enable react(set-state-in-effect) */

  // ── Mark last update when contracts data arrives ───────────────────────────
  /* oxlint-disable react(set-state-in-effect) */
  useEffect(() => {
    if (!contractsLoading && data) setLastUpdated(new Date())
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractsLoading, data])
  /* oxlint-enable react(set-state-in-effect) */

  // ── EUR→USD rate (EURC 1:1 EUR by design) ────────────────────────────────
  // usdPerEur = how many USD does 1 EUR buy (from useFxRates)
  // Use 0 while FX is loading so EURC contributes $0 until we have a real rate.
  // This prevents the total from silently inflating by ~8.7% if the fallback
  // 1.09 rate was baked in before the live rate arrived.
  const eurRate = useStableEurRate(liveEur)

  // ── Build positions ───────────────────────────────────────────────────────
  const positions: TokenPosition[] = useMemo(() => {
    const lastGood = readLastGood(address)
    return contracts.map((c, i) => {
      const result = data?.[i]
      const ok  = result?.status === 'success'
      const key = `${c._meta.chainId}:${c._meta.symbol}`
      const direct = directResults[key]
      let read: bigint | null = ok ? (result.result) : null
      // If wagmi returned 0 or failed, fill in from the direct RPC result
      if (typeof direct === 'bigint' && (read === null || (read === 0n && direct > 0n))) read = direct
      // A failed read keeps the last good balance instead of dropping to zero.
      const remembered = lastGood[key] !== undefined ? BigInt(lastGood[key]) : null
      const raw = read ?? remembered ?? 0n

      const qty = Number(raw) / 1e6
      const usd = c._meta.symbol === 'EURC'
        ? qty * eurRate
        : qty * 1 // USDC and USDT are 1:1 USD

      return {
        symbol: c._meta.symbol,
        chainId: c._meta.chainId,
        chainName: c._meta.chainName,
        quantity: qty.toFixed(2),
        usdValue: usd.toFixed(2),
        raw,
        status: (read !== null || remembered !== null ? 'confirmed' : result?.status === 'failure' ? 'unavailable' : 'pending'),
      }
    })
  }, [data, contracts, eurRate, directResults, address])

  // Remember every balance that was genuinely read, for the next time a read fails.
  /* oxlint-disable react(set-state-in-effect) */
  useEffect(() => {
    if (!address) return
    const fresh: Record<string, bigint> = {}
    contracts.forEach((c, i) => {
      const r = data?.[i]
      if (r?.status === 'success') fresh[`${c._meta.chainId}:${c._meta.symbol}`] = r.result
    })
    for (const [k, v] of Object.entries(directResults)) {
      if (typeof v === 'bigint' && (fresh[k] === undefined || fresh[k] === 0n)) fresh[k] = v
    }
    if (Object.keys(fresh).length) writeLastGood(address, fresh)
  }, [address, contracts, data, directResults])
  /* oxlint-enable react(set-state-in-effect) */

  // ── Full cross-chain positions from direct RPC ────────────────────────────
  // Used when wagmi has no data yet — covers all chains, all user types.
  const directOnlyPositions: TokenPosition[] = useMemo(() => {
    if (Object.keys(directResults).length === 0 || !address) return []
    const lastGood = readLastGood(address)
    return directCalls.map(c => {
      const key = `${c.chainId}:${c.symbol}`
      const read = directResults[key]
      const raw = typeof read === 'bigint' ? read : (lastGood[key] !== undefined ? BigInt(lastGood[key]) : 0n)
      const qty = Number(raw) / 1e6
      const usd = c.symbol === 'EURC' ? qty * eurRate : qty
      return {
        symbol: c.symbol,
        chainId: c.chainId,
        chainName: c.chainName,
        quantity: qty.toFixed(2),
        usdValue: usd.toFixed(2),
        raw,
        status: 'confirmed' as const,
      }
    })
  }, [directResults, directCalls, address, eurRate])

  // ── Aggregate ─────────────────────────────────────────────────────────────
  const ARC_CHAIN_ID = 5042

  // Use wagmi positions when available (they already have direct fallback merged in);
  // fall back to pure direct results when wagmi hasn't returned data yet at all.
  const effectivePositions = useMemo(() => {
    if (!data && directOnlyPositions.length > 0) return directOnlyPositions
    return positions
  }, [data, positions, directOnlyPositions])

  const {
    networks, byToken, totalUsd, totalUsdc, totalEurc, totalUsdt,
    nonArcTotalUsd, nonArcNetworksWithBalance,
  } = useMemo(() => {
    const netMap: Record<number, NetworkSummary> = {}
    // All-chain totals (for totalUsdc/Eurc/Usdt quantities)
    let sumUsdc = 0; let sumEurc = 0; let sumUsdt = 0
    // Arc-only totals (for byToken cards — those cards show Arc balances)
    let arcUsdc = 0; let arcEurc = 0; let arcUsdt = 0
    // Non-Arc totals (for Cross-chain card)
    let nonArcUsd = 0; let nonArcNets = 0

    for (const chain of PORTFOLIO_CHAINS) {
      netMap[chain.chainId] = {
        chainId: chain.chainId,
        chainName: chain.name,
        explorerBase: chain.explorerBase,
        totalUsd: '0.00',
        positions: [],
        hasBalance: false,
      }
    }

    for (const pos of effectivePositions) {
      const net = netMap[pos.chainId]
      if (!net) continue
      net.positions.push(pos)
      const usdNum = parseFloat(pos.usdValue)
      const qtyNum = parseFloat(pos.quantity)
      net.hasBalance = net.hasBalance || qtyNum > 0
      netMap[pos.chainId] = { ...net, totalUsd: (parseFloat(net.totalUsd) + usdNum).toFixed(2) }

      if (pos.symbol === 'USDC') sumUsdc += qtyNum
      if (pos.symbol === 'EURC') sumEurc += qtyNum
      if (pos.symbol === 'USDT') sumUsdt += qtyNum

      if (pos.chainId === ARC_CHAIN_ID) {
        if (pos.symbol === 'USDC') arcUsdc += qtyNum
        if (pos.symbol === 'EURC') arcEurc += qtyNum
        if (pos.symbol === 'USDT') arcUsdt += qtyNum
      } else {
        nonArcUsd += usdNum
      }
    }

    // Count non-Arc chains with any balance
    for (const net of Object.values(netMap)) {
      if (net.chainId !== ARC_CHAIN_ID && net.hasBalance) nonArcNets++
    }

    // sort: chains with balances first, then alphabetical
    const networks = Object.values(netMap).sort((a, b) => {
      if (a.hasBalance && !b.hasBalance) return -1
      if (!a.hasBalance && b.hasBalance) return 1
      return a.chainName.localeCompare(b.chainName)
    })

    // byToken is Arc-only — these are the values shown in the USDC and EURC cards
    const byToken = {
      USDC: { quantity: arcUsdc.toFixed(2), usdValue: arcUsdc.toFixed(2) },
      EURC: { quantity: arcEurc.toFixed(2), usdValue: (arcEurc * eurRate).toFixed(2) },
      USDT: { quantity: arcUsdt.toFixed(2), usdValue: arcUsdt.toFixed(2) },
    }

    // Total portfolio = Arc USDC + Arc EURC (in USD) + non-Arc total
    // This way: USDC card + EURC card + Cross-chain card = Total (no double-count)
    const arcUsd = arcUsdc + arcEurc * eurRate + arcUsdt
    const total = arcUsd + nonArcUsd

    return {
      networks, byToken,
      totalUsd:  total.toFixed(2),
      totalUsdc: sumUsdc.toFixed(2),
      totalEurc: sumEurc.toFixed(2),
      totalUsdt: sumUsdt.toFixed(2),
      nonArcTotalUsd: nonArcUsd.toFixed(2),
      nonArcNetworksWithBalance: nonArcNets,
    }
  }, [effectivePositions, eurRate])

  const refetch = useCallback(() => {
    void refetchContracts()
    void refetchFx()
    void fetchGateway()
    void fetchDirect()
  }, [refetchContracts, refetchFx, fetchGateway, fetchDirect])

  return {
    totalUsd, totalUsdc, totalEurc, totalUsdt,
    networks, byToken,
    nonArcTotalUsd, nonArcNetworksWithBalance,
    gatewayAvailable, gatewayPending,
    lastUpdated,
    isLoading: contractsLoading && directLoading,
    eurUsdRate: eurRate,
    fxUpdatedAt,
    refetch,
  }
}
