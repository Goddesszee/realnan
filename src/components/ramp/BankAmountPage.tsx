/**
 * BankAmountPage: the amount step of "Send to bank", drawn like the Nαn Send page. Who gets it in one card, a big number with a note line under
 * it, MAX and where the money comes from, a plain number pad and one blue button. It holds no payment logic: the flow that owns it passes in everything.
 */
import { useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronLeft, Delete } from 'lucide-react'
import { cardFlip } from './cardFlip'
import { BankLogo } from './BankLogo'
import { CurrencyPill } from '../ui/CurrencyPill'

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
  const card = useRef<HTMLButtonElement>(null)
  const press = (k: string) => {
    const v = p.amount
    if (k === 'back') return p.onAmount(v.slice(0, -1))
    if (k === '.') return v.includes('.') ? undefined : p.onAmount(v === '' ? '0.' : `${v}.`)
    if ((v.split('.')[1]?.length ?? 0) >= 2 || v.replace('.', '').length >= 12) return
    p.onAmount(v === '0' ? k : `${v}${k}`)
  }
  const num = p.amount ? group(p.amount) : '0'
  const soft = 'rgba(127,137,165,0.11)', muted = 'var(--nan-text2)'
  const box = { background: soft, borderRadius: 22, padding: '8px 18px', marginTop: 6, flexShrink: 0 } as const
  const big = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, fontSize: num.length <= 10 ? 28 : 22, fontWeight: 700, fontVariantNumeric: 'tabular-nums' } as const
  const chip = { height: 34, minHeight: 0, padding: '0 8px', borderRadius: 12, border: 'none', background: soft, color: 'var(--nan-text)', fontFamily: SANS, fontSize: 13, fontWeight: 600, cursor: 'pointer', flex: 1, minWidth: 0, whiteSpace: 'nowrap' } as const
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']
  const cur = p.sources?.find(x => x.on)
  const inNaira = p.symbol === '₦'
  // The side that was not typed comes from the flow as a sentence ("You pay about $3.20"); only the figure is shown.
  const other = p.worth?.match(/[₦$][\d,.]+/)?.[0]
  const paysNaira = !!cur && cur.id === 'account'
  const youPay = paysNaira ? `₦${num}` : inNaira ? (other ?? '$–') : `$${num}`
  const theyGet = inNaira ? `₦${num}` : (other ?? '₦–')
  const go = () => { cardFlip.rect = card.current?.getBoundingClientRect() ?? null; p.onContinue() }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Send to bank" className="nan-sap"
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <style>{`.nan-sap-key:active { filter: brightness(0.94); } .nan-sap input::placeholder { color: var(--nan-text3); }`}</style>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: '0 24px 10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 48, flexShrink: 0 }}>
          <button type="button" onClick={p.onBack} aria-label="Back" style={{ width: 44, height: 44, marginLeft: -12, padding: 0, border: 'none', background: 'none', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><ChevronLeft size={26} strokeWidth={2.2} /></button>
          <h1 style={{ margin: 0, flex: 1, fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>Send money</h1>
          {p.onHistory && <button type="button" onClick={p.onHistory} style={{ border: 'none', background: 'none', color: 'var(--nan-blue)', fontFamily: SANS, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>History</button>}
        </div>

        <button ref={card} type="button" onClick={p.onChangeRecipient} aria-label={`Sending to ${p.recipient.name}. Tap to change`}
          style={{ ...box, marginTop: 0, border: 'none', display: 'flex', alignItems: 'center', gap: 12, color: 'var(--nan-text)', fontFamily: SANS, textAlign: 'left', cursor: 'pointer' }}>
          {p.recipient.bank && <BankLogo name={p.recipient.bank} src={p.recipient.logo} size={38} />}
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ display: 'block', fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.recipient.name || 'Recipient'}</b>
            <span style={{ display: 'block', fontSize: 12.5, color: muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.recipient.line}</span>
          </span>
          <ChevronDown size={18} aria-hidden />
        </button>

        <div data-fade style={box}>
          <div style={{ fontSize: 13, color: muted }}>You pay · {p.balanceText} available</div>
          <div style={big}><output>{youPay}</output>{paysNaira ? <CurrencyPill code="NGN" /> : <CurrencyPill token="USDC" />}</div>
        </div>
        {p.sources && p.sources.length > 1 && (
          <div role="radiogroup" aria-label="Pay from" style={{ display: 'flex', gap: 8, marginTop: 6, flexShrink: 0 }}>
            {p.sources.map(x => (
              <button key={x.id} type="button" role="radio" aria-checked={x.on} onClick={x.pick} style={{ ...chip, background: x.on ? 'var(--nan-blue)' : soft, color: x.on ? '#fff' : 'var(--nan-text)' }}>{x.name}</button>
            ))}
          </div>
        )}
        <div data-fade style={box}>
          <div style={{ fontSize: 13, color: muted }}>Recipient gets</div>
          <div style={big}><output style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{theyGet}</output><CurrencyPill code="NGN" /></div>
        </div>

        <div style={{ flexShrink: 0, padding: '6px 4px 0', fontSize: 13, color: muted, textAlign: 'center' }}>
          {p.problem ? <span role="alert" style={{ color: '#EF4444' }}>{p.problem}</span> : !p.amount && p.rangeText ? `Send ₦${p.rangeText.replace(/^From /, 'from ')}` : null}
          {p.error && <div role="alert" style={{ color: '#EF4444' }}>{p.error}</div>}
          {p.problemActions}
        </div>

        <div style={{ display: 'flex', gap: 8, flexShrink: 0, margin: '6px 0' }}>
          {(p.presets ?? []).slice(0, 3).map(v => (
            <button key={v} type="button" onClick={() => p.onAmount(String(v))} style={chip}>{p.symbol}{v.toLocaleString('en')}</button>
          ))}
          <button type="button" onClick={p.onMax} style={chip}>Max</button>
        </div>
        <input className="nan-bare-input" value={p.note} onChange={e => p.onNote(e.target.value.slice(0, 40))} placeholder="What is this for? (optional)" aria-label="Remark for the receiver" maxLength={40}
          style={{ flexShrink: 0, height: 32, border: 'none', outline: 'none', borderRadius: 14, padding: '0 16px', background: soft, color: 'var(--nan-text)', fontFamily: SANS, fontSize: 14 }} />

        <div data-fade style={{ marginTop: 'auto', paddingTop: 8, flexShrink: 0, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {keys.map(k => (
            <button key={k} type="button" className="nan-sap-key" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
              style={{ height: 'clamp(30px, 5dvh, 50px)', minHeight: 0, border: 'none', borderRadius: 20, background: soft, color: 'var(--nan-text)', fontFamily: SANS, fontSize: 21, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation' }}>
              {k === 'back' ? <Delete size={22} aria-hidden /> : k}
            </button>
          ))}
        </div>
        <button type="button" onClick={go} disabled={p.disabled}
          style={{ flexShrink: 0, marginTop: 8, width: '100%', height: 50, minHeight: 0, borderRadius: 26, border: 'none', background: p.disabled ? 'var(--nan-surface2)' : '#2563EB', color: p.disabled ? muted : '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: p.disabled ? 'default' : 'pointer' }}>
          {p.disabled && !p.amount ? 'Enter an amount' : 'Review transfer →'}
        </button>
      </div>
    </div>,
    document.body,
  )
}
