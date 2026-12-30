/**
 * Shared pieces for the Swap, Bridge and Convert screens: a bordered field with a picker on the left and the amount on the right,
 * the "Your balance is" line, the page heading and the big action button.
 */
import type { CSSProperties, ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Flag } from './Flag'
import { TokenLogo } from './TokenLogo'

export const TF_FONT = 'var(--nan-font)'
const HAIR = 'var(--nan-bdr, #E6EAF1)'
const TEXT = 'var(--nan-text, #1A1A2E)'
const T2 = 'var(--nan-text2, #5B6475)'
const T3 = 'var(--nan-text3, #8A92A3)'
const BLUE = 'var(--nan-blue, #1259F5)'

/** The card that holds both fields, like the reference's "Currency details": a title, then the two rounded fields stacked inside. */
export function TradeCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} style={{ fontFamily: TF_FONT, background: 'var(--nan-surface, #F5F6F8)', border: `1px solid ${HAIR}`, borderRadius: 26, padding: '16px 14px 14px' }}>
      <div style={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em', color: TEXT, margin: '0 4px 12px' }}>{title}</div>
      {children}
    </section>
  )
}

/** One rounded field: a small label on top, the big amount on the left and the picker pill (flag or network, code, chevron) on the right. */
export function TradeField({ label, picker, children, balance, hint }: {
  label: string
  /** The pill on the right. Usually a TradePicker. */
  picker: ReactNode
  /** The amount: an input, or the amount you get. */
  children: ReactNode
  /** The "Your balance is" line under the amount. */
  balance?: ReactNode
  hint?: ReactNode
}) {
  return (
    <div style={{ fontFamily: TF_FONT }}>
      <div className="nan-trade-field" style={{ background: 'var(--nan-bg, #fff)', border: `1px solid ${HAIR}`, borderRadius: 20, padding: '12px 12px 12px 16px' }}>
        <div style={{ fontSize: 13.5, fontWeight: 500, color: T3, marginBottom: 2 }}>{label}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 48 }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center' }}>{children}</div>
          <div style={{ flex: '0 0 auto', maxWidth: '52%', display: 'flex' }}>{picker}</div>
        </div>
        {balance !== undefined && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, fontSize: 13, color: T2, margin: '4px 4px 0 0' }}>{balance}</div>}
      </div>
      {hint}
    </div>
  )
}

