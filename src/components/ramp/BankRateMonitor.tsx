/** Bank Transfer Success Rate Monitor: how often transfers to each bank went through lately, best first. */
import { useEffect, useMemo, useState } from 'react'
import { useNanTheme } from '../../hooks/useNanTheme'
import { AddMoneyPage } from '../home/AddMoneyPage'
import { fetchAllRates, type Bank } from '../../lib/naira-ramp'
import { useBankLogos } from '../../lib/bank-logos'
import { BankLogo } from './BankLogo'

const F = "'DM Sans', -apple-system, sans-serif"
const GREEN = '#10B981', AMBER = '#F59E0B', RED = '#EF4444'
/** Fewer finished transfers than this is too few to call a rate. */
const MIN = 5

const tone = (pct: number) => (pct >= 95 ? { color: GREEN, label: 'Excellent' } : pct >= 85 ? { color: AMBER, label: 'Good' } : { color: RED, label: 'Poor' })

export function BankRateMonitor({ banks, onClose }: { banks: Bank[]; onClose: () => void }) {
  const C = useNanTheme()
  const logoOf = useBankLogos()
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchAllRates>> | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    void fetchAllRates().then(r => { if (live) setData(r) }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [])

  const rows = useMemo(() => banks.map(b => {
    const r = data?.banks[b.code]
    const total = r ? r.ok + r.bad : 0
    return { bank: b, total, pct: total >= MIN && r ? Math.round((r.ok / total) * 100) : null }
  }).sort((x, y) => (y.pct ?? -1) - (x.pct ?? -1) || y.total - x.total || x.bank.name.localeCompare(y.bank.name)), [banks, data])

  const all = data ? data.ok + data.bad : 0
  return (
    <AddMoneyPage C={C} onClose={onClose} title="Success rate monitor" subtitle="Transfers that went through lately">
      <div style={{ fontFamily: F }}>
        {all >= MIN && data && (
          <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: '14px 16px', marginBottom: 14 }}>
            <div style={{ fontSize: 13, color: C.t2 }}>All banks</div>
            <div style={{ fontSize: 26, fontWeight: 600, color: tone(Math.round((data.ok / all) * 100)).color, marginTop: 2 }}>{Math.round((data.ok / all) * 100)}%</div>
          </div>
        )}
        {failed && <div style={{ fontSize: 14, color: C.t2, marginBottom: 12 }}>Could not load the rates.</div>}
        {!data && !failed && <div style={{ fontSize: 14, color: C.t3 }}>Loading…</div>}
        {data && (
          <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, overflow: 'hidden' }}>
            {rows.map((r, i) => {
              const t = r.pct === null ? null : tone(r.pct)
              return (
                <div key={r.bank.code} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderTop: i ? `1px solid ${C.bdr}` : 'none' }}>
                  <BankLogo name={r.bank.name} src={logoOf(r.bank)} size={36} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.bank.name}</span>
                  {t && r.pct !== null
                    ? <span style={{ textAlign: 'right', flexShrink: 0 }}><span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: t.color }}>{r.pct}%</span><span style={{ display: 'block', fontSize: 12, color: t.color }}>{t.label}</span></span>
                    : <span style={{ fontSize: 12.5, color: C.t3, flexShrink: 0 }}>No data yet</span>}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </AddMoneyPage>
  )
}
