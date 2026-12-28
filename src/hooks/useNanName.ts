/**
 * useNanName — read the NANNameRegistry contract.
 *
 * Works for ALL user types (wagmi wallet, Circle UCW, passkey) by using a
 * direct eth_call via fetch as fallback when the wagmi public client is absent.
 *
 * Real ABI: register(string,uint8), renew(string,uint8), resolve(string),
 *           primaryName(address), isAvailable(string), getNamesForAddress(address)
 */
import { arcTransport } from '../lib/arc-rpc'
import { useCallback } from 'react'
import { usePublicClient } from 'wagmi'
import { createPublicClient } from 'viem'

// Arc Mainnet NANNameRegistry — fallback to known deployed address if env var not set
export const NAME_REGISTRY = ((import.meta.env.VITE_NAME_REGISTRY as string | undefined) ?? '').trim()
  || '0x7b839c3bE9394b2a6baC286776f37042609f83b2'
const ARC_RPC = 'https://rpc.mainnet.arc.io'
const ARC_CHAIN_ID = 5042

export const REGISTRY_ABI = [
  { name: 'commit',             type: 'function', stateMutability: 'nonpayable', inputs: [{ name: 'commitment', type: 'bytes32' }], outputs: [] },
  { name: 'register',           type: 'function', stateMutability: 'nonpayable', inputs: [{ name: 'name', type: 'string' }, { name: 'duration', type: 'uint8' }, { name: 'salt', type: 'bytes32' }], outputs: [] },
  { name: 'renew',              type: 'function', stateMutability: 'nonpayable', inputs: [{ name: 'name', type: 'string' }, { name: 'duration', type: 'uint8' }], outputs: [] },
  { name: 'resolve',            type: 'function', stateMutability: 'view',       inputs: [{ name: 'name', type: 'string' }],   outputs: [{ name: '', type: 'address' }] },
  { name: 'primaryName',        type: 'function', stateMutability: 'view',       inputs: [{ name: 'addr', type: 'address' }],  outputs: [{ name: '', type: 'string'  }] },
  { name: 'isAvailable',        type: 'function', stateMutability: 'view',       inputs: [{ name: 'name', type: 'string' }],   outputs: [{ name: '', type: 'bool'   }] },
  { name: 'getNamesForAddress', type: 'function', stateMutability: 'view',       inputs: [{ name: 'addr', type: 'address' }],  outputs: [{ name: '', type: 'string[]' }] },
  { name: 'price1Yr',           type: 'function', stateMutability: 'view',       inputs: [],                                   outputs: [{ name: '', type: 'uint256' }] },
  { name: 'price2Yr',           type: 'function', stateMutability: 'view',       inputs: [],                                   outputs: [{ name: '', type: 'uint256' }] },
  { name: 'price5Yr',           type: 'function', stateMutability: 'view',       inputs: [],                                   outputs: [{ name: '', type: 'uint256' }] },
] as const

export const ERC20_APPROVE_ABI = [
  { name: 'approve',   type: 'function', stateMutability: 'nonpayable', inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [{ name: '', type: 'bool' }] },
  { name: 'allowance', type: 'function', stateMutability: 'view',       inputs: [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }], outputs: [{ name: '', type: 'uint256' }] },
] as const

// Prices in USDC (6 decimals)
export const PRICES: Record<1 | 2 | 5, bigint> = {
  1: 2_000_000n,
  2: 3_000_000n,
  5: 8_000_000n,
}

// ── Fallback RPC client (no wagmi dependency) ──────────────────────────────
// Used when wagmi's usePublicClient returns undefined (Circle UCW / passkey users
// who have no injected wallet connected).
const ARC_CHAIN = {
  id: ARC_CHAIN_ID,
  name: 'Arc',
  nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 },
  rpcUrls: { default: { http: [ARC_RPC] }, public: { http: [ARC_RPC] } },
  blockExplorers: { default: { name: 'Arc Explorer', url: 'https://explorer.arc.io' } },
} as const

let _fallbackClient: ReturnType<typeof createPublicClient> | null = null
function getFallbackClient() {
  if (!_fallbackClient) {
    _fallbackClient = createPublicClient({ transport: arcTransport(), chain: ARC_CHAIN })
  }
  return _fallbackClient
}

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
/** The canonical Arc mainnet registry, tried as well when the configured one finds nothing. */
const DEFAULT_REGISTRY = '0x7b839c3bE9394b2a6baC286776f37042609f83b2'

/**
 * Looks a NAN name up on Arc. `address` is null when the name is not registered (or has expired);
 * `failed` is true when the registry could not be read at all, so the caller can say "try again"
 * instead of wrongly claiming the name does not exist.
 */
