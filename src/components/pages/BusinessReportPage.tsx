/**
 * BusinessReportPage: how the business is doing over a period. Money in and out, a cash flow chart,
 * invoices, who paid the most and who was paid the most. Every figure comes from the business account's own records.
 */
import { useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Download, FileText } from 'lucide-react'
import { PageShell, cardStyle } from '../ui/PageShell'
import { useNanTheme, type NanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { useAppStore, type ActivityItem } from '../../store/appStore'
import { useBusinessActivity } from '../../hooks/useBusinessActivity'
import { useDisplayCurrency, useFxRate } from '../../lib/display-currency'
import { activityToken } from '../../lib/activity-token'
import { collectPayments } from '../../lib/income-statement'
import { F, NUM, currencySymbol, ellipsis, shortName } from '../home/shared'

type P = 'week' | 'month' | 'last' | 'year'
const TABS: { key: P; label: string }[] = [
  { key: 'week', label: '7 days' }, { key: 'month', label: 'This month' }, { key: 'last', label: 'Last month' }, { key: 'year', label: 'This year' },
]
const DAY = 86_400_000
const UNPAID = new Set(['sent', 'viewed', 'partially_paid', 'overdue'])
const GOOD = (dark: boolean) => (dark ? '#3DD68C' : '#159B59')
const BAD = (dark: boolean) => (dark ? '#FF7A85' : '#EF4444')

interface Bucket { label: string; from: number; to: number }
interface Range { from: number; to: number; label: string; buckets: Bucket[] }

function rangeFor(p: P, now = new Date()): Range {
  const y = now.getFullYear(), m = now.getMonth()
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  if (p === 'week') {
    const from = startOfDay(now) - 6 * DAY
    return { from, to: from + 7 * DAY, label: 'Last 7 days', buckets: Array.from({ length: 7 }, (_, k) => ({ label: new Date(from + k * DAY).toLocaleDateString('en', { weekday: 'short' }), from: from + k * DAY, to: from + (k + 1) * DAY })) }
  }
  if (p === 'year') {
    return { from: new Date(y, 0, 1).getTime(), to: new Date(y + 1, 0, 1).getTime(), label: String(y), buckets: Array.from({ length: 12 }, (_, k) => ({ label: new Date(y, k, 1).toLocaleDateString('en', { month: 'short' }).slice(0, 1), from: new Date(y, k, 1).getTime(), to: new Date(y, k + 1, 1).getTime() })) }
  }
  const base = p === 'month' ? new Date(y, m, 1) : new Date(y, m - 1, 1)
  const by = base.getFullYear(), bm = base.getMonth()
  const end = new Date(by, bm + 1, 1).getTime()
  const buckets = Array.from({ length: 4 }, (_, k) => ({ label: `Week ${k + 1}`, from: new Date(by, bm, 1 + k * 7).getTime(), to: k === 3 ? end : new Date(by, bm, 8 + k * 7).getTime() }))
  return { from: base.getTime(), to: end, label: base.toLocaleDateString('en', { month: 'long', year: 'numeric' }), buckets }
}

function Figure({ C, label, value, tone, Icon }: { C: NanTheme; label: string; value: string; tone: 'in' | 'out'; Icon: typeof ArrowDownLeft }) {
  const color = tone === 'in' ? GOOD(C.isDark) : BAD(C.isDark)
  return (
    <div style={{ ...cardStyle(C), padding: '12px 14px', minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: C.t2 }}>
        <span aria-hidden style={{ width: 24, height: 24, borderRadius: 12, background: tone === 'in' ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)', color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={14} strokeWidth={2.2} /></span>
        {label}
      </div>
      <div style={{ marginTop: 8, fontSize: 'clamp(18px, 5vw, 22px)', fontWeight: 600, letterSpacing: '-0.02em', color: C.text, overflowWrap: 'anywhere', ...NUM }}>{value}</div>
    </div>
  )
}

function Row({ C, label, value, last }: { C: NanTheme; label: string; value: string; last?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 0', borderBottom: last ? 'none' : `1px solid ${C.bdr}`, fontSize: 14 }}>
      <span style={{ color: C.t2, minWidth: 0, ...ellipsis }}>{label}</span>
      <span style={{ color: C.text, fontWeight: 500, flexShrink: 0, ...NUM }}>{value}</span>
    </div>
  )
}

function Section({ C, title, children }: { C: NanTheme; title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginTop: 18 }}>
      <h2 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em', color: C.text }}>{title}</h2>
      <div style={{ ...cardStyle(C), padding: '2px 14px' }}>{children}</div>
    </section>
  )
}

