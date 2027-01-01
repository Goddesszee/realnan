/**
 * BankReviewSheet: the last step of "Send to bank", laid out like Send abroad's review: the recipient card grows from the amount screen,
 * then the cost, the PIN when it is needed, and one button. It holds no payment logic.
 */
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft } from 'lucide-react'
import { cardFlip } from './cardFlip'
import { BankLogo } from './BankLogo'
import { SendingScreen } from '../ui/SendingScreen'

const SANS = "'DM Sans', -apple-system, sans-serif"

export interface BankReviewProps {
  /** The paying side: "Wallet" or "Naira account", the coin ("USDC", "NGN") and the amount paid, formatted without a symbol. */
  fromName: string
  /** The coin or country mark for the paying side (USDC logo, or the naira flag). */
  fromIcon: ReactNode
  fromCode: string
  fromAmount: string
  /** True when the paying amount is worked out from a rate. */
  fromApprox?: boolean
  /** The receiving side: bank, who, the last digits, and the amount they get, formatted without a symbol. */
  toBank: string
  toWho: string
  toLast4: string
  logo?: string
  toAmount: string
  /** Fee, rate and the like, one line each. */
  rows: Array<{ k: string; v: string }>
  /** The PIN field, when the money comes from the naira account. */
  pin?: ReactNode
  error?: string
  paying: boolean
  progress?: string
  disabled: boolean
  /** The word on the button. */
  payLabel: string
  onPay: () => void
  onClose: () => void
}

export function BankReviewSheet(p: BankReviewProps) {
  const card = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = card.current, a = cardFlip.rect
    if (!el || !a || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const b = el.getBoundingClientRect()
    const opts = { duration: 500, easing: 'cubic-bezier(.65,0,.35,1)' }
    el.animate([{ transform: `translateY(${a.top - b.top}px)`, height: `${a.height}px` }, { transform: 'none', height: `${b.height}px` }], opts)
    el.parentElement?.querySelectorAll('[data-fade]').forEach(n => n.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }], opts))
  }, [])
  const soft = 'rgba(127,137,165,0.11)', muted = 'var(--nan-text2)'
  const rows = [{ k: 'From', v: p.fromName }, { k: 'You pay', v: `${p.fromApprox ? '≈ ' : ''}${p.fromAmount}` }, ...p.rows]
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Review transfer" style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1400, background: 'var(--nan-bg, #fff)', fontFamily: SANS, color: 'var(--nan-text)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: '0 24px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 56, flexShrink: 0 }}>
          <button type="button" onClick={p.onClose} disabled={p.paying} aria-label="Back" style={{ width: 44, height: 44, marginLeft: -12, padding: 0, border: 'none', background: 'none', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><ChevronLeft size={26} strokeWidth={2.2} /></button>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>Review transfer</h1>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
          <div ref={card} style={{ background: soft, borderRadius: 20, padding: '10px 14px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', overflow: 'hidden' }}>
            <BankLogo name={p.toBank || 'Bank'} src={p.logo} size={44} />
            <div style={{ marginTop: 4, fontSize: 13 }}>{p.toWho} receives</div>
            <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.03em', overflowWrap: 'anywhere' }}>₦{p.toAmount}</div>
            <div style={{ fontSize: 13, color: muted }}>{p.toBank} •• {p.toLast4}</div>
          </div>
          <div data-fade>
            {rows.map(r => (
              <div key={r.k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 4px', borderBottom: `1px solid ${soft}`, fontSize: 14 }}>
                <span style={{ color: muted }}>{r.k}</span>
                <span style={{ fontWeight: 600, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.v}</span>
              </div>
            ))}
          </div>
          {p.pin && <div style={{ marginTop: 10 }}>{p.pin}</div>}
          {p.error && <div role="alert" style={{ fontSize: 13, lineHeight: 1.4, color: '#EF4444', margin: '10px 2px 0' }}>{p.error}</div>}
        </div>
        <button data-fade type="button" onClick={p.onPay} disabled={p.disabled}
          style={{ flexShrink: 0, width: '100%', height: 54, minHeight: 0, marginTop: 10, borderRadius: 27, border: 'none', background: '#2563EB', color: '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: p.disabled ? 'default' : 'pointer', opacity: p.disabled ? 0.5 : 1 }}>
          {p.paying ? 'Sending…' : 'Confirm transfer →'}
        </button>
      </div>
      {p.paying && <SendingScreen detail={`${p.toAmount} to ${p.toWho}`} note={p.progress} />}
    </div>,
    document.body,
  )
}
