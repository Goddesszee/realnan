import { AlertTriangle } from 'lucide-react'
import { AMBER, F, GREEN, RED, type Theme } from './types'

interface Props {
  C: Theme
  spentToday: number
  dailyLimit: number
  onChangeLimit: () => void
}

const SIZE = 132
const STROKE = 12
const R = (SIZE - STROKE) / 2
const CIRC = 2 * Math.PI * R

const money = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Today's spending as a ring, with what is left in the middle. */
export function BudgetRing({ C, spentToday, dailyLimit, onChangeLimit }: Props) {
  const hasLimit = dailyLimit > 0
  const pct = hasLimit ? Math.min(100, (spentToday / dailyLimit) * 100) : 0
  const left = hasLimit ? Math.max(0, dailyLimit - spentToday) : 0
  const color = pct >= 90 ? RED : pct >= 70 ? AMBER : GREEN
  const offset = CIRC * (1 - pct / 100)

  return (
    <section aria-label="Today's spending" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '16px', background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 20, boxSizing: 'border-box' }}>
      <style>{`.aw-ring-arc{transition:stroke-dashoffset .6s ease,stroke .3s ease}@media (prefers-reduced-motion: reduce){.aw-ring-arc{transition:none}}`}</style>
      <div role="img" aria-label={hasLimit ? `${money(left)} USDC left today` : `${money(spentToday)} USDC spent today, no daily limit`} style={{ position: 'relative', width: SIZE, height: SIZE, flexShrink: 0 }}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" focusable="false" style={{ transform: 'rotate(-90deg)' }}>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke={C.surf2} strokeWidth={STROKE} />
          {hasLimit && pct > 0 && (
            <circle className="aw-ring-arc" cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke={color} strokeWidth={STROKE} strokeLinecap="round" strokeDasharray={CIRC} strokeDashoffset={offset} />
          )}
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '0 18px' }}>
          <span style={{ fontSize: 22, fontWeight: 700, color: C.text, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>{money(hasLimit ? left : spentToday)}</span>
          <span style={{ fontSize: 11.5, color: C.t2, marginTop: 3, lineHeight: 1.25 }}>{hasLimit ? 'USDC left today' : 'USDC spent today'}</span>
        </div>
      </div>

      <div style={{ flex: 1, minWidth: 0, fontFamily: F }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: C.text }}>Daily budget</div>
        {hasLimit ? (
          <div style={{ fontSize: 13, color: C.t2, marginTop: 4, lineHeight: 1.45, fontVariantNumeric: 'tabular-nums' }}>
            {money(spentToday)} of {money(dailyLimit)} USDC used
          </div>
        ) : (
          <div style={{ fontSize: 13, color: C.t2, marginTop: 4, lineHeight: 1.45 }}>No daily limit set. Add one to keep your agent in budget.</div>
        )}
        {hasLimit && pct >= 70 && (
          <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 600, color: pct >= 90 ? RED : AMBER }}>
            <AlertTriangle size={13} />
            {pct >= 100 ? 'Daily limit reached' : 'Close to the daily limit'}
          </div>
        )}
        <button onClick={onChangeLimit} style={{ marginTop: 6, minHeight: 44, padding: '0 2px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 13.5, fontWeight: 600, color: 'var(--nan-blue)' }}>
          {hasLimit ? 'Change limits' : 'Set a limit'}
        </button>
      </div>
    </section>
  )
}
