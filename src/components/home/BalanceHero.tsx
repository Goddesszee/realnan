import type { ReactNode } from 'react'
import { ConnectKitButton } from 'connectkit'
import { ChevronDown, Eye, EyeOff, RefreshCw } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { NanLogo } from '../NanLogo'
import { F, NUM, R, SECTION_GAP } from './shared'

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
  /** "$" for USD; empty for other display currencies (the code carries it). */
  symbol: string
  /** "≈ $12.34 USD" when a local display currency is active. */
  subline: string | null
  updatedAt: Date | null
  onRefresh: () => void
  /** Quick action pills render inside the card, under the balance. */
  children?: ReactNode
  /** Rendered under a hairline at the bottom of the card (recent transactions). */
  footer?: ReactNode
  /** Tapping the balance opens the accounts sheet. */
  onOpenAccounts: () => void
}

function Figure({ C, text, symbol }: { C: NanTheme; text: string; symbol: string }) {
  const dot = text.lastIndexOf('.')
  const whole = dot === -1 ? text : text.slice(0, dot)
  const cents = dot === -1 ? '' : text.slice(dot)
  return (
    <span style={{ fontSize: 'clamp(32px, 9.5vw, 40px)', fontWeight: 700, letterSpacing: '-0.035em', lineHeight: 1.1, color: C.text, overflowWrap: 'anywhere', ...NUM }}>
      {symbol && <span style={{ marginRight: 1 }}>{symbol}</span>}
      {whole}
      {cents && <span style={{ color: C.t3, fontWeight: 600 }}>{cents}</span>}
    </span>
  )
}

export function BalanceHero({
  C, hidden, onToggleHidden, isLoading, hasWallet, hydrated,
  headline, currencyCode, symbol, subline, updatedAt, onRefresh, children, footer, onOpenAccounts,
}: Props) {
  const ghost = {
    width: 32, height: 32, borderRadius: 16, border: 'none', background: 'transparent', color: C.t3, padding: 0, flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  } as const

  return (
    <section
      aria-label="Total balance"
      style={{
        background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: R.card, padding: 16, marginBottom: 12, fontFamily: F,
        boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.04)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginLeft: -2 }}>
            <span style={{ fontSize: 14, fontWeight: 500, color: C.t2, marginLeft: 2 }}>Total balance</span>
            <button
              onClick={onToggleHidden}
              className="nan-home-hit"
              aria-label={hidden ? 'Show balance' : 'Hide balance'}
              aria-pressed={hidden}
              style={ghost}
            >
              {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
            {hasWallet && updatedAt && (
              <button onClick={onRefresh} className="nan-home-hit" aria-label="Refresh balance" style={ghost}>
                <RefreshCw size={14} />
              </button>
            )}
          </div>

          <button
            onClick={onOpenAccounts}
            className="nan-home-hit"
            aria-haspopup="dialog"
            aria-label="Show accounts"
            style={{
              display: 'flex', alignItems: 'center', gap: 6, minHeight: 44, marginTop: 2, padding: 0, border: 'none',
              background: 'none', textAlign: 'left', fontFamily: F, color: C.text, maxWidth: '100%',
            }}
          >
            <span aria-live="polite" style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
              {isLoading ? (
                <span style={{ display: 'block', width: 170, height: 36, borderRadius: 10, background: C.surf2, animation: 'nan-shimmer 1.4s ease infinite' }} />
              ) : hidden ? (
                <span style={{ fontSize: 'clamp(32px, 9.5vw, 40px)', fontWeight: 700, letterSpacing: '0.08em', color: C.text, lineHeight: 1.1 }}>••••••</span>
              ) : (
                <Figure C={C} text={headline} symbol={symbol} />
              )}
            </span>
            <ChevronDown size={20} color={C.t3} style={{ flexShrink: 0, marginTop: 6 }} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4, fontSize: 13, color: C.t2, ...NUM }}>
            <span style={{ fontWeight: 600 }}>{currencyCode}</span>
            {!isLoading && !hidden && subline && <><span aria-hidden style={{ color: C.t3 }}>·</span><span>{subline}</span></>}
            {hasWallet && updatedAt && (
              <>
                <span aria-hidden style={{ color: C.t3 }}>·</span>
                <span style={{ color: C.t3 }}>Updated {updatedAt.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}</span>
              </>
            )}
          </div>
        </div>

        <NanLogo height={40} showText={false} />
      </div>

      {hydrated && !hasWallet && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 13, color: C.t2, marginBottom: 10 }}>Connect a wallet to see your balance</div>
          <ConnectKitButton />
        </div>
      )}

      {children && <div style={{ marginTop: SECTION_GAP - 8 }}>{children}</div>}

      {footer && (
        <div style={{ marginTop: SECTION_GAP - 8, paddingTop: 14, borderTop: `1px solid ${C.bdr}` }}>{footer}</div>
      )}
    </section>
  )
}