export async function lookupHandle(
  client: ReturnType<typeof usePublicClient> | null,
  handle: string,
): Promise<{ address: string | null; failed: boolean }> {
  const name = handle.trim().replace(/^@/, '').toLowerCase()
  if (!name) return { address: null, failed: false }
  const registries = Array.from(new Set([NAME_REGISTRY, DEFAULT_REGISTRY].filter(Boolean).map(r => r.toLowerCase())))
  const fb = getFallbackClient()
  let reached = false
  for (const registry of registries) {
    // Each way of reading is tried in turn; the first that answers with an address wins.
    const readers: Array<() => Promise<unknown>> = [
      () => fb.readContract({ address: registry as `0x${string}`, abi: REGISTRY_ABI, functionName: 'resolve', args: [name] }),
      () => fb.readContract({ address: registry as `0x${string}`, abi: REGISTRY_ABI, functionName: 'resolve', args: [name], gas: 500_000n } as never),
      ...(client ? [() => (client as unknown as typeof fb).readContract({ address: registry as `0x${string}`, abi: REGISTRY_ABI, functionName: 'resolve', args: [name] })] : []),
    ]
    for (const read of readers) {
      try {
        const addr = (await read()) as string
        reached = true
        if (addr && addr.toLowerCase() !== ZERO_ADDRESS) return { address: addr, failed: false }
        break // a clean "not registered" answer from this registry
      } catch { /* try the next way of reading */ }
    }
  }
  return { address: null, failed: !reached }
}

export async function readRegistry<
  F extends typeof REGISTRY_ABI[number]['name'],
>(
  client: ReturnType<typeof usePublicClient> | null,
  functionName: F,
  args: unknown[],
): Promise<unknown> {
  const c = client ?? getFallbackClient()
  // Arc RPC requires gas in eth_call — pass it via stateOverride workaround.
  // We do this by wrapping in a try/catch: if the wagmi client throws (Arc RPC quirk),
  // fall back to the fallback client with explicit gas in the call object.
  try {
    return await c.readContract({
      address: NAME_REGISTRY as `0x${string}`,
      abi: REGISTRY_ABI as never,
      functionName: functionName,
      args: args,
      gas: 500_000n,
    } as Parameters<typeof c.readContract>[0])
  } catch {
    // Final fallback: use getFallbackClient with gas
    const fb = getFallbackClient()
    return fb.readContract({
      address: NAME_REGISTRY as `0x${string}`,
      abi: REGISTRY_ABI as never,
      functionName: functionName,
      args: args,
      gas: 500_000n,
    } as Parameters<typeof fb.readContract>[0])
  }
}

export function useNanName() {
  const wagmiClient = usePublicClient()

  /** Resolve @handle → address. Returns null if not found or expired. */
  const resolveHandle = useCallback(async (handle: string): Promise<string | null> => {
    return (await lookupHandle(wagmiClient ?? null, handle)).address
  }, [wagmiClient])

  /** Like resolveHandle, but says when the registry could not be read, so the screen can ask for a retry. */
  const lookup = useCallback((handle: string) => lookupHandle(wagmiClient ?? null, handle), [wagmiClient])

  /** Read with a few retries, because the public Arc RPC can refuse a call when it is busy. */
  const readWithRetry = useCallback(async (fn: 'primaryName' | 'getNamesForAddress' | 'resolve', args: unknown[]): Promise<unknown> => {
    let last: unknown
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await readRegistry(wagmiClient ?? null, fn, args) } catch (e) { last = e }
      await new Promise(r => setTimeout(r, 700 * (attempt + 1)))
    }
    throw last
  }, [wagmiClient])

  /** address → @handle. Uses the primary name, or else any name this address owns that has not expired.
   *  Returns empty string if none. */
  const resolveName = useCallback(async (address: string): Promise<string> => {
    if (!NAME_REGISTRY) return ''
    try {
      const primary = await readWithRetry('primaryName', [address]) as string
      if (primary) return primary
    } catch { /* fall through to the owned-names lookup */ }
    try {
      const owned = (await readWithRetry('getNamesForAddress', [address]) as string[]) ?? []
      for (const name of owned) {
        const owner = await readWithRetry('resolve', [name]) as string
        if (owner && owner.toLowerCase() === address.toLowerCase()) return name
      }
    } catch { /* ignore */ }
    return ''
  }, [readWithRetry])

  /** Check if a handle is available. Returns true = available, false = taken.
   *  On RPC error returns null so the UI can show "couldn't check" instead of "taken". */
  const checkAvailable = useCallback(async (name: string): Promise<boolean | null> => {
    if (!NAME_REGISTRY) return null
    try {
      const result = await readRegistry(wagmiClient ?? null, 'isAvailable', [name]) as boolean
      return result
    } catch { return null }
  }, [wagmiClient])

  /** Get all names owned by an address. */
  const getNames = useCallback(async (address: string): Promise<string[]> => {
    if (!NAME_REGISTRY) return []
    try {
      const names = await readRegistry(wagmiClient ?? null, 'getNamesForAddress', [address as `0x${string}`]) as string[]
      return [...(names ?? [])]
    } catch { return [] }
  }, [wagmiClient])

  return {
    resolveHandle,
    lookup,
    resolveName,
    checkAvailable,
    getNames,
    resolving: false,
    registrySet: !!NAME_REGISTRY,
  }
}


