import { ChevronLeft } from 'lucide-react'

/**
 * The number pad for Swap and Bridge: big plain digits with no boxes, like a wallet's keypad, in Nαn colours and type.
 * It takes whatever height is left, so it fills a tall phone and squeezes onto a short one.
 * The parent owns the amount as a plain decimal string, so typing on a computer keyboard still works beside it.
 */
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const
const SANS = "'DM Sans', -apple-system, sans-serif"

export function TradeKeypad({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const press = (k: string) => {
    if (disabled) return
    if (k === 'back') return onChange(value.slice(0, -1))
    if (k === '.') return value.includes('.') ? undefined : onChange(value === '' ? '0.' : `${value}.`)
    if ((value.split('.')[1]?.length ?? 0) >= 6 || value.replace('.', '').length >= 12) return
    onChange(value === '0' ? k : `${value}${k}`)
  }
  return (
    <div role="group" aria-label="Number pad" style={{ flex: '1 1 auto', minHeight: 132, maxHeight: 420, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(4, minmax(0, 1fr))', margin: '4px 0 0' }}>
      {KEYS.map(k => (
        <button key={k} type="button" className="nan-key" disabled={disabled} onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
          style={{ border: 'none', background: 'transparent', borderRadius: 16, color: 'var(--nan-text, #090B10)', fontFamily: SANS, fontSize: 'clamp(32px, 5.4dvh, 46px)', fontWeight: 400, cursor: disabled ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation', fontVariantNumeric: 'tabular-nums', opacity: disabled ? 0.5 : 1 }}>
          {k === 'back' ? <ChevronLeft size={38} strokeWidth={1.6} /> : k}
        </button>
      ))}
    </div>
  )
}
