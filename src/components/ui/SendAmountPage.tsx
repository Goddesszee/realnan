import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronLeft, Info, Plus, X } from 'lucide-react'
import { TokenLogo } from './TokenLogo'
import { SwipeToConfirm } from './SwipeToConfirm'

const SANS = "'DM Sans', -apple-system, sans-serif"
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const
const group = (v: string) => (v || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')

export interface SendAmountPageProps {
  onBack: () => void
  /** The small line under "Send", for example "USDC on Arc". */
  subtitle: string
  /** The Nαn name or wallet address typed at the top. */
  recipient: string
  onRecipient: (raw: string) => void
  /** Drawn in the round badge before the recipient: the Nαn mark for a name, an initial for a wallet. */
  avatar: ReactNode
  /** A short line under the recipient field: finding, found, or a problem. */
  recipientNote?: { text: string; tone: 'info' | 'good' | 'bad' } | null
  symbol: string
  /** The balance as shown, for example "2.444391". */
  balanceText: string
  /** The balance as a number, for the 25% 50% 100% buttons. */
  balance: number
  /** Taps the coin row to choose another coin. */
  onToken: () => void
  onAdd?: () => void
  amount: string
  onAmount: (v: string) => void
  /** A message that sits above the keys, red when `bad`. */
  message?: { text: string; bad?: boolean } | null
  /** What opens when the person taps "Fees": the rate and amount summary, shown in a small card. */
  feeDetails?: ReactNode
  /** Drawn above the keys (the rate note and the note field). */
  between?: ReactNode
  swipeLabel: string
  blocked: boolean
  busy?: boolean
  onSwipe: () => void
}

/** Full-pixel decimal string for a share of the balance: never more than six decimals, never rounded up past what the person holds. */
const share = (balance: number, pct: number) => {
  const v = Math.floor(balance * pct * 1e6) / 1e6
  return v > 0 ? String(v) : ''
}

/**
 * The Nαn send page: the recipient (a Nαn name or any wallet address) at the top, a big centred amount, the coin and balance, quick 25% 50% 100% buttons,
 * a plain number pad and one slide to continue. It is a whole screen in Nαn colours and type, sized to the phone so nothing needs scrolling.
 */
export function SendAmountPage(p: SendAmountPageProps) {
  const [feesOpen, setFeesOpen] = useState(false)
  const [int, dec] = p.amount.split('.')
  const hasDot = p.amount.includes('.')
  const shown = `${group(int ?? '')}${hasDot ? '.' : ''}${dec ?? ''}`
  const len = shown.length
  const big = len <= 5 ? 68 : len <= 8 ? 54 : len <= 11 ? 42 : 34

  const press = (k: string) => {
    const v = p.amount
    if (k === 'back') return p.onAmount(v.slice(0, -1))
    if (k === '.') return v.includes('.') ? undefined : p.onAmount(v === '' ? '0.' : `${v}.`)
    if ((v.split('.')[1]?.length ?? 0) >= 6 || v.replace('.', '').length >= 12) return
    p.onAmount(v === '0' ? k : `${v}${k}`)
  }
  const paste = () => {
    navigator.clipboard?.readText().then(t => { const x = t.trim(); if (x) p.onRecipient(x) }).catch(() => undefined)
  }
  const tone = p.recipientNote?.tone
  const noteColor = tone === 'bad' ? '#EF4444' : tone === 'good' ? '#10B981' : 'var(--nan-text3)'

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Send" className="nan-sap"
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, zIndex: 1300, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <style>{`
        .nan-sap input::placeholder { color: var(--nan-text3); }
        .nan-sap-key:active { background: var(--nan-surface2); }
        @media (max-height: 620px) { .nan-sap-note { display: none } }
      `}</style>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', scrollbarWidth: 'none', padding: '0 16px max(10px, env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box' }}>
        {/* Header: a small friendly back button, then the title with what it sends */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 48, flexShrink: 0 }}>
          <button onClick={p.onBack} aria-label="Back" style={{ width: 34, height: 34, borderRadius: 17, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, paddingRight: 2 }}><ChevronLeft size={20} strokeWidth={2.4} /></button>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>Send</div>
            <div style={{ fontSize: 13.5, color: 'var(--nan-text3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.subtitle}</div>
          </div>
        </div>

        {/* Who it goes to */}
        <div style={{ flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 52, padding: '0 8px', borderRadius: 18, background: 'var(--nan-surface2)', border: `1.5px solid ${tone === 'bad' ? '#EF4444' : 'transparent'}` }}>
            <span aria-hidden style={{ width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{p.avatar}</span>
            <input value={p.recipient} onChange={e => p.onRecipient(e.target.value.trim().slice(0, 100))} placeholder="Nαn name or wallet address" aria-label="Send to"
              autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              style={{ flex: 1, minWidth: 0, height: 44, border: 'none', outline: 'none', background: 'transparent', color: 'var(--nan-text)', fontFamily: /^0x/i.test(p.recipient) ? 'var(--nan-mono)' : SANS, fontSize: 16, fontWeight: 500, textOverflow: 'ellipsis' }} />
            {p.recipient
              ? <button onClick={() => p.onRecipient('')} aria-label="Clear" style={{ width: 36, height: 36, borderRadius: 18, border: 'none', background: 'transparent', color: 'var(--nan-text3)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}><X size={18} /></button>
              : <button onClick={paste} style={{ height: 34, padding: '0 14px', borderRadius: 17, border: 'none', background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)', fontFamily: SANS, fontSize: 14, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>Paste</button>}
          </div>
          {p.recipientNote && <div role="status" style={{ fontSize: 13, color: noteColor, margin: '6px 6px 0', lineHeight: 1.35 }}>{p.recipientNote.text}</div>}
        </div>

        {/* The amount, with the coin and what is held right under it */}
        <div style={{ flex: '1 1 0', minHeight: 96, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
          <div aria-live="polite" style={{ fontSize: `min(${big}px, 9dvh)`, fontWeight: 500, letterSpacing: '-0.03em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', color: p.amount ? 'var(--nan-text)' : 'var(--nan-text3)', maxWidth: '100%', overflowWrap: 'anywhere' }}>
            {p.amount ? shown : '0'} <span style={{ color: 'var(--nan-text3)' }}>{p.symbol}</span>
          </div>
          {p.message && <div role="status" style={{ marginTop: 6, fontSize: 14, lineHeight: 1.4, color: p.message.bad ? '#EF4444' : 'var(--nan-text2)' }}>{p.message.text}</div>}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12, maxWidth: '100%' }}>
            <button type="button" onClick={p.onToken} aria-label={`Coin: ${p.symbol}. Tap to change`}
              style={{ flexShrink: 0, minHeight: 38, display: 'flex', alignItems: 'center', gap: 6, padding: '0 8px 0 4px', borderRadius: 19, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 15, cursor: 'pointer' }}>
              <TokenLogo symbol={p.symbol} size={24} radius={12} />
              <span style={{ fontWeight: 600 }}>{p.symbol}</span>
              <ChevronDown size={16} color="var(--nan-text3)" style={{ flexShrink: 0 }} />
            </button>
            <span style={{ minWidth: 0, color: 'var(--nan-text2)', fontSize: 14.5, fontVariantNumeric: 'tabular-nums', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.balanceText}</span>
            {p.onAdd && <button onClick={p.onAdd} aria-label="Add money" style={{ width: 30, height: 30, borderRadius: 15, border: 'none', background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}><Plus size={16} /></button>}
          </div>
        </div>

        {/* 25% 50% 100% */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, margin: '6px 0 0', flexShrink: 0 }}>
          {[0.25, 0.5, 1].map(f => (
            <button key={f} type="button" disabled={!(p.balance > 0)} onClick={() => p.onAmount(share(p.balance, f))}
              style={{ height: 42, borderRadius: 21, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 15.5, fontWeight: 600, cursor: p.balance > 0 ? 'pointer' : 'default', opacity: p.balance > 0 ? 1 : 0.5 }}>{f * 100}%</button>
          ))}
        </div>

        <button type="button" onClick={() => setFeesOpen(true)} aria-haspopup="dialog" style={{ alignSelf: 'center', minHeight: 32, margin: '4px 0 0', padding: '0 12px', display: 'inline-flex', alignItems: 'center', gap: 6, border: 'none', borderRadius: 16, background: 'transparent', color: 'var(--nan-text2)', fontFamily: SANS, fontSize: 13.5, fontWeight: 500, cursor: 'pointer', flexShrink: 0 }}>
          <Info size={15} color="var(--nan-blue)" />Fees: <strong style={{ color: 'var(--nan-text)' }}>Free</strong> · tap for details
        </button>
        {p.between && <div style={{ margin: '6px 0 0', flexShrink: 0 }}>{p.between}</div>}

        {/* A plain number pad: no boxes, just big numbers */}
        <div style={{ flex: '1.7 1 0', minHeight: 124, maxHeight: 264, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(4, minmax(0, 1fr))', margin: '2px 0 6px' }}>
          {KEYS.map(k => (
            <button key={k} type="button" className="nan-sap-key" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
              style={{ border: 'none', background: 'transparent', borderRadius: 16, color: 'var(--nan-text)', fontFamily: SANS, fontSize: 'clamp(22px, 3.6dvh, 28px)', fontWeight: 400, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', fontVariantNumeric: 'tabular-nums' }}>
              {k === 'back' ? <ChevronLeft size={28} strokeWidth={1.8} /> : k}
            </button>
          ))}
        </div>

        <div style={{ flexShrink: 0 }}>
          <SwipeToConfirm label={p.swipeLabel} disabled={p.blocked} busy={p.busy} onConfirm={p.onSwipe} />
        </div>
      </div>
      {feesOpen && (
        <div role="dialog" aria-modal="true" aria-label="Fees" onClick={() => setFeesOpen(false)}
          style={{ position: 'absolute', inset: 0, zIndex: 5, background: 'rgba(9,11,16,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 360, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', borderRadius: 26, padding: '20px 20px 16px', boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}>
            <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em', marginBottom: 12 }}>Fees</div>
            <div style={{ padding: '6px 14px', borderRadius: 16, background: 'var(--nan-surface2)' }}>
              {p.feeDetails}
              {!p.amount && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, lineHeight: 1.5, padding: '2px 0' }}><span style={{ color: 'var(--nan-text3)' }}>Nαn fee</span><strong>Free</strong></div>}
              {[['Network', 'Arc'], ['Arrives', 'In seconds']].map(([k, v]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, lineHeight: 1.5, padding: '2px 0' }}><span style={{ color: 'var(--nan-text3)' }}>{k}</span><strong>{v}</strong></div>
              ))}
            </div>
            <button onClick={() => setFeesOpen(false)} style={{ width: '100%', height: 50, marginTop: 14, borderRadius: 25, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>Continue</button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}
