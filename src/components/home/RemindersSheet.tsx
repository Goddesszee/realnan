import { toast } from 'sonner'
import { Copy, MessageCircle } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { Invoice } from '../../store/appStore'
import { invoicePaymentLink } from '../../lib/invoice-pdf'
import { invoiceChaseText, isInvoiceOverdue, shareOnWhatsApp } from '../../lib/whatsapp'
import { AccountsSheet } from './AccountsSheet'
import { F, NUM, ellipsis } from './shared'

const OPEN = new Set(['sent', 'viewed', 'partially_paid', 'overdue'])
const DAY = 86_400_000

/** Unpaid invoices that are overdue or fall due within three days, most overdue first. */
export function invoicesNeedingReminder(invoices: Invoice[], now = Date.now()): Invoice[] {
  return invoices
    .filter(i => i.workspace === 'business' && OPEN.has(i.status) && i.amountDue > 0 && (isInvoiceOverdue(i) || new Date(i.dueDate).getTime() - now <= 3 * DAY))
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
}

function dueText(i: Invoice): string {
  const days = Math.round((new Date(i.dueDate).getTime() - Date.now()) / DAY)
  if (!Number.isFinite(days)) return 'Unpaid'
  if (days < 0) return `Overdue by ${-days} ${days === -1 ? 'day' : 'days'}`
  return days === 0 ? 'Due today' : `Due in ${days} ${days === 1 ? 'day' : 'days'}`
}

/** Invoices that need a nudge, each with a ready-made message to send. */
export function RemindersSheet({ C, invoices, onClose }: { C: NanTheme; invoices: Invoice[]; onClose: () => void }) {
  const list = invoicesNeedingReminder(invoices)
  const text = (i: Invoice) => invoiceChaseText(i, invoicePaymentLink(i))
  const copy = (i: Invoice) => { navigator.clipboard.writeText(text(i)).then(() => toast.success('Reminder copied')).catch(() => toast.error('Could not copy')) }
  const btn = { flex: 1, height: 42, borderRadius: 21, border: 'none', fontFamily: F, fontSize: 13.5, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, cursor: 'pointer' } as const
  return (
    <AccountsSheet C={C} title="Payment reminders" onClose={onClose}>
      <div style={{ fontFamily: F }}>
        <div style={{ fontSize: 13.5, color: C.t2, marginBottom: 12 }}>Invoices that are overdue or due within three days. Send each customer a friendly nudge with the pay link.</div>
        {list.length === 0 && <div style={{ padding: 18, textAlign: 'center', fontSize: 14, color: C.t2 }}>Nothing to chase. Every open invoice has time left.</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {list.map(i => (
            <div key={i.id} style={{ padding: 14, borderRadius: 18, border: `1px solid ${C.bdr}`, background: C.surf }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text, ...ellipsis }}>{i.customerName || i.number}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: isInvoiceOverdue(i) ? C.red : C.gold }}>{dueText(i)} · {i.number}</span>
                </span>
                <span style={{ fontSize: 14.5, fontWeight: 600, color: C.text, flexShrink: 0, ...NUM }}>{i.amountDue.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {i.currency}</span>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button onClick={() => shareOnWhatsApp(text(i))} style={{ ...btn, background: C.blue, color: '#fff' }}><MessageCircle size={16} /> WhatsApp</button>
                <button onClick={() => copy(i)} style={{ ...btn, background: C.surf2, color: C.text }}><Copy size={15} /> Copy</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AccountsSheet>
  )
}
