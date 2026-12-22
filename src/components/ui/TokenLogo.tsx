/** The round logo of a token. Logos ship with the app (no web requests), with a coloured initial for any token without one. */
import type { ComponentType } from 'react'
import { TokenAVAX, TokenBTC, TokenDAI, TokenETH, TokenEURC, TokenPOL, TokenPYUSD, TokenSOL, TokenUSDC, TokenUSDE, TokenUSDT, TokenWBTC } from '@web3icons/react'

type Icon = ComponentType<{ size?: number | string; variant?: 'mono' | 'branded' | 'background' }>

const ICONS: Record<string, Icon> = {
  USDC: TokenUSDC, NATIVE: TokenUSDC, EURC: TokenEURC, USDT: TokenUSDT, PYUSD: TokenPYUSD, DAI: TokenDAI, USDE: TokenUSDE,
  WBTC: TokenWBTC, CIRBTC: TokenBTC, BTC: TokenBTC,
  WETH: TokenETH, ETH: TokenETH,
  WSOL: TokenSOL, SOL: TokenSOL,
  WAVAX: TokenAVAX, AVAX: TokenAVAX,
  WPOL: TokenPOL, POL: TokenPOL,
}

// Fallback background colours per token
const COLORS: Record<string, string> = {
  USDC: '#2775CA', NATIVE: '#2775CA', EURC: '#0099CC', USDT: '#26A17B', PYUSD: '#0070BA', DAI: '#F5AC37', USDE: '#1A1A2E',
  WBTC: '#F7931A', CIRBTC: '#F7931A', WETH: '#627EEA', WSOL: '#9945FF', WAVAX: '#E84142', WPOL: '#8247E5',
}

export function TokenLogo({ symbol, size = 32, radius }: { symbol: string; size?: number; radius?: number }) {
  const key = symbol.toUpperCase()
  const Icon = ICONS[key]
  const r = radius ?? size / 2

  if (!Icon) {
    return (
      <div aria-hidden style={{
        width: size, height: size, borderRadius: r, flexShrink: 0,
        background: COLORS[key] ?? '#8A94A6',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: size * 0.36, fontWeight: 700, color: '#fff',
        fontFamily: "'DM Sans',-apple-system,sans-serif", userSelect: 'none',
      }}>
        {symbol.slice(0, 2).toUpperCase()}
      </div>
    )
  }

  return (
    <span role="img" aria-label={symbol} style={{ width: size, height: size, borderRadius: r, flexShrink: 0, overflow: 'hidden', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: '#fff' }}>
      <Icon size={size} variant="background" />
    </span>
  )
}
