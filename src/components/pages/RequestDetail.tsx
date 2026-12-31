/**
 * RequestDetail - the screen after a payment request is created. Small on purpose: the amount, the pay link and the ways to send it
 * all fit on one phone screen with no scrolling. Sharing shows the real app logos in one row.
 */
import { useMemo } from 'react'
import { Copy, Download, Pencil, Printer, MoreHorizontal, CheckCircle2, X } from 'lucide-react'
import { toast } from 'sonner'
import type { Invoice } from '../../store/appStore'
import { downloadInvoicePdf, invoicePaymentLink, invoiceShareOptions, printInvoice } from '../../lib/invoice-pdf'
import { getShareItems, shareLink } from '../../lib/share-sheet'

const F = "'DM Sans', -apple-system, sans-serif"

export interface RequestTheme {
  surf: string; surf2: string; bdr: string; blue: string; text: string; t2: string; t3: string; green: string; red: string
  statusLabel: string
}

const fmtDate = (iso?: string) => {
  if (!iso) return '-'
  try { return new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }) } catch { return iso }
}

export function RequestDetail({ inv, theme: t, localApprox, onUpdate, onEdit }: {
  inv: Invoice
  theme: RequestTheme
  localApprox?: string
  onUpdate: (patch: Partial<Invoice>) => void
  onEdit: () => void
}) {
  const link = invoicePaymentLink(inv)
  const open = ['sent', 'viewed', 'partially_paid', 'overdue'].includes(inv.status)
  const who = (inv.customerName || 'Customer').trim()
  const amountStr = inv.total.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const opts = useMemo(() => invoiceShareOptions(inv), [inv])
  const items = getShareItems(opts)
  const inline = items.filter(i => ['WhatsApp', 'Telegram', 'X', 'Facebook', 'Email'].includes(i.label))

  const copyLink = () => { navigator.clipboard.writeText(link).then(() => toast.success('Pay link copied')).catch(() => toast.error('Copy failed')) }
  const small = (extra?: React.CSSProperties): React.CSSProperties => ({
    flex: 1, minHeight: 44, border: `1px solid ${t.bdr}`, background: t.surf, color: t.t2, borderRadius: 14, fontFamily: F, fontSize: 12, fontWeight: 600,
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, cursor: 'pointer', ...extra,
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontFamily: F }}>
      {/* Amount */}
      <div style={{ background: t.surf, border: `1px solid ${t.bdr}`, borderRadius: 20, padding: '14px 16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 34, height: 34, borderRadius: 11, flexShrink: 0, background: t.surf2, color: t.blue, fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{who[0]?.toUpperCase() ?? '?'}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10.5, fontWeight: 600, color: t.t3, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Requesting from</div>
            <div style={{ fontSize: 14.5, fontWeight: 600, color: t.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{who}</div>
          </div>
          <span style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px', borderRadius: 999, background: t.surf2, color: t.t2, fontSize: 12, fontWeight: 600 }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: inv.status === 'paid' ? t.green : inv.status === 'overdue' ? t.red : t.blue }} />{t.statusLabel}
          </span>
        </div>
        <div style={{ marginTop: 10, display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 'clamp(28px, 9vw, 34px)', fontWeight: 600, color: t.text, letterSpacing: '-0.03em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums' }}>{amountStr}</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: t.t3 }}>{inv.currency}</span>
          {localApprox && <span style={{ fontSize: 12, color: t.t3 }}>{localApprox}</span>}
        </div>
        <div style={{ marginTop: 8, fontSize: 12, color: t.t3, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span>Due {fmtDate(inv.dueDate)}</span>
          {inv.notes && <><span aria-hidden>·</span><span style={{ color: t.t2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>{inv.notes}</span></>}
        </div>
      </div>

      {/* Pay link */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(37,99,235,0.06)', border: '1px solid rgba(37,99,235,0.14)', borderRadius: 16, padding: '8px 8px 8px 14px' }}>
        <div style={{ flex: 1, minWidth: 0, fontSize: 12, color: t.t2, fontFamily: 'var(--nan-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{link}</div>
        <button onClick={copyLink} style={{ flexShrink: 0, minHeight: 44, padding: '0 14px', background: t.blue, color: '#fff', border: 'none', borderRadius: 12, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Copy size={14} aria-hidden /> Copy
        </button>
      </div>

      {/* Share with real app logos */}
      {open && (
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: t.t3, margin: '2px 2px 8px' }}>Send it to them {'\u{1F4E4}'}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 4 }}>
            {inline.map(it => (
              <button key={it.label} onClick={it.run} aria-label={`Share on ${it.label}`} style={{ flex: 1, minHeight: 64, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: F, color: t.t2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 44, height: 44, borderRadius: 22, background: it.color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{it.mark}</span>
                <span style={{ fontSize: 11, fontWeight: 600 }}>{it.label}</span>
              </button>
            ))}
            <button onClick={() => { void shareLink(opts) }} aria-label="More ways to share" style={{ flex: 1, minHeight: 64, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: F, color: t.t2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 44, height: 44, borderRadius: 22, background: t.surf2, color: t.text, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><MoreHorizontal size={22} aria-hidden /></span>
              <span style={{ fontSize: 11, fontWeight: 600 }}>More</span>
            </button>
          </div>
        </div>
      )}

      {/* Actions */}
      <div style={{ display: 'flex', gap: 8 }}>
        {inv.status === 'draft' && (
          <button onClick={() => onUpdate({ status: 'sent' })} style={small({ background: t.blue, color: '#fff', border: 'none' })}>Mark as sent</button>
        )}
        {['sent', 'viewed', 'overdue'].includes(inv.status) && (
          <button onClick={() => onUpdate({ status: 'paid', amountPaid: inv.total, amountDue: 0 })} style={small({ background: t.blue, color: '#fff', border: 'none' })}><CheckCircle2 size={15} aria-hidden /> Mark paid</button>
        )}
        {inv.status !== 'cancelled' && inv.status !== 'paid' && (
          <button onClick={() => onUpdate({ status: 'cancelled' })} style={small()}><X size={15} aria-hidden /> Cancel</button>
        )}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={() => downloadInvoicePdf(inv)} style={small()}><Download size={14} aria-hidden /> PDF</button>
        <button onClick={() => printInvoice(inv)} style={small()}><Printer size={14} aria-hidden /> Print</button>
        <button onClick={onEdit} style={small()}><Pencil size={14} aria-hidden /> Edit</button>
      </div>
    </div>
  )
}