/** "Your balance is   $0.00" */
export function BalanceLine({ text = 'Your balance is', value, onMax }: { text?: string; value: ReactNode; onMax?: () => void }) {
  return (
    <>
      <span>{text}</span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
        {onMax && <button onClick={onMax} aria-label="Use the full balance" style={{ background: 'none', border: 'none', padding: 0, color: BLUE, fontFamily: TF_FONT, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Max</button>}
        <span style={{ color: TEXT, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
      </span>
    </>
  )
}

/** The pill: an icon (flag or network), the code in bold and a chevron. Tapping it opens a list. */
export function TradePicker({ icon, label, onClick, ariaLabel, disabled }: { icon: ReactNode; label: string; onClick: () => void; ariaLabel: string; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={ariaLabel} aria-haspopup="dialog"
      style={{ minWidth: 0, minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px 5px 5px', borderRadius: 999, background: 'var(--nan-surface2, #ECEFF4)', border: `1px solid ${HAIR}`, color: TEXT, fontFamily: TF_FONT, cursor: disabled ? 'default' : 'pointer', WebkitTapHighlightColor: 'transparent', textAlign: 'left' }}>
      <span style={{ display: 'inline-flex', flexShrink: 0 }}>{icon}</span>
      <span style={{ minWidth: 0, fontSize: 15, fontWeight: 700, letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      <ChevronDown size={16} color={T2} style={{ flexShrink: 0 }} />
    </button>
  )
}

/** A round country flag for a currency token (USDC is the US dollar, EURC the euro). Any other token keeps its own logo. */
const STABLE_FLAG: Record<string, string> = { USDC: '\u{1F1FA}\u{1F1F8}', NATIVE: '\u{1F1FA}\u{1F1F8}', EURC: '\u{1F1EA}\u{1F1FA}' }
export function TradeIcon({ symbol, size = 32 }: { symbol: string; size?: number }) {
  const flag = STABLE_FLAG[symbol.toUpperCase()]
  if (!flag) return <TokenLogo symbol={symbol} size={size} />
  return (
    <span role="img" aria-label={symbol} style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, overflow: 'hidden', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--nan-surface3, #E1E6EE)', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.06)' }}>
      <Flag><span style={{ fontSize: size * 1.08, lineHeight: 1, display: 'block', transform: 'translateX(-1%)' }}>{flag}</span></Flag>
    </span>
  )
}

/** Style for the amount on the left: big and left-aligned. */
export const tradeAmountStyle: CSSProperties = {
  flex: 1, minWidth: 0, width: '100%', textAlign: 'left', background: 'transparent', border: 'none', outline: 'none',
  color: TEXT, fontFamily: TF_FONT, fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', padding: 0,
}

/** The amount you get: the same place and size as the input, but not typed in. */
export function TradeOutput({ value, muted }: { value: ReactNode; muted?: boolean }) {
  return (
    <div aria-live="polite" style={{ flex: 1, minWidth: 0, textAlign: 'left', fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em', color: muted ? T3 : TEXT, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{value}</div>
  )
}

/** The big action button: a full pill, grey until the form is ready, then the Nαn blue. */
export function TradeButton({ children, onClick, ready, busy, ariaLabel }: { children: ReactNode; onClick: () => void; ready: boolean; busy?: boolean; ariaLabel?: string }) {
  const on = ready && !busy
  return (
    <button onClick={onClick} disabled={!on} aria-label={ariaLabel}
      style={{
        width: '100%', height: 58, borderRadius: 29, border: 'none', cursor: on ? 'pointer' : 'not-allowed',
        background: on ? BLUE : 'var(--nan-surface2, #E4E7EC)', color: on ? '#fff' : T3,
        fontFamily: TF_FONT, fontSize: 17, fontWeight: 600, letterSpacing: '-0.005em',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        boxShadow: on ? '0 10px 24px rgba(18,89,245,0.28)' : 'none', transition: 'background .15s, box-shadow .15s', WebkitTapHighlightColor: 'transparent',
      }}>
      {children}
    </button>
  )
}

/** The round button that flips the two fields, sitting on the seam between them. */
export function TradeFlip({ onClick, label, children }: { onClick: () => void; label: string; children: ReactNode }) {
  return (
    <div style={{ position: 'relative', height: 10 }}>
      <button onClick={onClick} aria-label={label}
        style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: 2, width: 38, height: 38, borderRadius: 19, border: `3px solid var(--nan-surface, #F5F6F8)`, background: 'var(--nan-blue-dim, rgba(18,89,245,0.10))', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent', boxSizing: 'border-box' }}>
        {children}
      </button>
    </div>
  )
}

/** The rate card under the fields: each fact as a plain label on the left and its value on the right. */
export function TradeDetails({ rows }: { rows: { kind: 'fee' | 'amount' | 'rate' | 'time'; label: string; value: ReactNode }[] }) {
  if (rows.length === 0) return null
  return (
    <div role="group" aria-label="Details" style={{ margin: '12px 0 0', padding: '4px 18px', borderRadius: 22, background: 'var(--nan-surface, #F5F6F8)', border: `1px solid ${HAIR}`, fontFamily: TF_FONT }}>
      {rows.map((r, i) => (
        <div key={`${r.kind}-${r.label}`} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 46, borderTop: i === 0 ? 'none' : `1px solid ${HAIR}` }}>
          <span style={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: r.kind === 'rate' ? 600 : 400, color: r.kind === 'rate' ? TEXT : T2 }}>{r.label}</span>
          <span style={{ fontSize: 14.5, color: TEXT, fontWeight: 600, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.value}</span>
        </div>
      ))}
    </div>
  )
}
