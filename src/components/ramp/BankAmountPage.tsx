/**
 * BankAmountPage: the amount step of "Send to bank", drawn like the Nαn Send page. Who gets it in one card, a big number with a note line under
 * it, MAX and where the money comes from, a plain number pad and one blue button. It holds no payment logic: the flow that owns it passes in everything.
 */
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronRight, Delete } from 'lucide-react'
import { RoundBack } from '../ui/RoundBack'
import { BankLogo } from './BankLogo'

const SANS = "'DM Sans', -apple-system, sans-serif"
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const

export interface BankAmountProps {
  onBack: () => void
  /** Who gets the money, from the step before. */
  recipient: { name: string; line: string; bank?: string; logo?: string }
  /** Goes back to the recipient step. */
  onChangeRecipient: () => void
  /** Opens the list of past transfers. */
  onHistory?: () => void
  /** What is allowed, shown in the empty amount ("1,000.00 - 5,000,000.00"). */
  rangeText?: string
  /** Quick amounts under the number. */
  presets?: number[]
  /** The amount as a plain decimal string. */
  amount: string
  onAmount: (v: string) => void
  /** "₦" or "$". */
  symbol: string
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
  const [menu, setMenu] = useState(false)
  const press = (k: string) => {
    const v = p.amount
    if (k === 'back') return p.onAmount(v.slice(0, -1))
    if (k === '.') return v.includes('.') ? undefined : p.onAmount(v === '' ? '0.' : `${v}.`)
    if ((v.split('.')[1]?.length ?? 0) >= 2 || v.replace('.', '').length >= 12) return
    p.onAmount(v === '0' ? k : `${v}${k}`)
  }
  const shown = p.amount ? group(p.amount) : '0'
  const chip = { height: 36, minHeight: 0, padding: '0 14px', borderRadius: 18, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 13.5, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 } as const
  const many = !!p.sources && p.sources.length > 1
  const cur = p.sources?.find(x => x.on) ?? p.sources?.[0]

