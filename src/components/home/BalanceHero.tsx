import { ConnectKitButton } from 'connectkit'
import { Eye, EyeOff, RefreshCw } from 'lucide-react'
import { F, HERO, NUM } from './shared'

interface Props {
  hidden: boolean
  onToggleHidden: () => void
  isLoading: boolean
  hasWallet: boolean
  hydrated: boolean
  /** Already formatted total, in USD or the user's display currency. */
  headline: string
  currencyLabel: string
  /** "≈ $12.34 USD" when a local display currency is active. */
  subline: string | null
  updatedAt: Date | null
  onRefresh: () => void
}

const iconBtn = {
  width: 36, height: 36, borderRadius: 18, border: 'none', background: 'transparent',
  display: 'flex', alignItems: 'center', justifyContent: 'center', color: HERO.t2, padding: 0,
} as const

/**
 * Compact total-balance card. Quick actions are a separate component (QuickActions).
 * Uses divs, not <nav>/<header>: global light-mode rules restyle those tags.
 */
export function BalanceHero({
  hidden, onToggleHidden, isLoading, hasWallet, hydrated,
  headline, currencyLabel, subline, updatedAt, onRefresh,
}: Props) {
  const needsWallet = hydrated && !hasWallet && !isLoading
  return (
    <section
      aria-label="Total balance"
      style={{
        background: HERO.bg, border: `1px solid ${HERO.border}`, borderRadius: 20,
        padding: '10px 8px 14px 16px', marginBottom: 12, fontFamily: F, color: HERO.text,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 }}>
        <span style={{ fontSize: 13, fontWeight: 500, color: HERO.t2 }}>Total balance</span>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          {updatedAt && hasWallet && (
            <button
              onClick={onRefresh}
              className="nan-home-hit"
              aria-label={`Refresh balance. Last updated ${updatedAt.toLocaleTimeString()}`}
              style={iconBtn}
            >
              <RefreshCw size={15} />
            </button>
          )}
          <button
            onClick={onToggleHidden}
            className="nan-home-hit"
            aria-label={hidden ? 'Show balance' : 'Hide balance'}
            aria-pressed={hidden}
            style={iconBtn}
          >
            {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
      </div>

      <div style={{ paddingRight: 8 }} aria-live="polite">
        {isLoading ? (
          <div style={{ width: 170, height: 38, borderRadius: 10, background: HERO.graphite, animation: 'nan-shimmer 1.4s ease infinite' }} />
        ) : (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
            <span style={{
              fontSize: 'clamp(28px, 8.5vw, 36px)', fontWeight: 800, letterSpacing: '-0.035em',
              lineHeight: 1.15, overflowWrap: 'anywhere', ...NUM,
            }}>
              {hidden ? '••••••' : headline}
            </span>
            <span style={{ fontSize: 14, fontWeight: 600, color: HERO.t2, flexShrink: 0 }}>{currencyLabel}</span>
          </div>
        )}
        {!isLoading && !hidden && subline && (
          <div style={{ marginTop: 2, fontSize: 13, color: HERO.t2, ...NUM }}>{subline}</div>
        )}
        {needsWallet && (
          <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, color: HERO.t2 }}>Connect a wallet to see your balance</span>
            <ConnectKitButton />
          </div>
        )}
      </div>
    </section>
  )
}
