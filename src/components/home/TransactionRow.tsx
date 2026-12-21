import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, NUM, ellipsis, shortName } from './shared'
import { label } from './RecentActivity'
import { TokenLogo } from '../ui/TokenLogo'
import { activityToken } from '../../lib/activity-token'
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { useDisplayCurrency } from '../../lib/display-currency'
import { useCounterpartyName } from '../../hooks/useCounterpartyName'

const TOKEN_RE = /\b(EURC|USDC|USDT|PYUSD|DAI|USDE|WBTC|WETH)\b/gi

/** The token a transaction moved: the swap target, otherwise the first token named in the entry. Defaults to USDC, the app's base currency. */
export function tokenOf(i: ActivityItem): string {
  const find = (t?: string) => t?.match(TOKEN_RE)?.map(m => m.toUpperCase()) ?? []
  if (i.type === 'swap') {
    const target = find(i.counterparty)[0] ?? find(i.description).pop()
    if (target) return target
  }
  return i.token ?? find(i.description)[0] ?? find(i.counterparty)[0] ?? 'USDC'
}

export type TxStatus = 'done' | 'pending' | 'failed'
export function txStatus(i: ActivityItem): TxStatus {
  if (['confirmed', 'completed'].includes(i.status)) return 'done'
  if (['pending', 'payment_protected'].includes(i.status)) return 'pending'
  return 'failed'
}

export function formatAmount(i: ActivityItem): string {
  const n = typeof i.amount === 'number' ? i.amount : Number(i.amount)
  const v = Number.isFinite(n) ? n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(i.amount)
  return `${i.sign === '+' ? '+' : '−'}${activityToken(i) === 'EURC' ? '€' : '$'}${v}`
}

/** "Today", "Yesterday" or "Dec 18", then the time. */
export function whenLabel(ts: Date | string | number): string {
  const d = new Date(ts)
  const time = d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((startOf(new Date()) - startOf(d)) / 86_400_000)
  if (days <= 0) return time
  if (days === 1) return `Yesterday, ${time}`
  return `${d.toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ${time}`
}

/** One transaction line. Used in the balance card and on the full Transactions page. */
export function TransactionRow({ C, item, onClick, divider, compact }: { C: NanTheme; item: ActivityItem; onClick: () => void; divider?: boolean; /** Tighter row for the Home preview: status pill only, no local-currency line. */ compact?: boolean }) {
  const token = tokenOf(item)
  const swapLike = item.type === 'swap' || item.type === 'bridge'
  const st = txStatus(item)
  const contacts = useAppStore(s => s.contacts)
  const { approx } = useDisplayCurrency()
  const cp = item.counterparty?.trim()
  // A saved contact's name comes first, then their NAN name, and only then the shortened address
  const nanName = useCounterpartyName(cp)
  const person = cp ? (contacts.find(c => c.address.toLowerCase() === cp.toLowerCase())?.name ?? (nanName || shortName(cp))) : ''
  const title = person && !swapLike ? `${item.sign === '+' ? 'From' : 'To'} ${person}` : person || label(item)
  const when = whenLabel(item.timestamp)
  const sub = [label(item), when].join(' · ')
  const statusText = st === 'pending' ? 'Pending' : st === 'failed' ? 'Failed' : 'Done'
  const statusColor = st === 'pending' ? C.gold : st === 'failed' ? C.red : C.green
  const local = token === 'USDC' && !swapLike && st !== 'failed' ? approx(Number(item.amount)) : null
  return (
    <button
      onClick={onClick}
      className="nan-home-hit"
      aria-label={`${title}, ${formatAmount(item)}, ${statusText}, ${sub}. Open details`}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 10, minHeight: compact ? 48 : 56, padding: compact ? '6px 0' : '8px 0', textAlign: 'left',
        background: 'none', border: 'none', borderTop: divider ? `1px solid ${C.bdr}` : 'none', fontFamily: F, cursor: 'pointer',
      }}
    >
      <span style={{ position: 'relative', width: 34, height: 34, flexShrink: 0 }}>
        <TokenLogo symbol={token} size={34} radius={17} />
        {!swapLike && (
          <span aria-hidden style={{ position: 'absolute', right: -3, bottom: -3, width: 16, height: 16, borderRadius: 8, border: `2px solid ${C.surf}`, boxSizing: 'border-box', background: st === 'failed' || item.sign !== '+' ? C.red : C.green, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {item.sign === '+' ? <ArrowDownLeft size={10} strokeWidth={3} /> : <ArrowUpRight size={10} strokeWidth={3} />}
          </span>
        )}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text, lineHeight: 1.3, ...ellipsis }}>{title}</span>
        {/* The date never truncates: when space runs out the whole date moves to the next line. */}
        <span style={{ display: 'flex', flexWrap: 'wrap', columnGap: 6, fontSize: 12, lineHeight: 1.35, color: C.t2, minWidth: 0 }}>
          <span style={{ whiteSpace: 'nowrap' }}>{label(item)} ·</span>
          <span style={{ whiteSpace: 'nowrap', ...NUM }}>{when}</span>
        </span>
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0, gap: 2 }}>
        <span style={{ fontSize: 14.5, fontWeight: 700, whiteSpace: 'nowrap', color: swapLike ? C.text : item.sign === '+' ? C.green : C.red, textDecoration: st === 'failed' ? 'line-through' : 'none', ...NUM }}>
          {formatAmount(item)}
        </span>
        {/* Status pill sits right under the amount on every row, so it lines up in one column. */}
        <span style={{ fontSize: 10.5, fontWeight: 600, padding: '0 7px', borderRadius: 999, color: statusColor, background: `${statusColor}1F` }}>{statusText}</span>
        {!compact && local && <span style={{ fontSize: 12, color: C.t3, whiteSpace: 'nowrap', ...NUM }}>{local}</span>}
      </span>
    </button>
  )
}
