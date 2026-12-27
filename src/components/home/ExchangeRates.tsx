/**
 * ExchangeRates - live "$1 = ₦1,445.00" cards on Home, one per currency, scrolling sideways, with a link to the full converter.
 * Rates are mid-market estimates. Nothing shows until rates are loaded.
 */
import { ArrowRight } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { currencyFlag, useDisplayCurrency, useFxRates } from '../../lib/display-currency'
import { F, NUM, currencySymbol } from './shared'

/** The currencies shown on the left of each card. */
const FROM = ['USD', 'GBP', 'EUR', 'CAD', 'AED']

function money(value: number, code: string): string {
  const digits = value >= 1 ? 2 : 4
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)
  } catch {
    return `${code} ${value.toLocaleString('en', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
  }
}

function Flag({ code, C }: { code: string; C: NanTheme }) {
  return (
    <span aria-hidden style={{ width: 34, height: 34, borderRadius: 17, flexShrink: 0, background: C.isDark ? C.surf2 : '#FFFFFF', border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 19, lineHeight: 1 }}>{currencyFlag(code)}</span>
  )
}

export function ExchangeRates({ C, onAll }: { C: NanTheme; onAll: () => void }) {
  const { rates } = useFxRates()
  const display = useDisplayCurrency()
  // Rates are shown against the currency the person chose for their balance, or the naira when they show dollars.
  const to = display.code !== 'USD' ? display.code : 'NGN'
  const perTo = rates?.[to]
  if (!rates || !perTo) return null
  const cards = FROM.filter(c => c !== to).map(c => ({ code: c, per: c === 'USD' ? 1 : rates[c] })).filter((c): c is { code: string; per: number } => !!c.per)
  if (cards.length === 0) return null
  return (
    <section aria-label="Exchange rates" style={{ marginTop: 18, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 2px 10px' }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>Exchange rates</h2>
        <button onClick={onAll} style={{ minHeight: 32, padding: '0 2px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, color: C.blue, WebkitTapHighlightColor: 'transparent' }}>All rates</button>
      </div>
      <div className="nan-home-scroll" role="list" style={{ display: 'flex', gap: 10, overflowX: 'auto', margin: '0 -16px', padding: '0 16px 2px', scrollbarWidth: 'none' }}>
        {cards.map(({ code, per }) => (
          <button key={code} role="listitem" onClick={onAll} aria-label={`${code} to ${to} rate`}
            style={{ flex: '0 0 auto', minWidth: 190, textAlign: 'left', padding: '12px 14px 14px', borderRadius: 20, cursor: 'pointer', fontFamily: F, background: C.isDark ? C.surf : '#F4F7FE', border: `1px solid ${C.bdr}`, color: C.text, WebkitTapHighlightColor: 'transparent' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Flag code={code} C={C} />
              <ArrowRight size={15} color={C.t3} aria-hidden />
              <Flag code={to} C={C} />
            </span>
            <span style={{ display: 'block', marginTop: 12, fontSize: 17, fontWeight: 700, letterSpacing: '-0.02em', ...NUM }}>
              {currencySymbol(code) || `${code} `}1 = {money(perTo / per, to)}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}
