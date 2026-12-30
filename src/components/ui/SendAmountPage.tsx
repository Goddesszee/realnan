import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ChevronDown, ChevronLeft, Plus, X } from 'lucide-react'
import { NanMark } from '../NanMark'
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
  /** The fee facts in one quiet line. */
  feeLine?: string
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
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, zIndex: 1300, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'env(safe-area-inset-top, 0px)' }}>
      <style>{`
        .nan-sap input::placeholder { color: var(--nan-text3); }
        .nan-sap-key:active { background: var(--nan-surface2); }
        @media (max-height: 760px) { .nan-sap-fee { display: none } }
      `}</style>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '0 16px max(12px, env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box' }}>
        {/* Header: round back button, the title with what it sends, and the Nαn mark */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 64, flexShrink: 0 }}>
          <button onClick={p.onBack} aria-label="Back" style={{ width: 44, height: 44, borderRadius: 22, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}><ArrowLeft size={20} /></button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.2 }}>Send</div>
            <div style={{ fontSize: 13.5, color: 'var(--nan-text3)', lineHeight: 1.3 }}>{p.subtitle}</div>
          </div>
          <NanMark height={15} />
        </div>

        {/* Who it goes to */}
        <div style={{ flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 56, padding: '0 8px 0 8px', borderRadius: 18, background: 'var(--nan-surface2)', border: `1.5px solid ${tone === 'bad' ? '#EF4444' : 'transparent'}` }}>
            <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, background: 'var(--nan-bg)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 15, fontWeight: 600 }}>{p.avatar}</span>
            <input value={p.recipient} onChange={e => p.onRecipient(e.target.value.trim().slice(0, 100))} placeholder="Nαn name or wallet address" aria-label="Send to"
              autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              style={{ flex: 1, minWidth: 0, height: 48, border: 'none', outline: 'none', background: 'transparent', color: 'var(--nan-text)', fontFamily: /^0x/i.test(p.recipient) ? 'var(--nan-mono)' : SANS, fontSize: 16, fontWeight: 500, textOverflow: 'ellipsis' }} />
            {p.recipient
              ? <button onClick={() => p.onRecipient('')} aria-label="Clear" style={{ width: 36, height: 36, borderRadius: 18, border: 'none', background: 'transparent', color: 'var(--nan-text3)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}><X size={18} /></button>
              : <button onClick={paste} style={{ height: 34, padding: '0 14px', borderRadius: 17, border: 'none', background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)', fontFamily: SANS, fontSize: 14, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>Paste</button>}
          </div>
          {p.recipientNote && <div role="status" style={{ fontSize: 13, color: noteColor, margin: '6px 6px 0', lineHeight: 1.35 }}>{p.recipientNote.text}</div>}
        </div>

        {/* The amount */}
        <div style={{ flex: 1, minHeight: 96, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
          <div aria-live="polite" style={{ fontSize: big, fontWeight: 500, letterSpacing: '-0.03em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', color: p.amount ? 'var(--nan-text)' : 'var(--nan-text3)', maxWidth: '100%', overflowWrap: 'anywhere' }}>
            {p.amount ? shown : '0'} <span style={{ color: 'var(--nan-text3)' }}>{p.symbol}</span>
          </div>
          {p.message && <div role="status" style={{ marginTop: 10, fontSize: 14, lineHeight: 1.4, color: p.message.bad ? '#EF4444' : 'var(--nan-text2)' }}>{p.message.text}</div>}
        </div>

        {/* The coin and what is held */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <button type="button" onClick={p.onToken} aria-label={`Coin: ${p.symbol}. Tap to change`}
            style={{ flex: 1, minWidth: 0, minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 16, cursor: 'pointer', textAlign: 'left' }}>
            <TokenLogo symbol={p.symbol} size={24} radius={12} />
            <span style={{ fontWeight: 600 }}>{p.symbol}</span>
            <span aria-hidden style={{ color: 'var(--nan-text3)' }}>•</span>
            <span style={{ color: 'var(--nan-text2)', fontVariantNumeric: 'tabular-nums', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.balanceText} {p.symbol}</span>
            <ChevronDown size={18} color="var(--nan-text3)" style={{ marginLeft: 'auto', flexShrink: 0 }} />
          </button>
          {p.onAdd && <button onClick={p.onAdd} aria-label="Add money" style={{ width: 36, height: 36, borderRadius: 18, border: 'none', background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}><Plus size={18} /></button>}
        </div>

        {/* 25% 50% 100% */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, margin: '8px 0 0', flexShrink: 0 }}>
          {[0.25, 0.5, 1].map(f => (
            <button key={f} type="button" disabled={!(p.balance > 0)} onClick={() => p.onAmount(share(p.balance, f))}
              style={{ height: 46, borderRadius: 23, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 15.5, fontWeight: 600, cursor: p.balance > 0 ? 'pointer' : 'default', opacity: p.balance > 0 ? 1 : 0.5 }}>{f * 100}%</button>
          ))}
        </div>

        {p.feeLine && <div className="nan-sap-fee" style={{ textAlign: 'center', fontSize: 12.5, color: 'var(--nan-text3)', margin: '8px 0 0', flexShrink: 0 }}>{p.feeLine}</div>}
        {p.between && <div style={{ margin: '8px 0 0', flexShrink: 0 }}>{p.between}</div>}

        {/* A plain number pad: no boxes, just big numbers */}
        <div style={{ flex: '0 1 252px', minHeight: 176, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(4, minmax(0, 1fr))', margin: '4px 0 8px' }}>
          {KEYS.map(k => (
            <button key={k} type="button" className="nan-sap-key" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
              style={{ border: 'none', background: 'transparent', borderRadius: 16, color: 'var(--nan-text)', fontFamily: SANS, fontSize: 28, fontWeight: 400, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', fontVariantNumeric: 'tabular-nums' }}>
              {k === 'back' ? <ChevronLeft size={28} strokeWidth={1.8} /> : k}
            </button>
          ))}
        </div>

        <div style={{ flexShrink: 0 }}>
          <SwipeToConfirm label={p.swipeLabel} disabled={p.blocked} busy={p.busy} onConfirm={p.onSwipe} />
        </div>
      </div>
    </div>,
    document.body,
  )
}
