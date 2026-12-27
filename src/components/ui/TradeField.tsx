/**
 * Shared pieces for the Swap, Bridge and Convert screens: a bordered field with a picker on the left and the amount on the right,
 * the "Your balance is" line, the page heading and the big action button.
 */
import type { CSSProperties, ReactNode } from 'react'
import { ArrowLeft, ChevronDown } from 'lucide-react'

export const TF_FONT = "'DM Sans', -apple-system, sans-serif"
const BORDER = 'var(--nan-bdr2, #D9DEE8)'
const TEXT = 'var(--nan-text, #1A1A2E)'
const T2 = 'var(--nan-text2, #5B6475)'
const T3 = 'var(--nan-text3, #8A92A3)'
const BLUE = 'var(--nan-blue, #1259F5)'
const SURF = 'var(--nan-surface, #FFFFFF)'

/** Back arrow, the big title and one line of help, as at the top of every trade screen. */
export function TradeHeading({ title, sub, onBack }: { title: string; sub: string; onBack?: () => void }) {
  return (
    <div style={{ fontFamily: TF_FONT, marginBottom: 18 }}>
      {onBack && (
        <button onClick={onBack} aria-label="Back"
          style={{ width: 44, height: 44, marginLeft: -10, borderRadius: 22, background: 'none', border: 'none', color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
          <ArrowLeft size={26} strokeWidth={1.8} />
        </button>
      )}
      <h1 style={{ margin: onBack ? '10px 0 0' : 0, fontSize: 'clamp(32px,9vw,38px)', fontWeight: 700, lineHeight: 1.08, letterSpacing: '-0.035em', color: TEXT }}>{title}</h1>
      <p style={{ margin: '10px 0 0', fontSize: 17, lineHeight: 1.4, color: T2, textWrap: 'pretty' }}>{sub}</p>
    </div>
  )
}

/** A label above a bordered row: the picker (flag, token or network) on the left, a divider, then the amount on the right. */
export function TradeField({ label, picker, children, balance, hint }: {
  label: string
  /** The left cell. Usually a TradePicker. */
  picker: ReactNode
  /** The right cell: an amount input, or the amount you get. */
  children: ReactNode
  /** The "Your balance is" line under the field. */
  balance?: ReactNode
  hint?: ReactNode
}) {
  return (
    <div style={{ fontFamily: TF_FONT }}>
      <div style={{ fontSize: 17, color: T2, margin: '0 0 10px' }}>{label}</div>
      <div className="nan-trade-field" style={{ display: 'flex', alignItems: 'stretch', minHeight: 58, border: `1px solid ${BORDER}`, borderRadius: 14, background: SURF, overflow: 'hidden' }}>
        <div style={{ flex: '0 0 42%', maxWidth: 190, minWidth: 0, borderRight: `1px solid ${BORDER}`, display: 'flex' }}>{picker}</div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', padding: '0 16px' }}>{children}</div>
      </div>
      {balance !== undefined && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, color: T2, margin: '8px 0 0' }}>{balance}</div>}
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
        {onMax && <button onClick={onMax} aria-label="Use the full balance" style={{ background: 'none', border: 'none', padding: 0, color: BLUE, fontFamily: TF_FONT, fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>Max</button>}
        <span style={{ color: TEXT, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
      </span>
    </>
  )
}

/** The left cell: an icon, the code in bold and a chevron. Tapping it opens a list. */
export function TradePicker({ icon, label, onClick, ariaLabel, disabled }: { icon: ReactNode; label: string; onClick: () => void; ariaLabel: string; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={ariaLabel} aria-haspopup="dialog"
      style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px', background: 'none', border: 'none', color: TEXT, fontFamily: TF_FONT, cursor: disabled ? 'default' : 'pointer', WebkitTapHighlightColor: 'transparent', textAlign: 'left' }}>
      <span style={{ display: 'inline-flex', flexShrink: 0 }}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      <ChevronDown size={18} color={T2} style={{ flexShrink: 0 }} />
    </button>
  )
}

/** Style for the amount on the right: big, right-aligned, grey until there is a value. */
export const tradeAmountStyle: CSSProperties = {
  flex: 1, minWidth: 0, width: '100%', textAlign: 'right', background: 'transparent', border: 'none', outline: 'none',
  color: TEXT, fontFamily: TF_FONT, fontSize: 22, fontWeight: 500, fontVariantNumeric: 'tabular-nums', padding: 0,
}

/** The amount you get: the same place and size as the input, but not typed in. */
export function TradeOutput({ value, muted }: { value: ReactNode; muted?: boolean }) {
  return (
    <div aria-live="polite" style={{ flex: 1, minWidth: 0, textAlign: 'right', fontSize: 22, fontWeight: 500, color: muted ? T3 : TEXT, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{value}</div>
  )
}

/** The big action button. Grey until the form is ready, then the Nαn blue. */
export function TradeButton({ children, onClick, ready, busy, ariaLabel }: { children: ReactNode; onClick: () => void; ready: boolean; busy?: boolean; ariaLabel?: string }) {
  const on = ready && !busy
  return (
    <button onClick={onClick} disabled={!on} aria-label={ariaLabel}
      style={{
        width: '100%', height: 58, borderRadius: 16, border: 'none', cursor: on ? 'pointer' : 'not-allowed',
        background: on ? BLUE : 'var(--nan-surface2, #E4E7EC)', color: on ? '#fff' : T3,
        fontFamily: TF_FONT, fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        boxShadow: on ? '0 8px 22px rgba(18,89,245,0.28)' : 'none', transition: 'background .15s, box-shadow .15s', WebkitTapHighlightColor: 'transparent',
      }}>
      {children}
    </button>
  )
}

/** The round button that flips the two fields. */
export function TradeFlip({ onClick, label, children }: { onClick: () => void; label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '14px 0 6px' }}>
      <div style={{ flex: 1, height: 1, background: 'var(--nan-bdr, #E6EAF1)' }} />
      <button onClick={onClick} aria-label={label}
        style={{ width: 40, height: 40, borderRadius: 20, border: 'none', background: 'rgba(18,89,245,0.08)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }}>
        {children}
      </button>
      <div style={{ flex: 1, height: 1, background: 'var(--nan-bdr, #E6EAF1)' }} />
    </div>
  )
}
