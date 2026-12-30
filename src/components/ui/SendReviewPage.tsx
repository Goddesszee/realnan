import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Pencil } from 'lucide-react'
import { TokenLogo } from './TokenLogo'
import { SwipeToConfirm } from './SwipeToConfirm'
import { CoinSheet, type CoinOption } from './CoinSheet'
import { RoundBack } from './RoundBack'
import { SendingScreen } from './SendingScreen'

const SANS = "'DM Sans', -apple-system, sans-serif"
const group = (v: string) => { const [i, d] = v.split('.'); return `${(i || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${d !== undefined ? `.${d}` : ''}` }

export interface SendReviewPageProps {
  onBack: () => void
  /** Who gets it: the Nαn name, or a shortened wallet address. */
  to: string
  /** The round badge before the name: the Nαn logo or an initial. */
  avatar: ReactNode
  symbol: string
  amount: string
  /** Lets the person change the amount and the coin right here, without going back. */
  onAmount: (v: string) => void
  tokens: CoinOption[]
  onPickToken: (symbol: string) => void
  /** What the wallet holds in this coin, as a number and as shown. */
  balance: number
  balanceText: string
  /** The rate and fee summary (what they get, the Nαn fee, what it is worth in their money). */
  quote: ReactNode
  note: string
  onNote: (v: string) => void
  /** Blocks the slide, for example while a wallet is asked to sign. */
  busy?: boolean
  /** Replaces the slide with a button, for example "Switch to Arc". */
  blockedAction?: { label: string; onClick: () => void }
  onSend: () => void
}

/**
 * The second send page, like the quote screen after the amount in a wallet: who gets it, the big amount with its coin logo, a quote card
 * with the fee, network and arrival time, an optional note, and one slide to send.
 */
