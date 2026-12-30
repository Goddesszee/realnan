import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, NUM, ellipsis, shortName } from './shared'
import { label } from './RecentActivity'
import { activityToken } from '../../lib/activity-token'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { useCounterpartyName } from '../../hooks/useCounterpartyName'
import { useIsBusiness } from '../../hooks/useIsBusiness'
import { useBizBooks } from '../../lib/biz-books'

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

/** The person a naira bank payout went to, read from its description ("Naira payout to ZARA P. F."). Empty when no name was given. */
export function payoutReceiver(i: ActivityItem): string {
  const name = /^Naira payout to (.+)$/i.exec(i.description ?? '')?.[1]?.trim() ?? ''
  return name && name.toLowerCase() !== 'account holder' ? name : ''
}

/** Who the other side of a transaction is, as a name: a bank payout's receiver, a saved contact, their NAN name, and only then the shortened address. */
export function useCounterpartyLabel(i: ActivityItem): string {
  const contacts = useAppStore(s => s.contacts)
  const cp = i.counterparty?.trim()
  const nanName = useCounterpartyName(cp)
  const paid = payoutReceiver(i)
  if (paid) return paid
  if (!cp) return ''
  return contacts.find(c => c.address.toLowerCase() === cp.toLowerCase())?.name ?? (nanName || shortName(cp))
}

