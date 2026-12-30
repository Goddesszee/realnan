import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'

export type Side = 'sent' | 'received'

const R = 40
const SW = 11
const CIRC = 2 * Math.PI * R

/**
 * The top of History, kept short so the whole page fits: one card with a small ring on the left and the two sides (Received, Sent) on the right.
 * Tap a side to see it in the ring. The ring is Nαn blue for the chosen side and a pale blue for the other.
 */
export function HistorySummary({ C, pending, side, onSide, sent, received, sentCount, receivedCount, money }: {
  C: NanTheme
  /** The totals are of payments still waiting to complete, not of confirmed ones. */
  pending?: boolean
  side: Side
  onSide: (s: Side) => void
  /** Totals in dollars. */
  sent: number
  received: number
  sentCount: number
  receivedCount: number
  /** Formats dollars in the currency shown on Home. */
  money: (usd: number) => string
}) {
  const mine = side === 'sent' ? sent : received
  const other = side === 'sent' ? received : sent
  const count = side === 'sent' ? sentCount : receivedCount
  const total = mine + other
  const gap = mine > 0 && other > 0 ? 3 : 0
  const mineLen = total > 0 ? Math.max(0, (mine / total) * CIRC - gap) : 0
  const otherLen = total > 0 ? Math.max(0, (other / total) * CIRC - gap) : 0
  const track = C.isDark ? C.surf2 : '#ECEFF4'
  const pale = 'rgba(18,89,245,0.25)'

  const row = (id: Side, label: string, amount: number, n: number) => {
    const on = id === side
    return (
      <button key={id} onClick={() => onSide(id)} className="nan-home-hit" aria-pressed={on}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', minHeight: 0, borderRadius: 14, border: `1px solid ${on ? C.blue : 'transparent'}`, textAlign: 'left', fontFamily: F, cursor: 'pointer', background: on ? C.blueDim : 'transparent' }}>
        <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, flexShrink: 0, background: on ? C.blue : pale }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 13.5, fontWeight: 500, color: C.text }}>{pending ? 'Pending ' : ''}{label}</span>
          <span style={{ display: 'block', fontSize: 11.5, color: C.t3 }}>{n} {n === 1 ? 'payment' : 'payments'}</span>
        </span>
        <span style={{ fontSize: 14, fontWeight: 600, color: C.text, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{money(amount)}</span>
      </button>
    )
  }

  return (
    <div style={{ fontFamily: F, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 10px 10px 14px', borderRadius: 20, border: `1px solid ${C.bdr}`, background: C.isDark ? C.surf : '#FFFFFF' }}>
      <div style={{ position: 'relative', width: 96, height: 96, flexShrink: 0 }}>
        <svg width="96" height="96" viewBox="0 0 96 96" role="img" aria-label={`${pending ? 'Pending ' : ''}${side === 'sent' ? 'Sent' : 'Received'} ${money(mine)} of ${money(total)}`}>
          <g transform="rotate(-90 48 48)" fill="none" strokeWidth={SW}>
            <circle cx="48" cy="48" r={R} stroke={track} />
            {otherLen > 0 && <circle cx="48" cy="48" r={R} stroke={pale} strokeDasharray={`${otherLen} ${CIRC - otherLen}`} strokeDashoffset={-(mineLen + gap)} />}
            {mineLen > 0 && <circle cx="48" cy="48" r={R} stroke={C.blue} strokeDasharray={`${mineLen} ${CIRC - mineLen}`} />}
          </g>
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
          <span style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{count}</span>
          <span style={{ fontSize: 10.5, color: C.t3 }}>{count === 1 ? 'payment' : 'payments'}</span>
        </div>
      </div>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {row('received', 'Received', received, receivedCount)}
        {row('sent', 'Sent', sent, sentCount)}
      </div>
    </div>
  )
}
