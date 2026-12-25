/**
 * AdminFiatFees - the Fees tab section for fiat, cards and international payments:
 * the rate for each, and what Nαn has collected today, over 7 days and over 30 days.
 */
import { useEffect, useState } from 'react'
import { adminFetch } from '../../lib/admin-api'

interface Totals { today: number; d7: number; d30: number; d90: number; d365: number; count30: number; count365: number }
interface FeeEvent { at: number; kind: string; micro: number; ref?: string; ngn?: number }
interface Row { id: string; group: string; label: string; rate: string; how: string }
interface Data { ngnPerUsd?: number | null; totals: Record<string, Totals>; log?: FeeEvent[]; schedule: Row[]; markupRefusedToday: number; proximOwn: string }
type Range = 'today' | 'd7' | 'd30' | 'd90' | 'd365'
const RANGES: Array<[Range, string]> = [['today', 'Today'], ['d7', '7 days'], ['d30', '30 days'], ['d90', '90 days'], ['d365', '1 year']]

/** Naira: whole naira for bigger amounts, two decimals for small ones. */
const ngnText = (n: number) => `₦${n >= 100 ? Math.round(n).toLocaleString('en') : n.toFixed(2)}`

const S = 'var(--nan-surface)'
const B = 'var(--nan-bdr)'
/** Small fees matter (a ₦1,000 payout earns under half a cent), so they keep their digits instead of rounding to $0.00. */
const usd = (n: number) => `$${n === 0 ? '0.00' : n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n >= 0.01 ? n.toFixed(3) : n.toFixed(4)}`

/** What is counted for each kind of fee, and whether it is money in hand or an estimate. */
const COLLECTED: Array<{ kind: string; label: string; note: string }> = [
  { kind: 'naira_markup', label: 'Naira deposits and wallet payouts', note: 'Estimate: Proxim settles it' },
  { kind: 'naira_first', label: 'Naira payouts from held balances', note: 'Collected in USDC' },
  { kind: 'intl', label: 'International payouts', note: 'Collected in USDC' },
  { kind: 'card', label: 'Cards', note: 'Collected in USDC' },
  { kind: 'buy', label: 'Buying USDC with card or bank', note: 'Collected in USDC' },
]