/** Descriptions that say nothing about who or what (so they are not worth showing as a title). */
const GENERIC = /^(payment (sent|received)|received [\d.,]+\s*\w*|sent [\d.,]+\s*\w*|agent send|bank transfer|transfer|credit|debit)$/i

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
export function TransactionRow({ C, item, onClick, divider, compact, history, onCard, fmt, equiv }: { C: NanTheme; item: ActivityItem; onClick: () => void; divider?: boolean; /** Formats the amount in the currency the transaction was made in. */ fmt?: (i: ActivityItem) => string; /** The same amount in the currency of the balance, when that differs. */ equiv?: (i: ActivityItem) => string | null; /** Tighter row for the Home preview: status pill only, no local-currency line. */ compact?: boolean; /** Sits on a grey card (Home), so the row itself is white. */ onCard?: boolean; /** The History page card: a soft blue card with a white round icon, the date, the amount and a status pill. */ history?: boolean }) {
  const swapLike = item.type === 'swap' || item.type === 'bridge'
  const st = txStatus(item)
  // The receiver's name for a bank payout; otherwise a saved contact's name, then their NAN name, and only then the shortened address
  const person = useCounterpartyLabel(item)
  // In business the row says what the payment was for (its category) and shows money in as green, so it reads at a glance.
  const business = useIsBusiness()
  const tag = useBizBooks().meta[item.id]?.category
  // Who it was with. With no name, the note says what it was (so two payments are not both just "Payment sent"); only then the generic label.
  const note = item.description?.trim() ?? ''
  const specific = note && !GENERIC.test(note) && note !== label(item) ? note.charAt(0).toUpperCase() + note.slice(1) : ''
  const title = person && !swapLike ? `${item.sign === '+' ? 'From' : 'To'} ${person}` : person || specific || label(item)
  const equivText = equiv?.(item) ?? null
  const when = whenLabel(item.timestamp)
  // Under the name: what it was (Payment sent, Payment received, Token swap). The date and time sit on the right so nothing is cut off.
  const sub = label(item)
  const amountText = (fmt ?? formatAmount)(item)
  const inc = item.sign === '+'
  const good = C.isDark ? '#3DD68C' : '#159B59', bad = C.isDark ? '#FF7A85' : '#EF4444'
  const goodBg = C.isDark ? 'rgba(16,185,129,0.14)' : '#E5F7ED', badBg = C.isDark ? 'rgba(239,68,68,0.14)' : '#FCEAEC'
  const failedWord = item.statusLabel ?? 'Failed'
  const statusText = st === 'pending' ? 'Pending' : st === 'failed' ? failedWord : 'Successful'
  if (history) {
    const pill = st === 'pending' ? { fg: C.isDark ? '#F5C451' : '#9A6B00', bg: C.isDark ? 'rgba(245,196,81,0.16)' : '#FFF1CC', text: 'Pending' } : st === 'failed' ? { fg: bad, bg: badBg, text: failedWord } : { fg: good, bg: goodBg, text: 'Success' }
    return (
      <button
        onClick={onClick}
        className="nan-home-hit"
        aria-label={`${title}, ${amountText}, ${statusText}, ${sub}, ${when}. Open details`}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '14px 14px', textAlign: 'left', background: C.isDark ? C.surf2 : '#EAF0FC', border: 'none', borderRadius: 22, fontFamily: F, cursor: 'pointer' }}
      >
        <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.isDark ? C.bg : '#FFFFFF', color: swapLike ? C.blue : inc ? good : bad, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {swapLike ? <ArrowLeftRight size={17} strokeWidth={2} /> : inc ? <ArrowDownLeft size={18} strokeWidth={2} /> : <ArrowUpRight size={18} strokeWidth={2} />}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text, lineHeight: '19px', overflowWrap: 'anywhere' }}>{title}</span>
          <span style={{ display: 'block', marginTop: 2, fontSize: 11.5, color: C.t2, lineHeight: '16px', ...NUM }}>{when}{equivText ? ` · ${equivText}` : ''}</span>
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0, textAlign: 'right' }}>
          <span style={{ fontSize: 14.5, fontWeight: 600, lineHeight: '19px', whiteSpace: 'nowrap', color: st === 'failed' ? bad : inc ? good : swapLike ? C.text : bad, textDecoration: st === 'failed' ? 'line-through' : 'none', ...NUM }}>{amountText}</span>
          <span style={{ fontSize: 10.5, fontWeight: 600, lineHeight: '14px', padding: '2px 10px', borderRadius: 10, color: pill.fg, background: pill.bg }}>{pill.text}</span>
        </span>
      </button>
    )
  }
  // Dark mode on a card: no card inside a card. Plain rows with a hairline between them, and a quieter date that still reads.
  const flat = !!(compact && onCard && C.isDark)
  if (compact) {
    // Calm Home row: a soft grey card, a black round icon, title and date on the left, amount and status on the right.
    return (
      <button
        onClick={onClick}
        className="nan-home-hit"
        aria-label={`${title}, ${amountText}, ${statusText}, ${sub}, ${when}. Open details`}
        style={flat
          ? { width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 2px', textAlign: 'left', background: 'transparent', border: 'none', borderTop: divider ? `1px solid ${C.bdr}` : 'none', borderRadius: 0, fontFamily: F, cursor: 'pointer' }
          : { width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', textAlign: 'left', background: onCard ? (C.isDark ? C.bg : '#FFFFFF') : (C.isDark ? C.surf2 : '#F5F6F8'), border: 'none', borderRadius: 20, fontFamily: F, cursor: 'pointer' }}
      >
        <span aria-hidden style={{ width: 36, height: 36, borderRadius: 18, flexShrink: 0, background: C.isDark ? C.surf2 : '#0B0D12', color: swapLike ? '#fff' : inc ? '#3DD68C' : '#FF7A85', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {swapLike ? <ArrowLeftRight size={16} strokeWidth={1.8} /> : inc ? <ArrowDownLeft size={17} strokeWidth={2} /> : <ArrowUpRight size={17} strokeWidth={2} />}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 500, color: C.text, lineHeight: '19px', overflowWrap: 'anywhere' }}>{title}</span>
          <span style={{ display: 'block', marginTop: 1, fontSize: 12, color: C.isDark ? C.t2 : C.t3, lineHeight: '16px', ...NUM }}>{business && tag ? `${tag} · ${when}` : when}</span>
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0, textAlign: 'right' }}>
          <span style={{ fontSize: 14, fontWeight: 500, lineHeight: '19px', whiteSpace: 'nowrap', color: business && inc && st !== 'failed' ? good : C.text, textDecoration: st === 'failed' ? 'line-through' : 'none', ...NUM }}>{amountText}</span>
          {st !== 'done' ? (
            <span style={{ marginTop: 1, fontSize: 12, fontWeight: 500, lineHeight: '16px', whiteSpace: 'nowrap', color: st === 'pending' ? C.gold : bad }}>{statusText}{equivText ? ` · ${equivText}` : ''}</span>
          ) : equivText ? (
            <span style={{ marginTop: 1, fontSize: 12, lineHeight: '16px', whiteSpace: 'nowrap', color: C.t2, ...NUM }}>{equivText}</span>
          ) : (
            <span style={{ marginTop: 1, fontSize: 12, fontWeight: 500, lineHeight: '16px', color: good }}>{statusText}</span>
          )}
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
        <span style={{ display: 'block', fontSize: 12.5, color: C.t2, lineHeight: '17px', ...NUM, ...ellipsis }}>{equivText ? `${sub} · ${when}` : sub}</span>
      </span>
      {/* Amount in green or red, with the date and time under it (and the status when it is not done) */}
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flexShrink: 0 }}>
        <span style={{ fontSize: 14.5, fontWeight: 600, lineHeight: '19px', whiteSpace: 'nowrap', color: swapLike ? C.text : inc ? good : bad, textDecoration: st === 'failed' ? 'line-through' : 'none', ...NUM }}>
          {amountText}
        </span>
        <span style={{ fontSize: 12, lineHeight: '17px', color: C.t2, whiteSpace: 'nowrap', ...NUM }}>{equivText ?? (st === 'done' ? when : `${statusText} · ${when}`)}</span>
      </span>
    </button>
  )
}