  const card = { flexShrink: 0, padding: '14px 14px 14px', borderRadius: 22, background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', marginTop: 10 } as const
  const lab = { fontSize: 14.5, fontWeight: 600, letterSpacing: '-0.01em' } as const

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Send to bank" className="nan-sap"
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <style>{`.nan-sap-key:active { background: var(--nan-surface3, var(--nan-surface2)); } .nan-sap input::placeholder { color: var(--nan-text3); }`}</style>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 52, flexShrink: 0, padding: '0 16px' }}>
          <RoundBack onClick={p.onBack} />
          <div style={{ flex: 1, fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em' }}>Transfer to bank</div>
          {p.onHistory && <button type="button" className="nan-key" onClick={p.onHistory} style={{ border: 'none', background: 'none', padding: '8px 0 8px 12px', minHeight: 0, color: 'var(--nan-blue)', fontFamily: SANS, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>History</button>}
        </div>

        {/* Who gets it, and what to pay: this part scrolls. The number pad below stays put. */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'none', padding: '0 16px 10px' }}>
          <button type="button" onClick={p.onChangeRecipient} aria-label={`Sending to ${p.recipient.name}. Tap to change`}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '4px 0', border: 'none', background: 'none', color: 'var(--nan-text)', fontFamily: SANS, textAlign: 'left', cursor: 'pointer' }}>
            {p.recipient.bank && <BankLogo name={p.recipient.bank} src={p.recipient.logo} size={48} />}
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.recipient.name || 'Recipient'}</span>
              <span style={{ display: 'block', fontSize: 13.5, color: 'var(--nan-text2)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.recipient.line}</span>
            </span>
            <ChevronRight size={18} color="var(--nan-text3)" aria-hidden />
          </button>

          <section aria-label="Amount" style={card}>
            <div style={lab}>Amount</div>
            <div aria-live="polite" style={{ display: 'flex', alignItems: 'baseline', gap: 6, padding: '12px 0 8px', borderBottom: '1px solid var(--nan-bdr)', minHeight: 40 }}>
              <span style={{ fontSize: 30, fontWeight: 600, color: 'var(--nan-text)', lineHeight: 1.1 }}>{p.symbol}</span>
              {p.amount
                ? <span style={{ fontSize: 'min(34px, 5.4dvh)', fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', minWidth: 0, overflowWrap: 'anywhere' }}>{shown}</span>
                : <span style={{ fontSize: 20, fontWeight: 500, color: 'var(--nan-text3)', fontVariantNumeric: 'tabular-nums' }}>{p.rangeText ?? '0.00'}</span>}
            </div>
            <div style={{ minHeight: 18, marginTop: 6, fontSize: 13, color: 'var(--nan-text3)', fontVariantNumeric: 'tabular-nums' }}>{p.worth ?? ''}</div>
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none', margin: '6px -2px 0', padding: '0 2px 2px' }}>
              <button type="button" className="nan-key" onClick={p.onMax} style={{ ...chip, background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)' }}>MAX</button>
              {(p.presets ?? []).map(v => (
                <button key={v} type="button" className="nan-key" onClick={() => p.onAmount(String(v))} style={chip}>{p.symbol}{v.toLocaleString('en')}</button>
              ))}
            </div>
            {p.problem && <div role="alert" style={{ fontSize: 13, lineHeight: 1.4, color: '#EF4444', marginTop: 8 }}>{p.problem}</div>}
            {p.problemActions}
            {p.error && <div role="alert" style={{ fontSize: 13, lineHeight: 1.4, color: '#EF4444', marginTop: 8 }}>{p.error}</div>}

            {/* Where the money comes from: one line, with a short menu when there is a choice */}
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--nan-bdr)' }}>
              <span style={{ fontSize: 13, color: 'var(--nan-text2)' }}>Pay from</span>
              {many && cur ? (
                <button type="button" className="nan-key" onClick={() => setMenu(v => !v)} aria-haspopup="menu" aria-expanded={menu} aria-label={`Pay from ${cur.name}, ${cur.held}. Tap to change`} style={{ ...chip, padding: '0 10px 0 8px', background: 'var(--nan-surface2)' }}>
                  {cur.icon}<span style={{ fontVariantNumeric: 'tabular-nums' }}>{cur.name} · {cur.held}</span><ChevronDown size={15} color="var(--nan-text3)" aria-hidden />
                </button>
              ) : (
                <span style={{ fontSize: 13.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{p.balanceText}</span>
              )}
              {menu && many && (
                <>
                  <button type="button" aria-label="Close" onClick={() => setMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 5, border: 'none', background: 'transparent', cursor: 'default' }} />
                  <div role="menu" style={{ position: 'absolute', zIndex: 6, bottom: 'calc(100% + 4px)', right: 0, width: 260, padding: 6, borderRadius: 18, background: 'var(--nan-bg, #fff)', border: '1px solid var(--nan-bdr)', boxShadow: '0 12px 30px rgba(9,11,16,0.18)' }}>
                    {p.sources!.map(x => (
                      <button key={x.id} type="button" role="menuitemradio" aria-checked={x.on} onClick={() => { x.pick(); setMenu(false) }}
                        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 14, border: 'none', background: x.on ? 'var(--nan-blue-dim)' : 'transparent', color: 'var(--nan-text)', fontFamily: SANS, textAlign: 'left', cursor: 'pointer' }}>
                        {x.icon}
                        <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{x.name}</span>
                        <span style={{ fontSize: 13.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{x.held}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </section>

          <section aria-label="Remark" style={card}>
            <div style={lab}>Remark</div>
            <input className="nan-bare-input" value={p.note} onChange={e => p.onNote(e.target.value.slice(0, 40))} placeholder="What is this for? (optional)" aria-label="Remark for the receiver" maxLength={40}
              style={{ display: 'block', width: '100%', height: 40, marginTop: 6, padding: 0, border: 'none', borderBottom: '1px solid var(--nan-bdr)', borderRadius: 0, outline: 'none', background: 'transparent', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 15, boxShadow: 'none', boxSizing: 'border-box' }} />
          </section>
        </div>

        {/* The number pad, boxed keys, and the Nαn review button */}
        <div style={{ flexShrink: 0, padding: '8px 12px max(8px, env(safe-area-inset-bottom))', background: 'var(--nan-surface)', borderTop: '1px solid var(--nan-bdr)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {KEYS.map(k => (
              <button key={k} type="button" className="nan-sap-key nan-key" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
                style={{ height: 'clamp(40px, 6dvh, 48px)', minHeight: 0, border: 'none', background: 'var(--nan-bg, #fff)', borderRadius: 12, color: 'var(--nan-text)', fontFamily: SANS, fontSize: 'clamp(20px, 3.2dvh, 25px)', fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', fontVariantNumeric: 'tabular-nums' }}>
                {k === 'back' ? <Delete size={22} strokeWidth={1.8} aria-hidden /> : k}
              </button>
            ))}
          </div>
          <button type="button" onClick={p.onContinue} disabled={p.disabled} className="nan-key"
            style={{ width: '100%', height: 52, minHeight: 0, marginTop: 8, borderRadius: 26, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: p.disabled ? 'default' : 'pointer', opacity: p.disabled ? 0.45 : 1, boxShadow: p.disabled ? 'none' : '0 10px 22px rgba(18,89,245,0.26)' }}>
            Review payment
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
