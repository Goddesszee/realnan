/** Small building blocks for the Cards page: loading blocks, section titles, grouped list rows and the two menus. */
import type { CSSProperties, ElementType, ReactNode } from 'react'
import { ArrowDownToLine, ChevronRight, CirclePlus, KeyRound, Plus, Trash2 } from 'lucide-react'
import { F, T3, TEXT } from './ui'

/** A grey block that gently pulses while something loads. */
export function Skeleton({ w = '100%', h = 14, r = 8, style }: { w?: number | string; h?: number; r?: number; style?: CSSProperties }) {
  return (
    <>
      <style>{`@keyframes nan-skel { 0%,100% { opacity: .55 } 50% { opacity: 1 } } @media (prefers-reduced-motion: reduce) { .nan-skel { animation: none !important } }`}</style>
      <div aria-hidden className="nan-skel" style={{ width: w, height: h, borderRadius: r, background: 'var(--nan-surface3, #E1E6EE)', animation: 'nan-skel 1.4s ease-in-out infinite', ...style }} />
    </>
  )
}

/** A section heading with an optional action on the right. */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, margin: '26px 2px 10px', fontFamily: F }}>
      <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em', color: TEXT }}>{children}</h2>
      {action}
    </div>
  )
}

/** A rounded group of rows with thin dividers. */
export function Group({ children }: { children: ReactNode }) {
  return <div style={{ background: 'var(--nan-surface)', borderRadius: 22, overflow: 'hidden', fontFamily: F }}>{children}</div>
}

export function ListRow({ Icon, title, sub, onClick, disabled, danger, last, trailing }: { Icon: ElementType; title: string; sub?: string; onClick?: () => void; disabled?: boolean; danger?: boolean; last?: boolean; trailing?: ReactNode }) {
  return (
    <button onClick={onClick} disabled={disabled} className="nan-home-hit"
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: '13px 16px', minHeight: 58, border: 'none', borderBottom: last ? 'none' : '1px solid var(--nan-bdr)', background: 'transparent', textAlign: 'left', fontFamily: F, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1 }}>
      <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, flexShrink: 0, background: danger ? 'rgba(220,70,82,0.12)' : 'rgba(11,79,224,0.10)', color: danger ? '#DC4652' : 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={18} strokeWidth={1.9} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 500, color: danger ? '#DC4652' : TEXT }}>{title}</span>
        {sub && <span style={{ display: 'block', marginTop: 1, fontSize: 12.5, color: T3 }}>{sub}</span>}
      </span>
      {trailing ?? <ChevronRight size={18} color="var(--nan-text3)" style={{ flexShrink: 0 }} />}
    </button>
  )
}

/** Move money: the two ways money goes between the card wallet and a card. */
export function MoveMenu({ onTopUp, onWithdraw }: { onTopUp: () => void; onWithdraw: () => void }) {
  return (
    <Group>
      <ListRow Icon={Plus} title="Top up this card" sub="From your card funding wallet" onClick={onTopUp} />
      <ListRow Icon={ArrowDownToLine} title="Withdraw from this card" sub="Back to your card funding wallet" onClick={onWithdraw} last />
    </Group>
  )
}

/** Card settings: PIN, linking a card you already have, and closing the card. */
export function SettingsMenu({ canChangePin, canClose, onPin, onLink, onClose }: { canChangePin: boolean; canClose: boolean; onPin: () => void; onLink: () => void; onClose: () => void }) {
  return (
    <Group>
      {canChangePin && <ListRow Icon={KeyRound} title="Change PIN" sub="The PIN that approves card actions" onClick={onPin} />}
      <ListRow Icon={CirclePlus} title="Add a card you already have" onClick={onLink} last={!canClose} />
      {canClose && <ListRow Icon={Trash2} title="Close this card" sub="You will be asked to confirm" onClick={onClose} danger last />}
    </Group>
  )
}
