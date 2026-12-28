/**
 * Shared pieces for the Swap, Bridge and Convert screens: a bordered field with a picker on the left and the amount on the right,
 * the "Your balance is" line, the page heading and the big action button.
 */
import type { CSSProperties, ReactNode } from 'react'
import { ArrowLeftRight, ChevronDown, Equal, Percent, Zap } from 'lucide-react'

export const TF_FONT = "'DM Sans', -apple-system, sans-serif"
const BORDER = 'var(--nan-bdr2, #D9DEE8)'
const TEXT = 'var(--nan-text, #1A1A2E)'
const T2 = 'var(--nan-text2, #5B6475)'
const T3 = 'var(--nan-text3, #8A92A3)'
const BLUE = 'var(--nan-blue, #1259F5)'
const SURF = 'var(--nan-surface, #FFFFFF)'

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
      <div style={{ fontSize: 17, color: T2, margin: '0 0 8px' }}>{label}</div>
      <div className="nan-trade-field" style={{ display: 'flex', alignItems: 'stretch', minHeight: 56, border: `1px solid ${BORDER}`, borderRadius: 12, background: SURF, overflow: 'hidden' }}>
        <div style={{ flex: '0 0 42%', maxWidth: 190, minWidth: 0, borderRight: `1px solid ${BORDER}`, display: 'flex' }}>{picker}</div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', padding: '0 16px' }}>{children}</div>
      </div>
      {balance !== undefined && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, fontSize: 13.5, color: T2, margin: '6px 0 0' }}>{balance}</div>}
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

/** The left cell: an icon, the code in bold and a chevron. Tapping it opens a list. */
export function TradePicker({ icon, label, onClick, ariaLabel, disabled }: { icon: ReactNode; label: string; onClick: () => void; ariaLabel: string; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={ariaLabel} aria-haspopup="dialog"
      style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px', background: 'none', border: 'none', color: TEXT, fontFamily: TF_FONT, cursor: disabled ? 'default' : 'pointer', WebkitTapHighlightColor: 'transparent', textAlign: 'left' }}>
      <span style={{ display: 'inline-flex', flexShrink: 0 }}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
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
        width: '100%', height: 54, borderRadius: 16, border: 'none', cursor: on ? 'pointer' : 'not-allowed',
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
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '8px 0 2px' }}>
      <div style={{ flex: 1, height: 1, background: 'var(--nan-bdr, #E6EAF1)' }} />
      <button onClick={onClick} aria-label={label}
        style={{ width: 36, height: 36, borderRadius: 18, border: 'none', background: 'rgba(18,89,245,0.08)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }}>
        {children}
      </button>
      <div style={{ flex: 1, height: 1, background: 'var(--nan-bdr, #E6EAF1)' }} />
    </div>
  )
}

const DETAIL_ICON = { fee: Percent, amount: Equal, rate: ArrowLeftRight, time: Zap } as const

/** The small card under the fields: fee, what is converted, the rate and when it arrives, each with a small icon. */
export function TradeDetails({ rows }: { rows: { kind: keyof typeof DETAIL_ICON; label: string; value: ReactNode }[] }) {
  if (rows.length === 0) return null
  return (
    <div role="group" aria-label="Details" style={{ margin: '16px 0 0', padding: '4px 16px', borderRadius: 16, border: '1px solid var(--nan-bdr, #E6EAF1)', fontFamily: TF_FONT }}>
      {rows.map((r, i) => {
        const Icon = DETAIL_ICON[r.kind]
        return (
          <div key={`${r.kind}-${r.label}`} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 50, borderTop: i === 0 ? 'none' : '1px solid var(--nan-bdr, #E6EAF1)' }}>
            <Icon size={16} color={BLUE} strokeWidth={2.2} aria-hidden style={{ flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 15.5, color: T2 }}>{r.label}</span>
            <span style={{ fontSize: 15.5, color: TEXT, fontWeight: 500, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.value}</span>
          </div>
        )
      })}
    </div>
  )
}
