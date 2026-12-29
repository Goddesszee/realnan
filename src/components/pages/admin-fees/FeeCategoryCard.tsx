/**
 * One fee on its own: what it earned for the chosen period, a small bar chart of the last 14 days, and (opened) the amounts for every period,
 * what it is for, where the money lands, and the latest fees of just this kind.
 */
import { ChevronDown } from 'lucide-react'
import type { ReactNode } from 'react'
import type { FeeCategory } from './categories'

export interface KindTotals { today: number; d7: number; d30: number; d90: number; d365: number; count30: number; count365: number; countToday?: number; daily?: number[] }
export interface KindEvent { at: number; kind: string; micro: number; ref?: string; ngn?: number; waived?: boolean; note?: string }
export type Period = 'today' | 'd7' | 'd30' | 'd90' | 'd365'
export const PERIODS: Array<[Period, string]> = [['today', 'Today'], ['d7', '7 days'], ['d30', '30 days'], ['d90', '90 days'], ['d365', '1 year']]

const S = 'var(--nan-surface)'
const B = 'var(--nan-bdr)'

/** Small fees matter (a ₦1,000 payout earns under half a cent), so they keep their digits instead of rounding to $0.00. */
export const money = (n: number) => `$${n === 0 ? '0.00' : n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n >= 0.01 ? n.toFixed(3) : n.toFixed(4)}`
const ngnText = (n: number) => `₦${n >= 100 ? Math.round(n).toLocaleString('en') : n.toFixed(2)}`

/** The sum of one line across the kinds it is made of. */
export function sumTotals(list: Array<KindTotals | undefined>): KindTotals {
  const out: KindTotals = { today: 0, d7: 0, d30: 0, d90: 0, d365: 0, count30: 0, count365: 0, countToday: 0, daily: Array.from({ length: 14 }, () => 0) }
  for (const t of list) {
    if (!t) continue
    out.today += t.today; out.d7 += t.d7; out.d30 += t.d30; out.d90 += t.d90; out.d365 += t.d365
    out.count30 += t.count30; out.count365 += t.count365; out.countToday = (out.countToday ?? 0) + (t.countToday ?? 0)
    t.daily?.forEach((v, i) => { out.daily![i] += v })
  }
  return out
}

function Bars({ values }: { values: number[] }) {
  const max = Math.max(...values, 0)
  return (
    <div aria-hidden style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 28, width: 64, flexShrink: 0 }}>
      {values.map((v, i) => (
        <div key={i} style={{ flex: 1, height: max > 0 ? Math.max(v > 0 ? 3 : 1, Math.round((v / max) * 28)) : 1, borderRadius: 1, background: v > 0 ? 'var(--nan-blue)' : B, opacity: v > 0 ? (i === values.length - 1 ? 1 : 0.55) : 0.7 }} />
      ))}
    </div>
  )
}

export function FeeCategoryCard({ cat, totals, period, rate, events, rateText, how, open, onToggle, extra }: {
  cat: FeeCategory
  totals: KindTotals
  period: Period
  rate: number
  events: KindEvent[]
  rateText?: string
  how?: string
  open: boolean
  onToggle: () => void
  extra?: ReactNode
}) {
  const Icon = cat.icon
  const amount = totals[period]
  const ngn = rate > 0 && amount > 0 ? ngnText(amount * rate) : ''
  const empty = totals.count365 === 0 && totals.d365 === 0
  return (
    <div style={{ background: S, border: `1px solid ${B}`, borderRadius: 16, marginBottom: 10, overflow: 'hidden' }}>
      <button onClick={onToggle} aria-expanded={open} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '14px 14px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'var(--nan-text)', minHeight: 64 }}>
        <span style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--nan-surface2)', display: 'grid', placeItems: 'center', flexShrink: 0, color: 'var(--nan-blue)' }}><Icon size={19} strokeWidth={1.8} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 600, letterSpacing: '-0.01em' }}>{cat.label}</span>
          <span style={{ display: 'block', fontSize: 11, color: 'var(--nan-text2)', marginTop: 2 }}>{empty ? 'Nothing counted yet' : `${totals.countToday ?? 0} today · ${totals.count30} in 30 days`}</span>
        </span>
        <Bars values={totals.daily ?? []} />
        <span style={{ textAlign: 'right', flexShrink: 0, minWidth: 64 }}>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{money(amount)}</span>
          {ngn && <span style={{ display: 'block', fontSize: 11, color: 'var(--nan-text2)', fontVariantNumeric: 'tabular-nums' }}>{ngn}</span>}
        </span>
        <ChevronDown size={16} style={{ flexShrink: 0, color: 'var(--nan-text3)', transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>

      {open && (
        <div style={{ borderTop: `1px solid ${B}`, padding: '14px 14px 12px' }}>
          <div style={{ fontSize: 12, color: 'var(--nan-text2)', lineHeight: 1.55, marginBottom: 12 }}>{cat.what}</div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, marginBottom: 12 }}>
            {PERIODS.map(([id, text]) => (
              <div key={id} style={{ background: 'var(--nan-surface2)', borderRadius: 10, padding: '8px 4px', textAlign: 'center', border: id === period ? '1px solid var(--nan-blue)' : '1px solid transparent' }}>
                <div style={{ fontSize: 10, color: 'var(--nan-text3)', fontWeight: 600, letterSpacing: '0.04em' }}>{text}</div>
                <div style={{ fontSize: 12, fontWeight: 600, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>{money(totals[id])}</div>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gap: 6, fontSize: 12, marginBottom: 12 }}>
            {rateText && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span style={{ color: 'var(--nan-text2)' }}>Rate</span><span style={{ fontWeight: 600, textAlign: 'right' }}>{rateText}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span style={{ color: 'var(--nan-text2)' }}>Lands in</span><span style={{ fontWeight: 600, textAlign: 'right' }}>{cat.lands}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span style={{ color: 'var(--nan-text2)' }}>Fees counted</span><span style={{ fontWeight: 600 }}>{totals.count30} in 30 days · {totals.count365} in a year</span></div>
            {how && <div style={{ color: 'var(--nan-text2)', lineHeight: 1.5 }}>{how}</div>}
          </div>

          {extra}

          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>Latest {cat.label.toLowerCase()}</div>
          {events.length === 0 && <div style={{ fontSize: 12, color: 'var(--nan-text2)' }}>None in the recent list yet.</div>}
          {events.slice(0, 6).map((e, i) => (
            <div key={`${e.at}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderTop: `1px solid ${B}`, fontSize: 12 }}>
              <div style={{ minWidth: 0, color: 'var(--nan-text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {new Date(e.at).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}{e.waived ? ` · ${e.note ?? 'No fee'}` : e.ref ? ` · ${e.ref.slice(0, 18)}` : ''}
              </div>
              {e.waived
                ? <div style={{ flexShrink: 0, fontWeight: 600, color: 'var(--nan-text3)' }}>No fee</div>
                : <div style={{ flexShrink: 0, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: e.micro < 0 ? '#ef4444' : undefined }}>{e.micro < 0 ? '-' : ''}{money(Math.abs(e.micro) / 1e6)}{e.ngn ? ` · ${ngnText(Math.abs(e.ngn))}` : ''}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
