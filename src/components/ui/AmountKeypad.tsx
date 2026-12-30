import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, Delete } from 'lucide-react'

/**
 * A big-number amount entry with an on-screen keypad and a small calculator (+ − × ÷), in Nαn colours. It never opens the phone's keyboard.
 * The value is a plain decimal string the parent owns (the same one a text field would hold); a typed expression is worked out when an operator is
 * pressed again or when the value is read back, so the parent only ever sees a number.
 */
type Op = '+' | '−' | '×' | '÷'
const OPS: Op[] = ['+', '−', '×', '÷']
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const
const SANS = 'DM Sans, -apple-system, sans-serif'
const MAX_DECIMALS = 6

export const compute = (a: number, op: Op, b: number): number => (op === '+' ? a + b : op === '−' ? a - b : op === '×' ? a * b : b === 0 ? NaN : a / b)
/** At most six decimals, no trailing zeros, never a negative or a broken number. */
export const tidy = (n: number): string => (Number.isFinite(n) && n >= 0 ? String(Number(n.toFixed(MAX_DECIMALS))) : '')
const group = (v: string): string => { const [i, d] = v.split('.'); return `${(i || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${d !== undefined ? `.${d}` : ''}` }

export interface AmountKeypadProps {
  /** The amount as a plain decimal string ("12.5"). */
  value: string
  onChange: (v: string) => void
  /** The unit shown beside the amount, for example "USDC". */
  symbol: string
  /** What the person can spend, shown under the amount, with a Max button. */
  available?: number
  availableText?: string
  onMax?: () => void
  error?: string
  /** Told when a calculation is waiting for its second number, so the parent can hold the Continue button until it is worked out. */
  onPendingChange?: (pending: boolean) => void
  /** Shorter keys and a smaller number, so the keypad and a button fit one phone screen. */
  compact?: boolean
  /** The clean send look: a small balance tag above a big number, plain digits with no key boxes, and no calculator row unless `calc` is set. */
  plain?: boolean
  calc?: boolean
  /** A line under the number, like the fee. */
  caption?: import('react').ReactNode
  /** Drawn between the number and the keys (the note field). */
  between?: import('react').ReactNode
}

