import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft } from 'lucide-react'
import { TokenLogo } from './TokenLogo'
import { SwipeToConfirm } from './SwipeToConfirm'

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
  const row = (k: string, v: ReactNode) => (
    <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 40, fontSize: 14.5 }}>
      <span style={{ color: 'var(--nan-text2)' }}>{k}</span><strong style={{ fontWeight: 600, textAlign: 'right' }}>{v}</strong>
    </div>
  )
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Review and send"
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, zIndex: 1300, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', scrollbarWidth: 'none', padding: '0 16px max(12px, env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 48, flexShrink: 0 }}>
          <button onClick={p.onBack} aria-label="Back" style={{ width: 34, height: 34, borderRadius: 17, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, paddingRight: 2 }}><ChevronLeft size={20} strokeWidth={2.4} /></button>
          <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>Review</div>
        </div>

        {/* The big picture: the coin, the amount, who gets it */}
        <div style={{ flex: '1 1 0', minHeight: 170, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: 10 }}>
          <TokenLogo symbol={p.symbol} size={64} />
          <div style={{ fontSize: 'min(48px, 7dvh)', fontWeight: 500, letterSpacing: '-0.03em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
            {group(p.amount)} <span style={{ color: 'var(--nan-text3)' }}>{p.symbol}</span>
          </div>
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
          <input value={p.note} maxLength={100} onChange={e => p.onNote(e.target.value)} placeholder="Add a note (optional)" aria-label="Note"
            style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontSize: 15, color: 'var(--nan-text)', fontFamily: SANS }} />
          <span style={{ fontSize: 11.5, color: 'var(--nan-text3)', fontVariantNumeric: 'tabular-nums' }}>{p.note.length}/100</span>
        </label>

        <div style={{ flexShrink: 0, margin: '14px 0 0' }}>
          {p.blockedAction
            ? <button onClick={p.blockedAction.onClick} style={{ width: '100%', height: 60, borderRadius: 30, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: SANS, fontSize: 17, fontWeight: 600, cursor: 'pointer' }}>{p.blockedAction.label}</button>
            : <SwipeToConfirm label="Swipe to send" busy={p.busy} onConfirm={p.onSend} />}
        </div>
      </div>
    </div>,
    document.body,
  )
}
