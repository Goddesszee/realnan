import { ConnectKitButton } from 'connectkit'
import { Eye, EyeOff, RefreshCw } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM } from './shared'

interface Props {
  C: NanTheme
  hidden: boolean
  onToggleHidden: () => void
  isLoading: boolean
  hasWallet: boolean
  hydrated: boolean
  /** Formatted total without currency symbol, e.g. "1,234.56" or "402,500". */
  headline: string
  /** "USD", or the user's chosen display currency. */
  currencyCode: string
  /** "$" for USD; empty for other display currencies (the code chip carries it). */
  symbol: string
  /** "≈ $12.34 USD" when a local display currency is active. */
  subline: string | null
  updatedAt: Date | null
  onRefresh: () => void
}

function Figure({ C, text, symbol }: { C: NanTheme; text: string; symbol: string }) {
  const dot = text.lastIndexOf('.')
  const whole = dot === -1 ? text : text.slice(0, dot)
  const cents = dot === -1 ? '' : text.slice(dot)
  return (
    <span style={{
      fontSize: 'clamp(38px, 12vw, 52px)', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.05,
      color: C.text, overflowWrap: 'anywhere', ...NUM,
    }}>
      {symbol && <span style={{ fontSize: '0.62em', fontWeight: 600, marginRight: 2, verticalAlign: '0.14em' }}>{symbol}</span>}
      {whole}
      {cents && <span style={{ fontSize: '0.56em', fontWeight: 600, color: C.t3, letterSpacing: '-0.02em' }}>{cents}</span>}
    </span>
  )
}

export function BalanceHero({
  C, hidden, onToggleHidden, isLoading, hasWallet, hydrated,
  headline, currencyCode, symbol, subline, updatedAt, onRefresh,
}: Props) {
  const ghost = {
    width: 32, height: 32, borderRadius: 16, border: 'none', background: 'transparent', color: C.t2, padding: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  } as const

  return (
    <section aria-label="Total balance" style={{ textAlign: 'center', padding: '8px 0 24px', fontFamily: F }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
        <span style={{ fontSize: 13, fontWeight: 500, color: C.t2 }}>Total balance</span>
        <button
          onClick={onToggleHidden}
          className="nan-home-hit"
          aria-label={hidden ? 'Show balance' : 'Hide balance'}
          aria-pressed={hidden}
          style={ghost}
        >
          {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>

      <div aria-live="polite" style={{ minHeight: 58, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
        {isLoading ? (
          <div style={{ width: 200, height: 44, borderRadius: 12, background: C.surf2, animation: 'nan-shimmer 1.4s ease infinite' }} />
        ) : hidden ? (
          <span style={{ fontSize: 'clamp(38px, 12vw, 52px)', fontWeight: 700, letterSpacing: '0.08em', color: C.text, lineHeight: 1.05 }}>••••••</span>
        ) : (
          <Figure C={C} text={headline} symbol={symbol} />
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap', marginTop: 10, minHeight: 26 }}>
        <span style={{
          fontSize: 12, fontWeight: 600, color: C.text, background: C.surf, border: `1px solid ${C.bdr2}`,
          borderRadius: 999, padding: '3px 10px', letterSpacing: '0.02em',
        }}>{currencyCode}</span>
        {!isLoading && !hidden && subline && <span style={{ fontSize: 13, color: C.t2, ...NUM }}>{subline}</span>}
      </div>

      {hasWallet && updatedAt && (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2, marginTop: 6 }}>
          <span style={{ fontSize: 11, color: C.t3 }}>
            Updated {updatedAt.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}
          </span>
          <button onClick={onRefresh} className="nan-home-hit" aria-label="Refresh balance" style={{ ...ghost, width: 28, height: 28, color: C.t3 }}>
            <RefreshCw size={12} />
          </button>
        </div>
      )}

      {hydrated && !hasWallet && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 13, color: C.t2, marginBottom: 10 }}>Connect a wallet to see your balance</div>
          <ConnectKitButton />
        </div>
      )}
    </section>
  )
}
