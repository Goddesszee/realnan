import type { ElementType } from 'react'
import { ConnectKitButton } from 'connectkit'
import { Eye, EyeOff, RefreshCw, Sparkles } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, HERO, NUM } from './shared'

export interface HeroAction {
  id: string
  label: string
  Icon: ElementType
  onClick: () => void
  primary?: boolean
  /** Marks the AI entry with a small sparkle badge. */
  ai?: boolean
}

interface Props {
  C: NanTheme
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
  actions: HeroAction[]
}

function Skeleton({ w, h }: { w: number; h: number }) {
  return <div style={{ width: w, height: h, borderRadius: 10, background: HERO.chip, animation: 'nan-shimmer 1.4s ease infinite' }} />
}

export function BalanceHero({
  C, hidden, onToggleHidden, isLoading, hasWallet, hydrated,
  headline, currencyLabel, subline, updatedAt, onRefresh, actions,
}: Props) {
  const iconBtn = {
    width: 36, height: 36, borderRadius: 18, border: 'none', background: 'transparent',
    display: 'flex', alignItems: 'center', justifyContent: 'center', color: HERO.t2,
  } as const

  return (
    <section
      aria-label="Total balance"
      style={{
        background: HERO.bg, border: `1px solid ${HERO.border}`, borderRadius: 24,
        padding: '18px 18px 16px', marginBottom: 16, fontFamily: F, color: HERO.text,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 36 }}>
        <span style={{ fontSize: 13, fontWeight: 500, color: HERO.t2 }}>Total balance</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginRight: -8 }}>
          {updatedAt && hasWallet && (
            <button
              onClick={onRefresh}
              className="nan-home-hit"
              aria-label={`Refresh balance. Last updated ${updatedAt.toLocaleTimeString()}`}
              style={iconBtn}
            >
              <RefreshCw size={14} />
            </button>
          )}
          <button
            onClick={onToggleHidden}
            className="nan-home-hit"
            aria-label={hidden ? 'Show balance' : 'Hide balance'}
            aria-pressed={hidden}
            style={iconBtn}
          >
            {hidden ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      <div style={{ marginTop: 2, minHeight: 48 }} aria-live="polite">
        {isLoading ? (
          <Skeleton w={190} h={42} />
        ) : (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
            <span style={{
              fontSize: 'clamp(32px, 9.5vw, 42px)', fontWeight: 800, letterSpacing: '-0.035em',
              lineHeight: 1.1, overflowWrap: 'anywhere', ...NUM,
            }}>
              {hidden ? '••••••' : headline}
            </span>
            <span style={{ fontSize: 15, fontWeight: 600, color: HERO.t2 }}>{currencyLabel}</span>
          </div>
        )}
      </div>

      <div style={{ marginTop: 6, fontSize: 13, color: HERO.t3, minHeight: 18, ...NUM }}>
        {!isLoading && !hidden && subline}
        {hydrated && !hasWallet && !isLoading && 'Connect a wallet to see your balance'}
      </div>

      {hydrated && !hasWallet && (
        <div style={{ marginTop: 12 }}><ConnectKitButton /></div>
      )}

      <div style={{ height: 1, background: HERO.hairline, margin: '16px 0 14px' }} />

      <nav
        aria-label="Quick actions"
        style={{ display: 'grid', gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))`, gap: 6 }}
      >
        {actions.map(({ id, label, Icon, onClick, primary, ai }) => (
          <button
            key={id}
            onClick={onClick}
            className="nan-home-hit"
            style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
              background: 'none', border: 'none', padding: '2px 0', fontFamily: F, minWidth: 0,
            }}
          >
            <span style={{
              position: 'relative', width: 52, height: 52, borderRadius: 26,
              background: primary ? C.blue : HERO.chip,
              border: primary ? 'none' : `1px solid ${HERO.chipBd}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff',
            }}>
              <Icon size={21} strokeWidth={primary ? 2.2 : 1.8} />
              {ai && (
                <span style={{
                  position: 'absolute', top: -2, right: -2, width: 16, height: 16, borderRadius: 8,
                  background: C.blue, border: `2px solid ${HERO.bg}`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Sparkles size={8} color="#fff" strokeWidth={2.6} />
                </span>
              )}
            </span>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.88)', whiteSpace: 'nowrap' }}>{label}</span>
          </button>
        ))}
      </nav>
    </section>
  )
}
