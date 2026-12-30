/**
 * BankReviewSheet: the "Review payment" sheet for Send to bank. It slides over the amount page: what they receive in big type, who and which
 * bank, what it costs, the PIN when the money comes from the naira account, and one blue button. It holds no payment logic.
 */
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, ChevronLeft, Loader2 } from 'lucide-react'
import { BankLogo } from './BankLogo'

const SANS = "'DM Sans', -apple-system, sans-serif"

export interface BankReviewProps {
  /** What the receiver gets, formatted ("₦50,000"). */
  receive: string
  who: string
  bank: string
  logo?: string
  last4: string
  /** What the person pays, formatted ("$34.20" or "₦50,300"). */
  pay: string
  /** The pay line says "about" when it is a dollar amount worked out from a rate. */
  payApprox?: boolean
  /** Fee, rate and the like, one line each. */
  rows: Array<{ k: string; v: string }>
  /** The PIN field, when the money comes from the naira account. */
  pin?: ReactNode
  error?: string
  paying: boolean
  progress?: string
  disabled: boolean
  payLabel: string
  onPay: () => void
  onClose: () => void
}

export function BankReviewSheet(p: BankReviewProps) {
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Review payment" onClick={() => { if (!p.paying) p.onClose() }}
      style={{ position: 'fixed', inset: 0, zIndex: 1400, background: 'rgba(9,11,16,0.55)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: SANS }}>
      <div onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: '92dvh', overflowY: 'auto', boxSizing: 'border-box', background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', borderRadius: '28px 28px 0 0', padding: '14px 20px max(20px, env(safe-area-inset-bottom))', boxShadow: '0 -12px 40px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 40 }}>
          <button type="button" onClick={p.onClose} disabled={p.paying} aria-label="Back" className="nan-key"
            style={{ width: 36, height: 36, minHeight: 0, borderRadius: 18, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0, opacity: p.paying ? 0.5 : 1 }}><ChevronLeft size={20} strokeWidth={2.2} /></button>
          <button type="button" onClick={p.onClose} disabled={p.paying} className="nan-key"
            style={{ border: 'none', background: 'none', color: 'var(--nan-text2)', fontFamily: SANS, fontSize: 14, fontWeight: 500, cursor: 'pointer', padding: '0 4px', opacity: p.paying ? 0.5 : 1 }}>Cancel</button>
        </div>

        <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', marginTop: 6 }}>Review payment</div>
        <div style={{ fontSize: 13.5, color: 'var(--nan-text3)', marginTop: 18 }}>They receive</div>
        <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.15, fontVariantNumeric: 'tabular-nums', marginTop: 4, overflowWrap: 'anywhere' }}>{p.receive}</div>

        {/* Who it goes to and what it costs, with an arrow between, like a swap card */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 18, padding: '14px 14px', borderRadius: 20, background: 'var(--nan-surface2)' }}>
          <BankLogo name={p.bank || 'Bank'} src={p.logo} size={36} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 600, textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.who}</div>
            <div style={{ fontSize: 12, color: 'var(--nan-text3)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.bank} ••{p.last4}</div>
          </div>
          <span aria-hidden style={{ width: 26, height: 26, borderRadius: 8, border: '1px solid var(--nan-bdr2)', color: 'var(--nan-text2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><ArrowRight size={14} /></span>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{p.payApprox ? '≈ ' : ''}{p.pay}</div>
            <div style={{ fontSize: 12, color: 'var(--nan-text3)', marginTop: 1 }}>You pay</div>
          </div>
        </div>

        <div style={{ marginTop: 10 }}>
          {p.rows.map(r => (
            <div key={r.k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 2px', fontSize: 14 }}>
              <span style={{ color: 'var(--nan-text3)' }}>{r.k}</span>
              <span style={{ color: 'var(--nan-text)', fontWeight: 600, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.v}</span>
            </div>
          ))}
        </div>

        {p.pin && <div style={{ marginTop: 8 }}>{p.pin}</div>}
        {p.error && <div role="alert" style={{ fontSize: 13, lineHeight: 1.4, color: '#EF4444', margin: '8px 2px 0' }}>{p.error}</div>}
        {p.paying && (
          <div role="status" style={{ fontSize: 13.5, color: 'var(--nan-text2)', textAlign: 'center', marginTop: 12 }}>
            <Loader2 size={14} style={{ verticalAlign: -2, marginRight: 6, animation: 'spin 1s linear infinite' }} />{p.progress || 'Paying the bank…'}
          </div>
        )}

        <button type="button" onClick={p.onPay} disabled={p.disabled} className="nan-key"
          style={{ width: '100%', height: 56, minHeight: 0, marginTop: 16, borderRadius: 28, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: p.disabled ? 'default' : 'pointer', opacity: p.disabled ? 0.5 : 1, boxShadow: p.disabled ? 'none' : '0 10px 22px rgba(18,89,245,0.26)' }}>
          {p.paying ? 'Paying…' : p.payLabel}
        </button>
      </div>
    </div>,
    document.body,
  )
}