export function SendReviewPage(p: SendReviewPageProps) {
  const [editing, setEditing] = useState(false)
  const [coinOpen, setCoinOpen] = useState(false)
  const n = parseFloat(p.amount)
  const bad = !(n > 0) ? 'Enter an amount' : n > p.balance ? `You have ${p.balanceText} ${p.symbol}` : ''
  const row = (k: string, v: ReactNode) => (
    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 40, fontSize: 14.5 }}>
      <span style={{ color: 'var(--nan-text2)' }}>{k}</span><strong style={{ fontWeight: 600, textAlign: 'right' }}>{v}</strong>
    </div>
  )
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Review and send"
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1300, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', scrollbarWidth: 'none', padding: '0 16px max(10px, calc(env(safe-area-inset-bottom, 0px) - 24px))', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 56, flexShrink: 0 }}>
          <RoundBack onClick={p.onBack} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.2 }}>Review</div>
            <div style={{ fontSize: 13, color: 'var(--nan-text3)', lineHeight: 1.3 }}>Check it, then slide to send</div>
          </div>
        </div>

        {/* The big picture: the coin, the amount, who gets it */}
        <div style={{ flex: '1 1 0', minHeight: 170, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 10 }}>
          <TokenLogo symbol={p.symbol} size={64} />
          <button type="button" onClick={() => setEditing(true)} aria-label="Edit the amount"
            style={{ border: 'none', background: 'none', padding: 0, color: 'var(--nan-text)', fontFamily: SANS, cursor: 'pointer', maxWidth: '100%' }}>
            <span style={{ display: 'block', fontSize: 'min(48px, 7dvh)', fontWeight: 500, letterSpacing: '-0.03em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
              {group(p.amount)} <span style={{ color: 'var(--nan-text3)' }}>{p.symbol}</span>
            </span>
          </button>
          <button type="button" onClick={() => setEditing(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 14px', borderRadius: 16, border: 'none', background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)', fontFamily: SANS, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}><Pencil size={14} />Edit amount</button>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '5px 14px 5px 5px', borderRadius: 22, background: 'var(--nan-surface2)', maxWidth: '100%' }}>
            <span aria-hidden style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden', borderRadius: 14 }}>{p.avatar}</span>
            <span style={{ fontSize: 14.5, color: 'var(--nan-text2)' }}>to</span>
            <strong style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.to}</strong>
          </div>
        </div>

        {/* The quote */}
        <div style={{ flexShrink: 0, padding: '8px 16px', borderRadius: 22, background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)' }}>
          {p.quote}
          {row('Network', 'Arc')}
          {row('Arrives', 'In seconds')}
        </div>

        <label style={{ flexShrink: 0, height: 46, margin: '10px 0 0', padding: '0 16px', borderRadius: 23, background: 'var(--nan-surface2)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <input className="nan-bare-input" value={p.note} maxLength={100} onChange={e => p.onNote(e.target.value)} placeholder="Add a note (optional)" aria-label="Note"
            style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--nan-text)', fontFamily: SANS }} />
          <span style={{ fontSize: 11.5, color: 'var(--nan-text3)', fontVariantNumeric: 'tabular-nums' }}>{p.note.length}/100</span>
        </label>

        <div style={{ flexShrink: 0, margin: '14px 0 0' }}>
          {p.blockedAction
            ? <button onClick={p.blockedAction.onClick} style={{ width: '100%', height: 60, borderRadius: 30, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: SANS, fontSize: 17, fontWeight: 600, cursor: 'pointer' }}>{p.blockedAction.label}</button>
            : <SwipeToConfirm label="Swipe to send" disabled={!!bad} busy={p.busy} onConfirm={p.onSend} />}
        </div>
      </div>
      {editing && !coinOpen && (
        <div role="dialog" aria-modal="true" aria-label="Edit amount" onClick={() => { if (!bad) setEditing(false) }}
          style={{ position: 'absolute', inset: 0, zIndex: 5, background: 'rgba(9,11,16,0.5)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', borderRadius: '28px 28px 0 0', padding: '16px 16px max(16px, env(safe-area-inset-bottom, 0px))' }}>
            <div style={{ fontSize: 17, fontWeight: 600, textAlign: 'center', letterSpacing: '-0.01em', marginBottom: 14 }}>Edit amount</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px 6px 18px', borderRadius: 20, background: 'var(--nan-surface2)', border: `1.5px solid ${bad ? '#EF4444' : 'transparent'}` }}>
              <input className="nan-bare-input" autoFocus inputMode="decimal" value={p.amount} aria-label="Amount to send" placeholder="0"
                onChange={e => { const v = e.target.value.replace(/[^0-9.]/g, ''); if (/^\d*\.?\d{0,6}$/.test(v)) p.onAmount(v) }}
                style={{ flex: 1, minWidth: 0, height: 52, border: 'none', outline: 'none', background: 'transparent', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 28, fontWeight: 500, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' }} />
              <button type="button" onClick={() => setCoinOpen(true)} aria-label={`Coin: ${p.symbol}. Tap to change`}
                style={{ flexShrink: 0, minHeight: 40, display: 'flex', alignItems: 'center', gap: 6, padding: '0 8px 0 5px', borderRadius: 20, border: 'none', background: 'var(--nan-bg)', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
                <TokenLogo symbol={p.symbol} size={28} />{p.symbol}<ChevronDown size={16} color="var(--nan-text3)" />
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '8px 6px 0', fontSize: 13.5, minHeight: 20 }}>
              <span style={{ color: bad ? '#EF4444' : 'var(--nan-text3)' }}>{bad || `Balance ${p.balanceText} ${p.symbol}`}</span>
              <button type="button" onClick={() => p.onAmount(String(Math.floor(p.balance * 1e6) / 1e6))} disabled={!(p.balance > 0)} style={{ border: 'none', background: 'none', color: 'var(--nan-blue)', fontFamily: SANS, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Max</button>
            </div>
            <button onClick={() => setEditing(false)} disabled={!!bad} style={{ width: '100%', height: 52, marginTop: 14, borderRadius: 26, border: 'none', background: bad ? 'var(--nan-surface2)' : 'var(--nan-blue)', color: bad ? 'var(--nan-text3)' : '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: bad ? 'default' : 'pointer' }}>Done</button>
          </div>
        </div>
      )}
      {coinOpen && <CoinSheet title="Choose a coin" tokens={p.tokens} current={p.symbol} balanceText={p.balanceText} onPick={p.onPickToken} onClose={() => setCoinOpen(false)} />}
      {p.busy && <SendingScreen detail={`${p.amount} ${p.symbol} to ${p.to}`} />}
    </div>,
    document.body,
  )
}
