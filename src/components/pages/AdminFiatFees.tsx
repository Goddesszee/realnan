/**
 * AdminFiatFees - the Fees tab section for fiat, cards and international payments:
 * the rate for each, and what Nαn has collected today, over 7 days and over 30 days.
 */
import { useEffect, useState } from 'react'
import { adminFetch } from '../../lib/admin-api'

interface Totals { today: number; d7: number; d30: number; count30: number }
interface Row { id: string; group: string; label: string; rate: string; how: string }
interface Data { totals: Record<string, Totals>; schedule: Row[]; markupRefusedToday: number; proximOwn: string }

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
  useEffect(() => {
    adminFetch('/api/admin/fees').then(r => r.json()).then((j: Data & { success?: boolean; error?: string }) => {
      if (j.success === false) setErr(j.error ?? 'Could not load the fees.'); else setD(j)
    }).catch(() => setErr('Could not load the fees.'))
  }, [])

  const sum = (k: keyof Totals) => COLLECTED.reduce((a, c) => a + (d?.totals?.[c.kind]?.[k] ?? 0), 0)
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
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 12 }}>
            {([['Today', 'today'], ['Last 7 days', 'd7'], ['Last 30 days', 'd30']] as const).map(([label, k]) => (
              <div key={k} style={{ background: S, border: `1px solid ${B}`, borderRadius: 12, padding: '14px 16px' }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>{label}</div>
                <div style={{ fontSize: 20, fontWeight: 600, color: 'var(--nan-blue)', letterSpacing: '-0.03em' }}>{usd(sum(k))}</div>
              </div>
            ))}
          </div>

          <div style={{ background: S, border: `1px solid ${B}`, borderRadius: 14, overflow: 'hidden', marginBottom: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1.6fr 0.7fr 0.7fr 0.7fr', gap: 8, padding: '10px 16px', fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', borderBottom: `1px solid ${B}` }}>
              <div>Collected</div><div style={{ textAlign: 'right' }}>Today</div><div style={{ textAlign: 'right' }}>7 days</div><div style={{ textAlign: 'right' }}>30 days</div>
            </div>
            {COLLECTED.map(c => {
              const t = d.totals?.[c.kind]
              return (
                <div key={c.kind} style={{ display: 'grid', gridTemplateColumns: '1.6fr 0.7fr 0.7fr 0.7fr', gap: 8, padding: '11px 16px', fontSize: 13, borderBottom: `1px solid ${B}`, alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{c.label}</div>
                    <div style={{ fontSize: 11, color: 'var(--nan-text2)' }}>{c.note} · {t?.count30 ?? 0} in 30 days</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>{usd(t?.today ?? 0)}</div>
                  <div style={{ textAlign: 'right' }}>{usd(t?.d7 ?? 0)}</div>
                  <div style={{ textAlign: 'right' }}>{usd(t?.d30 ?? 0)}</div>
                </div>
              )
            })}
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
