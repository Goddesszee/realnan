import { useMemo, useState, type ReactNode } from 'react'
import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bot, ChevronRight, ExternalLink, Repeat2, ShoppingBag,
} from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, MONO, NUM, ellipsis, sectionTitle } from './shared'

type Filter = 'all' | 'sent' | 'received' | 'swaps' | 'agent'
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'sent', label: 'Sent' }, { key: 'received', label: 'Received' },
  { key: 'swaps', label: 'Swaps' }, { key: 'agent', label: 'Agent' },
]
const MAX_ROWS = 6

const isAgent = (i: ActivityItem) => !!i.agentInitiated || i.type === 'agent_purchase'
const isSwapLike = (i: ActivityItem) => i.type === 'swap' || i.type === 'bridge'

function matches(i: ActivityItem, f: Filter): boolean {
  if (f === 'sent') return i.sign === '-' && !isAgent(i) && !isSwapLike(i)
  if (f === 'received') return i.sign === '+'
  if (f === 'swaps') return isSwapLike(i)
  if (f === 'agent') return isAgent(i)
  return true
}

function label(i: ActivityItem): string {
  if (isAgent(i)) return 'Agent payment'
  if (i.type === 'swap') return 'Token swap'
  if (i.type === 'bridge') return 'Bridge transfer'
  if (i.type === 'purchase') return 'Purchase'
  if (i.type === 'request') return i.sign === '+' ? 'Request paid' : 'Payment request'
  return i.sign === '+' ? 'Payment received' : 'Payment sent'
}

function explorerUrl(i: ActivityItem): string | null {
  if (!i.txHash) return null
  const c = i.chain?.toLowerCase() ?? ''
  const base = c.includes('base') ? 'https://sepolia.basescan.org' : c.includes('eth') ? 'https://sepolia.etherscan.io' : 'https://explorer.arc.io'
  return `${base}/tx/${i.txHash}`
}

function dayLabel(d: Date): string {
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((start(new Date()) - start(d)) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  return d.toLocaleDateString('en', { month: 'short', day: 'numeric' })
}

function iconFor(i: ActivityItem, C: NanTheme): { node: ReactNode; bg: string; fg: string } {
  if (i.status === 'failed') return { node: <ArrowUpRight size={17} />, bg: 'rgba(239,68,68,0.10)', fg: C.red }
  if (isAgent(i)) return { node: <Bot size={17} />, bg: C.blueDim, fg: C.blue }
  if (i.type === 'swap') return { node: <Repeat2 size={17} />, bg: C.blueDim, fg: C.blue }
  if (i.type === 'bridge') return { node: <ArrowLeftRight size={17} />, bg: C.blueDim, fg: C.blue }
  if (i.type === 'purchase') return { node: <ShoppingBag size={17} />, bg: C.surf2, fg: C.t2 }
  if (i.sign === '+') return { node: <ArrowDownLeft size={17} />, bg: 'rgba(34,197,94,0.12)', fg: C.green }
  return { node: <ArrowUpRight size={17} />, bg: C.surf2, fg: C.text }
}

/** Completed stays quiet; pending and failed are the only states that get colour. */
function Status({ status, C }: { status: ActivityItem['status']; C: NanTheme }) {
  const map = {
    confirmed: { text: 'Completed', color: C.t3 },
    pending: { text: 'Pending', color: C.gold },
    failed: { text: 'Failed', color: C.red },
  } as const
  const s = map[status] ?? map.confirmed
  return <span style={{ fontSize: 11, fontWeight: 500, color: s.color, whiteSpace: 'nowrap' }}>{s.text}</span>
}

function Row({ item, C, open, onToggle, divider }: { item: ActivityItem; C: NanTheme; open: boolean; onToggle: () => void; divider: boolean }) {
  const ic = iconFor(item, C)
  const time = new Date(item.timestamp).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })
  const amt = typeof item.amount === 'number' ? item.amount.toFixed(2) : String(item.amount)
  const swap = item.type === 'swap' ? item.description.match(/(\d[\d.,]*)\s+(\w+)\s*[→>]\s*(\d[\d.,]*)\s+(\w+)/i) : null
  const url = explorerUrl(item)
  const incoming = item.sign === '+'

  return (
    <div style={{ borderTop: divider ? `1px solid ${C.bdr}` : 'none' }}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="nan-home-hit"
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', minHeight: 64,
          background: 'none', border: 'none', textAlign: 'left', fontFamily: F, color: C.text,
        }}
      >
        <span style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: ic.bg, color: ic.fg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{ic.node}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 500, lineHeight: 1.3, ...ellipsis }}>{label(item)}</span>
          <span style={{ display: 'block', fontSize: 13, color: C.t2, marginTop: 2, ...ellipsis }}>
            {item.counterparty ? `${item.counterparty} · ` : ''}{time}
          </span>
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3, flexShrink: 0, maxWidth: '46%' }}>
          {swap ? (
            <span style={{ fontSize: 14, fontWeight: 600, ...NUM, ...ellipsis, maxWidth: '100%' }}>
              {swap[1]} {swap[2]} <span style={{ color: C.t3 }}>→</span> {swap[3]} {swap[4]}
            </span>
          ) : (
            <span style={{ fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em', color: incoming ? C.green : C.text, ...NUM }}>
              {incoming ? '+' : '−'}${amt}
            </span>
          )}
          <Status status={item.status} C={C} />
        </span>
      </button>

      {open && (
        <div style={{ padding: '0 0 14px 52px', fontFamily: F }}>
          <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.5, marginBottom: 8, overflowWrap: 'anywhere' }}>{item.description}</div>
          {item.txHash ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, color: C.t3, fontFamily: MONO, minWidth: 0, ...ellipsis }}>{item.txHash.slice(0, 14)}…{item.txHash.slice(-6)}</span>
              {url && (
                <a
                  href={url} target="_blank" rel="noopener noreferrer"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: C.blue, textDecoration: 'none', padding: '6px 10px', borderRadius: 8, background: C.blueDim }}
                >
                  <ExternalLink size={12} /> View on Arc
                </a>
              )}
            </div>
          ) : (
            <div style={{ fontSize: 12, color: C.t3 }}>No transaction hash available</div>
          )}
        </div>
      )}
    </div>
  )
}

