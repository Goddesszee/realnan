import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, NUM, ellipsis, shortName } from './shared'
import { iconFor, label } from './RecentActivity'

export type TxStatus = 'done' | 'pending' | 'failed'
export function txStatus(i: ActivityItem): TxStatus {
  if (['confirmed', 'completed'].includes(i.status)) return 'done'
  if (['pending', 'payment_protected'].includes(i.status)) return 'pending'
  return 'failed'
}

export function formatAmount(i: ActivityItem): string {
  const n = typeof i.amount === 'number' ? i.amount : Number(i.amount)
  const v = Number.isFinite(n) ? n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(i.amount)
  return `${i.sign === '+' ? '+' : '−'}$${v}`
}

/** One transaction line. Used in the balance card and on the full Transactions page. */
export function TransactionRow({ C, item, onClick, divider }: { C: NanTheme; item: ActivityItem; onClick: () => void; divider?: boolean }) {
  const ic = iconFor(item, C)
  const st = txStatus(item)
  const cp = item.counterparty?.trim()
  const time = new Date(item.timestamp).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })
  const sub = [cp ? label(item) : '', time, st === 'pending' ? 'Pending' : st === 'failed' ? 'Failed' : ''].filter(Boolean).join(' · ')
  return (
    <button
      onClick={onClick}
      className="nan-home-hit"
      aria-label={`${cp ? shortName(cp) : label(item)}, ${formatAmount(item)}, ${sub}. Open details`}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, padding: '10px 0', textAlign: 'left',
        background: 'none', border: 'none', borderTop: divider ? `1px solid ${C.bdr}` : 'none', fontFamily: F, cursor: 'pointer',
      }}
    >
      <span style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: ic.bg, color: ic.fg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {ic.node}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: C.text, lineHeight: 1.3, ...ellipsis }}>{cp ? shortName(cp) : label(item)}</span>
        <span style={{ display: 'block', fontSize: 13, lineHeight: 1.3, color: st === 'failed' ? C.red : st === 'pending' ? C.gold : C.t2, ...ellipsis }}>{sub}</span>
      </span>
      <span style={{ fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap', color: item.sign === '+' ? C.green : C.text, textDecoration: st === 'failed' ? 'line-through' : 'none', ...NUM }}>
        {formatAmount(item)}
      </span>
    </button>
  )
}
