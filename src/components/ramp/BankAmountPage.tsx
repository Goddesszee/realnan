/**
 * BankAmountPage: the amount step of "Send to bank", drawn like the Nαn Send page. A big number with what it is worth under it, MAX and
 * currency chips, who gets it, a plain number pad and one blue button. It holds no payment logic: the flow that owns it passes in everything.
 */
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Delete, History, PencilLine } from 'lucide-react'
import { RoundBack } from '../ui/RoundBack'

const SANS = "'DM Sans', -apple-system, sans-serif"
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'swap'] as const

export interface BankAmountProps {
  onBack: () => void
  /** Where the account number and bank are entered (shown until they are settled, and again after Change). */
  recipientEditor: ReactNode
  /** Opens the list of past transfers. */
  onHistory?: () => void
  /** The amount as a plain decimal string. */
  amount: string
  onAmount: (v: string) => void
  /** "₦" or "$". */
  symbol: string
  /** "NGN" or "USD": the chip beside MAX. */
  code: string
  onToggleCode: () => void
  onMax: () => void
  /** The same amount in the other currency, under the big number. */
  worth?: string
  /** What the paying account holds, already formatted. */
  balanceText: string
  /** Where the money comes from, when there is more than one choice. */
  sources?: Array<{ id: string; name: string; held: string; icon: ReactNode; on: boolean; pick: () => void }>
  note: string
  onNote: (v: string) => void
  /** A red line under the number (a limit, a short balance, a rate that could not be read). */
  problem?: string
  /** Extra actions that go with the problem, such as "Pay from your wallet instead". */
  problemActions?: ReactNode
  error?: string
  disabled: boolean
  onContinue: () => void
}

const group = (v: string): string => { const [i, d] = v.split('.'); return `${(i || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${d !== undefined ? `.${d}` : ''}` }