export function BusinessReportPage() {
  const C = useNanTheme()
  const goBack = useGoBack('business-report')
  const setActiveView = useAppStore(s => s.setActiveView)
  const invoices = useAppStore(s => s.invoices)
  const tasks = useAppStore(s => s.recurringTasks)
  const items = useBusinessActivity()
  const ccy = useDisplayCurrency()
  const eurPerUsd = useFxRate('EUR')
  const [period, setPeriod] = useState<P>('month')

  const fmt = (usd: number) => {
    const local = ccy.code !== 'USD' ? ccy.localNumber(usd) : null
    return local ? `${currencySymbol(ccy.code)}${local}` : `$${usd.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
  const eurToUsd = (n: number) => (eurPerUsd ? n / eurPerUsd : n)

  const r = useMemo(() => rangeFor(period), [period])

  const report = useMemo(() => {
    const valueOf = (i: ActivityItem) => { const raw = Math.abs(Number(i.amount)) || 0; return activityToken(i) === 'EURC' ? eurToUsd(raw) : raw }
    let inn = 0, out = 0, count = 0
    const bars = r.buckets.map(b => ({ label: b.label, in: 0, out: 0 }))
    const from = new Map<string, number>(), to = new Map<string, number>()
    for (const i of items ?? []) {
      const t = new Date(i.timestamp).getTime()
      if (t < r.from || t >= r.to || i.status !== 'confirmed' || i.type === 'swap' || i.type === 'bridge') continue
      if (i.sign !== '+' && i.type === 'request') continue
      const v = valueOf(i)
      if (!v) continue
      count += 1
      const k = r.buckets.findIndex(b => t >= b.from && t < b.to)
      const who = typeof i.counterparty === 'string' ? i.counterparty.trim() : ''
      if (i.sign === '+') { inn += v; if (k >= 0) bars[k].in += v; if (who) from.set(who, (from.get(who) ?? 0) + v) }
      else { out += v; if (k >= 0) bars[k].out += v; if (who) to.set(who, (to.get(who) ?? 0) + v) }
    }
    const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
    return { inn, out, count, bars, topFrom: top(from), topTo: top(to) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, r, eurPerUsd])

  const inv = useMemo(() => {
    const mine = invoices.filter(i => i.workspace === 'business')
    const today = new Date().toISOString().slice(0, 10)
    const toUsd = (n: number, cur: string) => (cur === 'EURC' ? eurToUsd(n) : n)
    const issued = mine.filter(i => i.status !== 'draft' && i.status !== 'cancelled' && new Date(i.issueDate).getTime() >= r.from && new Date(i.issueDate).getTime() < r.to)
    const collected = collectPayments(mine, new Date(r.from), new Date(r.to)).reduce((s, p) => s + toUsd(p.amount, p.currency), 0)
    const open = mine.filter(i => UNPAID.has(i.status))
    const overdue = open.filter(i => i.status === 'overdue' || (i.dueDate && i.dueDate < today))
    return {
      issuedCount: issued.length,
      issuedTotal: issued.reduce((s, i) => s + toUsd(i.total, i.currency), 0),
      collected,
      openCount: open.length,
      openTotal: open.reduce((s, i) => s + toUsd(i.amountDue, i.currency), 0),
      overdueCount: overdue.length,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoices, r, eurPerUsd])

  const scheduled = useMemo(() => {
    const active = tasks.filter(t => t.workspace === 'business' && t.active && t.frequency !== 'manual')
    return { count: active.length, total: active.reduce((s, t) => s + (Number(t.amount) || 0), 0) }
  }, [tasks])

  const net = report.inn - report.out
  const max = Math.max(...report.bars.flatMap(b => [b.in, b.out]), 0)
  const MAXH = 90

  return (
    <PageShell title="Business report" onBack={goBack}>
      <div style={{ fontFamily: F }}>
        <div role="tablist" aria-label="Report period" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
          {TABS.map(t => {
            const on = period === t.key
            return (
              <button key={t.key} role="tab" aria-selected={on} onClick={() => setPeriod(t.key)} style={{ height: 36, minHeight: 36, padding: '0 14px', borderRadius: 18, border: 'none', flexShrink: 0, fontFamily: F, fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', cursor: 'pointer', background: on ? C.blue : C.surf, color: on ? '#fff' : C.t2 }}>{t.label}</button>
            )
          })}
        </div>

        {/* Net result */}
        <div style={{ marginTop: 14, padding: '18px 16px', borderRadius: 24, background: '#1259F5', color: '#fff' }}>
          <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)' }}>Net result · {r.label}</div>
          <div style={{ marginTop: 6, fontSize: 'clamp(28px, 8vw, 34px)', fontWeight: 600, letterSpacing: '-0.025em', lineHeight: 1.1, overflowWrap: 'anywhere', ...NUM }}>{net < 0 ? '−' : ''}{fmt(Math.abs(net))}</div>
          <div style={{ marginTop: 4, fontSize: 12.5, color: 'rgba(255,255,255,0.8)' }}>{report.count} confirmed {report.count === 1 ? 'payment' : 'payments'}</div>
        </div>

        <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <Figure C={C} label="Money in" value={fmt(report.inn)} tone="in" Icon={ArrowDownLeft} />
          <Figure C={C} label="Money out" value={fmt(report.out)} tone="out" Icon={ArrowUpRight} />
        </div>

        {/* Cash flow */}
        <Section C={C} title="Cash flow">
          <div style={{ padding: '14px 0 10px' }}>
            <div role="img" aria-label="Money in and out for each part of the period" style={{ height: MAXH + 6, display: 'flex', alignItems: 'flex-end', gap: period === 'year' ? 4 : 8, borderBottom: `1px solid ${C.bdr}` }}>
              {report.bars.map(b => (
                <div key={b.label} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 2 }}>
                  <div style={{ width: '42%', maxWidth: 16, height: max > 0 && b.in > 0 ? Math.max(4, Math.round((b.in / max) * MAXH)) : 3, borderRadius: '5px 5px 0 0', background: GOOD(C.isDark), opacity: b.in > 0 ? 1 : 0.3 }} />
                  <div style={{ width: '42%', maxWidth: 16, height: max > 0 && b.out > 0 ? Math.max(4, Math.round((b.out / max) * MAXH)) : 3, borderRadius: '5px 5px 0 0', background: BAD(C.isDark), opacity: b.out > 0 ? 1 : 0.3 }} />
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: period === 'year' ? 4 : 8, marginTop: 6 }}>
              {report.bars.map(b => <div key={b.label} style={{ flex: 1, minWidth: 0, textAlign: 'center', fontSize: 11, color: C.t3 }}>{b.label}</div>)}
            </div>
            <div style={{ display: 'flex', gap: 14, marginTop: 10, fontSize: 12, color: C.t2 }}>
              <span><span aria-hidden style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: GOOD(C.isDark), marginRight: 6 }} />Money in</span>
              <span><span aria-hidden style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, background: BAD(C.isDark), marginRight: 6 }} />Money out</span>
            </div>
          </div>
        </Section>

        {/* Invoices */}
        <Section C={C} title="Invoices">
          <Row C={C} label={`Invoiced (${inv.issuedCount})`} value={fmt(inv.issuedTotal)} />
          <Row C={C} label="Collected" value={fmt(inv.collected)} />
          <Row C={C} label={`Waiting to be paid (${inv.openCount})`} value={fmt(inv.openTotal)} />
          <Row C={C} label="Overdue" value={String(inv.overdueCount)} last />
        </Section>

        {/* People */}
        <Section C={C} title="Biggest payers">
          {report.topFrom.length === 0 ? <div style={{ padding: '14px 0', fontSize: 13.5, color: C.t2 }}>No payments received in this period.</div>
            : report.topFrom.map(([who, v], i) => <Row key={who} C={C} label={shortName(who)} value={fmt(v)} last={i === report.topFrom.length - 1} />)}
        </Section>
        <Section C={C} title="Biggest payees">
          {report.topTo.length === 0 ? <div style={{ padding: '14px 0', fontSize: 13.5, color: C.t2 }}>No payments sent in this period.</div>
            : report.topTo.map(([who, v], i) => <Row key={who} C={C} label={shortName(who)} value={fmt(v)} last={i === report.topTo.length - 1} />)}
        </Section>

        <Section C={C} title="Scheduled">
          <Row C={C} label="Active recurring payments" value={String(scheduled.count)} />
          <Row C={C} label="Paid each cycle" value={fmt(scheduled.total)} last />
        </Section>

        <div style={{ marginTop: 18, display: 'flex', gap: 8 }}>
          <button onClick={() => setActiveView('exports')} className="nan-home-hit" style={{ flex: 1, height: 46, borderRadius: 23, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' }}><Download size={17} />Statements</button>
          <button onClick={() => setActiveView('invoices')} className="nan-home-hit" style={{ flex: 1, height: 46, borderRadius: 23, border: `1px solid ${C.bdr2}`, background: 'transparent', color: C.text, fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' }}><FileText size={17} />Invoices</button>
        </div>
      </div>
    </PageShell>
  )
}
