import type { ElementType, ReactNode } from 'react'
import { ChevronRight, Gift, Layers } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { TokenLogo } from '../ui/TokenLogo'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { currencyFlag } from '../../lib/display-currency'
import { F, NUM, R, currencySymbol, ellipsis } from './shared'
import { Flag } from '../ui/Flag'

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
  /** Inside the accounts sheet: no card chrome and no title (the sheet provides both). */
  bare?: boolean
}

function Row({ C, label, icon, name, sub, right, onClick, divider }: {
  C: NanTheme; label: string; icon: ReactNode; name: string; sub: string; right: ReactNode; onClick?: () => void; divider: boolean
}) {
  const style = {
    width: '100%', boxSizing: 'border-box', minHeight: 68, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12,
    background: 'none', border: 'none', textAlign: 'left', fontFamily: F, color: C.text,
    borderTop: divider ? `1px solid ${C.bdr}` : 'none',
  } as const
  const body = (
    <>
      {icon}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 600, lineHeight: 1.3, ...ellipsis }}>{name}</span>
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
  return <span style={{ fontSize: 16, fontWeight: 600, color: C.text, ...NUM, ...ellipsis }}>{hidden ? '••••' : children}</span>
}

function Disc({ C, Icon }: { C: NanTheme; Icon: ElementType }) {
  return (
    <span style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.surf2, border: `1px solid ${C.bdr}`, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={17} strokeWidth={2} />
    </span>
  )
}

export function AccountCards({ C, hidden, isLoading, usdc, eurc, local, onLocal, other, onOtherChains, onRewards, bare }: Props) {
  const desktop = useIsDesktop()
  return (
    <section
      aria-label="Accounts"
      style={bare ? { fontFamily: F } : { background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: R.card, overflow: 'hidden', marginBottom: 12, fontFamily: F }}
    >
      {!bare && <h2 style={{ margin: 0, padding: '14px 16px 6px', fontSize: 15, fontWeight: 600, color: C.text, letterSpacing: '-0.01em' }}>Accounts</h2>}

      <Row
        C={C} divider={false} label="USDC balance on Arc"
        icon={<TokenLogo symbol="USDC" size={40} radius={20} flag={desktop} />} name="USDC" sub="Arc network"
        right={<Amount C={C} loading={isLoading} hidden={hidden}>{`$${usdc}`}</Amount>}
      />

      <Row
        C={C} divider label="EURC balance on Arc"
        icon={<TokenLogo symbol="EURC" size={40} radius={20} flag={desktop} />} name="EURC" sub="Arc network"
        right={<Amount C={C} loading={isLoading} hidden={hidden}>{`€${eurc}`}</Amount>}
      />

      {local && (
        <Row
          C={C} divider onClick={onLocal}
          label={onLocal ? `Portfolio value in ${local.code}. Open cash out` : `Portfolio value in ${local.code}`}
          icon={
            <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.surf2, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22 }}>
              <Flag>{currencyFlag(local.code)}</Flag>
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
