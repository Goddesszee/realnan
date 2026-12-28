/**
 * arc-rpc - the Arc mainnet RPC endpoints Arc itself lists (docs.arc.io/arc/references/rpc-endpoints), tried in turn.
 * The primary endpoint is anonymous and shared per connection, so a busy phone (balances, activity, a swap) can hit its limit.
 * Reads go to the primary first and move on to the next provider the moment one says it is busy or does not answer.
 */
import { fallback, http, type Transport } from 'viem'

export const ARC_PRIMARY_RPC = 'https://rpc.mainnet.arc.io'

/** Circle's primary endpoint, then the providers Arc lists that answer anonymous browser requests (open CORS). */
export const ARC_RPC_URLS: readonly string[] = [
  ARC_PRIMARY_RPC,
  'https://rpc.quicknode.mainnet.arc.io',
  'https://rpc.drpc.mainnet.arc.io',
  'https://rpc.blockdaemon.mainnet.arc.io',
]

/** One transport over every Arc endpoint. Each is tried once quickly; the whole list is retried with a short wait. */
export function arcTransport(opts: { primary?: string } = {}): Transport {
  const urls = opts.primary && !ARC_RPC_URLS.includes(opts.primary) ? [opts.primary, ...ARC_RPC_URLS] : ARC_RPC_URLS
  return fallback(urls.map(u => http(u, { retryCount: 1, retryDelay: 250, timeout: 12_000, batch: { wait: 20 } })), { retryCount: 3, retryDelay: 400 })
}

/** The endpoints to try for a plain fetch to `rpc`: the Arc list when it is the Arc primary, otherwise just that one. */
export function rpcCandidates(rpc: string): string[] {
  return rpc === ARC_PRIMARY_RPC ? [...ARC_RPC_URLS] : [rpc]
}
