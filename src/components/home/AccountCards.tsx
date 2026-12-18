import type { ElementType, ReactNode } from 'react'
import { Gift, Layers } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { TokenLogo } from '../ui/TokenLogo'
import { F, NUM, ellipsis } from './shared'

interface Props {
  C: NanTheme
  hidden: boolean
  isLoading: boolean
  usdc: string
  eurc: string
  /** Local-currency estimate (the chosen display currency, else NGN) once a rate is available. */
  local: { code: string; amount: string } | null
  /** Tapping the local card opens cash-out. Omit when cash-out is not offered. */
  onLocal?: () => void
  other: { networks: number; totalUsd: string }
  onOtherChains: () => void
  onRewards: () => void
}

/**
 * One fixed-size card used for every account. flex: 0 0 auto keeps cards side by side in the
 * horizontal carousel (they never shrink or wrap); `.nan-home-accounts` turns the row into a grid on desktop.
 */
function Card({ C, label, onClick, icon, title, caption, children }: {
  C: NanTheme; label: string; onClick?: () => void; icon: ReactNode; title: string; caption: string; children: ReactNode
}) {
  const style = {
    flex: '0 0 auto', width: 156, boxSizing: 'border-box', textAlign: 'left', fontFamily: F,
    background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, padding: 12,
    display: 'flex', flexDirection: 'column', gap: 10, color: C.text,
    boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.04)',
  } as const
  const inner = (
    <>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        {icon}
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 13, fontWeight: 700, lineHeight: 1.2, ...ellipsis }}>{title}</span>
          <span style={{ display: 'block', fontSize: 11, fontWeight: 500, color: C.t2, lineHeight: 1.3, ...ellipsis }}>{caption}</span>
        </span>
      </span>
      {children}
    </>
  )
  return onClick
    ? <button onClick={onClick} className="nan-home-hit" aria-label={label} style={style}>{inner}</button>
    : <div role="group" aria-label={label} style={style}>{inner}</div>
}

function Amount({ C, loading, hidden, children }: { C: NanTheme; loading: boolean; hidden: boolean; children: ReactNode }) {
  if (loading) return <span style={{ display: 'block', height: 22, width: 76, borderRadius: 7, background: C.surf2, animation: 'nan-shimmer 1.4s ease infinite' }} />
  return (
    <span style={{ display: 'block', fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.2, color: C.text, ...NUM, ...ellipsis }}>
      {hidden ? '••••' : children}
    </span>
  )
}

function Disc({ C, children }: { C: NanTheme; children: ReactNode }) {
  return (
    <span style={{
      width: 28, height: 28, borderRadius: 14, flexShrink: 0, background: C.blueDim, color: C.blue,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>{children}</span>
  )
}

const glyph = (Icon: ElementType) => <Icon size={15} strokeWidth={2} />

export function AccountCards({ C, hidden, isLoading, usdc, eurc, local, onLocal, other, onOtherChains, onRewards }: Props) {
  return (
    <div className="nan-home-scroll nan-home-accounts" role="group" aria-label="Accounts" style={{ marginBottom: 14 }}>
      <Card C={C} label="USDC balance on Arc" icon={<TokenLogo symbol="USDC" size={28} radius={14} />} title="USDC" caption="USD Coin · Arc">
        <Amount C={C} loading={isLoading} hidden={hidden}>{`$${usdc}`}</Amount>
      </Card>

      <Card C={C} label="EURC balance on Arc" icon={<TokenLogo symbol="EURC" size={28} radius={14} />} title="EURC" caption="Euro Coin · Arc">
        <Amount C={C} loading={isLoading} hidden={hidden}>{`€${eurc}`}</Amount>
      </Card>

      {local && (
        <Card
          C={C}
          label={`Estimated value in ${local.code}`}
          onClick={onLocal}
          icon={<span style={{ width: 28, height: 28, borderRadius: 14, flexShrink: 0, background: C.surf2, border: `1px solid ${C.bdr2}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 700, color: C.text }}>{local.code.slice(0, 3)}</span>}
          title={local.code}
          caption="Estimated value"
        >
          <Amount C={C} loading={isLoading} hidden={hidden}>{local.amount}</Amount>
        </Card>
      )}

      <Card C={C} label="Balances on other chains" onClick={onOtherChains} icon={<Disc C={C}>{glyph(Layers)}</Disc>} title="Other chains" caption={`${other.networks} ${other.networks === 1 ? 'network' : 'networks'}`}>
        <Amount C={C} loading={isLoading} hidden={hidden}>{`$${other.totalUsd}`}</Amount>
      </Card>

      <Card C={C} label="Rewards" onClick={onRewards} icon={<Disc C={C}>{glyph(Gift)}</Disc>} title="Rewards" caption="USDC">
        <span style={{ display: 'block', fontSize: 15, fontWeight: 700, lineHeight: 1.45, color: C.text }}>View rewards</span>
      </Card>
    </div>
  )
}
