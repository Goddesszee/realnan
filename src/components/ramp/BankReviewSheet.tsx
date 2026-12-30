/**
 * BankReviewSheet: the last step of "Send to bank", laid out like the Swap page. Behind, a "Send" page with the paying side and the receiving
 * side as two cards with a switch button between them. Over it, a "Review transaction" sheet: the amount they receive in big type, the fee and
 * rate, the route (paying account to bank) and one blue button. It holds no payment logic.
 */
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronLeft, ChevronRight, Loader2, ArrowDownUp } from 'lucide-react'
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

const small = { fontSize: 11.5, color: 'var(--nan-text3)', fontWeight: 500 } as const

/** One side of the Send page: a small heading pair, the coin or bank on the left, the amount on the right. */
function Side({ left, right, pill, amount }: { left: string; right: string; pill: ReactNode; amount: string }) {
  return (
    <div style={{ padding: '12px 12px 12px', borderRadius: 20, background: 'var(--nan-surface2)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 4px 8px' }}><span style={small}>{left}</span><span style={small}>{right}</span></div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: '1 1 0', minWidth: 0, height: 48, display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', borderRadius: 14, background: 'var(--nan-bg)', color: 'var(--nan-text)', fontSize: 14.5, fontWeight: 600 }}>{pill}</div>
        <div style={{ flex: '1 1 0', minWidth: 0, height: 48, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '0 12px', borderRadius: 14, background: 'var(--nan-bg)', color: 'var(--nan-text)', fontSize: 15, fontWeight: 600, fontVariantNumeric: 'tabular-nums', overflow: 'hidden' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{amount}</span>
        </div>
      </div>
    </div>
  )
}

export function BankReviewSheet(p: BankReviewProps) {
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Review transaction" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1400, fontFamily: SANS, color: 'var(--nan-text)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      {/* The Send page behind, like the Swap page: paying side, a switch button, receiving side. */}
      <div aria-hidden style={{ position: 'absolute', inset: 0, zIndex: 0, background: 'var(--nan-bg, #fff)', display: 'flex', justifyContent: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
        <div style={{ width: '100%', maxWidth: 480, padding: '0 16px', boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', alignItems: 'center', height: 56 }}><span style={{ width: 38, height: 38, borderRadius: 19, background: 'var(--nan-surface2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ChevronLeft size={22} strokeWidth={2.2} /></span></div>
          <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: '-0.03em', margin: '2px 2px 16px' }}>Send</div>
          <Side left="Asset" right="Amount" pill={<>{p.fromIcon}<span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.fromName}</span><ChevronDown size={16} color="var(--nan-text3)" /></>} amount={`${p.fromApprox ? '≈ ' : ''}${p.fromAmount}`} />
          <div style={{ display: 'flex', justifyContent: 'center', height: 0 }}>
            <span style={{ width: 40, height: 40, marginTop: -20, borderRadius: 20, background: 'var(--nan-blue)', color: '#fff', border: '4px solid var(--nan-bg)', boxSizing: 'content-box', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', zIndex: 1 }}><ArrowDownUp size={18} /></span>
          </div>
          <div style={{ height: 8 }} />
          <Side left="Receiver" right="Est. receive" pill={<><BankLogo name={p.toBank || 'Bank'} src={p.logo} size={24} /><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.toBank}</span><ChevronDown size={16} color="var(--nan-text3)" /></>} amount={p.toAmount} />
        </div>
      </div>
      <div onClick={() => { if (!p.paying) p.onClose() }} style={{ position: 'absolute', inset: 0, zIndex: 1, background: 'rgba(9,11,16,0.5)', backdropFilter: 'blur(3px)', WebkitBackdropFilter: 'blur(3px)' }} />

      {/* Review transaction */}
      <div style={{ position: 'relative', zIndex: 2, marginTop: 'auto', width: '100%', maxWidth: 480, maxHeight: '86dvh', overflowY: 'auto', boxSizing: 'border-box', background: 'var(--nan-bg, #fff)', borderRadius: '28px 28px 0 0', padding: '16px 20px max(18px, env(safe-area-inset-bottom))', boxShadow: '0 -12px 40px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 32 }}>
          <button type="button" onClick={p.onClose} disabled={p.paying} aria-label="Back" className="nan-key"
            style={{ width: 32, height: 32, minHeight: 0, padding: 0, border: 'none', background: 'none', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', cursor: 'pointer', opacity: p.paying ? 0.5 : 1 }}><ChevronLeft size={22} strokeWidth={2} /></button>
          <button type="button" onClick={p.onClose} disabled={p.paying} className="nan-key"
            style={{ border: 'none', background: 'none', color: 'var(--nan-text2)', fontFamily: SANS, fontSize: 14, fontWeight: 500, cursor: 'pointer', padding: 0, opacity: p.paying ? 0.5 : 1 }}>Cancel</button>
        </div>

        <div style={{ fontSize: 15.5, fontWeight: 600, letterSpacing: '-0.01em', marginTop: 14 }}>Review transaction</div>
        <div style={{ fontSize: 13, color: 'var(--nan-text3)', marginTop: 14 }}>Amount they receive</div>
        <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.15, fontVariantNumeric: 'tabular-nums', marginTop: 6, overflowWrap: 'anywhere' }}>₦{p.toAmount}</div>

        <div style={{ marginTop: 14 }}>
          {p.rows.map(r => (
            <div key={r.k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', fontSize: 14 }}>
              <span style={{ color: 'var(--nan-text3)' }}>{r.k}</span>
              <span style={{ fontWeight: 600, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.v}</span>
            </div>
          ))}
        </div>

        {/* The route: who pays, who gets it */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, padding: '14px 16px', borderRadius: 16, background: 'var(--nan-surface2)' }}>
          {p.fromIcon}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.fromName}</div>
            <div style={{ ...small, marginTop: 2 }}>{p.fromCode}</div>
          </div>
          <span aria-hidden style={{ width: 24, height: 24, borderRadius: 7, border: '1px solid var(--nan-bdr2)', color: 'var(--nan-text2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><ChevronRight size={14} /></span>
          <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.toBank}</div>
            <div style={{ ...small, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.toWho} ••{p.toLast4}</div>
          </div>
          <BankLogo name={p.toBank || 'Bank'} src={p.logo} size={30} />
        </div>

        {p.pin && <div style={{ marginTop: 10 }}>{p.pin}</div>}
        {p.error && <div role="alert" style={{ fontSize: 13, lineHeight: 1.4, color: '#EF4444', margin: '10px 2px 0' }}>{p.error}</div>}
        {p.paying && (
          <div role="status" style={{ fontSize: 13.5, color: 'var(--nan-text2)', textAlign: 'center', marginTop: 12 }}>
            <Loader2 size={14} style={{ verticalAlign: -2, marginRight: 6, animation: 'spin 1s linear infinite' }} />{p.progress || 'Paying the bank…'}
          </div>
        )}

        <button type="button" onClick={p.onPay} disabled={p.disabled} className="nan-key"
          style={{ display: 'block', width: '100%', height: 56, minHeight: 0, margin: '20px 0 4px', borderRadius: 28, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: SANS, fontSize: 16, fontWeight: 600, cursor: p.disabled ? 'default' : 'pointer', opacity: p.disabled ? 0.5 : 1, boxShadow: p.disabled ? 'none' : '0 10px 22px rgba(18,89,245,0.26)' }}>
          {p.paying ? 'Sending…' : p.payLabel}
        </button>
      </div>
      {p.paying && <SendingScreen detail={`${p.toAmount} to ${p.toWho}`} note={p.progress} />}
    </div>,
    document.body,
  )
}