export function BankAmountPage(p: BankAmountProps) {
  const [noteOpen, setNoteOpen] = useState(!!p.note)
  const [pickFrom, setPickFrom] = useState(false)
  const del = () => p.onAmount(p.amount.slice(0, -1))
  const press = (k: string) => {
    const v = p.amount
    if (k === 'swap') return p.onToggleCode()
    if (k === '.') return v.includes('.') ? undefined : p.onAmount(v === '' ? '0.' : `${v}.`)
    if ((v.split('.')[1]?.length ?? 0) >= 2 || v.replace('.', '').length >= 12) return
    p.onAmount(v === '0' ? k : `${v}${k}`)
  }
  const shown = p.amount ? group(p.amount) : '0'
  const chip = { height: 36, minHeight: 0, padding: '0 16px', borderRadius: 18, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 13.5, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 } as const

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Send to bank" className="nan-sap"
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, zIndex: 1300, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <style>{`.nan-sap-key:active { background: var(--nan-surface2); } .nan-sap input::placeholder { color: var(--nan-text3); }`}</style>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', scrollbarWidth: 'none', padding: '0 16px max(10px, calc(env(safe-area-inset-bottom, 0px) - 24px))', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 52, flexShrink: 0 }}>
          <RoundBack onClick={p.onBack} />
          <div style={{ flex: 1, fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em' }}>Send to bank</div>
          {p.onHistory && <button type="button" className="nan-key" onClick={p.onHistory} aria-label="Transfer history" style={{ width: 36, height: 36, minHeight: 0, padding: 0, borderRadius: 18, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><History size={17} aria-hidden /></button>}
        </div>

        {/* Who gets it: a card holding the account number, the bank and the people paid before. Once settled it is one tidy row. */}
        <section aria-label="Recipient" style={{ flexShrink: 0, marginTop: 4, padding: '12px 12px 10px', borderRadius: 22, background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)' }}>
          <div style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--nan-text3)', margin: '0 2px 10px' }}>Recipient</div>
          {p.recipientEditor}
        </section>

        {/* The number, what it is worth, MAX and a note */}
        <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '18px 0 10px', gap: 4 }}>
          <div style={{ position: 'relative', maxWidth: '100%' }}>
            <div aria-live="polite" style={{ fontSize: 'min(46px, 6.6dvh)', fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', color: p.amount ? 'var(--nan-text)' : 'var(--nan-text3)', maxWidth: '100%', overflowWrap: 'anywhere' }}>
              {p.symbol}{shown}
            </div>
            {p.amount && (
              <button type="button" className="nan-key" onClick={del} aria-label="Delete"
                style={{ position: 'absolute', left: '100%', top: '50%', transform: 'translateY(-50%)', marginLeft: 6, width: 36, height: 36, minHeight: 0, padding: 0, borderRadius: 18, border: 'none', background: 'transparent', color: 'var(--nan-text3)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><Delete size={20} strokeWidth={1.8} aria-hidden /></button>
            )}
          </div>
          <div style={{ minHeight: 18, fontSize: 13.5, color: 'var(--nan-text3)', fontVariantNumeric: 'tabular-nums' }}>{p.worth ?? ''}</div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 }}>
            <button type="button" className="nan-key" onClick={p.onMax} style={chip}>MAX</button>
            <button type="button" className="nan-key" onClick={() => setNoteOpen(v => !v)} aria-expanded={noteOpen} style={chip}><PencilLine size={14} aria-hidden />{p.note ? 'Note added' : 'Note'}</button>
          </div>
          {noteOpen && (
            <input value={p.note} onChange={e => p.onNote(e.target.value.slice(0, 40))} placeholder="Note for the receiver (optional)" aria-label="Note"
              style={{ width: '100%', height: 42, marginTop: 6, boxSizing: 'border-box', padding: '0 14px', borderRadius: 14, border: 'none', outline: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 15 }} />
          )}
          {!(p.sources && p.sources.length > 1) && <div style={{ fontSize: 12.5, color: 'var(--nan-text3)', marginTop: 2 }}>Balance <span style={{ color: 'var(--nan-text2)', fontWeight: 600 }}>{p.balanceText}</span></div>}
          {p.problem && <div role="alert" style={{ fontSize: 13, lineHeight: 1.4, color: '#EF4444', maxWidth: 320 }}>{p.problem}</div>}
          {p.problemActions}
          {p.error && <div role="alert" style={{ fontSize: 13, lineHeight: 1.4, color: '#EF4444', maxWidth: 320 }}>{p.error}</div>}
        </div>

        {p.sources && p.sources.length > 1 && (() => {
          const cur = p.sources.find(x => x.on) ?? p.sources[0]
          return (
            <>
              <button type="button" onClick={() => setPickFrom(true)} aria-haspopup="dialog" aria-label={`Pay from ${cur.name}, ${cur.held}. Tap to change`}
                style={{ flexShrink: 0, width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderRadius: 18, border: '1px solid var(--nan-bdr)', background: 'var(--nan-surface)', color: 'var(--nan-text)', fontFamily: SANS, textAlign: 'left', cursor: 'pointer' }}>
                {cur.icon}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--nan-text3)' }}>Pay from</span>
                  <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, marginTop: 1 }}>{cur.name}</span>
                </span>
                <span style={{ fontSize: 14.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{cur.held}</span>
                <ChevronDown size={18} color="var(--nan-text3)" aria-hidden />
              </button>
              {pickFrom && (
                <div role="dialog" aria-modal="true" aria-label="Pay from" onClick={() => setPickFrom(false)}
                  style={{ position: 'fixed', inset: 0, zIndex: 1500, background: 'rgba(9,11,16,0.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                  <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, boxSizing: 'border-box', background: 'var(--nan-bg, #fff)', borderRadius: '24px 24px 0 0', padding: '16px 16px max(18px, env(safe-area-inset-bottom))', fontFamily: SANS, color: 'var(--nan-text)' }}>
                    <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', margin: '2px 4px 12px' }}>Pay from</div>
                    {p.sources.map(x => (
                      <button key={x.id} type="button" onClick={() => { x.pick(); setPickFrom(false) }} aria-pressed={x.on}
                        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', marginBottom: 8, borderRadius: 18, border: `1.5px solid ${x.on ? 'var(--nan-blue)' : 'var(--nan-bdr)'}`, background: x.on ? 'var(--nan-blue-dim)' : 'var(--nan-surface)', color: 'var(--nan-text)', fontFamily: SANS, textAlign: 'left', cursor: 'pointer' }}>
                        {x.icon}
                        <span style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>{x.name}</span>
                        <span style={{ fontSize: 15, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{x.held}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )
        })()}

        {/* A plain number pad. It takes the room that is left, and the page scrolls when a phone is short. */}
        <div style={{ flex: '1 0 232px', maxHeight: 320, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(4, minmax(0, 1fr))', margin: '6px 0' }}>
          {KEYS.map(k => (
            <button key={k} type="button" className="nan-sap-key nan-key" onClick={() => press(k)} aria-label={k === 'swap' ? `Switch currency, now ${p.code}` : k === '.' ? 'Decimal point' : k}
              style={{ border: 'none', background: 'transparent', borderRadius: 16, color: 'var(--nan-text)', fontFamily: SANS, fontSize: 'clamp(22px, 3.4dvh, 27px)', fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', fontVariantNumeric: 'tabular-nums' }}>
              {k === 'swap' ? <span aria-hidden style={{ fontSize: 24 }}>⇌</span> : k}
            </button>
          ))}
        </div>

        <button type="button" onClick={p.onContinue} disabled={p.disabled} className="nan-key"
          style={{ flexShrink: 0, width: '100%', height: 56, minHeight: 0, borderRadius: 28, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: p.disabled ? 'default' : 'pointer', opacity: p.disabled ? 0.45 : 1, boxShadow: p.disabled ? 'none' : '0 10px 22px rgba(18,89,245,0.26)' }}>
          Review payment
        </button>
      </div>
    </div>,
    document.body,
  )
}
