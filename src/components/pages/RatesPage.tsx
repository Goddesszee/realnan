/**
 * RatesPage - every exchange rate in one list, live. Pick the currency to compare from (it opens with the one shown on Home) and see what
 * 1 of it is worth in every other currency. Checked again every 5 seconds while the page is open. Estimates only: mid-market rates.
 */
import { useMemo, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { PageShell } from '../ui/PageShell'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { useAppStore } from '../../store/appStore'
import { currencyFlag, currencyList, useLiveFxRates } from '../../lib/display-currency'
import { openCurrencyPicker } from '../../lib/currency-picker'
import { crossRate, rateBase, rateText, takeRatesBase } from '../../lib/rates-view'
import { Flag } from '../ui/Flag'

const F = "'DM Sans', -apple-system, sans-serif"

export function RatesPage() {
  const C = useNanTheme()
  const goBack = useGoBack('rates')
  const setActiveView = useAppStore(s => s.setActiveView)
  const { rates, updatedAt } = useLiveFxRates(5000)
  const [asked] = useState(() => takeRatesBase())
  const [picked, setPicked] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const base = rateBase(picked ?? asked ?? 'USD', rates)
  const list = useMemo(() => currencyList(rates).map(c => c.code === 'USD' ? { code: 'USD', name: 'US dollar' } : c), [rates])
  const nameOf = (code: string) => list.find(c => c.code === code)?.name ?? code

  const needle = query.trim().toLowerCase()
  const rows = list
    .filter(c => c.code !== base && (!needle || c.code.toLowerCase().includes(needle) || c.name.toLowerCase().includes(needle)))
    .map(c => ({ ...c, v: rates ? crossRate(rates, base, c.code) : null }))
    .filter((r): r is typeof r & { v: number } => r.v !== null)

  const tile = C.isDark ? C.surf2 : '#EEF3FD'

  return (
    <PageShell title="Exchange rates" onBack={goBack}>
      <div style={{ fontFamily: F }}>
        {/* The currency to compare from */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px 10px 14px', borderRadius: 20, background: C.isDark ? C.surf : '#F4F7FE', border: `1px solid ${C.bdr}` }}>
          <span style={{ fontSize: 15, color: C.t2 }}>1</span>
          <button onClick={() => rates && openCurrencyPicker(list, base, setPicked, 'Compare from')} aria-label="Choose the currency to compare from"
            style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 12px', borderRadius: 22, border: 'none', background: tile, color: C.text, cursor: 'pointer', fontFamily: F, WebkitTapHighlightColor: 'transparent' }}>
            <span aria-hidden style={{ fontSize: 20, lineHeight: 1 }}><Flag>{currencyFlag(base)}</Flag></span>
            <span style={{ fontSize: 16, fontWeight: 600 }}>{base}</span>
            <ChevronDown size={15} color={C.t3} />
          </button>
          <span style={{ flex: 1, minWidth: 0, textAlign: 'right', fontSize: 13, color: C.t3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameOf(base)}</span>
        </div>

        {/* Live line */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 4px 10px', fontSize: 12.5, color: C.t3 }}>
          <span aria-hidden className="nan-live-dot" style={{ width: 7, height: 7, borderRadius: 4, background: rates ? '#10B981' : C.t3 }} />
          <style>{`@keyframes nan-live { 0%,100% { opacity: 1; transform: scale(1) } 50% { opacity: .35; transform: scale(1.5) } } .nan-live-dot { animation: nan-live 1.6s ease-in-out infinite } @media (prefers-reduced-motion: reduce) { .nan-live-dot { animation: none } }`}</style>
          <span>{rates ? <>Live · checked {updatedAt?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</> : 'Getting live rates…'}</span>
        </div>

        <div style={{ position: 'relative', marginBottom: 12 }}>
          <Search size={17} color={C.t3} aria-hidden style={{ position: 'absolute', left: 14, top: 15, pointerEvents: 'none' }} />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search a currency" aria-label="Search a currency"
            style={{ width: '100%', boxSizing: 'border-box', height: 48, padding: '0 14px 0 40px', borderRadius: 16, border: `1px solid ${C.bdr}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 15, outline: 'none' }} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map(r => (
            <div key={r.code} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px 8px 10px', minHeight: 62, borderRadius: 18, background: C.isDark ? C.surf : '#F4F7FE', border: `1px solid ${C.bdr}` }}>
              <span aria-hidden style={{ width: 42, height: 42, borderRadius: 21, flexShrink: 0, background: C.isDark ? C.surf2 : '#FFFFFF', border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, lineHeight: 1 }}><Flag>{currencyFlag(r.code)}</Flag></span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 15.5, fontWeight: 600, color: C.text }}>{r.code}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: C.t3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
              </span>
              <span style={{ textAlign: 'right', flexShrink: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em', color: C.text, fontVariantNumeric: 'tabular-nums' }}>{rateText(r.v)}</span>
                <span style={{ display: 'block', fontSize: 12, color: C.t3 }}>per 1 {base}</span>
              </span>
            </div>
          ))}
          {rates && rows.length === 0 && <div style={{ textAlign: 'center', padding: '28px 0', fontSize: 14, color: C.t3 }}>No currency found.</div>}
        </div>

        <div style={{ fontSize: 12, color: C.t3, textAlign: 'center', margin: '14px 0 10px', lineHeight: 1.5 }}>Mid-market rates, not a bank or transfer rate. The source publishes new figures now and then, so some checks show the same numbers.</div>
        <button onClick={() => setActiveView('converter')} style={{ width: '100%', height: 54, borderRadius: 16, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 600, cursor: 'pointer', boxShadow: '0 8px 20px rgba(18,89,245,0.26)', WebkitTapHighlightColor: 'transparent' }}>Convert an amount</button>
      </div>
    </PageShell>
  )
}
