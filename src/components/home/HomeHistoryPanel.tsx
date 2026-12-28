import { useMemo, useState } from 'react'
import { useAppStore, type ActivityItem } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useIsBusiness } from '../../hooks/useIsBusiness'
import { useMoneyFmt } from '../../hooks/useMoneyFmt'
import { onlyActivity } from '../../lib/scope'
import { CashflowChart, type FlowBar } from '../report/CashflowChart'
import { F, NUM } from './shared'

type Period = '7D' | '30D' | '6M'
const PERIODS: Period[] = ['7D', '30D', '6M']
const DAY = 86_400_000
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() }

/** Money in and out of confirmed payments, split into the parts of the chosen period. Pure, so it can be tested. */
export function flowBars(items: ActivityItem[], period: Period, now = Date.now()): FlowBar[] {
  const done = items.filter(a => a.status === 'confirmed' && Number.isFinite(a.amount))
  const today = startOfDay(now)
  type Slot = { label: string; from: number; to: number }
  const slots: Slot[] = []
  if (period === '7D') {
    for (let i = 6; i >= 0; i--) { const from = today - i * DAY; slots.push({ label: WEEKDAYS[new Date(from).getDay()], from, to: from + DAY }) }
  } else if (period === '30D') {
    for (let i = 5; i >= 0; i--) { const to = today + DAY - i * 5 * DAY; const from = to - 5 * DAY; const end = new Date(to - DAY); slots.push({ label: `${end.getDate()} ${MONTHS[end.getMonth()]}`, from, to }) }
  } else {
    const d = new Date(now)
    for (let i = 5; i >= 0; i--) {
      const from = new Date(d.getFullYear(), d.getMonth() - i, 1).getTime()
      const to = new Date(d.getFullYear(), d.getMonth() - i + 1, 1).getTime()
      slots.push({ label: MONTHS[new Date(from).getMonth()], from, to })
    }
  }
  return slots.map(s => {
    let inn = 0, out = 0
    for (const a of done) {
      const t = new Date(a.timestamp).getTime()
      if (t >= s.from && t < s.to) { if (a.sign === '+') inn += a.amount; else out += a.amount }
    }
    return { label: s.label, in: inn, out }
  })
}

const dateLabel = (t: Date | string | number) => { const d = new Date(t); return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** Desktop only: the history chart that sits beside Home. Money in, money out and the net result for the open account. */
export function HomeHistoryPanel() {
  const C = useNanTheme()
  const { fmt } = useMoneyFmt()
  const biz = useIsBusiness()
  const activity = useAppStore(s => s.activity)
  const setActiveView = useAppStore(s => s.setActiveView)
  const [period, setPeriod] = useState<Period>('7D')

  const mine = useMemo(() => onlyActivity(activity, biz ? 'business' : 'personal'), [activity, biz])
  const bars = useMemo(() => flowBars(mine, period), [mine, period])
  const totalIn = bars.reduce((s, b) => s + b.in, 0)
  const totalOut = bars.reduce((s, b) => s + b.out, 0)
  const recent = useMemo(() => [...mine].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 5), [mine])
  const net = totalIn - totalOut

  const card = { background: C.isDark ? C.surf : '#FFFFFF', border: `1px solid ${C.bdr}`, borderRadius: 24, padding: '18px 20px', boxSizing: 'border-box' as const, fontFamily: F }
  const stat = (label: string, value: string, color: string) => (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 12, color: C.t3 }}>{label}</div>
      <div style={{ fontSize: 17, fontWeight: 700, color, letterSpacing: '-0.02em', ...NUM, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
    </div>
  )

  return (
    <aside aria-label="History" style={card}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 14 }}>
        <span style={{ fontSize: 16, fontWeight: 700, color: C.text, letterSpacing: '-0.02em' }}>History</span>
        <div role="tablist" style={{ display: 'flex', gap: 4 }}>
          {PERIODS.map(p => (
            <button key={p} role="tab" aria-selected={period === p} onClick={() => setPeriod(p)}
              style={{ padding: '4px 11px', minHeight: 0, borderRadius: 8, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 12, fontWeight: 600, background: period === p ? C.blue : 'transparent', color: period === p ? '#fff' : C.t3 }}>
              {p}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, marginBottom: 14 }}>
        {stat('Money in', fmt(totalIn), '#16A34A')}
        {stat('Money out', fmt(totalOut), C.text)}
        {stat('Net', `${net < 0 ? '−' : ''}${fmt(Math.abs(net))}`, net < 0 ? '#E5484D' : C.blue)}
      </div>

      <CashflowChart C={C} bars={bars} fmt={fmt} />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '18px 0 6px' }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>Recent</span>
        <button onClick={() => setActiveView('activity')} style={{ background: 'none', border: 'none', padding: 0, minHeight: 0, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 600, color: C.blue }}>See all</button>
      </div>
      {recent.length === 0 ? (
        <div style={{ fontSize: 13, color: C.t3, padding: '8px 0' }}>Nothing yet. Your payments show up here.</div>
      ) : recent.map(a => (
        <div key={a.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderTop: `1px solid ${C.bdr}` }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.description}</div>
            <div style={{ fontSize: 12, color: C.t3 }}>{dateLabel(a.timestamp)}{a.status !== 'confirmed' ? ` · ${a.status}` : ''}</div>
          </div>
          <div style={{ fontSize: 14, fontWeight: 700, color: a.sign === '+' ? '#16A34A' : C.text, flexShrink: 0, ...NUM }}>{a.sign === '+' ? '+' : '−'}{fmt(a.amount)}</div>
        </div>
      ))}
    </aside>
  )
}
