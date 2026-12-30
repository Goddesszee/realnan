/**
 * BankAmountPage: the amount step of "Send to bank", drawn like the Nαn Send page. Who gets it in one card, a big number with a note line under
 * it, MAX and where the money comes from, a plain number pad and one blue button. It holds no payment logic: the flow that owns it passes in everything.
 */
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Delete } from 'lucide-react'
import { RoundBack } from '../ui/RoundBack'
import { BankLogo } from './BankLogo'

const SANS = "'DM Sans', -apple-system, sans-serif"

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
  const many = !!p.sources && p.sources.length > 1
  const cur = p.sources?.find(x => x.on) ?? p.sources?.[0]
  const num = p.amount ? shown : '0'
  const big = num.length <= 6 ? 64 : num.length <= 9 ? 50 : 38
  const fill = Math.min(100, (parseFloat(p.amount) || 0) / Math.max(1, parseFloat(p.balanceText.replace(/[^0-9.]/g, '')) || 0) * 100)
  const chip = { height: 40, minHeight: 0, padding: '0 12px', borderRadius: 14, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 14, fontWeight: 600, cursor: 'pointer', flex: 1, minWidth: 0, whiteSpace: 'nowrap' } as const
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']
  const pill = { flexShrink: 0, minHeight: 0, height: 38, display: 'inline-flex', alignItems: 'center', gap: 8, padding: '0 14px', border: 'none', borderRadius: 19, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 14, fontWeight: 600 } as const
  const label = p.disabled && !p.amount ? 'Enter an amount' : 'Review payment'

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Send to bank" className="nan-sap"
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <style>{`.nan-sap-key:active { background: var(--nan-surface2); } .nan-sap input::placeholder { color: var(--nan-text3); }`}</style>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: '0 16px 10px' }}>
        {/* Back, and who gets it with a Change link */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0, paddingTop: 8 }}>
          <RoundBack onClick={p.onBack} />
          <button type="button" onClick={p.onChangeRecipient} aria-label={`Sending to ${p.recipient.name}. Tap to change`}
            style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '7px 14px 7px 10px', borderRadius: 20, border: '1.5px solid var(--nan-bdr)', background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, textAlign: 'left', cursor: 'pointer' }}>
            {p.recipient.bank && <BankLogo name={p.recipient.bank} src={p.recipient.logo} size={38} />}
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.recipient.name || 'Recipient'}</span>
              <span style={{ display: 'block', fontSize: 12.5, color: 'var(--nan-text2)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.recipient.line}</span>
            </span>
            <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--nan-blue)', flexShrink: 0 }}>Change</span>
          </button>
        </div>

        {/* The amount card: where it is paid from, the big number, a red note, and a bar for how much of the balance it is */}
        <div style={{ position: 'relative', flex: '1 1 0', minHeight: 130, margin: '12px 0 10px', borderRadius: 28, background: 'var(--nan-blue-dim)', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '14px 14px 16px', boxSizing: 'border-box' }}>
          <div style={{ position: 'absolute', inset: 0, borderRadius: 28, overflow: 'hidden', pointerEvents: 'none' }}>
            <div aria-hidden style={{ position: 'absolute', left: 0, bottom: 0, height: 4, width: `${fill}%`, background: 'var(--nan-blue)', transition: 'width 0.15s' }} />
          </div>
          <div style={{ position: 'relative', flexShrink: 0 }}>
            {many && cur ? (
              <button type="button" className="nan-key" onClick={() => setMenu(v => !v)} aria-haspopup="menu" aria-expanded={menu} aria-label={`Pay from ${cur.name}, ${cur.held}. Tap to change`} style={{ ...pill, cursor: 'pointer', padding: '0 12px 0 8px' }}>
                {cur.icon}<span style={{ fontVariantNumeric: 'tabular-nums' }}>{cur.name} · {cur.held}</span><ChevronDown size={15} color="var(--nan-text3)" aria-hidden />
              </button>
            ) : (
              <span style={{ ...pill, fontVariantNumeric: 'tabular-nums' }}>Balance {p.balanceText}</span>
            )}
            {menu && many && (
              <>
                <button type="button" aria-label="Close" onClick={() => setMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 5, border: 'none', background: 'transparent', cursor: 'default' }} />
                <div role="menu" style={{ position: 'absolute', zIndex: 6, top: 'calc(100% + 6px)', left: '50%', transform: 'translateX(-50%)', width: 270, padding: 6, borderRadius: 18, background: 'var(--nan-bg, #fff)', border: '1px solid var(--nan-bdr)', boxShadow: '0 12px 30px rgba(9,11,16,0.18)' }}>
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
          <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
            <div aria-live="polite" style={{ fontSize: `min(${big}px, 10dvh)`, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums', color: p.amount ? 'var(--nan-text)' : 'var(--nan-text3)', maxWidth: '100%', overflowWrap: 'anywhere' }}>{p.symbol}{num}</div>
            {p.worth && <div style={{ marginTop: 6, fontSize: 13.5, color: 'var(--nan-text2)', fontVariantNumeric: 'tabular-nums' }}>{p.worth}</div>}
            {!p.amount && !p.problem && p.rangeText && <div style={{ marginTop: 6, fontSize: 13.5, color: 'var(--nan-text2)', fontVariantNumeric: 'tabular-nums' }}>{p.rangeText}</div>}
          </div>
          <div style={{ flexShrink: 0, minHeight: 18, width: '100%', textAlign: 'center' }}>
            {p.problem && <div role="alert" style={{ fontSize: 13.5, lineHeight: 1.35, color: '#B91C1C' }}>{p.problem}</div>}
            {p.error && <div role="alert" style={{ fontSize: 13.5, lineHeight: 1.35, color: '#B91C1C', marginTop: p.problem ? 4 : 0 }}>{p.error}</div>}
            {p.problemActions}
          </div>
        </div>

        {/* MAX and quick amounts */}
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          {(p.presets ?? []).slice(0, 3).map(v => (
            <button key={v} type="button" className="nan-key" onClick={() => p.onAmount(String(v))} style={chip}>{p.symbol}{v.toLocaleString('en')}</button>
          ))}
          <button type="button" className="nan-key" onClick={p.onMax} style={chip}>Max</button>
        </div>

        {/* Remark */}
        <div style={{ flexShrink: 0, margin: '10px 0 2px', height: 46, display: 'flex', alignItems: 'center', padding: '0 16px', border: '1.5px solid var(--nan-bdr)', borderRadius: 16, background: 'var(--nan-bg, #fff)', boxSizing: 'border-box' }}>
          <input className="nan-bare-input" value={p.note} onChange={e => p.onNote(e.target.value.slice(0, 40))} placeholder="What is this for? (optional)" aria-label="Remark for the receiver" maxLength={40}
            style={{ display: 'block', width: '100%', height: 42, padding: 0, border: 'none', outline: 'none', background: 'transparent', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 14.5, boxShadow: 'none' }} />
        </div>

        {/* A plain number pad, and the review button */}
        <div style={{ flex: '1.5 1 0', minHeight: 140, maxHeight: 300, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(4, minmax(0, 1fr))', margin: '4px 0' }}>
          {keys.map(k => (
            <button key={k} type="button" className="nan-sap-key nan-key" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
              style={{ minHeight: 0, border: 'none', background: 'transparent', borderRadius: 16, color: 'var(--nan-text)', fontFamily: SANS, fontSize: 'clamp(24px, 4dvh, 31px)', fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', fontVariantNumeric: 'tabular-nums' }}>
              {k === 'back' ? <Delete size={28} strokeWidth={1.7} aria-hidden /> : k}
            </button>
          ))}
        </div>
        <button type="button" onClick={p.onContinue} disabled={p.disabled} className="nan-key"
          style={{ flexShrink: 0, width: '100%', height: 54, minHeight: 0, borderRadius: 20, border: 'none', background: p.disabled ? 'var(--nan-surface2)' : 'var(--nan-blue)', color: p.disabled ? 'var(--nan-text2)' : '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: p.disabled ? 'default' : 'pointer' }}>
          {label}
        </button>
      </div>
    </div>,
    document.body,
  )
}
