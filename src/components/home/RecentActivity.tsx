import { useMemo, useState, type ReactNode } from 'react'
import {
  Activity as ActivityIcon, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bot,
  ChevronRight, ExternalLink, Repeat2, ShoppingBag,
} from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { F, MONO, NUM, ellipsis } from './shared'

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
  if (i.status === 'failed') return { node: <ArrowUpRight size={16} />, bg: 'rgba(239,68,68,0.10)', fg: C.red }
  if (isAgent(i)) return { node: <Bot size={16} />, bg: C.blueDim, fg: C.blue }
  if (i.type === 'swap') return { node: <Repeat2 size={16} />, bg: C.blueDim, fg: C.blue }
  if (i.type === 'bridge') return { node: <ArrowLeftRight size={16} />, bg: C.blueDim, fg: C.blue }
  if (i.type === 'purchase') return { node: <ShoppingBag size={16} />, bg: C.surf2, fg: C.t2 }
  if (i.sign === '+') return { node: <ArrowDownLeft size={16} />, bg: 'rgba(16,185,129,0.12)', fg: C.green }
  return { node: <ArrowUpRight size={16} />, bg: C.surf2, fg: C.t2 }
}

function Status({ status, C }: { status: ActivityItem['status']; C: NanTheme }) {
  const map = {
    confirmed: { text: 'Completed', color: C.green },
    pending: { text: 'Pending', color: C.gold },
    failed: { text: 'Failed', color: C.red },
  } as const
  const s = map[status] ?? map.confirmed
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 600, color: s.color, whiteSpace: 'nowrap' }}>
      <span aria-hidden style={{ width: 6, height: 6, borderRadius: 3, background: s.color }} />{s.text}
    </span>
  )
}

function Row({ item, C, open, onToggle, divider }: { item: ActivityItem; C: NanTheme; open: boolean; onToggle: () => void; divider: boolean }) {
  const ic = iconFor(item, C)
  const when = new Date(item.timestamp)
  const time = when.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })
  const amt = typeof item.amount === 'number' ? item.amount.toFixed(2) : String(item.amount)
  const swap = item.type === 'swap' ? item.description.match(/(\d[\d.,]*)\s+(\w+)\s*[→>]\s*(\d[\d.,]*)\s+(\w+)/i) : null
  const url = explorerUrl(item)

  return (
    <div style={{ borderTop: divider ? `1px solid ${C.bdr}` : 'none' }}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="nan-home-hit"
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', minHeight: 64,
          background: 'none', border: 'none', textAlign: 'left', fontFamily: F, color: C.text,
        }}
      >
        <span style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: ic.bg, color: ic.fg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{ic.node}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 600, ...ellipsis }}>{label(item)}</span>
          <span style={{ display: 'block', fontSize: 12, color: C.t2, marginTop: 2, ...ellipsis }}>
            {item.counterparty ? `${item.counterparty} · ` : ''}{time}
          </span>
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0, maxWidth: '48%' }}>
          {swap ? (
            <span style={{ fontSize: 13, fontWeight: 700, ...NUM, ...ellipsis, maxWidth: '100%' }}>
              {swap[1]} {swap[2]} <span style={{ color: C.t3 }}>→</span> <span style={{ color: C.green }}>{swap[3]} {swap[4]}</span>
            </span>
          ) : (
            <span style={{ fontSize: 15, fontWeight: 700, color: item.sign === '+' ? C.green : C.text, ...NUM }}>
              {item.sign === '+' ? '+' : '−'}${amt}
            </span>
          )}
          <Status status={item.status} C={C} />
        </span>
      </button>

      {open && (
        <div style={{ padding: '2px 14px 14px 66px', fontFamily: F }}>
          <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.5, marginBottom: 8, overflowWrap: 'anywhere' }}>{item.description}</div>
          {item.txHash ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, color: C.t3, fontFamily: MONO, minWidth: 0, ...ellipsis }}>{item.txHash.slice(0, 14)}…{item.txHash.slice(-6)}</span>
              {url && (
                <a
                  href={url} target="_blank" rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: C.blue,
                    textDecoration: 'none', padding: '6px 10px', borderRadius: 8, background: C.blueDim,
                  }}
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

interface Props {
  C: NanTheme
  activity: ActivityItem[]
  onViewAll: () => void
  onSend: () => void
}

export function RecentActivity({ C, activity, onViewAll, onSend }: Props) {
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
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, color: C.text, letterSpacing: '-0.01em' }}>Recent Activity</h2>
        <button
          onClick={onViewAll}
          className="nan-home-hit"
          style={{ display: 'flex', alignItems: 'center', gap: 2, background: 'none', border: 'none', padding: '8px 0 8px 8px', fontFamily: F, fontSize: 13, fontWeight: 600, color: C.blue }}
        >
          View all <ChevronRight size={14} />
        </button>
      </div>

      <div className="nan-home-scroll" style={{ marginBottom: 12 }}>
        <div role="tablist" aria-label="Filter activity" style={{ display: 'inline-flex', gap: 2, padding: 3, borderRadius: 12, background: C.surf2, minWidth: 'min-content' }}>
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
                  minHeight: 34, padding: '0 14px', borderRadius: 9, border: 'none', fontFamily: F, fontSize: 13, whiteSpace: 'nowrap',
                  fontWeight: active ? 600 : 500, color: active ? C.text : C.t2,
                  background: active ? (C.isDark ? C.surf3 : C.surf) : 'transparent',
                  boxShadow: active && !C.isDark ? '0 1px 2px rgba(16,24,40,0.10)' : 'none',
                }}
              >
                {text}
              </button>
            )
          })}
        </div>
      </div>

      <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, overflow: 'hidden', boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.04)' }}>
        {groups.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 16px' }}>
            <span style={{ width: 44, height: 44, borderRadius: 22, background: C.surf2, margin: '0 auto 12px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIcon size={18} color={C.t3} />
            </span>
            <div style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 4 }}>
              {filter === 'all' ? 'No activity yet' : `No ${FILTERS.find(f => f.key === filter)?.label.toLowerCase()} transactions`}
            </div>
            <div style={{ fontSize: 12, color: C.t2, marginBottom: filter === 'all' ? 14 : 0 }}>
              {filter === 'all' ? 'Your payments will appear here' : 'Try a different filter'}
            </div>
            {filter === 'all' && (
              <button
                onClick={onSend}
                className="nan-home-hit"
                style={{ height: 40, padding: '0 18px', borderRadius: 20, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 600 }}
              >
                Send money
              </button>
            )}
          </div>
        ) : (
          groups.map((g, gi) => (
            <div key={g.day}>
              <div style={{ padding: gi === 0 ? '12px 14px 4px' : '10px 14px 4px', fontSize: 11, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: C.t3, borderTop: gi === 0 ? 'none' : `1px solid ${C.bdr}` }}>
                {g.day}
              </div>
              {g.items.map((it, idx) => (
                <Row key={it.id} item={it} C={C} divider={idx > 0} open={openId === it.id} onToggle={() => setOpenId(o => (o === it.id ? null : it.id))} />
              ))}
            </div>
          ))
        )}
      </div>
    </section>
  )
}