export function AdminFiatFees() {
  const [d, setD] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [range, setRange] = useState<Range>('today')
  const [showAll, setShowAll] = useState(false)
  useEffect(() => {
    adminFetch('/api/admin/fees').then(r => r.json()).then((j: Data & { success?: boolean; error?: string }) => {
      if (j.success === false) setErr(j.error ?? 'Could not load the fees.'); else setD(j)
    }).catch(() => setErr('Could not load the fees.'))
  }, [])

  const sum = (k: keyof Totals) => COLLECTED.reduce((a, c) => a + (d?.totals?.[c.kind]?.[k] ?? 0), 0)
  const label = (kind: string) => COLLECTED.find(c => c.kind === kind)?.label ?? kind
  const events = d?.log ?? []
  const rate = d?.ngnPerUsd ?? 0
  /** A fee in dollars and in naira (at today's rate, or the exact naira when the fee was charged in naira). */
  const both = (dollars: number, ngn?: number) => { const n = ngn ?? (rate > 0 ? dollars * rate : 0); return { usd: usd(dollars), ngn: n > 0 ? ngnText(n) : '' } }
  const groups = d ? [...new Set(d.schedule.map(r => r.group))] : []

  return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ fontSize: 15, fontWeight: 600, letterSpacing: '-0.02em', marginBottom: 4 }}>Fiat, card and international fees</div>
      <div style={{ fontSize: 12, color: 'var(--nan-text2)', marginBottom: 14, lineHeight: 1.5 }}>
        What Nαn charges on naira, other currencies and cards, and what has been collected. Counting starts from this update.
      </div>
      {err && <div style={{ color: '#ef4444', fontSize: 13, marginBottom: 12 }}>{err}</div>}
      {!d && !err && <div style={{ fontSize: 13, color: 'var(--nan-text2)' }}>Loading…</div>}
      {d && (
        <>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginBottom: 12, scrollbarWidth: 'none' }}>
            {RANGES.map(([id, text]) => (
              <button key={id} onClick={() => setRange(id)} style={{ flexShrink: 0, minHeight: 34, padding: '0 14px', borderRadius: 17, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: `1px solid ${range === id ? 'var(--nan-blue)' : B}`, background: range === id ? 'var(--nan-blue)' : S, color: range === id ? '#fff' : 'var(--nan-text2)' }}>{text}</button>
            ))}
          </div>
          <div style={{ background: S, border: `1px solid ${B}`, borderRadius: 12, padding: '14px 16px', marginBottom: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>Total earned · {RANGES.find(r => r[0] === range)?.[1]}</div>
            <div style={{ fontSize: 26, fontWeight: 600, color: 'var(--nan-blue)', letterSpacing: '-0.03em' }}>{usd(sum(range))}</div>
            {rate > 0 && <div style={{ fontSize: 14, fontWeight: 600, marginTop: 2 }}>{ngnText(sum(range) * rate)} <span style={{ fontSize: 11, color: 'var(--nan-text2)', fontWeight: 500 }}>at ₦{Math.round(rate).toLocaleString('en')} per $1</span></div>}
          </div>

          <div style={{ background: S, border: `1px solid ${B}`, borderRadius: 14, overflow: 'hidden', marginBottom: 14 }}>
            {COLLECTED.map(c => {
              const t = d.totals?.[c.kind]
              return (
                <div key={c.kind} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '12px 16px', fontSize: 13, borderBottom: `1px solid ${B}`, alignItems: 'center' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{c.label}</div>
                    <div style={{ fontSize: 11, color: 'var(--nan-text2)' }}>{c.note} · {t?.count30 ?? 0} in 30 days · {t?.count365 ?? 0} in 1 year</div>
                  </div>
                  <div style={{ flexShrink: 0, textAlign: 'right' }}>
                    <div style={{ fontWeight: 600 }}>{both(t?.[range] ?? 0).usd}</div>
                    {both(t?.[range] ?? 0).ngn && <div style={{ fontSize: 11, color: 'var(--nan-text2)' }}>{both(t?.[range] ?? 0).ngn}</div>}
                  </div>
                </div>
              )
            })}
          </div>

          <div style={{ background: S, border: `1px solid ${B}`, borderRadius: 14, overflow: 'hidden', marginBottom: 14 }}>
            <div style={{ padding: '12px 16px', fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', borderBottom: events.length ? `1px solid ${B}` : 'none' }}>Recent fees</div>
            {events.length === 0 && <div style={{ padding: '4px 16px 14px', fontSize: 12, color: 'var(--nan-text2)' }}>Nothing yet. Each fee appears here as it is taken.</div>}
            {(showAll ? events : events.slice(0, 8)).map((e, i) => (
              <div key={`${e.at}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 16px', fontSize: 12, borderBottom: `1px solid ${B}` }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{label(e.kind)}</div>
                  <div style={{ color: 'var(--nan-text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{new Date(e.at).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}{e.ref ? ` · ${e.ref.slice(0, 18)}` : ''}</div>
                </div>
                <div style={{ flexShrink: 0, textAlign: 'right', color: e.micro < 0 ? '#ef4444' : undefined }}>
                  <div style={{ fontWeight: 600 }}>{e.micro < 0 ? '-' : ''}{both(Math.abs(e.micro) / 1e6, e.ngn).usd}</div>
                  {both(Math.abs(e.micro) / 1e6, e.ngn).ngn && <div style={{ fontSize: 11, opacity: 0.75 }}>{both(Math.abs(e.micro) / 1e6, e.ngn).ngn}</div>}
                </div>
              </div>
            ))}
            {events.length > 8 && <button onClick={() => setShowAll(v => !v)} style={{ width: '100%', padding: '11px', background: 'none', border: 'none', color: 'var(--nan-blue)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{showAll ? 'Show fewer' : `Show all ${events.length}`}</button>}
          </div>

          {groups.map(g => (
            <div key={g} style={{ background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '14px 16px', marginBottom: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8 }}>{g} rates</div>
              {d.schedule.filter(r => r.group === g).map(r => (
                <div key={r.id} style={{ padding: '8px 0', borderTop: `1px solid ${B}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13 }}>
                    <span style={{ fontWeight: 600 }}>{r.label}</span><span style={{ color: 'var(--nan-blue)', fontWeight: 600, textAlign: 'right' }}>{r.rate}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--nan-text2)', marginTop: 2, lineHeight: 1.5 }}>{r.how}</div>
                </div>
              ))}
            </div>
          ))}

          <div style={{ fontSize: 11, color: 'var(--nan-text2)', lineHeight: 1.6 }}>
            {d.proximOwn}
            {d.markupRefusedToday > 0 && <span style={{ color: '#ef4444', fontWeight: 600 }}> Proxim refused the fee on {d.markupRefusedToday} payment(s) today. Check the key's markup setting in the Proxim portal.</span>}
          </div>
        </>
      )}
    </div>
  )
}
