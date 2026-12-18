import type { ElementType, ReactNode } from 'react'
import { Gift, Layers } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { TokenLogo } from '../ui/TokenLogo'
import { F, NUM, ellipsis } from './shared'

const CARD_W = 158

interface Props {
  C: NanTheme
  hidden: boolean
  isLoading: boolean
  usdc: string
  eurc: string
  /** Present only when the user picked a non-USD display currency and a rate is available. */
  local: { code: string; amount: string } | null
  other: { networks: number; totalUsd: string }
  onOtherChains: () => void
  onRewards: () => void
}

function Shell({ C, label, interactive, onClick, children }: {
  C: NanTheme; label: string; interactive?: boolean; onClick?: () => void; children: ReactNode
}) {
  const style = {
    width: CARD_W, flexShrink: 0, boxSizing: 'border-box', textAlign: 'left', fontFamily: F,
    background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: 14,
    display: 'flex', flexDirection: 'column', gap: 12, color: C.text,
    boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.04)',
  } as const
  if (interactive) {
    return <button onClick={onClick} className="nan-home-hit" aria-label={label} style={style}>{children}</button>
  }
  return <div role="group" aria-label={label} style={style}>{children}</div>
}

function Badge({ C, children }: { C: NanTheme; children: ReactNode }) {
  return (
    <span style={{
      alignSelf: 'flex-start', fontSize: 11, fontWeight: 600, color: C.t2,
      background: C.surf2, borderRadius: 8, padding: '3px 8px', whiteSpace: 'nowrap',
    }}>{children}</span>
  )
}

function Amount({ C, loading, hidden, children }: { C: NanTheme; loading: boolean; hidden: boolean; children: ReactNode }) {
  if (loading) return <div style={{ height: 24, width: 72, borderRadius: 8, background: C.surf2, animation: 'nan-shimmer 1.4s ease infinite' }} />
  return (
    <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', color: C.text, lineHeight: 1.2, ...NUM, ...ellipsis }}>
      {hidden ? '••••' : children}
    </div>
  )
}

function IconDisc({ C, Icon }: { C: NanTheme; Icon: ElementType }) {
  return (
    <span style={{ width: 32, height: 32, borderRadius: 16, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={16} strokeWidth={2} />
    </span>
  )
}

export function AccountCards({ C, hidden, isLoading, usdc, eurc, local, other, onOtherChains, onRewards }: Props) {
  return (
    <div className="nan-home-scroll" style={{ marginBottom: 14 }} role="group" aria-label="Accounts">
      <Shell C={C} label="USDC balance on Arc">
        <TokenLogo symbol="USDC" size={32} radius={16} />
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, color: C.t2, marginBottom: 2 }}>USD Coin</div>
          <Amount C={C} loading={isLoading} hidden={hidden}>{`$${usdc}`}</Amount>
        </div>
        <Badge C={C}>USDC · Arc</Badge>
      </Shell>

      <Shell C={C} label="EURC balance on Arc">
        <TokenLogo symbol="EURC" size={32} radius={16} />
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, color: C.t2, marginBottom: 2 }}>Euro Coin</div>
          <Amount C={C} loading={isLoading} hidden={hidden}>{`€${eurc}`}</Amount>
        </div>
        <Badge C={C}>EURC · Arc</Badge>
      </Shell>

      {local && (
        <Shell C={C} label={`Total value in ${local.code}`}>
          <span style={{
            width: 32, height: 32, borderRadius: 16, background: C.surf2, border: `1px solid ${C.bdr2}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, color: C.text,
          }}>{local.code.slice(0, 3)}</span>
          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: C.t2, marginBottom: 2 }}>Local value</div>
            <Amount C={C} loading={isLoading} hidden={hidden}>{local.amount}</Amount>
          </div>
          <Badge C={C}>{local.code} · Estimate</Badge>
        </Shell>
      )}

      <Shell C={C} label="Balances on other chains" interactive onClick={onOtherChains}>
        <IconDisc C={C} Icon={Layers} />
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, color: C.t2, marginBottom: 2 }}>Other chains</div>
          <Amount C={C} loading={isLoading} hidden={hidden}>{`$${other.totalUsd}`}</Amount>
        </div>
        <Badge C={C}>{other.networks} {other.networks === 1 ? 'network' : 'networks'}</Badge>
      </Shell>

      <Shell C={C} label="Rewards" interactive onClick={onRewards}>
        <IconDisc C={C} Icon={Gift} />
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, color: C.t2, marginBottom: 2 }}>Rewards</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: C.text, letterSpacing: '-0.01em', lineHeight: 1.5 }}>View rewards</div>
        </div>
        <Badge C={C}>USDC</Badge>
      </Shell>
      <div aria-hidden style={{ width: 2, flexShrink: 0 }} />
    </div>
  )
}
