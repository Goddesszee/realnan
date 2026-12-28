/** The round logo of a token. Logos ship with the app (no web requests), with a coloured initial for any token without one. */
import type { ComponentType } from 'react'
import { TokenAVAX, TokenBTC, TokenDAI, TokenETH, TokenPOL, TokenPYUSD, TokenSOL, TokenUSDE, TokenUSDT, TokenWBTC } from '@web3icons/react'

type Icon = ComponentType<{ size?: number | string; variant?: 'mono' | 'branded' | 'background' }>

const ICONS: Record<string, Icon> = {
  USDT: TokenUSDT, PYUSD: TokenPYUSD, DAI: TokenDAI, USDE: TokenUSDE,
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

/** Circle's own USDC token logo (full-bleed circle, so it fills the space like every other logo). */
function UsdcLogo({ size, radius }: { size: number; radius: number }) {
  return (
    <svg role="img" aria-label="USDC" width={size} height={size} viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ flexShrink: 0, borderRadius: radius, display: 'block' }}>
      <path d="M48 95C73.9574 95 95 73.9574 95 48C95 22.0426 73.9574 1 48 1C22.0426 1 1 22.0426 1 48C1 73.9574 22.0426 95 48 95Z" fill="#0B53BF" />
      <path d="M56.4609 13.7778V19.8291C68.5341 23.4716 77.3759 34.6928 77.3759 47.9997C77.3759 61.3066 68.5341 72.5278 56.4609 76.1703V82.2216C71.8534 78.4616 83.2509 64.5672 83.2509 47.9997C83.2509 31.4322 71.8534 17.5378 56.4609 13.7778Z" fill="white" />
      <path d="M18.625 47.9997C18.625 34.6928 27.4669 23.4716 39.54 19.8291V13.7778C24.1475 17.5378 12.75 31.4322 12.75 47.9997C12.75 64.5672 24.1475 78.4616 39.54 82.2216V76.1703C27.4669 72.5572 18.625 61.3066 18.625 47.9997Z" fill="white" />
      <path d="M60.6319 54.5506C60.6319 42.5362 41.8025 47.4713 41.8025 40.8325C41.8025 38.4531 43.7119 36.9256 47.3544 36.9256C51.7019 36.9256 53.2 39.0406 53.67 41.89H59.6625C59.1279 36.5426 56.0588 33.1662 50.9382 32.1604V27.4375H45.0632V31.9918C39.4534 32.7062 35.9275 35.973 35.9275 40.8325C35.9275 52.9056 54.7863 48.3819 54.7863 54.9031C54.7863 57.3706 52.4069 59.0156 48.3825 59.0156C43.1244 59.0156 41.3913 56.695 40.745 53.4931H34.8994C35.2781 59.3502 38.8897 63.0159 45.0632 63.9307V68.5625H50.9382V63.9923C56.9633 63.2139 60.6319 59.7089 60.6319 54.5506Z" fill="white" />
    </svg>
  )
}

/** Circle's EURC token logo: the same ring as USDC with a euro sign. */
function EurcLogo({ size, radius }: { size: number; radius: number }) {
  return (
    <svg role="img" aria-label="EURC" width={size} height={size} viewBox="3 3 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ flexShrink: 0, borderRadius: radius, display: 'block' }}>
      <path fill="#0B53BF" d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18" />
      <path fill="#fff" d="M13.913 14.143a3.4 3.4 0 0 1-1.232.248c-.814 0-1.58-.347-1.947-1.181h1.79l.348-.844h-2.346a4 4 0 0 1 0-.732h2.644l.349-.843h-2.785c.367-.835 1.133-1.182 1.947-1.182.41 0 .838.09 1.232.248l.36-.855a3.4 3.4 0 0 0-1.575-.377c-1.317 0-2.649.736-3.13 2.166h-.864v.843h.69a4 4 0 0 0 0 .732h-.69v.844h.863c.482 1.429 1.814 2.165 3.13 2.165a3.4 3.4 0 0 0 1.576-.377z" />
      <path fill="#fff" d="M6.375 12a5.64 5.64 0 0 1 4.005-5.394v-1.16A6.74 6.74 0 0 0 5.25 12a6.74 6.74 0 0 0 5.13 6.553v-1.159A5.63 5.63 0 0 1 6.375 12Zm7.245-6.553v1.159A5.64 5.64 0 0 1 17.625 12a5.64 5.64 0 0 1-4.005 5.394v1.16A6.74 6.74 0 0 0 18.75 12a6.74 6.74 0 0 0-5.13-6.553Z" />
    </svg>
  )
}

/** The country or region behind a stablecoin: USDC is the US dollar, EURC the euro. */
const STABLE_FLAG: Record<string, string> = { USDC: '\u{1F1FA}\u{1F1F8}', NATIVE: '\u{1F1FA}\u{1F1F8}', EURC: '\u{1F1EA}\u{1F1FA}' }

/** The logo with a small country flag on its corner (desktop screens ask for it). Tokens with no country show the plain logo. */
export function TokenLogo({ symbol, size = 32, radius, flag }: { symbol: string; size?: number; radius?: number; flag?: boolean }) {
  const emoji = flag ? STABLE_FLAG[symbol.toUpperCase()] : undefined
  if (!emoji) return <TokenLogoBase symbol={symbol} size={size} radius={radius} />
  const badge = Math.max(12, Math.round(size * 0.46))
  return (
    <span style={{ position: 'relative', display: 'inline-flex', flexShrink: 0, width: size, height: size }}>
      <TokenLogoBase symbol={symbol} size={size} radius={radius} />
      <span aria-hidden style={{ position: 'absolute', right: -Math.round(badge * 0.25), bottom: -Math.round(badge * 0.25), width: badge, height: badge, borderRadius: '50%', background: '#fff', border: '1.5px solid #fff', boxShadow: '0 0 0 1px rgba(15,23,42,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: Math.round(badge * 0.78), lineHeight: 1 }}>{emoji}</span>
    </span>
  )
}

function TokenLogoBase({ symbol, size = 32, radius }: { symbol: string; size?: number; radius?: number }) {
  const key = symbol.toUpperCase()
  const Icon = ICONS[key]
  const r = radius ?? size / 2

  if (key === 'USDC' || key === 'NATIVE') return <UsdcLogo size={size} radius={r} />
  if (key === 'EURC') return <EurcLogo size={size} radius={r} />

  if (!Icon) {
    return (
      <div aria-hidden style={{
        width: size, height: size, borderRadius: r, flexShrink: 0,
        background: COLORS[key] ?? '#8A94A6',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: size * 0.36, fontWeight: 600, color: '#fff',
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
