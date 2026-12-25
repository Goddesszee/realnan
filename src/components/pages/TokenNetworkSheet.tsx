/**
 * TokenNetworkSheet
 *
 * Slide-up sheet that opens when the user taps a token card (USDC / EURC / USDT).
 * Shows "Balances by Network" for that specific token: per-chain quantity, USD value,
 * confirmed / pending / unavailable status, and quick actions.
 */
import React, { useState } from 'react'
import { useCloseOnNav } from '../../hooks/useCloseOnNav'
import {
  ArrowLeft, ExternalLink,
  CheckCircle2, Clock, AlertCircle,
  Globe,
} from 'lucide-react'
import { useNanTheme } from '../../hooks/useNanTheme'
import type { TokenPosition } from '../../hooks/usePortfolioBalances'

// ── Chain logo map — keyed by chainId ─────────────────────────────────────────
const CHAIN_LOGOS: Record<number, string> = {
  5042:  'https://s2.coinmarketcap.com/static/img/coins/64x64/3408.png', // Arc (USDC)
  1:      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/info/logo.png', // Ethereum
  8453:   'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/base/info/logo.png',     // Base
  42161:  'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/arbitrum/info/logo.png', // Arbitrum One
  10:     'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/optimism/info/logo.png', // OP Mainnet
  137:    'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/polygon/info/logo.png',  // Polygon
  43114:  'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/avalanchec/info/logo.png', // Avalanche
  130:    'https://s2.coinmarketcap.com/static/img/coins/64x64/34413.png', // Unichain
  1329:   'https://s2.coinmarketcap.com/static/img/coins/64x64/23149.png', // Sei
  480:    'https://s2.coinmarketcap.com/static/img/coins/64x64/13502.png', // World Chain
  59144:  'https://s2.coinmarketcap.com/static/img/coins/64x64/27657.png', // Linea
}

