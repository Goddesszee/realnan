/** The round logo of a blockchain network, falling back to a coloured initial for any network without one. */
import type { ComponentType } from 'react'
import { NetworkArbitrumOne, NetworkArc, NetworkAvalanche, NetworkBase, NetworkEthereum, NetworkLinea, NetworkOptimism, NetworkPolygon, NetworkSeiNetwork, NetworkSolana, NetworkUnichain, NetworkWorld } from '@web3icons/react'

type Icon = ComponentType<{ size?: number | string; variant?: 'mono' | 'branded' | 'background' }>
const ICONS: Record<string, Icon> = {
  arc: NetworkArc, base: NetworkBase, arbitrum: NetworkArbitrumOne, 'arbitrum one': NetworkArbitrumOne, ethereum: NetworkEthereum,
  optimism: NetworkOptimism, 'op mainnet': NetworkOptimism, polygon: NetworkPolygon, avalanche: NetworkAvalanche, solana: NetworkSolana,
  unichain: NetworkUnichain, linea: NetworkLinea, sei: NetworkSeiNetwork, 'world chain': NetworkWorld, world_chain: NetworkWorld,
}

export function NetworkLogo({ name, size = 40 }: { name: string; size?: number }) {
  const Icon = ICONS[name.toLowerCase()]
  return (
    <span aria-hidden style={{ width: size, height: size, borderRadius: size / 2, flexShrink: 0, overflow: 'hidden', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: Icon ? '#fff' : '#8A94A6', color: '#fff', fontSize: size * 0.4, fontWeight: 700 }}>
      {Icon ? <Icon size={size} variant="background" /> : name.charAt(0).toUpperCase()}
    </span>
  )
}