export function AmountKeypad({ value, onChange, symbol, available, availableText, onMax, error, onPendingChange, compact, plain, calc = true, caption, between }: AmountKeypadProps) {
  // A pending calculation: "12 ×" waits for the next number.
  const [pending, setPending] = useState<{ left: number; op: Op } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const valueRef = useRef(value)
  useEffect(() => { valueRef.current = value }, [value])
  useEffect(() => { onPendingChange?.(!!pending) }, [pending, onPendingChange])

  const settle = (): string => {
    if (!pending) return valueRef.current
    const right = parseFloat(valueRef.current || '0')
    const out = tidy(compute(pending.left, pending.op, Number.isFinite(right) ? right : 0))
    setPending(null)
    onChange(out)
    return out
  }

  const press = (key: string) => {
    const v = valueRef.current
    if (key === 'back') { onChange(v.slice(0, -1)); return }
    if (key === '.') { if (v.includes('.')) return; onChange(v === '' ? '0.' : `${v}.`); return }
    if (v.split('.')[1]?.length >= MAX_DECIMALS || v.replace('.', '').length >= 12) return
    onChange(v === '0' ? key : `${v}${key}`)
  }

  const operator = (op: Op) => {
    const v = valueRef.current
    if (pending && v === '') { setPending({ left: pending.left, op }); return }
    const left = pending ? parseFloat(settle() || '0') : parseFloat(v || '0')
    if (!Number.isFinite(left)) return
    setPending({ left, op })
    onChange('')
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (/^[0-9]$/.test(e.key) || e.key === '.') { e.preventDefault(); press(e.key) }
    else if (e.key === 'Backspace') { e.preventDefault(); press('back') }
    else if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); settle() }
    else if ('+-*/'.includes(e.key) && e.key.length === 1) { e.preventDefault(); operator(({ '+': '+', '-': '−', '*': '×', '/': '÷' } as Record<string, Op>)[e.key]) }
  }

  const shown = value === '' ? '0' : group(value)
  const key = plain
    ? ({ height: '100%', borderRadius: 16, border: 'none', background: 'transparent', color: 'var(--nan-text)', fontSize: 'clamp(22px, 3.4dvh, 27px)', fontWeight: 500, fontFamily: SANS, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' } as const)
    : { height: compact ? 50 : 60, borderRadius: compact ? 16 : 20, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontSize: 22, fontWeight: 500, fontFamily: SANS, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation' } as const
  const avail = available !== undefined || availableText ? <>Available Balance: <strong style={{ color: 'var(--nan-text)', fontWeight: 600 }}>{availableText ?? `${available} ${symbol}`}</strong>{onMax && <> · <button type="button" onClick={onMax} style={{ border: 'none', background: 'none', padding: 0, color: 'var(--nan-blue)', fontWeight: 600, fontFamily: SANS, fontSize: 13, cursor: 'pointer' }}>Max</button></>}</> : null

  return (
    <div ref={box} tabIndex={0} onKeyDown={onKey} aria-label={`Amount in ${symbol}`} style={{ outline: 'none', fontFamily: SANS, display: 'flex', flexDirection: 'column', flex: plain ? 1 : undefined, minHeight: plain ? 0 : undefined }}>
      <div style={{ textAlign: 'center', padding: plain ? '6px 0 0' : '8px 0 4px', minHeight: plain ? undefined : compact ? 84 : 120 }}>
        {plain && (error || available !== undefined || availableText) && (
          <div style={{ display: 'inline-block', padding: '6px 12px', borderRadius: 10, background: error ? 'rgba(239,68,68,0.10)' : 'var(--nan-surface2)', fontSize: 13, color: error ? '#EF4444' : 'var(--nan-text2)' }}>{error ? error : avail}</div>
        )}
        <div aria-live="polite" style={{ height: 18, fontSize: 13, color: 'var(--nan-text3)', fontVariantNumeric: 'tabular-nums', marginTop: plain ? 14 : 0 }}>
          {pending ? `${group(String(pending.left))} ${pending.op}` : ''}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8, color: error && !plain ? '#EF4444' : 'var(--nan-text)', margin: plain ? '2px 0 6px' : 0 }}>
          <span style={{ fontSize: shown.length > 10 ? 36 : plain ? 'min(64px, 9dvh)' : compact ? 50 : 64, fontWeight: 600, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums', opacity: value === '' ? 0.35 : 1 }}>{shown}</span>
          <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--nan-text3)' }}>{symbol}</span>
        </div>
        {plain ? (caption && <div style={{ fontSize: 13.5, color: 'var(--nan-text2)' }}>{caption}</div>)
          : <div style={{ marginTop: 6, fontSize: 13, color: error ? '#EF4444' : 'var(--nan-text3)' }}>{error ? error : avail}</div>}
      </div>

      {plain && <div style={{ flex: '0.4 1 0', minHeight: 4 }} />}
      {between}

      {calc && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, margin: compact ? '6px 0 8px' : '12px 0 10px' }}>
          {OPS.map(op => (
            <button key={op} type="button" className="nan-key" onClick={() => operator(op)} aria-label={op === '+' ? 'Add' : op === '−' ? 'Subtract' : op === '×' ? 'Multiply' : 'Divide'} aria-pressed={pending?.op === op}
              style={{ height: 38, borderRadius: 14, border: 'none', background: pending?.op === op ? 'var(--nan-blue)' : 'var(--nan-blue-dim)', color: pending?.op === op ? '#fff' : 'var(--nan-blue)', fontSize: 20, fontWeight: 600, fontFamily: SANS, cursor: 'pointer', touchAction: 'manipulation' }}>{op}</button>
          ))}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: plain ? 0 : 8, marginTop: plain ? 4 : 0, ...(plain ? { flex: '1 1 0', minHeight: 132, gridTemplateRows: 'repeat(4, minmax(0, 1fr))' } : {}) }}>
        {DIGITS.map(k => (
          <button key={k} type="button" className="nan-key" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k} style={key}>
            {k === 'back' ? (plain ? <ChevronLeft size={26} strokeWidth={1.8} /> : <Delete size={22} strokeWidth={1.8} />) : k}
          </button>
        ))}
      </div>
      {pending && (
        <button type="button" onClick={() => settle()} style={{ width: '100%', height: 44, marginTop: 8, borderRadius: 22, border: '1.5px solid var(--nan-blue)', background: 'none', color: 'var(--nan-blue)', fontSize: 15, fontWeight: 600, fontFamily: SANS, cursor: 'pointer' }}>
          Work it out
        </button>
      )}
    </div>
  )
}

/** Reads a keypad value back as a number the Send flow can validate (an unfinished calculation is not an amount). */
export const keypadNumber = (v: string): number => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0 }
