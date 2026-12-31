/**
 * RequestMoneyFlow - the Request money screen: a big amount, a number pad, who is paying and what it is for, and one button.
 * A change of look only. It fills in the same form the page keeps (amount, payer, note, currency) and ends in the page's own Create,
 * which still does the checking and saving. It covers the whole screen, bottom bar included.
 */
import { useState } from 'react'
import { ChevronLeft, Delete } from 'lucide-react'
import { useVisibleViewport } from './InvoiceStepFlow'

const F = "var(--nan-font, 'DM Sans', -apple-system, sans-serif)"
const BLUE = '#2563EB'
const TEXT = '#0A0F24'
const MUTED = '#525C74'
const LINE = '#E3E8F4'
const RED = '#DC2626'

/** The part of the page's form this screen reads and writes. */
export interface RequestForm { quickAmount: string; quickRecipient: string; quickNote: string; currency: string }

/** The amount after one key press: at most two decimals and ten digits, no stray leading zeros. Pure, so it can be tested. */
export function pressKey(current: string, key: string): string {
  if (key === 'back') return current.slice(0, -1)
  if (key === '.') return current.includes('.') ? current : current === '' ? '0.' : `${current}.`
  if ((current.split('.')[1]?.length ?? 0) >= 2 || current.replace('.', '').length >= 10) return current
  return current === '0' ? key : `${current}${key}`
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']

export function RequestMoneyFlow({ form, setForm, error, business, onExit, onCreate, onHistory }: {
  form: RequestForm
  setForm: (f: (prev: never) => never) => void
  /** The page's message when the amount is not valid. */
  error?: string
  business: boolean
  onExit: () => void
  onCreate: () => void
  /** When there are earlier requests, a way to see them. */
  onHistory?: () => void
}) {
  const vp = useVisibleViewport()
  // The number pad hides only while the phone's own keyboard is up (the visible screen is much shorter than it has been), never because a field was once tapped.
  const typing = !!vp && vp.full - vp.height > 140
  const [pick, setPick] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<RequestForm>) => (setForm as unknown as (fn: (f: RequestForm) => RequestForm) => void)(f => ({ ...f, ...patch }))

  const amount = form.quickAmount
  const [int = '', dec] = amount.split('.')
  const shown = amount === '' ? '0' : `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${amount.includes('.') ? '.' : ''}${dec ?? ''}`
  const size = shown.length <= 4 ? 96 : shown.length <= 7 ? 76 : shown.length <= 10 ? 58 : 44
  const showErr = !!error && !(parseFloat(amount) > 0)

  const create = () => {
    if (busy) return
    setBusy(true)
    try { onCreate() } finally { window.setTimeout(() => setBusy(false), 1500) }
  }

  const rowInput = { flex: 1, minWidth: 0, height: 52, padding: 0, border: 'none', outline: 'none', boxShadow: 'none', background: 'transparent', fontFamily: F, fontSize: 17, color: TEXT } as const

  return (
    <div style={{ position: 'fixed', left: 'var(--nan-desk-left, 0px)', right: 0, zIndex: 1400, background: '#FFFFFF', color: TEXT, fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center',
      top: vp ? `calc(var(--nan-desk-top, 0px) + ${vp.top}px)` : 'var(--nan-desk-top, 0px)',
      ...(vp ? { height: `calc(${vp.height}px - var(--nan-desk-top, 0px))` } : { bottom: 0 }) }}>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: '0 24px' }}>
        <style>{`.nan-rm-row input::placeholder{color:#9AA3B8;opacity:1}`}</style>
        {/* Header */}
        <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr 64px', alignItems: 'center', minHeight: 64, paddingTop: 'max(8px, env(safe-area-inset-top, 0px))', flexShrink: 0 }}>
          <button type="button" onClick={onExit} aria-label="Back" style={{ width: 44, height: 44, marginLeft: -12, padding: 0, border: 'none', background: 'none', color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <ChevronLeft size={26} strokeWidth={2.2} />
          </button>
          <div style={{ textAlign: 'center', fontSize: 18, fontWeight: 700, letterSpacing: '-0.01em' }}>Request money</div>
          {onHistory ? (
            <button type="button" onClick={onHistory} style={{ justifySelf: 'end', minHeight: 44, marginRight: -8, padding: '0 8px', border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>History</button>
          ) : <span />}
        </div>

        {/* Amount and currency */}
        <div style={{ flex: '1 1 auto', minHeight: 116, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 'clamp(10px, 3dvh, 26px)', padding: '8px 0' }}>
          <div aria-live="polite" aria-label={`Amount ${shown}`} style={{ maxWidth: '100%', fontSize: `min(${size}px, 10dvh)`, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: amount ? TEXT : '#B8C0D4', overflowWrap: 'anywhere' }}>{shown}</div>
          <button type="button" onClick={() => setPick(true)} aria-haspopup="listbox"
            style={{ minHeight: 44, padding: '0 22px', borderRadius: 22, border: 'none', background: '#EEF4FF', color: '#1D4ED8', fontFamily: F, fontSize: 17, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {form.currency} <span aria-hidden style={{ fontSize: 15 }}>{'\u25BE'}</span>
          </button>
          {showErr && <div role="alert" style={{ fontSize: 13, color: RED }}>{error}</div>}
        </div>

        {/* From and For */}
        <div className="nan-rm-row" style={{ border: `1px solid ${LINE}`, borderRadius: 24, padding: '0 16px', flexShrink: 0 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 16, borderBottom: `1px solid ${LINE}` }}>
            <span style={{ width: 44, fontSize: 15, color: MUTED }}>From</span>
            <input value={form.quickRecipient} onChange={e => set({ quickRecipient: e.target.value })}
              placeholder="Name or email" autoComplete="off" aria-label="Who is paying (optional)" className="nan-bare-input" style={rowInput} />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <span style={{ width: 44, fontSize: 15, color: MUTED }}>For</span>
            <input value={form.quickNote} onChange={e => set({ quickNote: e.target.value })}
              placeholder="Dinner, rent, design work" autoComplete="off" aria-label="What it is for (optional)" className="nan-bare-input" style={rowInput} />
          </label>
        </div>

        {/* Number pad: hidden while a field is being typed in, so the keyboard has room */}
        {!typing && (
          <div style={{ flex: '0 0 auto', height: 'clamp(176px, 27.5dvh, 232px)', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(4, 1fr)', margin: '10px 0 8px' }}>
            {KEYS.map(k => (
              <button key={k} type="button" onClick={() => set({ quickAmount: pressKey(amount, k) })} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
                style={{ minHeight: 44, border: 'none', background: 'transparent', color: TEXT, fontFamily: F, fontSize: 30, fontWeight: 400, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
                {k === 'back' ? <Delete size={28} strokeWidth={1.7} aria-hidden /> : k}
              </button>
            ))}
          </div>
        )}

        <div style={{ flexShrink: 0, padding: `${typing ? 14 : 4}px 0 calc(14px + env(safe-area-inset-bottom, 0px))`, textAlign: 'center' }}>
          <button type="button" onClick={create} disabled={busy}
            style={{ width: '100%', height: 56, borderRadius: 28, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 17, fontWeight: 600, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1 }}>
            {busy ? 'Creating…' : 'Create payment link'}
          </button>
          <div style={{ marginTop: 10, fontSize: 13.5, color: MUTED }}>Money goes to your {business ? 'business account' : 'Nαn wallet'}</div>
        </div>
      </div>

      {pick && <CurrencySheet value={form.currency} onPick={c => { set({ currency: c }); setPick(false) }} onClose={() => setPick(false)} />}
    </div>
  )
}

/** The two coins a request can be in, as a sheet from the bottom. */
export function CurrencySheet({ value, onPick, onClose }: { value: string; onPick: (c: string) => void; onClose: () => void }) {
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(10,15,36,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div role="listbox" aria-label="Currency" onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, background: '#fff', borderRadius: '24px 24px 0 0', padding: '12px 24px calc(20px + env(safe-area-inset-bottom, 0px))', fontFamily: F, color: TEXT }}>
        <div style={{ fontSize: 17, fontWeight: 600, padding: '8px 0 12px' }}>Currency</div>
        {['USDC', 'EURC'].map(c => (
          <button key={c} type="button" role="option" aria-selected={value === c} onClick={() => onPick(c)}
            style={{ width: '100%', minHeight: 56, border: 'none', borderTop: `1px solid ${LINE}`, background: 'none', color: value === c ? BLUE : TEXT, fontFamily: F, fontSize: 17, fontWeight: 600, textAlign: 'left', cursor: 'pointer' }}>
            {c}{value === c ? '  ✓' : ''}
          </button>
        ))}
      </div>
    </div>
  )
}
