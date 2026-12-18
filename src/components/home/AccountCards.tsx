import type { ElementType, ReactNode } from 'react'
import { ChevronRight, Gift, Layers } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { TokenLogo } from '../ui/TokenLogo'
import { F, NUM, R, ellipsis } from './shared'

interface Props {
  C: NanTheme
  hidden: boolean
  isLoading: boolean
  usdc: string
  eurc: string
  /** Total portfolio value in the display currency (or NGN), derived from live FX. Null when no rate exists. */
  local: { code: string; amount: string } | null
  /** Opens cash out from the local-currency row. Omitted when cash out is not available. */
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

function Row({ C, label, icon, name, sub, right, onClick, divider }: {
  C: NanTheme; label: string; icon: ReactNode; name: string; sub: string; right: ReactNode; onClick?: () => void; divider: boolean
}) {
  const style = {
    width: '100%', boxSizing: 'border-box', minHeight: 64, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 12,
    background: 'none', border: 'none', textAlign: 'left', fontFamily: F, color: C.text,
    borderTop: divider ? `1px solid ${C.bdr}` : 'none',
  } as const
  const body = (
    <>
      {icon}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 600, lineHeight: 1.3, ...ellipsis }}>{name}</span>
        <span style={{ display: 'block', fontSize: 13, color: C.t2, lineHeight: 1.3, ...ellipsis }}>{sub}</span>
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, maxWidth: '55%' }}>{right}</span>
      {onClick && <ChevronRight size={16} color={C.t3} style={{ flexShrink: 0, marginLeft: -2 }} />}
    </>
  )
  return onClick
    ? <button onClick={onClick} className="nan-home-hit" aria-label={label} style={{ ...style, cursor: 'pointer' }}>{body}</button>
    : <div role="group" aria-label={label} style={style}>{body}</div>
}

function Amount({ C, loading, hidden, children }: { C: NanTheme; loading: boolean; hidden: boolean; children: ReactNode }) {
  if (loading) return <span style={{ display: 'block', height: 20, width: 72, borderRadius: 6, background: C.surf2, animation: 'nan-shimmer 1.4s ease infinite' }} />
  return <span style={{ fontSize: 15, fontWeight: 600, color: C.text, ...NUM, ...ellipsis }}>{hidden ? '••••' : children}</span>
}

function Disc({ C, Icon }: { C: NanTheme; Icon: ElementType }) {
  return (
    <span style={{ width: 36, height: 36, borderRadius: 18, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={17} strokeWidth={2} />
    </span>
  )
}

export function AccountCards({ C, hidden, isLoading, usdc, eurc, local, onLocal, other, onOtherChains, onRewards }: Props) {
  return (
    <section
      aria-label="Accounts"
      style={{
        background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: R.card, overflow: 'hidden', marginBottom: 12, fontFamily: F,
        boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.04)',
      }}
    >
      <h2 style={{ margin: 0, padding: '14px 16px 6px', fontSize: 15, fontWeight: 600, color: C.text, letterSpacing: '-0.01em' }}>Accounts</h2>

      <Row
        C={C} divider={false} label="USDC balance on Arc"
        icon={<TokenLogo symbol="USDC" size={36} radius={18} />} name="USDC" sub="Arc network"
        right={<Amount C={C} loading={isLoading} hidden={hidden}>{`$${usdc}`}</Amount>}
      />

      <Row
        C={C} divider label="EURC balance on Arc"
        icon={<TokenLogo symbol="EURC" size={36} radius={18} />} name="EURC" sub="Arc network"
        right={<Amount C={C} loading={isLoading} hidden={hidden}>{`€${eurc}`}</Amount>}
      />

      {local && (
        <Row
          C={C} divider onClick={onLocal}
          label={onLocal ? `Portfolio value in ${local.code}. Open cash out` : `Portfolio value in ${local.code}`}
          icon={
            <span style={{ width: 36, height: 36, borderRadius: 18, flexShrink: 0, background: C.surf2, border: `1px solid ${C.bdr2}`, color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700 }}>
              {local.code.slice(0, 3)}
            </span>
          }
          name={local.code} sub={onLocal ? 'Estimated value · Cash out' : 'Estimated value'}
          right={<Amount C={C} loading={isLoading} hidden={hidden}>{`${currencySymbol(local.code)}${local.amount}`}</Amount>}
        />
      )}

      <Row
        C={C} divider onClick={onOtherChains} label="Balances on other chains"
        icon={<Disc C={C} Icon={Layers} />} name="Other chains" sub={`${other.networks} ${other.networks === 1 ? 'network' : 'networks'}`}
        right={<Amount C={C} loading={isLoading} hidden={hidden}>{`$${other.totalUsd}`}</Amount>}
      />

      <Row
        C={C} divider onClick={onRewards} label="Rewards"
        icon={<Disc C={C} Icon={Gift} />} name="Rewards" sub="USDC"
        right={<span style={{ fontSize: 14, fontWeight: 600, color: C.blue }}>View</span>}
      />
    </section>
  )
}
