/**
 * The on-screen number pad for Swap and Bridge: rounded keys in a 3 by 4 grid, like the reference's Exchange screen, in Nαn colours.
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
    <div role="group" aria-label="Number pad" style={{ flex: '1 1 auto', minHeight: 164, maxHeight: 300, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(4, minmax(0, 1fr))', gap: 6, margin: '8px 0 0' }}>
      {KEYS.map(k => (
        <button key={k} type="button" disabled={disabled} onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
          style={{ height: '100%', maxHeight: 56, alignSelf: 'center', borderRadius: 18, border: '1px solid var(--nan-bdr, #E6EAF1)', background: 'var(--nan-surface, #F5F6F8)', color: 'var(--nan-text, #090B10)', fontFamily: SANS, fontSize: 22, fontWeight: 500, cursor: disabled ? 'default' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation', fontVariantNumeric: 'tabular-nums' }}>
          {k === 'back' ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z" /><path d="m17 9-4 6M13 9l4 6" /></svg>
          ) : k}
        </button>
      ))}
    </div>
  )
}