function ChainLogo({ chainId, size = 34, hasQty, C }: {
  chainId: number; size?: number; hasQty: boolean
  C: { blue: string; blueDim: string; blueBd: string; surf: string; bdr: string; t3: string }
}) {
  const [err, setErr] = useState(false)
  const logo = CHAIN_LOGOS[chainId]
  return (
    <div style={{
      width: size, height: size, borderRadius: 10, flexShrink: 0,
      background: hasQty ? C.blueDim : C.surf,
      border: hasQty ? `1px solid ${C.blueBd}` : `1px solid ${C.bdr}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      overflow: 'hidden',
    }}>
      {logo && !err
        ? <img src={logo} alt="" onError={() => setErr(true)} style={{ width: size - 8, height: size - 8, objectFit: 'contain', borderRadius: 6 }} />
        : <Globe size={size * 0.44} color={hasQty ? C.blue : C.t3} />
      }
    </div>
  )
}

const F    = "'DM Sans', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"

const TOKEN_COLOR: Record<string, string> = {
  USDC: '#2775CA',
  EURC: '#0099CC',
  USDT: '#26A17B',
}

function StatusDot({ status }: { status: TokenPosition['status'] }) {
  const C = useNanTheme()
  if (status === 'confirmed') return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 600, color: C.green }}>
      <CheckCircle2 size={10} color={C.green} /> Confirmed
    </span>
  )
  if (status === 'pending') return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 600, color: C.gold }}>
      <Clock size={10} color={C.gold} /> Pending
    </span>
  )
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 10, fontWeight: 600, color: C.t3 }}>
      <AlertCircle size={10} color={C.t3} /> Unavailable
    </span>
  )
}

interface Props {
  symbol: 'USDC' | 'EURC' | 'USDT'
  /** All positions for this token across all chains */
  positions: TokenPosition[]
  totalQuantity: string
  totalUsdValue: string
  /** Gateway available USDC (only shown for USDC) */
  gatewayAvailable: string
  gatewayPending: string
  eurUsdRate: number
  hidden: boolean
  onClose: () => void
}

export function TokenNetworkSheet({
  symbol, positions, totalQuantity, totalUsdValue,
  gatewayAvailable: _gatewayAvailable, gatewayPending: _gatewayPending,
  hidden, onClose,
}: Props) {
  useCloseOnNav(onClose)
  const C = useNanTheme()

  const color = TOKEN_COLOR[symbol] ?? '#2775CA'
  const isEurc = symbol === 'EURC'

  // All chains: positions with balance first, then rest
  const sorted = [...positions].sort((a, b) => {
    const aHas = parseFloat(a.quantity) > 0
    const bHas = parseFloat(b.quantity) > 0
    if (aHas && !bHas) return -1
    if (!aHas && bHas) return 1
    return a.chainName.localeCompare(b.chainName)
  })

  return (
    <>
      {/* Full page with a back arrow, like every other page */}
      <div role="dialog" aria-modal="true" style={{
        position: 'fixed', top: 0, left: 0, right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000,
        background: C.bg,
        overflowY: 'auto',
        fontFamily: F,
        padding: '0 max(0px, calc((100vw - 560px) / 2)) max(24px, env(safe-area-inset-bottom))',
        boxSizing: 'border-box',
      }}>
        {/* Header */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: 12,
          padding: '12px 20px 14px',
        }}>
          <button onClick={onClose} aria-label="Back" style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <ArrowLeft size={20} color={C.text} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {/* Token dot */}
            <div style={{
              width: 40, height: 40, borderRadius: 13, flexShrink: 0,
              background: `${color}22`, border: `1.5px solid ${color}55`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 12, fontWeight: 600, color,
            }}>
              {symbol.slice(0, 2)}
            </div>
            <div>
              <div style={{ fontSize: 18, fontWeight: 600, color: C.text, letterSpacing: '-0.03em' }}>
                {symbol}
              </div>
              <div style={{ fontSize: 12, color: C.t3, marginTop: 1 }}>
                {hidden ? '••••' : `${isEurc ? '€' : '$'}${totalQuantity}`}
                {!hidden && (
                  <span style={{ color: C.t3 }}>
                    {isEurc ? ` ≈ $${totalUsdValue}` : ''} · all chains
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div style={{ padding: '0 20px 40px', display: 'flex', flexDirection: 'column', gap: 16 }}>

          {/* ── Balances by Network ── */}
          <section>
            <div style={{ fontSize: 11, fontWeight: 600, color: C.t3, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 10 }}>
              Balances by Network
            </div>

            {sorted.length === 0 ? (
              <div style={{ fontSize: 13, color: C.t3 }}>No network data available.</div>
            ) : (
              <div style={{ background: C.surf2, borderRadius: 16, border: `1px solid ${C.bdr}`, overflow: 'hidden' }}>
                {sorted.map((pos, idx) => {
                  const hasQty   = parseFloat(pos.quantity) > 0
                  const isLast   = idx === sorted.length - 1
                  const shortNet = pos.chainName.replace(' Testnet','').replace(' Sepolia','').replace(' Fuji','').replace(' Amoy','')
                  return (
                    <div
                      key={`${pos.symbol}-${pos.chainId}`}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 12,
                        padding: '13px 14px',
                        borderBottom: isLast ? 'none' : `1px solid ${C.bdr}`,
                        opacity: hasQty ? 1 : 0.55,
                      }}
                    >
                      {/* Network icon */}
                      <ChainLogo chainId={pos.chainId} hasQty={hasQty} C={C} />

                      {/* Chain name + status */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 3 }}>
                          {shortNet}
                        </div>
                        <StatusDot status={pos.status} />
                      </div>

                      {/* Amount */}
                      <div style={{ textAlign: 'right', flexShrink: 0 }}>
                        <div style={{ fontFamily: MONO, fontSize: 13, fontWeight: 600, color: hasQty ? C.text : C.t3 }}>
                          {hidden ? '••••' : `${isEurc ? '€' : '$'}${pos.quantity}`}
                        </div>
                        {!hidden && hasQty && isEurc && (
                          <div style={{ fontSize: 10, color: C.t3 }}>≈ ${pos.usdValue}</div>
                        )}
                        {!hidden && hasQty && !isEurc && (
                          <div style={{ fontSize: 10, color: C.t3 }}>USD</div>
                        )}
                        {!hasQty && (
                          <a
                            href={pos.chainId ? `${sorted.find(p => p.chainId === pos.chainId)?.chainName ?? ''}` : '#'}
                            style={{ fontSize: 10, color: C.t3, textDecoration: 'none' }}
                          >
                            Empty
                          </a>
                        )}
                      </div>

                      {/* Explorer link */}
                      <a
                        href={`https://explorer.arc.io`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()}
                        style={{ padding: 4, opacity: hasQty ? 0.6 : 0.3 }}
                        title={`View on ${pos.chainName} explorer`}
                      >
                        <ExternalLink size={13} color={C.t3} />
                      </a>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

        </div>
      </div>
    </>
  )
}
