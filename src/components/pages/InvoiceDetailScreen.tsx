/**
 * InvoiceDetailScreen - one invoice or payment request on a single calm screen: who owes what, when, and the two things to do next
 * (share the link, mark it paid). Everything else (edit, PDF, print, cancel, delete) sits behind the three dots.
 * It covers the whole screen, bottom bar included. Longer invoices (line items, payments) scroll under the amount.
 */
import { useState, type ReactNode } from 'react'
import { ChevronLeft, MoreHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import type { Invoice } from '../../store/appStore'
import { downloadInvoicePdf, invoicePaymentLink, printInvoice, shareInvoice } from '../../lib/invoice-pdf'
import { useVisibleViewport } from './InvoiceStepFlow'

const F = "var(--nan-font, 'DM Sans', -apple-system, sans-serif)"
const BLUE = '#2563EB'
const TEXT = '#0A0F24'
const MUTED = '#525C74'
const LINE = '#E3E8F4'
const PALE = '#F4F7FD'

const long = (iso?: string) => {
  if (!iso) return ''
  try { return new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }) } catch { return iso }
}
const money = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** The pill under the amount: where this one stands. Pure, so it can be tested. */
export function statusPill(inv: Pick<Invoice, 'status' | 'dueDate' | 'amountDue' | 'currency'>): { text: string; bg: string; color: string } {
  const due = long(inv.dueDate)
  switch (inv.status) {
    case 'paid': return { text: 'Paid', bg: '#E8F7EE', color: '#15803D' }
    case 'cancelled': return { text: 'Cancelled', bg: '#F1F3F8', color: MUTED }
    case 'draft': return { text: due ? `Draft · due ${due}` : 'Draft', bg: '#F1F3F8', color: MUTED }
    case 'overdue': return { text: due ? `Overdue · was due ${due}` : 'Overdue', bg: '#FEECEC', color: '#DC2626' }
    case 'partially_paid': return { text: `Partly paid · ${money(inv.amountDue)} ${inv.currency} left`, bg: '#FFF4E0', color: '#B45309' }
    default: return { text: due ? `Waiting · due ${due}` : 'Waiting', bg: '#EEF4FF', color: '#1D4ED8' }
  }
}

