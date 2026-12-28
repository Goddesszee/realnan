/**
 * BusinessReportPage: how the business is doing over a period. Money in and out, a cash flow chart,
 * invoices, who paid the most and who was paid the most. Every figure comes from the business account's own records.
 */
import { useMemo, useState } from 'react'
import { ArrowUpRight, Download, FileDown } from 'lucide-react'
import { toast } from 'sonner'
import { PageShell, cardStyle } from '../ui/PageShell'
import { useNanTheme, type NanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { useAppStore, type ActivityItem } from '../../store/appStore'
import { useBusinessActivity } from '../../hooks/useBusinessActivity'
import { useFxRate } from '../../lib/display-currency'
import { useMoneyFmt } from '../../hooks/useMoneyFmt'
import { useBusinessBalanceUsd } from '../../hooks/useBusinessBalanceUsd'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { useWorkspace } from '../../hooks/useWorkspace'
import { setTaxPct, useBizBooks } from '../../lib/biz-books'
import { buildBusinessReportPdf } from '../../lib/business-report-pdf'
import { saveFile } from '../../lib/files'
import { activityToken } from '../../lib/activity-token'
import { collectPayments } from '../../lib/income-statement'
import { F, NUM, ellipsis, shortName } from '../home/shared'
import { CashflowChart } from '../report/CashflowChart'
import { Breakdown } from '../report/Breakdown'

type P = 'week' | 'month' | 'last' | 'year'
const TABS: { key: P; label: string }[] = [
  { key: 'week', label: '7 days' }, { key: 'month', label: 'This month' }, { key: 'last', label: 'Last month' }, { key: 'year', label: 'This year' },
]
const DAY = 86_400_000
const UNPAID = new Set(['sent', 'viewed', 'partially_paid', 'overdue'])
const GOOD = (dark: boolean) => (dark ? '#3DD68C' : '#159B59')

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

/** The period just before this one, to say how things changed. */
function prevRange(p: P, r: Range): { from: number; to: number; label: string } {
  if (p === 'week') return { from: r.from - 7 * DAY, to: r.from, label: 'the 7 days before' }
  const d = new Date(r.from)
  if (p === 'year') { const y = d.getFullYear() - 1; return { from: new Date(y, 0, 1).getTime(), to: r.from, label: String(y) } }
  const f = new Date(d.getFullYear(), d.getMonth() - 1, 1)
  return { from: f.getTime(), to: r.from, label: p === 'month' ? 'last month' : f.toLocaleDateString('en', { month: 'long' }) }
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
  const { fmt, fmtPdf } = useMoneyFmt()
  const eurPerUsd = useFxRate('EUR')
  const books = useBizBooks()
  const { proxAddr } = useBusinessMode()
  const ws = useWorkspace(proxAddr)
  const balanceUsd = useBusinessBalanceUsd()
  const [period, setPeriod] = useState<P>('month')
  const [taxText, setTaxText] = useState<string | null>(null)
  const eurToUsd = (n: number) => (eurPerUsd ? n / eurPerUsd : n)

  const r = useMemo(() => rangeFor(period), [period])

  const report = useMemo(() => {
    const valueOf = (i: ActivityItem) => { const raw = Math.abs(Number(i.amount)) || 0; return activityToken(i) === 'EURC' ? eurToUsd(raw) : raw }
    let inn = 0, out = 0, count = 0
    let biggest: { v: number; who: string; at: number } | null = null
    const bars = r.buckets.map(b => ({ label: b.label, in: 0, out: 0 }))
    const from = new Map<string, number>(), to = new Map<string, number>(), cats = new Map<string, number>(), inCats = new Map<string, number>()
    const bump = (m: Map<string, number>, key: string, v: number) => m.set(key, (m.get(key) ?? 0) + v)
    for (const i of items ?? []) {
      const t = new Date(i.timestamp).getTime()
      if (t < r.from || t >= r.to || i.status !== 'confirmed' || i.type === 'swap' || i.type === 'bridge') continue
      if (i.sign !== '+' && i.type === 'request') continue
      const v = valueOf(i)
      if (!v) continue
      count += 1
      const k = r.buckets.findIndex(b => t >= b.from && t < b.to)
      const who = typeof i.counterparty === 'string' ? i.counterparty.trim() : ''
      if (i.sign === '+') { inn += v; if (k >= 0) bars[k].in += v; bump(from, who ? shortName(who) : 'Unknown', v); bump(inCats, books.meta[i.id]?.category ?? 'Uncategorised', v) }
      else { out += v; if (k >= 0) bars[k].out += v; bump(to, who ? shortName(who) : 'Unknown', v); bump(cats, books.meta[i.id]?.category ?? 'Uncategorised', v); if (!biggest || v > biggest.v) biggest = { v, who: who ? shortName(who) : 'an unknown recipient', at: t } }
    }
    const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
    return { inn, out, count, bars, topFrom: top(from), topTo: top(to), cats: [...cats.entries()].sort((a, b) => b[1] - a[1]), fromAll: [...from.entries()], toAll: [...to.entries()], inCats: [...inCats.entries()], biggest }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, r, eurPerUsd, books.meta])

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

  // Runway: what the business holds, against what it has been spending beyond what it earns over the last 90 days.
  const runway = useMemo(() => {
    const since = new Date().getTime() - 90 * DAY
    let inn = 0, out = 0
    for (const i of items ?? []) {
      if (new Date(i.timestamp).getTime() < since || i.status !== 'confirmed' || i.type === 'swap' || i.type === 'bridge' || i.type === 'request') continue
      const raw = Math.abs(Number(i.amount)) || 0
      const v = activityToken(i) === 'EURC' && eurPerUsd ? raw / eurPerUsd : raw
      if (i.sign === '+') inn += v; else out += v
    }
    return { burn: Math.max(0, (out - inn) / 3), any: inn + out > 0 }
  }, [items, eurPerUsd])
  const weeks = balanceUsd !== null && runway.burn > 0 ? (balanceUsd / runway.burn) * 4.33 : null
  const runwayText = balanceUsd === null ? 'Loading...' : !runway.any ? 'Not enough activity yet' : runway.burn === 0 ? 'Money in is covering money out' : weeks !== null && weeks < 1 ? 'Less than a week' : `About ${Math.floor(weeks ?? 0)} weeks`
  const taxPct = books.taxPct
  const reserve = Math.max(0, report.inn) * taxPct / 100

  const net = report.inn - report.out

  // The period before this one, so the page can say what changed.
  const prev = useMemo(() => {
    const pr = prevRange(period, r)
    let inn = 0, out = 0
    for (const i of items ?? []) {
      const t = new Date(i.timestamp).getTime()
      if (t < pr.from || t >= pr.to || i.status !== 'confirmed' || i.type === 'swap' || i.type === 'bridge' || i.type === 'request') continue
      const raw = Math.abs(Number(i.amount)) || 0
      const v = activityToken(i) === 'EURC' && eurPerUsd ? raw / eurPerUsd : raw
      if (i.sign === '+') inn += v; else out += v
    }
    return { inn, out, label: pr.label }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, period, r, eurPerUsd])

  // A few plain sentences about what stands out.
  const insights = useMemo(() => {
    const list: { key: string; text: string }[] = []
    const change = (cur: number, before: number) => (before > 0 ? Math.round(((cur - before) / before) * 100) : null)
    const inChg = change(report.inn, prev.inn), outChg = change(report.out, prev.out)
    if (inChg !== null && inChg !== 0) list.push({ key: 'in', text: `Money in is ${inChg > 0 ? 'up' : 'down'} ${Math.abs(inChg)}% compared with ${prev.label}.` })
    else if (report.inn > 0 && prev.inn === 0) list.push({ key: 'in', text: `Money in this period is ${fmt(report.inn)}, with nothing in ${prev.label}.` })
    if (outChg !== null && Math.abs(outChg) >= 10) list.push({ key: 'out', text: `Spending is ${outChg > 0 ? 'up' : 'down'} ${Math.abs(outChg)}% compared with ${prev.label}.` })
    const topCat = report.cats[0]
    if (topCat && report.out > 0) list.push({ key: 'cat', text: `${topCat[0]} is the biggest cost: ${Math.round((topCat[1] / report.out) * 100)}% of money out (${fmt(topCat[1])}).` })
    if (report.biggest) list.push({ key: 'big', text: `Biggest payment out: ${fmt(report.biggest.v)} to ${report.biggest.who} on ${new Date(report.biggest.at).toLocaleDateString('en', { month: 'short', day: 'numeric' })}.` })
    return list.slice(0, 3)
  }, [report, prev, fmt])

  const downloadPdf = () => {
    try {
      const blob = buildBusinessReportPdf({
        business: ws.info.businessName || 'Business account', period: r.label,
        moneyIn: fmtPdf(report.inn), moneyOut: fmtPdf(report.out), net: fmtPdf(Math.abs(net)), netNegative: net < 0,
        categories: report.cats.map(([name, v]) => ({ name, amount: fmtPdf(v) })),
        invoices: [[`Invoiced (${inv.issuedCount})`, fmtPdf(inv.issuedTotal)], ['Collected', fmtPdf(inv.collected)], [`Waiting to be paid (${inv.openCount})`, fmtPdf(inv.openTotal)], ['Overdue', String(inv.overdueCount)]],
        payers: report.topFrom.map(([w, v]) => [shortName(w), fmtPdf(v)]), payees: report.topTo.map(([w, v]) => [shortName(w), fmtPdf(v)]),
        planning: [...(taxPct > 0 ? [[`Tax set-aside (${taxPct}%)`, fmtPdf(reserve)] as [string, string]] : []), ['Cash runway', runwayText]],
      })
      saveFile(blob, `nan-business-report-${period}.pdf`, 'Your report is ready')
    } catch { toast.error('Could not create the report') }
  }

  return (
    <PageShell title="Business report" onBack={goBack}>
      <div style={{ fontFamily: F }}>
        {/* Wide screens only: the report is laid out as the insights view (summary beside the chart, then side by side tables). The phone layout is untouched. */}
        <style>{`
          .nan-rep-balance { display: none; }
          @media (min-width: 769px) {
            .nan-rep-balance { display: block; margin-bottom: 14px; }
            .nan-rep-top { display: grid; grid-template-columns: minmax(250px, 320px) minmax(0, 1fr); gap: 14px; align-items: stretch; }
            .nan-rep-top > section { margin-top: 0 !important; }
            .nan-rep-top .nan-rep-chart svg { max-height: 300px; }
            .nan-rep-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: start; margin-top: 12px; }
            .nan-rep-two > * { margin-top: 0 !important; }
          }
        `}</style>
        <div className="nan-rep-balance">
          <div style={{ fontSize: 12.5, color: C.t2 }}>Available balance</div>
          <div style={{ marginTop: 2, fontSize: 30, fontWeight: 600, letterSpacing: '-0.03em', color: C.text, ...NUM }}>{balanceUsd === null ? '...' : fmt(balanceUsd)}</div>
        </div>
        <div role="tablist" aria-label="Report period" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
          {TABS.map(t => {
            const on = period === t.key
            return (
              <button key={t.key} role="tab" aria-selected={on} onClick={() => setPeriod(t.key)} style={{ height: 36, minHeight: 36, padding: '0 14px', borderRadius: 18, border: 'none', flexShrink: 0, fontFamily: F, fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', cursor: 'pointer', background: on ? C.blue : C.surf, color: on ? '#fff' : C.t2 }}>{t.label}</button>
            )
          })}
        </div>

        <div className="nan-rep-top">
        {/* Net cashflow */}
        <section aria-label="Net cashflow" style={{ ...cardStyle(C), marginTop: 14, padding: 16 }}>
          <div style={{ fontSize: 12.5, color: C.t2 }}>Net cashflow · {r.label}</div>
          <div style={{ marginTop: 4, fontSize: 'clamp(28px, 8vw, 34px)', fontWeight: 600, letterSpacing: '-0.025em', lineHeight: 1.1, color: C.text, overflowWrap: 'anywhere', ...NUM }}>{net < 0 ? '−' : ''}{fmt(Math.abs(net))}</div>
          <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
            <div><div style={{ fontSize: 12, color: C.t3 }}>Money in</div><div style={{ marginTop: 2, fontSize: 17, fontWeight: 600, color: GOOD(C.isDark), overflowWrap: 'anywhere', ...NUM }}>{fmt(report.inn)}</div></div>
            <div><div style={{ fontSize: 12, color: C.t3 }}>Money out</div><div style={{ marginTop: 2, fontSize: 17, fontWeight: 600, color: C.text, overflowWrap: 'anywhere', ...NUM }}>{report.out > 0 ? '−' : ''}{fmt(report.out)}</div></div>
          </div>
          {insights.length > 0 && (
            <ul style={{ listStyle: 'none', margin: '14px 0 0', padding: '12px 0 0', borderTop: `1px solid ${C.bdr}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {insights.map(i => (
                <li key={i.key} style={{ display: 'flex', gap: 10, fontSize: 13.5, lineHeight: 1.45, color: C.text }}>
                  <span aria-hidden style={{ width: 22, height: 22, borderRadius: 11, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ArrowUpRight size={13} strokeWidth={2.2} /></span>
                  <span style={{ minWidth: 0 }}>{i.text}</span>
                </li>
              ))}
            </ul>
          )}
          <div style={{ marginTop: 10, fontSize: 12, color: C.t3 }}>{report.count} confirmed {report.count === 1 ? 'payment' : 'payments'}</div>
        </section>

        {/* Cashflow chart */}
        <section aria-label="Cashflow" style={{ ...cardStyle(C), marginTop: 12, padding: '16px 14px 14px' }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 12 }}>Cashflow</div>
          <div className="nan-rep-chart"><CashflowChart C={C} bars={report.bars} fmt={fmt} /></div>
        </section>
        </div>

        <div className="nan-rep-two">
        <Breakdown
          C={C} title="Money in" sub={r.label} total={fmt(report.inn)} fmt={fmt} bar="#6F9BFA" empty="No money in during this period."
          tabs={[
            { key: 'sources', label: 'Sources', rows: report.fromAll.map(([name, value]) => ({ name, value })) },
            { key: 'categories', label: 'Category', rows: report.inCats.map(([name, value]) => ({ name, value })) },
          ]}
        />
        <Breakdown
          C={C} title="Money out" sub={r.label} total={`${report.out > 0 ? '−' : ''}${fmt(report.out)}`} fmt={fmt} bar={C.isDark ? '#5B6FD0' : '#2B3A7A'} empty="No money out during this period. Tag payments with a category from their details."
          tabs={[
            { key: 'categories', label: 'Category', rows: report.cats.map(([name, value]) => ({ name, value })) },
            { key: 'recipients', label: 'Recipient', rows: report.toAll.map(([name, value]) => ({ name, value })) },
          ]}
        />
        </div>

        <div className="nan-rep-two">
        {/* Invoices */}
        <Section C={C} title="Invoices">
          <Row C={C} label={`Invoiced (${inv.issuedCount})`} value={fmt(inv.issuedTotal)} />
          <Row C={C} label="Collected" value={fmt(inv.collected)} />
          <Row C={C} label={`Waiting to be paid (${inv.openCount})`} value={fmt(inv.openTotal)} />
          <Row C={C} label="Overdue" value={String(inv.overdueCount)} last />
        </Section>

        <Section C={C} title="Tax set-aside">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 0', borderBottom: `1px solid ${C.bdr}`, fontSize: 14 }}>
            <label htmlFor="tax-rate" style={{ color: C.t2 }}>Share of money in to set aside (%)</label>
            <input id="tax-rate" inputMode="decimal" value={taxText ?? String(taxPct)} onChange={e => setTaxText(e.target.value.replace(/[^0-9.]/g, ''))} onBlur={() => { if (taxText !== null) { setTaxPct(Number(taxText) || 0); setTaxText(null) } }} style={{ width: 70, height: 38, textAlign: 'right', padding: '0 10px', borderRadius: 10, border: `1px solid ${C.bdr2}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 14, ...NUM }} />
          </div>
          <Row C={C} label="Set aside from money in" value={fmt(reserve)} />
          <Row C={C} label="Left after set-aside" value={fmt(net - reserve)} last />
          <div style={{ paddingBottom: 12, fontSize: 12, color: C.t3 }}>A planning figure only. No money is moved.</div>
        </Section>

        <Section C={C} title="Cash runway">
          <Row C={C} label="Held by the business" value={balanceUsd === null ? '...' : fmt(balanceUsd)} />
          <Row C={C} label="Spending beyond income, per month" value={fmt(runway.burn)} />
          <Row C={C} label="Your balance lasts" value={runwayText} last />
        </Section>

        <Section C={C} title="Scheduled">
          <Row C={C} label="Active recurring payments" value={String(scheduled.count)} />
          <Row C={C} label="Paid each cycle" value={fmt(scheduled.total)} last />
        </Section>
        </div>

        <div style={{ marginTop: 18, display: 'flex', gap: 8 }}>
          <button onClick={downloadPdf} className="nan-home-hit" style={{ flex: 1, height: 46, borderRadius: 23, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' }}><FileDown size={17} />Download PDF</button>
          <button onClick={() => setActiveView('exports')} className="nan-home-hit" style={{ flex: 1, height: 46, borderRadius: 23, border: `1px solid ${C.bdr2}`, background: 'transparent', color: C.text, fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' }}><Download size={17} />Statements</button>
        </div>
      </div>
    </PageShell>
  )
}
