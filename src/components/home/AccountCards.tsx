import type { ElementType, ReactNode } from 'react'
import { ChevronRight, Gift, Layers } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { TokenLogo } from '../ui/TokenLogo'
import { F, NUM, R, SECTION_GAP, ellipsis } from './shared'

const CARD_W = 168

interface Props {
  C: NanTheme
  hidden: boolean
  isLoading: boolean
  usdc: string
  eurc: string
  /** Total portfolio value in the display currency (or NGN), derived from live FX. Null when no rate exists. */
  local: { code: string; amount: string } | null
  /** Opens cash out from the local-currency card. Omitted when cash out is not available. */
  onLocal?: () => void
  other: { networks: number; totalUsd: string }
  onOtherChains: () => void
  onRewards: () => void
}

function currencySymbol(code: string): string {
  try {
    const part = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0).find(p => p.type === 'currency')
    return part && part.value !== code ? part.value : ''
  } catch { return '' }
}

function Card({ C, label, onClick, icon, name, sub, children }: {
  C: NanTheme; label: string; onClick?: () => void; icon: ReactNode; name: string; sub: string; children: ReactNode
}) {
  const style = {
    width: CARD_W, flexShrink: 0, boxSizing: 'border-box', textAlign: 'left', fontFamily: F, color: C.text,
    background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: R.card, padding: 14,
    display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14, minHeight: 104,
  } as const
  const body = (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        {icon}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.25, ...ellipsis }}>{name}</div>
          <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.3, ...ellipsis }}>{sub}</div>
        </div>
        {onClick && <ChevronRight size={14} color={C.t3} style={{ flexShrink: 0 }} />}
      </div>
      {children}
    </>
  )
  return onClick
    ? <button onClick={onClick} className="nan-home-hit" aria-label={label} style={style}>{body}</button>
    : <div role="group" aria-label={label} style={style}>{body}</div>
}

function Amount({ C, loading, hidden, children }: { C: NanTheme; loading: boolean; hidden: boolean; children: ReactNode }) {
  if (loading) return <div style={{ height: 24, width: 84, borderRadius: 8, background: C.surf2, animation: 'nan-shimmer 1.4s ease infinite' }} />
  return (
    <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.2, color: C.text, ...NUM, ...ellipsis }}>
      {hidden ? '••••' : children}
    </div>
  )
}

function Disc({ C, Icon }: { C: NanTheme; Icon: ElementType }) {
  return (
    <span style={{ width: 32, height: 32, borderRadius: 16, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={16} strokeWidth={2} />
    </span>
  )
}

export function AccountCards({ C, hidden, isLoading, usdc, eurc, local, onLocal, other, onOtherChains, onRewards }: Props) {
  return (
    <section aria-label="Accounts" style={{ marginBottom: SECTION_GAP }}>
      {/* Layout is inline on purpose: a swipeable row on phones must never depend on stylesheet order or a cached CSS file.
          The desktop grid override in nan-theme.css uses !important. */}
      <div
        className="nan-home-accounts"
        style={{
          display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', gap: 10,
          overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollSnapType: 'x proximity',
          scrollbarWidth: 'none', paddingBottom: 2,
        }}
      >
        <Card C={C} label="USDC balance on Arc" icon={<TokenLogo symbol="USDC" size={32} radius={16} />} name="USDC" sub="Arc network">
          <Amount C={C} loading={isLoading} hidden={hidden}>{`$${usdc}`}</Amount>
        </Card>

        <Card C={C} label="EURC balance on Arc" icon={<TokenLogo symbol="EURC" size={32} radius={16} />} name="EURC" sub="Arc network">
          <Amount C={C} loading={isLoading} hidden={hidden}>{`€${eurc}`}</Amount>
        </Card>

        {local && (
          <Card
            C={C}
            label={onLocal ? `Portfolio value in ${local.code}. Open cash out` : `Portfolio value in ${local.code}`}
            onClick={onLocal}
            icon={
              <span style={{ width: 32, height: 32, borderRadius: 16, flexShrink: 0, background: C.surf2, border: `1px solid ${C.bdr2}`, color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700 }}>
                {local.code.slice(0, 3)}
              </span>
            }
            name={local.code}
            sub={onLocal ? 'Tap to cash out' : 'Estimated value'}
          >
            <Amount C={C} loading={isLoading} hidden={hidden}>{`${currencySymbol(local.code)}${local.amount}`}</Amount>
          </Card>
        )}

        <Card C={C} label="Balances on other chains" onClick={onOtherChains} icon={<Disc C={C} Icon={Layers} />} name="Chains" sub={`${other.networks} ${other.networks === 1 ? 'network' : 'networks'}`}>
          <Amount C={C} loading={isLoading} hidden={hidden}>{`$${other.totalUsd}`}</Amount>
        </Card>

        <Card C={C} label="Rewards" onClick={onRewards} icon={<Disc C={C} Icon={Gift} />} name="Rewards" sub="USDC">
          <div style={{ fontSize: 15, fontWeight: 600, color: C.blue, lineHeight: 1.3 }}>View rewards</div>
        </Card>
      </div>
    </section>
  )
}