export function InvoiceDetailScreen({ inv, approx, extra, onBack, onUpdate, onEdit, onDelete }: {
  inv: Invoice
  /** "≈ ₦277,598" in the person's own currency, when a rate is known. */
  approx?: string | null
  /** Line items, payments and the like, shown under the amount. */
  extra?: ReactNode
  onBack: () => void
  onUpdate: (patch: Partial<Invoice>) => void
  onEdit: () => void
  onDelete: () => void
}) {
  const vp = useVisibleViewport()
  const [menu, setMenu] = useState(false)
  const [sure, setSure] = useState(false)
  const link = invoicePaymentLink(inv)
  const open = ['sent', 'viewed', 'partially_paid', 'overdue'].includes(inv.status)
  const who = (inv.customerName || 'Customer').trim()
  const pill = statusPill(inv)
  const amountStr = money(inv.status === 'paid' ? inv.total : (inv.amountDue > 0 ? inv.amountDue : inv.total))
  const size = amountStr.length <= 6 ? 76 : amountStr.length <= 9 ? 60 : 46
  const lead = inv.status === 'paid' ? `${who} paid you` : inv.status === 'cancelled' ? `Request to ${who}` : `${who} owes you`
  const about = approx ? `${inv.currency} · about ${approx.replace(/^≈\s*/, '')}` : inv.currency
  const note = inv.notes?.trim()
  const shownLink = link.replace(/^https?:\/\//, '')

  const copy = () => { navigator.clipboard.writeText(link).then(() => toast.success('Pay link copied')).catch(() => toast.error('Copy failed')) }
  const close = () => { setMenu(false); setSure(false) }
  const item = (label: string, run: () => void, color: string = TEXT) => (
    <button key={label} role="menuitem" onClick={() => { run(); close() }}
      style={{ width: '100%', minHeight: 48, padding: '0 16px', border: 'none', borderBottom: `1px solid ${LINE}`, background: 'none', color, fontFamily: F, fontSize: 15, textAlign: 'left', cursor: 'pointer' }}>{label}</button>
  )

  return (
    <div style={{ position: 'fixed', left: 'var(--nan-desk-left, 0px)', right: 0, zIndex: 1400, background: '#FFFFFF', color: TEXT, fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center',
      top: vp ? `calc(var(--nan-desk-top, 0px) + ${vp.top}px)` : 'var(--nan-desk-top, 0px)',
      ...(vp ? { height: `calc(${vp.height}px - var(--nan-desk-top, 0px))` } : { bottom: 0 }) }}>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: '0 24px' }}>
        {/* Header */}
        <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: '64px 1fr 64px', alignItems: 'center', minHeight: 64, paddingTop: 'max(8px, env(safe-area-inset-top, 0px))', flexShrink: 0 }}>
          <button type="button" onClick={onBack} aria-label="Back" style={{ width: 44, height: 44, marginLeft: -12, padding: 0, border: 'none', background: 'none', color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <ChevronLeft size={26} strokeWidth={2.2} />
          </button>
          <div style={{ textAlign: 'center', fontSize: 17, fontWeight: 600, color: MUTED, letterSpacing: '0.01em', fontVariantNumeric: 'tabular-nums' }}>{inv.number}</div>
          <button type="button" onClick={() => setMenu(m => !m)} aria-label="More options" aria-haspopup="menu" aria-expanded={menu}
            style={{ justifySelf: 'end', width: 44, height: 44, marginRight: -10, padding: 0, border: 'none', background: 'none', color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <MoreHorizontal size={26} strokeWidth={3} aria-hidden />
          </button>
          {menu && (
            <>
              <button aria-label="Close menu" onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 1, border: 'none', background: 'transparent', padding: 0, cursor: 'default' }} />
              <div role="menu" style={{ position: 'absolute', right: 0, top: 'calc(100% - 8px)', zIndex: 2, minWidth: 210, borderRadius: 16, background: '#fff', border: `1px solid ${LINE}`, boxShadow: '0 10px 28px rgba(16,24,40,0.16)', overflow: 'hidden' }}>
                {item('Edit', onEdit)}
                {item('Download PDF', () => downloadInvoicePdf(inv))}
                {item('Print', () => printInvoice(inv))}
                {open && item('Cancel request', () => onUpdate({ status: 'cancelled' }))}
                {!sure
                  ? <button role="menuitem" onClick={() => setSure(true)} style={{ width: '100%', minHeight: 48, padding: '0 16px', border: 'none', background: 'none', color: '#DC2626', fontFamily: F, fontSize: 15, textAlign: 'left', cursor: 'pointer' }}>Delete</button>
                  : <button role="menuitem" onClick={() => { close(); onDelete() }} style={{ width: '100%', minHeight: 48, padding: '0 16px', border: 'none', background: '#FEECEC', color: '#DC2626', fontFamily: F, fontSize: 15, fontWeight: 600, textAlign: 'left', cursor: 'pointer' }}>Tap again to delete</button>}
              </div>
            </>
          )}
        </div>

        {/* One scrolling page: who owes what, then the extras, then the next steps. When it is short, the next steps rest at the bottom. */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'none' }}>
          <div style={{ minHeight: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: extra ? 'flex-start' : 'center', padding: extra ? '4px 0 20px' : '8px 0 24px', textAlign: 'center' }}>
              <span aria-hidden style={{ width: 'clamp(52px, 8dvh, 64px)', height: 'clamp(52px, 8dvh, 64px)', borderRadius: '50%', background: '#E8EFFD', color: '#1D4ED8', fontSize: 26, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{who[0]?.toUpperCase() ?? '?'}</span>
              <div style={{ marginTop: 12, fontSize: 17, color: MUTED, maxWidth: '100%', overflowWrap: 'anywhere' }}>{lead}</div>
              <div aria-label={`Amount ${amountStr} ${inv.currency}`} style={{ marginTop: 6, maxWidth: '100%', fontSize: `min(${size}px, 9dvh)`, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{amountStr}</div>
              <div style={{ marginTop: 8, fontSize: 17, color: MUTED }}>{about}</div>
              <div style={{ marginTop: 16, padding: '10px 18px', borderRadius: 22, background: pill.bg, color: pill.color, fontSize: 16, fontWeight: 700, maxWidth: '100%' }}>{pill.text}</div>
              {note && <div style={{ marginTop: 12, fontSize: 16, color: MUTED, maxWidth: '100%', overflowWrap: 'anywhere' }}>For {note.charAt(0).toLowerCase() + note.slice(1)}</div>}
              {extra && <div style={{ width: '100%', marginTop: 22, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 12 }}>{extra}</div>}
            </div>

            {/* Next steps */}
            <div style={{ flexShrink: 0, padding: '8px 0 calc(8px + env(safe-area-inset-bottom, 0px))' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 58, padding: '0 16px 0 18px', borderRadius: 20, background: PALE }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 15, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shownLink}</span>
                <button type="button" onClick={copy} style={{ minWidth: 44, minHeight: 44, padding: 0, border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>Copy</button>
              </div>
              <button type="button" onClick={() => { void shareInvoice(inv) }}
                style={{ width: '100%', height: 57, marginTop: 12, borderRadius: 29, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 17, fontWeight: 600, cursor: 'pointer' }}>Share link</button>
              <div style={{ minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {inv.status === 'draft' && <button type="button" onClick={() => onUpdate({ status: 'sent' })} style={{ minHeight: 44, padding: '0 16px', border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>Mark as sent</button>}
                {open && <button type="button" onClick={() => onUpdate({ status: 'paid', amountPaid: inv.total, amountDue: 0 })} style={{ minHeight: 44, padding: '0 16px', border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>Mark as paid</button>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
