import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, NUM, ellipsis, shortName } from './shared'
import { label } from './RecentActivity'
import { activityToken } from '../../lib/activity-token'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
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
export function TransactionRow({ C, item, onClick, divider, compact, fmt }: { C: NanTheme; item: ActivityItem; onClick: () => void; divider?: boolean; /** Formats the amount in the currency the balance is shown in. */ fmt?: (i: ActivityItem) => string; /** Tighter row for the Home preview: status pill only, no local-currency line. */ compact?: boolean }) {
  const swapLike = item.type === 'swap' || item.type === 'bridge'
  const st = txStatus(item)
  const contacts = useAppStore(s => s.contacts)
  const cp = item.counterparty?.trim()
  // A saved contact's name comes first, then their NAN name, and only then the shortened address
  const nanName = useCounterpartyName(cp)
  const person = cp ? (contacts.find(c => c.address.toLowerCase() === cp.toLowerCase())?.name ?? (nanName || shortName(cp))) : ''
  const title = person && !swapLike ? `${item.sign === '+' ? 'From' : 'To'} ${person}` : person || label(item)
  const when = whenLabel(item.timestamp)
  // Under the name: what it was (Payment sent, Payment received, Token swap). The date and time sit on the right so nothing is cut off.
  const sub = label(item)
  const amountText = (fmt ?? formatAmount)(item)
  const inc = item.sign === '+'
  const good = C.isDark ? '#3DD68C' : '#159B59', bad = C.isDark ? '#FF7A85' : '#DC4652'
  const goodBg = C.isDark ? 'rgba(34,197,94,0.14)' : '#E5F7ED', badBg = C.isDark ? 'rgba(239,68,68,0.14)' : '#FCEAEC'
  const statusText = st === 'pending' ? 'Pending' : st === 'failed' ? 'Failed' : 'Done'
  if (compact) {
    // Clean Home row: round navy icon, the date above the name, the amount on the right with a small direction arrow.
    const when2 = st === 'done' ? when : `${statusText} · ${when}`
    return (
      <button
        onClick={onClick}
        className="nan-home-hit"
        aria-label={`${title}, ${amountText}, ${statusText}, ${sub}, ${when}. Open details`}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, minHeight: 'clamp(60px, 8.4dvh, 70px)', padding: '6px 0', textAlign: 'left', background: 'none', border: 'none', fontFamily: F, cursor: 'pointer' }}
      >
        <span aria-hidden style={{ width: 44, height: 44, borderRadius: 22, flexShrink: 0, background: C.blue, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {swapLike ? <ArrowLeftRight size={20} strokeWidth={2} /> : inc ? <ArrowDownLeft size={20} strokeWidth={2} /> : <ArrowUpRight size={20} strokeWidth={2} />}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 11.5, lineHeight: '15px', color: st === 'failed' ? bad : C.t3, ...NUM, ...ellipsis }}>{when2}</span>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: C.text, lineHeight: '21px', letterSpacing: '-0.01em', ...ellipsis }}>{title}</span>
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0 }}>
          <span aria-hidden style={{ display: 'flex', height: 14, color: swapLike ? C.t3 : inc ? good : bad }}>
            {swapLike ? <ArrowLeftRight size={13} /> : inc ? <ArrowDownLeft size={12} strokeWidth={2.2} /> : <ArrowUpRight size={12} strokeWidth={2.2} />}
          </span>
          <span style={{ fontSize: 15, fontWeight: 700, lineHeight: '21px', whiteSpace: 'nowrap', color: C.text, textDecoration: st === 'failed' ? 'line-through' : 'none', ...NUM }}>{amountText}</span>
        </span>
      </button>
    )
  }
  return (
    <button
      onClick={onClick}
      className="nan-home-hit"
      aria-label={`${title}, ${amountText}, ${statusText}, ${sub}, ${when}. Open details`}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 10, minHeight: compact ? 'clamp(46px, 6.4dvh, 56px)' : 54, padding: compact ? '4px 0' : '7px 0', textAlign: 'left',
        background: 'none', border: 'none', borderTop: divider ? `1px solid ${C.bdr}` : 'none', fontFamily: F, cursor: 'pointer',
      }}
    >
      {/* Same colours as the financial overview: received is green, sent is red */}
      <span aria-hidden style={{ width: 36, height: 36, borderRadius: 18, flexShrink: 0, background: swapLike ? C.surf2 : inc ? goodBg : badBg, color: swapLike ? C.t2 : inc ? good : bad, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {swapLike ? <ArrowLeftRight size={17} strokeWidth={2} /> : item.sign === '+' ? <ArrowDownLeft size={17} strokeWidth={2} /> : <ArrowUpRight size={17} strokeWidth={2} />}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text, lineHeight: '19px', ...ellipsis }}>{title}</span>
        <span style={{ display: 'block', fontSize: 12.5, color: C.t2, lineHeight: '17px', ...NUM, ...ellipsis }}>{sub}</span>
      </span>
      {/* Amount in green or red, with the date and time under it (and the status when it is not done) */}
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0 }}>
        <span style={{ fontSize: 14.5, fontWeight: 600, lineHeight: '19px', whiteSpace: 'nowrap', color: swapLike ? C.text : inc ? good : bad, textDecoration: st === 'failed' ? 'line-through' : 'none', ...NUM }}>
          {amountText}
        </span>
        <span style={{ fontSize: 12, lineHeight: '17px', color: C.t2, whiteSpace: 'nowrap', ...NUM }}>{st === 'done' ? when : `${statusText} · ${when}`}</span>
      </span>
    </button>
  )
}
