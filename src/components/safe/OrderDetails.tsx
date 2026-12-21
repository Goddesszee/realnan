import { useEffect, type ReactNode } from 'react'
import { ArrowLeft, Copy, Info } from 'lucide-react'
import { toast } from 'sonner'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox, shortName } from '../home/shared'
import { CANCEL_WINDOW_S, REFUND_AFTER_DISPUTE_S, RELEASE_AFTER_S, money, orderRef, type ChainOrder } from '../../lib/escrow'
import { fmtDate, orderTimeline, type Role, type StatusInfo } from '../../lib/escrow-ui'
import { StatusPill, Timeline } from './kit'

interface Props {
  C: NanTheme
  order: ChainOrder
  note?: string
  role: Role
  status: StatusInfo
  onClose: () => void
  /** Notes for this order, then the buttons the person may use right now. */
  notices?: ReactNode
  actions?: ReactNode
  /** Extra content about the other side, such as the seller's track record. */
  party?: ReactNode
}

const days = (s: number) => Math.ceil(s / 86400)

/** One order in full: amounts, the escrow timeline built from the chain, who is involved, and the rules. */
export function OrderDetails({ C, order, note, role, status, onClose, notices, actions, party }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const id = order.id
  const payout = order.amount - order.fee
  const copy = (v: string, what: string) => { navigator.clipboard.writeText(v).then(() => toast.success(`${what} copied`)).catch(() => toast.error('Could not copy')) }
  const kv = (k: string, v: string, mono = false) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '11px 0', fontSize: 14, borderTop: `1px solid ${C.bdr}` }}>
      <span style={{ color: C.t2 }}>{k}</span>
      <span style={{ color: C.text, fontWeight: 600, textAlign: 'right', fontVariantNumeric: 'tabular-nums', ...(mono ? { fontFamily: "'JetBrains Mono', Menlo, monospace", fontSize: 13 } : {}) }}>{v}</span>
    </div>
  )

  return (
    <div role="dialog" aria-modal="true" aria-label={`Order ${orderRef(id)}`} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000, background: C.bg, fontFamily: F, overflowY: 'auto' }}>
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: '16px 16px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <button onClick={onClose} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, color: C.text, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}><ArrowLeft size={18} /></button>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800, letterSpacing: '-0.03em', color: C.text }}>Order details</h1>
            <div style={{ fontSize: 12.5, color: C.t3, marginTop: 1 }}>{orderRef(id)}</div>
          </div>
        </div>

        <section style={{ ...cardBox(C), padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <StatusPill C={C} label={status.label} tone={status.tone} />
            <span style={{ fontSize: 12.5, color: C.t3 }}>{fmtDate(order.createdAt)}</span>
          </div>
          <div style={{ marginTop: 14, fontSize: 34, fontWeight: 700, letterSpacing: '-0.03em', color: C.text, fontVariantNumeric: 'tabular-nums' }}>${money(order.amount)}</div>
          <div style={{ fontSize: 14, color: C.t2, marginTop: 2 }}>{note || 'USDC payment into escrow'}</div>
          {status.next && <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 14, background: C.surf2, fontSize: 13.5, color: C.text, lineHeight: 1.5 }}>{status.next}</div>}
          {notices}
          {actions && <div style={{ marginTop: 16 }}>{actions}</div>}
        </section>

        <section style={{ ...cardBox(C), padding: '18px 20px' }}>
          <h2 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 700, color: C.text }}>Escrow timeline</h2>
          <Timeline C={C} steps={orderTimeline(order)} />
        </section>

        <section style={{ ...cardBox(C), padding: '14px 20px 6px' }}>
          <h2 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 700, color: C.text }}>Payment</h2>
          {kv('Amount paid', `$${money(order.amount)}`)}
          {kv(`Platform fee`, `$${money(order.fee)}`)}
          {kv(role === 'buyer' ? 'Seller receives' : 'Seller payout', `$${money(payout)}`)}
          {kv('Buyer', shortName(order.buyer), true)}
          {kv('Seller', shortName(order.merchant), true)}
          {kv('Reference', orderRef(id), true)}
          <button onClick={() => copy(orderRef(id), 'Reference')} style={{ margin: '4px 0 10px', minHeight: 40, padding: 0, background: 'none', border: 'none', color: C.blue, fontFamily: F, fontSize: 13.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><Copy size={14} /> Copy reference</button>
          {party && <div style={{ padding: '4px 0 14px' }}>{party}</div>}
        </section>

        <section style={{ ...cardBox(C), padding: '18px 20px' }}>
          <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700, color: C.text, display: 'flex', alignItems: 'center', gap: 8 }}><Info size={17} color={C.blue} /> How payment is released</h2>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, color: C.t2, lineHeight: 1.65 }}>
            <li>The buyer pays into escrow. The seller cannot spend the money yet.</li>
            <li>The buyer can cancel for a full refund within {Math.round(CANCEL_WINDOW_S / 3600)} hour of paying.</li>
            <li>When the buyer taps <strong style={{ color: C.text }}>I got my item</strong>, the seller is paid right away.</li>
            <li>If nobody reports a problem, the seller can be paid automatically after {days(RELEASE_AFTER_S)} days.</li>
            <li>If the buyer reports a problem, the money stays held while NAN reviews it and pays the right person.</li>
            <li>If there is no decision, the buyer can claim a refund after {days(REFUND_AFTER_DISPUTE_S)} days.</li>
          </ul>
        </section>
      </div>
    </div>
  )
}
