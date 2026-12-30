import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Delete, X } from 'lucide-react'
import { TokenLogo } from './TokenLogo'
import { SwipeToConfirm } from './SwipeToConfirm'
import { CoinSheet } from './CoinSheet'
import { RoundBack } from './RoundBack'

const SANS = "'DM Sans', -apple-system, sans-serif"
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const
const group = (v: string) => (v || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')

export interface SendAmountPageProps {
  onBack: () => void
  /** The small line under "Send", for example "USDC on Arc". */
  subtitle?: string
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
  onAdd?: () => void
  amount: string
  onAmount: (v: string) => void
  /** A message that sits above the keys, red when `bad`. */
  message?: { text: string; bad?: boolean } | null
  /** The coins that can be sent, each with its logo in the picker. */
  tokens: { symbol: string; label: string }[]
  onPickToken: (symbol: string) => void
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
  const [pickOpen, setPickOpen] = useState(false)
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
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1300, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <style>{`
        .nan-sap input::placeholder { color: var(--nan-text3); }
        .nan-sap-key:active { background: var(--nan-surface2); }
      `}</style>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', scrollbarWidth: 'none', padding: '0 16px 10px', boxSizing: 'border-box' }}>
        {/* Back and the title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 52, flexShrink: 0 }}>
          <RoundBack onClick={p.onBack} />
          <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>Send</div>
        </div>

        {/* To: a Nαn name or any wallet address */}
        <div style={{ flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 54, padding: '0 6px 0 16px', borderRadius: 20, background: 'var(--nan-bg, #fff)', border: `1.5px solid ${tone === 'bad' ? '#EF4444' : 'var(--nan-bdr)'}` }}>
            <span style={{ fontSize: 15, fontWeight: 600, flexShrink: 0 }}>To</span>
            <input className="nan-bare-input" value={p.recipient} onChange={e => p.onRecipient(e.target.value.trim().slice(0, 100))} placeholder="Nαn name or wallet" aria-label="Send to"
              autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              style={{ flex: 1, minWidth: 0, height: 46, border: 'none', outline: 'none', background: 'transparent', color: 'var(--nan-text)', fontFamily: /^0x/i.test(p.recipient) ? 'var(--nan-mono)' : SANS, fontSize: 15.5, fontWeight: 500, textOverflow: 'ellipsis' }} />
            {p.recipient
              ? <button onClick={() => p.onRecipient('')} aria-label="Clear" style={{ width: 40, height: 40, borderRadius: 16, border: 'none', background: 'transparent', color: 'var(--nan-text3)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}><X size={18} /></button>
              : <button onClick={paste} style={{ height: 42, padding: '0 18px', borderRadius: 16, border: 'none', background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)', fontFamily: SANS, fontSize: 15, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>Paste</button>}
          </div>
          {p.recipientNote && <div role="status" style={{ fontSize: 13, color: noteColor, margin: '6px 6px 0', lineHeight: 1.35 }}>{p.recipientNote.text}</div>}
        </div>

        {/* The amount card: the coin on top, the big number, what is available, and a bar for how much of it you are sending */}
        <div style={{ position: 'relative', flex: '1 1 0', minHeight: 150, margin: '12px 0', borderRadius: 28, background: 'var(--nan-blue-dim)', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '14px 14px 16px', boxSizing: 'border-box' }}>
          <button type="button" onClick={() => setPickOpen(true)} aria-haspopup="dialog" aria-label={`Coin: ${p.symbol}. Tap to change`}
            style={{ flexShrink: 0, minHeight: 0, height: 38, display: 'inline-flex', alignItems: 'center', gap: 8, padding: '0 12px 0 8px', border: 'none', borderRadius: 19, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            <TokenLogo symbol={p.symbol} size={24} />{p.symbol}<ChevronDown size={15} color="var(--nan-text3)" aria-hidden />
          </button>
          <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
            <div aria-live="polite" style={{ fontSize: `min(${big}px, 11dvh)`, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums', color: p.amount ? 'var(--nan-text)' : 'var(--nan-text2)', maxWidth: '100%', overflowWrap: 'anywhere' }}>{p.amount ? shown : '0'}</div>
            {p.message && <div role="status" style={{ marginTop: 6, fontSize: 13.5, lineHeight: 1.4, color: p.message.bad ? '#EF4444' : 'var(--nan-text2)' }}>{p.message.text}</div>}
          </div>
          <div style={{ flexShrink: 0, fontSize: 13.5, color: 'var(--nan-text2)', fontVariantNumeric: 'tabular-nums' }}>{p.balanceText} {p.symbol} available</div>
          <div aria-hidden style={{ position: 'absolute', left: 0, bottom: 0, height: 4, width: `${Math.min(100, p.balance > 0 ? ((parseFloat(p.amount) || 0) / p.balance) * 100 : 0)}%`, background: 'var(--nan-blue)', transition: 'width 0.15s' }} />
        </div>

        {/* 25% 50% Max */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, flexShrink: 0 }}>
          {([[0.25, '25%'], [0.5, '50%'], [1, 'Max']] as const).map(([f, name]) => (
            <button key={name} type="button" className="nan-key" disabled={!(p.balance > 0)} onClick={() => p.onAmount(share(p.balance, f))}
              style={{ height: 42, minHeight: 0, borderRadius: 16, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 15, fontWeight: 600, cursor: p.balance > 0 ? 'pointer' : 'default', opacity: p.balance > 0 ? 1 : 0.5 }}>{name}</button>
          ))}
        </div>

        {/* A plain number pad */}
        <div style={{ flex: '1.6 1 0', minHeight: 150, maxHeight: 320, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(4, minmax(0, 1fr))', margin: '4px 0' }}>
          {KEYS.map(k => (
            <button key={k} type="button" className="nan-sap-key nan-key" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
              style={{ minHeight: 0, border: 'none', background: 'transparent', borderRadius: 16, color: 'var(--nan-text)', fontFamily: SANS, fontSize: 'clamp(24px, 4dvh, 31px)', fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', fontVariantNumeric: 'tabular-nums' }}>
              {k === 'back' ? <Delete size={28} strokeWidth={1.7} aria-hidden /> : k}
            </button>
          ))}
        </div>

        <div style={{ flexShrink: 0 }}>
          <SwipeToConfirm label={p.amount && parseFloat(p.amount) > 0 ? p.swipeLabel : 'Enter an amount'} disabled={p.blocked} busy={p.busy} onConfirm={p.onSwipe} />
        </div>
      </div>
      {pickOpen && <CoinSheet title="Choose a coin" tokens={p.tokens} current={p.symbol} balanceText={p.balanceText} onPick={p.onPickToken} onClose={() => setPickOpen(false)} onAdd={p.onAdd} />}
    </div>,
    document.body,
  )
}
