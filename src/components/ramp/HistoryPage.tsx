/**
 * Past bank transfers, newest first, one card for each month with what went out. Two filters (status and month) sit on top.
 * Tap a transfer to see where it stands.
 */
import { useMemo, useState } from 'react'
import { ArrowUp, ChevronDown } from 'lucide-react'
import { BrandLockup } from '../BrandLockup'
import type { RampOrder, RampPhase } from '../../lib/naira-ramp'
import { useBankLogos } from '../../lib/bank-logos'
import { BankLogo } from './BankLogo'

const F = "'DM Sans', -apple-system, sans-serif"
const TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)', BDR = 'var(--nan-bdr)', BLUE = 'var(--nan-blue)'

type Kind = 'done' | 'wait' | 'bad'
const KIND: Record<RampPhase, Kind> = { paid: 'done', processing: 'wait', awaiting_deposit: 'wait', refunding: 'wait', refunded: 'bad', expired: 'bad', failed: 'bad' }
const LABEL: Record<RampPhase, string> = { paid: 'Successful', processing: 'Paying', awaiting_deposit: 'Pending', refunding: 'Refunding', refunded: 'Refunded', expired: 'Expired', failed: 'Failed' }
/** Nαn blue for what went through, gold while it is on its way, red when it did not. */
const PILL: Record<Kind, { fg: string; bg: string }> = {
  done: { fg: BLUE, bg: 'var(--nan-blue-dim)' },
  wait: { fg: '#B7791F', bg: 'rgba(245,158,11,0.14)' },
  bad: { fg: '#EF4444', bg: 'rgba(239,68,68,0.12)' },
}
const STATUS_FILTERS: Array<{ id: 'all' | Kind; label: string }> = [{ id: 'all', label: 'All status' }, { id: 'done', label: 'Successful' }, { id: 'wait', label: 'Pending' }, { id: 'bad', label: 'Failed' }]

const money = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
/** "Dec 30th, 16:47:09" */
const stamp = (ms: number) => { const d = new Date(ms); return `${d.toLocaleDateString('en', { month: 'short' })} ${ordinal(d.getDate())}, ${d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}` }
const monthKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const monthName = (key: string) => { const [y, m] = key.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en', { month: 'short', year: 'numeric' }) }
const nice = (name: string) => name.toLowerCase().replace(/\b\p{L}/gu, c => c.toUpperCase())

/** A rounded filter that looks like a button and is a real select underneath, so it works with every keyboard and screen reader. */
function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Array<{ id: string; label: string }> }) {
  const shown = options.find(o => o.id === value)?.label ?? options[0].label
  return (
    <label style={{ position: 'relative', flex: 1, minWidth: 0, height: 44, borderRadius: 14, background: 'var(--nan-surface2)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, color: TEXT, fontFamily: F, fontSize: 14, fontWeight: 500 }}>
      {shown}<ChevronDown size={15} color={T3} aria-hidden />
      <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', fontSize: 16 }}>
        {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
    </label>
  )
}

export function HistoryPage({ orders, onOpen }: { orders: RampOrder[]; onOpen: (o: RampOrder) => void }) {
  const logoOf = useBankLogos()
  const [status, setStatus] = useState<'all' | Kind>('all')
  const [month, setMonth] = useState('all')
  const sorted = useMemo(() => [...orders].sort((a, b) => b.createdAt - a.createdAt), [orders])
  const months = useMemo(() => [...new Set(sorted.map(o => monthKey(o.createdAt)))], [sorted])
  const groups = useMemo(() => {
    const out: Array<{ key: string; rows: RampOrder[]; sent: number }> = []
    for (const o of sorted) {
      if (status !== 'all' && KIND[o.phase] !== status) continue
      const key = monthKey(o.createdAt)
      if (month !== 'all' && key !== month) continue
      let g = out.find(x => x.key === key)
      if (!g) { g = { key, rows: [], sent: 0 }; out.push(g) }
      g.rows.push(o)
      if (o.phase === 'paid') g.sent += parseFloat(o.naira) || 0
    }
    return out
  }, [sorted, status, month])

  return (
    <div style={{ fontFamily: F }}>
      {sorted.length === 0 ? (
        <div style={{ padding: '40px 0', textAlign: 'center', fontSize: 14, color: T3 }}><div style={{ marginBottom: 16 }}><BrandLockup color="var(--nan-blue, #1259F5)" size={32} /></div>No transfers yet</div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <Filter label="Filter by status" value={status} onChange={v => setStatus(v as 'all' | Kind)} options={STATUS_FILTERS} />
            <Filter label="Filter by month" value={month} onChange={setMonth} options={[{ id: 'all', label: 'All months' }, ...months.map(k => ({ id: k, label: monthName(k) }))]} />
          </div>

          {groups.length === 0 && <div style={{ padding: '36px 0', textAlign: 'center', fontSize: 14, color: T3 }}>No transfers match.</div>}

          {groups.map(g => (
            <section key={g.key} aria-label={monthName(g.key)} style={{ background: 'var(--nan-surface)', border: `1px solid ${BDR}`, borderRadius: 22, padding: '14px 14px 4px', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', color: TEXT }}>{monthName(g.key)}</div>
                <div style={{ fontSize: 13, color: T2, fontVariantNumeric: 'tabular-nums' }}>Out: <b style={{ color: TEXT, fontWeight: 600 }}>₦{money(g.sent)}</b></div>
              </div>
              <div style={{ height: 1, background: BDR, margin: '12px 0 2px' }} />
              {g.rows.map((o, i) => {
                const kind = KIND[o.phase]
                const pill = PILL[kind]
                return (
                  <button key={o.id} onClick={() => onOpen(o)} aria-label={`Transfer to ${nice(o.accountName)}, ₦${money(parseFloat(o.naira))}, ${LABEL[o.phase]}`}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '13px 0', border: 'none', borderTop: i ? `1px solid ${BDR}` : 'none', background: 'none', cursor: 'pointer', fontFamily: F }}>
                    <span style={{ position: 'relative', flexShrink: 0, display: 'flex' }}>
                      <BankLogo name={o.bankName || 'Bank'} src={logoOf({ code: o.institution, name: o.bankName })} size={42} />
                      <span aria-hidden style={{ position: 'absolute', right: -3, bottom: -3, width: 18, height: 18, borderRadius: 9, background: BLUE, color: '#fff', border: '2px solid var(--nan-surface)', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ArrowUp size={10} strokeWidth={3} /></span>
                    </span>
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ display: 'block', fontSize: 15, fontWeight: 500, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Transfer to {nice(o.accountName)}</span>
                      <span style={{ display: 'block', fontSize: 12.5, color: T3, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>{stamp(o.createdAt)}</span>
                    </span>
                    <span style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                      <span style={{ fontSize: 15, fontWeight: 600, color: TEXT, fontVariantNumeric: 'tabular-nums', textDecoration: kind === 'bad' ? 'line-through' : 'none' }}>-₦{money(parseFloat(o.naira))}</span>
                      <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 6, color: pill.fg, background: pill.bg }}>{LABEL[o.phase]}</span>
                    </span>
                  </button>
                )
              })}
            </section>
          ))}
        </>
      )}
    </div>
  )
}
