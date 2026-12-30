/**
 * BankAmountPage: the amount step of "Send to bank", drawn like the Nαn Send page. Who gets it in one card, a big number with a note line under
 * it, MAX and where the money comes from, a plain number pad and one blue button. It holds no payment logic: the flow that owns it passes in everything.
 */
import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronRight, Delete, PencilLine } from 'lucide-react'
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
  const chip = { height: 34, minHeight: 0, padding: '0 14px', borderRadius: 17, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 13.5, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 } as const
  const many = !!p.sources && p.sources.length > 1
  const cur = p.sources?.find(x => x.on) ?? p.sources?.[0]

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Send to bank" className="nan-sap"
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <style>{`.nan-sap-key:active { background: var(--nan-surface2); } .nan-sap input::placeholder { color: var(--nan-text3); }`}</style>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', scrollbarWidth: 'none', padding: '0 16px 8px', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 48, flexShrink: 0 }}>
          <RoundBack onClick={p.onBack} />
          <div style={{ flex: 1, fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em' }}>Send to bank</div>
        </div>

        {/* Who gets it: the account number, the bank and the last person paid, in one card */}
        <button type="button" onClick={p.onChangeRecipient} aria-label={`Sending to ${p.recipient.name}. Tap to change`}
          style={{ flexShrink: 0, width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderRadius: 20, border: '1px solid var(--nan-bdr)', background: 'var(--nan-surface)', color: 'var(--nan-text)', fontFamily: SANS, textAlign: 'left', cursor: 'pointer' }}>
          {p.recipient.bank && <BankLogo name={p.recipient.bank} src={p.recipient.logo} size={42} />}
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 15, fontWeight: 600, textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.recipient.name || 'Recipient'}</span>
            <span style={{ display: 'block', fontSize: 12.5, color: 'var(--nan-text2)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.recipient.line}</span>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', color: 'var(--nan-blue)', fontSize: 13.5, fontWeight: 600, flexShrink: 0 }}>Change<ChevronRight size={16} aria-hidden /></span>
        </button>

        {/* The number, and a note line right under it */}
        <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '12px 0 8px', gap: 2 }}>
          <div aria-live="polite" style={{ fontSize: 'min(40px, 6dvh)', fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', color: p.amount ? 'var(--nan-text)' : 'var(--nan-text3)', maxWidth: '100%', overflowWrap: 'anywhere' }}>
            {p.symbol}{shown}
          </div>
          <div style={{ minHeight: 16, fontSize: 13, color: 'var(--nan-text3)', fontVariantNumeric: 'tabular-nums' }}>{p.worth ?? ''}</div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, width: 'min(300px, 86%)', height: 38, marginTop: 6, padding: '0 14px', borderRadius: 19, background: 'var(--nan-surface2)', color: 'var(--nan-text3)', boxSizing: 'border-box' }}>
            <PencilLine size={15} aria-hidden style={{ flexShrink: 0 }} />
            <input className="nan-bare-input" value={p.note} onChange={e => p.onNote(e.target.value.slice(0, 40))} placeholder="What is it for? (optional)" aria-label="Note for the receiver" maxLength={40}
              style={{ flex: 1, minWidth: 0, height: 36, padding: 0, border: 'none', outline: 'none', background: 'transparent', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 14, textAlign: 'left', boxShadow: 'none', borderRadius: 0 }} />
          </label>
          {p.problem && <div role="alert" style={{ fontSize: 13, lineHeight: 1.4, color: '#EF4444', maxWidth: 320, marginTop: 4 }}>{p.problem}</div>}
          {p.problemActions}
          {p.error && <div role="alert" style={{ fontSize: 13, lineHeight: 1.4, color: '#EF4444', maxWidth: 320, marginTop: 4 }}>{p.error}</div>}
        </div>

        {/* MAX, and where the money comes from as one small chip with a short menu */}
        <div style={{ flexShrink: 0, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, paddingBottom: 6 }}>
          <button type="button" className="nan-key" onClick={p.onMax} style={chip}>MAX</button>
          {many && cur ? (
            <button type="button" className="nan-key" onClick={() => setMenu(v => !v)} aria-haspopup="menu" aria-expanded={menu} aria-label={`Pay from ${cur.name}, ${cur.held}. Tap to change`} style={{ ...chip, padding: '0 10px 0 8px' }}>
              {cur.icon}<span style={{ fontVariantNumeric: 'tabular-nums' }}>{cur.held}</span><ChevronDown size={15} color="var(--nan-text3)" aria-hidden />
            </button>
          ) : (
            <span style={{ fontSize: 13, color: 'var(--nan-text3)' }}>Balance <b style={{ color: 'var(--nan-text2)', fontWeight: 600 }}>{p.balanceText}</b></span>
          )}
          {menu && many && (
            <>
              <button type="button" aria-label="Close" onClick={() => setMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 5, border: 'none', background: 'transparent', cursor: 'default' }} />
              <div role="menu" style={{ position: 'absolute', zIndex: 6, bottom: 'calc(100% + 4px)', left: '50%', transform: 'translateX(-50%)', width: 260, padding: 6, borderRadius: 18, background: 'var(--nan-bg, #fff)', border: '1px solid var(--nan-bdr)', boxShadow: '0 12px 30px rgba(9,11,16,0.18)' }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--nan-text3)', padding: '6px 10px 4px' }}>Pay from</div>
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

        {/* A plain number pad. The key opposite zero deletes the last digit. */}
        <div style={{ flex: '1 1 0', minHeight: 140, maxHeight: 300, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(4, minmax(0, 1fr))', margin: '2px 0 4px' }}>
          {KEYS.map(k => (
            <button key={k} type="button" className="nan-sap-key nan-key" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
              style={{ border: 'none', background: 'transparent', borderRadius: 16, color: 'var(--nan-text)', fontFamily: SANS, fontSize: 'clamp(22px, 3.4dvh, 27px)', fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', fontVariantNumeric: 'tabular-nums' }}>
              {k === 'back' ? <Delete size={24} strokeWidth={1.8} aria-hidden /> : k}
            </button>
          ))}
        </div>

        <button type="button" onClick={p.onContinue} disabled={p.disabled} className="nan-key"
          style={{ flexShrink: 0, width: '100%', height: 52, minHeight: 0, borderRadius: 26, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: p.disabled ? 'default' : 'pointer', opacity: p.disabled ? 0.45 : 1, boxShadow: p.disabled ? 'none' : '0 10px 22px rgba(18,89,245,0.26)' }}>
          Review payment
        </button>
      </div>
    </div>,
    document.body,
  )
}
