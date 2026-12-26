/** A PIN box made of round-cornered digit slots. One real input sits on top so the number keypad, paste and autofill all work. */
import { useId, useRef, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { BDR, BLUE, F, SURF2, T3, TEXT } from './ui'

/** Every PIN is four digits. Wallets made earlier may still hold a six-digit one, so a box that asks for an existing PIN takes up to six. */
export const PIN_LENGTH = 4
const LEGACY_MAX = 6

interface Props {
  value: string
  onChange: (v: string) => void
  label: string
  /** "new" asks the phone to offer a new secret; "current" asks for one that already exists. */
  kind?: 'new' | 'current'
  autoFocus?: boolean
  ok?: boolean
  /** The fewest digits a PIN has. */
  length?: number
  /** Allow exactly `length` digits and no more (choosing a new PIN, or the owner's Proxim PIN). Otherwise up to six are accepted for older six-digit PINs. */
  exact?: boolean
}

export function PinInput({ value, onChange, label, kind = 'current', autoFocus, ok, length = PIN_LENGTH, exact }: Props) {
  const id = useId()
  const ref = useRef<HTMLInputElement>(null)
  const [focus, setFocus] = useState(false)
  const [show, setShow] = useState(false)
  const max = exact || kind === 'new' ? length : LEGACY_MAX
  // Four slots; a longer, older PIN grows the row as it is typed.
  const slots = Math.min(max, Math.max(length, value.length))
  return (
    <div style={{ marginBottom: 12, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <label htmlFor={id} style={{ fontSize: 12.5, fontWeight: 600, color: T3 }}>{label}</label>
        <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? 'Hide PIN' : 'Show PIN'}
          style={{ display: 'flex', alignItems: 'center', gap: 5, border: 'none', background: 'none', color: T3, fontFamily: F, fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: 2 }}>
          {show ? <EyeOff size={13} /> : <Eye size={13} />}{show ? 'Hide' : 'Show'}
        </button>
      </div>
      <div style={{ position: 'relative' }} onClick={() => ref.current?.focus()}>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          {Array.from({ length: slots }, (_, i) => {
            const filled = i < value.length
            const active = focus && i === Math.min(value.length, slots - 1)
            return (
              <div key={i} style={{
                flex: 1, maxWidth: 48, height: 46, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box',
                background: SURF2, color: TEXT, fontSize: show ? 18 : 22, fontWeight: 600, lineHeight: 1,
                border: `1.5px solid ${active ? BLUE : ok && filled ? '#10B981' : BDR}`,
                boxShadow: active ? '0 0 0 4px rgba(18,89,245,0.16)' : 'none',
                transition: 'border-color .15s, box-shadow .15s, transform .15s',
                transform: filled ? 'scale(1)' : 'scale(0.98)',
              }}>
                {filled ? (show ? value[i] : '•') : active ? <span style={{ width: 2, height: 22, borderRadius: 1, background: BLUE, animation: 'nan-caret 1s steps(1) infinite' }} /> : null}
              </div>
            )
          })}
        </div>
        <input
          ref={ref} id={id} data-pin value={value} autoFocus={autoFocus}
          onChange={e => onChange(e.target.value.replace(/\D/g, '').slice(0, max))}
          onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
          type="password" inputMode="numeric" pattern="[0-9]*" maxLength={max}
          autoComplete={kind === 'new' ? 'new-password' : 'off'} aria-label={label}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, fontSize: 16, cursor: 'text' }}
        />
      </div>
    </div>
  )
}

/** Which PIN a card call needs. "owner": the business owner's Proxim account, a four-digit PIN. "none": a customer wallet, checked against the PIN Nαn keeps for it. Both need a PIN to move money on a card. */
export type CardPinMode = 'owner' | 'none'
export const cardPinLength = (_mode: CardPinMode): number => 4
