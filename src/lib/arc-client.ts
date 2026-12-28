/**
 * A public client for the payment kits (swap, bridge, pay) that waits and retries when the network node is busy, and groups
 * its reads into fewer requests. Without it each kit makes its own plain client, which fails on the first "rate limit" answer.
 */
import { createPublicClient, http, type Chain, type PublicClient } from 'viem'
import { arcTransport } from './arc-rpc'

const clients = new Map<number, PublicClient>()

export function resilientPublicClient({ chain }: { chain: Chain }): PublicClient {
  let client = clients.get(chain.id)
  if (!client) {
    client = createPublicClient({ chain, transport: chain.id === 5042 ? arcTransport() : http(undefined, { retryCount: 5, retryDelay: 400, timeout: 20_000, batch: { wait: 20 } }) }) as unknown as PublicClient
    clients.set(chain.id, client)
  }
  return client
}
