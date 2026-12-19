import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, NUM, ellipsis, shortName } from './shared'
import { label } from './RecentActivity'
import { TokenLogo } from '../ui/TokenLogo'
import { activityToken } from '../../lib/activity-token'
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'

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

/** One transaction line. Used in the balance card and on the full Transactions page. */
export function TransactionRow({ C, item, onClick, divider }: { C: NanTheme; item: ActivityItem; onClick: () => void; divider?: boolean }) {
  const token = tokenOf(item)
  const swapLike = item.type === 'swap' || item.type === 'bridge'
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
      <span style={{ position: 'relative', width: 40, height: 40, flexShrink: 0 }}>
        <TokenLogo symbol={token} size={40} radius={20} />
        {!swapLike && (
          <span aria-hidden style={{ position: 'absolute', right: -3, bottom: -3, width: 18, height: 18, borderRadius: 9, border: `2px solid ${C.surf}`, boxSizing: 'border-box', background: st === 'failed' ? C.red : item.sign === '+' ? C.green : C.text, color: st === 'failed' || item.sign === '+' ? '#fff' : C.surf, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {item.sign === '+' ? <ArrowDownLeft size={10} strokeWidth={3} /> : <ArrowUpRight size={10} strokeWidth={3} />}
          </span>
        )}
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
