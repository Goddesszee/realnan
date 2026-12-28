/**
 * ExchangeRates - live "€1 = $1.17" cards on Home. They follow the currency being shown on the screen: with euros up top the cards are
 * euro to dollar, euro to pound and so on, with dollars they are dollar to naira, dollar to pound and so on. Checked again every 5 seconds.
 */
import { ArrowRight } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { currencyFlag, useLiveFxRates } from '../../lib/display-currency'
import { crossRate, openRatesWith, rateBase } from '../../lib/rates-view'
import { F, NUM, currencySymbol } from './shared'
import { Flag as FlagText } from '../ui/Flag'

/** What each card compares the shown currency with, most useful first. */
const TARGETS = ['USD', 'NGN', 'EUR', 'GBP', 'CAD', 'GHS', 'KES', 'AED']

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
    <span aria-hidden style={{ width: 34, height: 34, borderRadius: 17, flexShrink: 0, background: C.isDark ? C.surf2 : '#FFFFFF', border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 19, lineHeight: 1 }}><FlagText>{currencyFlag(code)}</FlagText></span>
  )
}

export function ExchangeRates({ C, base: shown, onAll }: { C: NanTheme; /** The currency shown on the screen. */ base: string; onAll: () => void }) {
  const { rates } = useLiveFxRates(5000)
  if (!rates) return null
  const base = rateBase(shown, rates)
  const cards = TARGETS.filter(t => t !== base).map(t => ({ to: t, v: crossRate(rates, base, t) })).filter((c): c is { to: string; v: number } => c.v !== null).slice(0, 6)
  if (cards.length === 0) return null
  const open = () => { openRatesWith(base); onAll() }
  return (
    <section aria-label="Exchange rates" style={{ marginTop: 18, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 2px 10px' }}>
        <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 17, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>
          Exchange rates
          <span aria-label="Live" title="Live" className="nan-live-dot" style={{ width: 7, height: 7, borderRadius: 4, background: '#10B981' }} />
        </h2>
        <button onClick={open} style={{ minHeight: 32, padding: '0 2px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, color: C.blue, WebkitTapHighlightColor: 'transparent' }}>All rates</button>
      </div>
      <style>{`@keyframes nan-live { 0%,100% { opacity: 1; transform: scale(1) } 50% { opacity: .35; transform: scale(1.5) } } .nan-live-dot { animation: nan-live 1.6s ease-in-out infinite } @media (prefers-reduced-motion: reduce) { .nan-live-dot { animation: none } }`}</style>
      <div className="nan-home-scroll" role="list" style={{ display: 'flex', gap: 10, overflowX: 'auto', margin: '0 -16px', padding: '0 16px 2px', scrollbarWidth: 'none' }}>
        {cards.map(({ to, v }) => (
          <button key={to} role="listitem" onClick={open} aria-label={`${base} to ${to} rate`}
            style={{ flex: '0 0 auto', minWidth: 190, textAlign: 'left', padding: '12px 14px 14px', borderRadius: 20, cursor: 'pointer', fontFamily: F, background: C.isDark ? C.surf : '#F4F7FE', border: `1px solid ${C.bdr}`, color: C.text, WebkitTapHighlightColor: 'transparent' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Flag code={base} C={C} />
              <ArrowRight size={15} color={C.t3} aria-hidden />
              <Flag code={to} C={C} />
            </span>
            <span style={{ display: 'block', marginTop: 12, fontSize: 17, fontWeight: 600, letterSpacing: '-0.02em', ...NUM }}>
              {currencySymbol(base) || `${base} `}1 = {money(v, to)}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}
