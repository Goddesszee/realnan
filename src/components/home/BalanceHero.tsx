import type { ReactNode } from 'react'
import { ConnectKitButton } from 'connectkit'
import { ChevronDown, Eye, EyeOff, RefreshCw } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM, cardBox } from './shared'
import { Flag } from '../ui/Flag'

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
  /** Account line under the balance, e.g. US Dollar and Active */
  accountLabel: string
  /** Flag emoji of the currency shown */
  flag: string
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
    <span style={{ fontSize: 'clamp(26px, 8vw, 32px)', fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, color: C.text, overflowWrap: 'anywhere', ...NUM }}>
      {symbol && <span style={{ marginRight: 1 }}>{symbol}</span>}
      {whole}
      {cents && <span style={{ fontSize: '0.72em', fontWeight: 600, marginLeft: 1 }}>{cents}</span>}
    </span>
  )
}

export function BalanceHero({
  C, hidden, onToggleHidden, isLoading, hasWallet, hydrated,
  headline, accountLabel, flag, symbol, subline, updatedAt, onRefresh, children, footer, onOpenAccounts,
}: Props) {
  const ghost = {
    width: 32, height: 32, borderRadius: 16, border: 'none', background: 'transparent', color: C.t3, padding: 0, flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  } as const

  return (
    <section aria-label="Total balance" style={cardBox(C)}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 14, fontWeight: 500, color: C.t2 }}>Total balance</span>
        <div style={{ display: 'flex', alignItems: 'center', marginRight: -6 }}>
          {hasWallet && updatedAt && (
            <button
              onClick={onRefresh}
              className="nan-home-hit"
              aria-label={`Refresh balance. Updated ${updatedAt.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}`}
              title={`Updated ${updatedAt.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}`}
              style={ghost}
            >
              <RefreshCw size={15} />
            </button>
          )}
          <button
            onClick={onToggleHidden}
            className="nan-home-hit"
            aria-label={hidden ? 'Show balance' : 'Hide balance'}
            aria-pressed={hidden}
            style={ghost}
          >
            {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
      <button
        onClick={onOpenAccounts}
        className="nan-home-hit"
        aria-haspopup="dialog"
        aria-label="Show accounts"
        style={{
          display: 'flex', alignItems: 'center', gap: 6, minHeight: 40, marginTop: 0, padding: 0, border: 'none',
          background: 'none', textAlign: 'left', fontFamily: F, color: C.text, maxWidth: '100%',
        }}
      >
        <span aria-live="polite" style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
          {isLoading ? (
            <span style={{ display: 'block', width: 170, height: 36, borderRadius: 10, background: C.surf2, animation: 'nan-shimmer 1.4s ease infinite' }} />
          ) : hidden ? (
            <span style={{ fontSize: 'clamp(26px, 8vw, 32px)', fontWeight: 600, letterSpacing: '0.08em', color: C.text, lineHeight: 1.1 }}>••••••</span>
          ) : (
            <Figure C={C} text={headline} symbol={symbol} />
          )}
        </span>
        <ChevronDown size={20} color={C.t3} style={{ flexShrink: 0, marginTop: 6 }} />
      </button>

      <div style={{ marginTop: 2, fontSize: 13, color: C.t2, ...NUM }}>
        <span style={{ fontWeight: 600 }}>{accountLabel}</span>
        {!isLoading && !hidden && subline && <span style={{ color: C.t3 }}> · {subline}</span>}
      </div>

        </div>
        <span role="img" aria-label="Currency flag" style={{ width: 44, height: 44, borderRadius: 22, flexShrink: 0, marginTop: 6, background: C.surf2, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, lineHeight: 1, overflow: 'hidden' }}><Flag>{flag}</Flag></span>
      </div>

      {hydrated && !hasWallet && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 13, color: C.t2, marginBottom: 10 }}>Connect a wallet to see your balance</div>
          <ConnectKitButton />
        </div>
      )}

      {children && <div style={{ marginTop: 12 }}>{children}</div>}

      {footer && (
        <div style={{ marginTop: 10 }}>{footer}</div>
      )}
    </section>
  )
}
