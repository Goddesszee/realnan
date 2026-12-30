import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'

export type Side = 'sent' | 'received'

const R = 78
const SW = 16
const CIRC = 2 * Math.PI * R

/**
 * The top of History: a Sent / Received switch, a ring that shows how the two sides compare, and the total for the side you picked.
 * The ring is Nαn blue for the chosen side and a pale blue for the other, so it reads at a glance.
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
  const gap = mine > 0 && other > 0 ? 5 : 0
  const mineLen = total > 0 ? Math.max(0, (mine / total) * CIRC - gap) : 0
  const otherLen = total > 0 ? Math.max(0, (other / total) * CIRC - gap) : 0
  const track = C.isDark ? C.surf2 : '#ECEFF4'

  const tabs: { id: Side; label: string }[] = [{ id: 'sent', label: 'Sent' }, { id: 'received', label: 'Received' }]
  const row = (id: Side, label: string, amount: number, n: number) => {
    const on = id === side
    return (
      <button key={id} onClick={() => onSide(id)} className="nan-home-hit" aria-pressed={on}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 20, border: 'none', textAlign: 'left', fontFamily: F, cursor: 'pointer', background: C.isDark ? C.surf2 : '#F5F6F8' }}>
        <span aria-hidden style={{ width: 12, height: 12, borderRadius: 6, flexShrink: 0, background: on ? C.blue : 'rgba(18,89,245,0.25)' }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 500, color: C.text }}>{label}</span>
          <span style={{ display: 'block', fontSize: 12, color: C.t3 }}>{n} {n === 1 ? 'payment' : 'payments'}</span>
        </span>
        <span style={{ fontSize: 14, fontWeight: 600, color: C.text, fontVariantNumeric: 'tabular-nums' }}>{money(amount)}</span>
      </button>
    )
  }

  return (
    <div style={{ fontFamily: F }}>
      <div role="tablist" aria-label="Sent or received" style={{ display: 'flex', gap: 6, padding: 3, borderRadius: 14, background: C.isDark ? C.surf2 : 'rgba(18,89,245,0.06)' }}>
        {tabs.map(t => (
          <button key={t.id} role="tab" aria-selected={side === t.id} onClick={() => onSide(t.id)}
            style={{ flex: 1, minHeight: 38, minWidth: 0, borderRadius: 11, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 14.5, fontWeight: side === t.id ? 600 : 500, background: side === t.id ? C.surf : 'transparent', color: side === t.id ? C.text : C.t2, WebkitTapHighlightColor: 'transparent' }}>
            {t.label}
          </button>
        ))}
      </div>

      <div style={{ position: 'relative', width: 200, height: 200, margin: '18px auto 16px' }}>
        <svg width="200" height="200" viewBox="0 0 200 200" role="img" aria-label={`${pending ? 'Pending ' : ''}${side === 'sent' ? 'Sent' : 'Received'} ${money(mine)} of ${money(total)}`}>
          <g transform="rotate(-90 100 100)" fill="none" strokeWidth={SW}>
            <circle cx="100" cy="100" r={R} stroke={track} />
            {otherLen > 0 && <circle cx="100" cy="100" r={R} stroke="rgba(18,89,245,0.25)" strokeDasharray={`${otherLen} ${CIRC - otherLen}`} strokeDashoffset={-(mineLen + gap)} />}
            {mineLen > 0 && <circle cx="100" cy="100" r={R} stroke={C.blue} strokeDasharray={`${mineLen} ${CIRC - mineLen}`} style={{ filter: 'drop-shadow(0 0 6px rgba(18,89,245,0.35))' }} />}
          </g>
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 34px', textAlign: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 500, color: C.t2 }}>{pending ? 'Pending ' : ''}{side === 'sent' ? (pending ? 'sent' : 'Sent') : (pending ? 'received' : 'Received')}</span>
          <span style={{ marginTop: 2, fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, fontVariantNumeric: 'tabular-nums', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{money(mine)}</span>
          <span style={{ marginTop: 2, fontSize: 12, color: C.t3 }}>{count} {count === 1 ? 'payment' : 'payments'}</span>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {row('received', 'Received', received, receivedCount)}
        {row('sent', 'Sent', sent, sentCount)}
      </div>
    </div>
  )
}