function EmptyState({ C, filter, onSend, onReceive }: { C: NanTheme; filter: Filter; onSend: () => void; onReceive: () => void }) {
  const base = filter === 'all'
  const disc = (Icon: typeof ArrowUpRight, fg: string, bg: string, offset: number) => (
    <span style={{ width: 44, height: 44, borderRadius: 22, background: bg, color: fg, border: `3px solid ${C.bg}`, marginLeft: offset, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={18} />
    </span>
  )
  return (
    <div style={{ textAlign: 'center', padding: '28px 8px 8px' }}>
      <div style={{ display: 'inline-flex', marginBottom: 14 }}>
        {disc(ArrowUpRight, C.text, C.surf2, 0)}
        {disc(ArrowDownLeft, C.green, 'rgba(34,197,94,0.14)', -12)}
      </div>
      <div style={{ fontSize: 16, fontWeight: 600, color: C.text, marginBottom: 4 }}>
        {base ? 'No transactions yet' : `No ${FILTERS.find(f => f.key === filter)?.label.toLowerCase()} transactions`}
      </div>
      <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.5, maxWidth: 260, margin: '0 auto' }}>
        {base ? 'When you send, receive or swap, your activity shows up here.' : 'Try a different filter.'}
      </div>
      {base && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 8, marginTop: 16 }}>
          <button onClick={onSend} className="nan-home-hit" style={{ height: 44, padding: '0 20px', borderRadius: 22, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 600 }}>Send money</button>
          <button onClick={onReceive} className="nan-home-hit" style={{ height: 44, padding: '0 20px', borderRadius: 22, border: `1px solid ${C.bdr2}`, background: C.surf, color: C.text, fontFamily: F, fontSize: 14, fontWeight: 600 }}>Receive</button>
        </div>
      )}
    </div>
  )
}

interface Props {
  C: NanTheme
  activity: ActivityItem[]
  onViewAll: () => void
  onSend: () => void
  onReceive: () => void
}

export function RecentActivity({ C, activity, onViewAll, onSend, onReceive }: Props) {
  const [filter, setFilter] = useState<Filter>('all')
  const [openId, setOpenId] = useState<string | null>(null)

  const groups = useMemo(() => {
    const rows = [...activity]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .filter(i => matches(i, filter))
      .slice(0, MAX_ROWS)
    const out: { day: string; items: ActivityItem[] }[] = []
    for (const r of rows) {
      const day = dayLabel(new Date(r.timestamp))
      const last = out[out.length - 1]
      if (last && last.day === day) last.items.push(r)
      else out.push({ day, items: [r] })
    }
    return out
  }, [activity, filter])

  return (
    <section aria-label="Recent activity" style={{ fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <h2 style={{ ...sectionTitle, fontSize: 15, color: C.text }}>Recent activity</h2>
        <button
          onClick={onViewAll}
          className="nan-home-hit"
          style={{ display: 'flex', alignItems: 'center', gap: 2, background: 'none', border: 'none', padding: '10px 0 10px 10px', fontFamily: F, fontSize: 14, fontWeight: 600, color: C.blue }}
        >
          View all <ChevronRight size={14} />
        </button>
      </div>

      <div className="nan-home-scroll" role="tablist" aria-label="Filter activity" style={{ display: 'flex', gap: 20, overflowX: 'auto', borderBottom: `1px solid ${C.bdr}`, marginBottom: 4 }}>
        {FILTERS.map(({ key, label: text }) => {
          const active = filter === key
          return (
            <button
              key={key}
              role="tab"
              aria-selected={active}
              onClick={() => { setFilter(key); setOpenId(null) }}
              className="nan-home-hit"
              style={{
                flexShrink: 0, minHeight: 40, padding: 0, marginBottom: -1, background: 'none', fontFamily: F, fontSize: 14,
                fontWeight: active ? 600 : 500, color: active ? C.text : C.t2, border: 'none',
                borderBottom: `2px solid ${active ? C.blue : 'transparent'}`,
              }}
            >
              {text}
            </button>
          )
        })}
      </div>

      {groups.length === 0 ? (
        <EmptyState C={C} filter={filter} onSend={onSend} onReceive={onReceive} />
      ) : (
        groups.map(g => (
          <div key={g.day}>
            <div style={{ padding: '14px 0 2px', fontSize: 12, fontWeight: 600, color: C.t3, letterSpacing: '0.02em' }}>{g.day}</div>
            {g.items.map((it, idx) => (
              <Row key={it.id} item={it} C={C} divider={idx > 0} open={openId === it.id} onToggle={() => setOpenId(o => (o === it.id ? null : it.id))} />
            ))}
          </div>
        ))
      )}
    </section>
  )
}
