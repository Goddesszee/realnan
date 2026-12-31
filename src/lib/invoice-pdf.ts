/**
 * NAN Invoice HTML/PDF builder.
 * Generates a presentation-ready HTML document that the browser can print as PDF.
 * Used by InvoicePage (download, print, share) and InvoicePayPage (preview).
 */
import type { Invoice } from '../store/appStore'
import { shareLink } from './share-sheet'

function fmt(n: number, currency = 'USDC') {
  return `${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
}

function fmtDate(iso: string) {
  try { return new Date(iso).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' }) }
  catch { return iso }
}

const STATUS_STYLES: Record<string, { bg: string; color: string }> = {
  draft:          { bg: '#F3F4F6', color: '#374151' },
  sent:           { bg: '#EFF6FF', color: '#1259F5' },
  viewed:         { bg: '#F0FDF4', color: '#15803D' },
  partially_paid: { bg: '#FFFBEB', color: '#B45309' },
  paid:           { bg: '#DCFCE7', color: '#15803D' },
  overdue:        { bg: '#FEF2F2', color: '#EF4444' },
  cancelled:      { bg: '#F3F4F6', color: '#9CA3AF' },
}

/** Turns every text value into harmless text. An invoice can be saved by one person and opened by another, so nothing in it may become page markup. */
function escDeep<T>(v: T): T {
  if (typeof v === 'string') return v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;') as unknown as T
  if (Array.isArray(v)) return v.map(escDeep) as unknown as T
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, escDeep(x)])) as T
  return v
}

export function buildInvoiceHtml(invoice: Invoice): string {
  const inv = escDeep(invoice)
  const isQuick = (inv as Invoice & { mode?: string }).mode === 'quick'
  const docTitle = isQuick ? 'PAYMENT REQUEST' : 'INVOICE'
  const ss = STATUS_STYLES[inv.status] ?? STATUS_STYLES.draft
  const statusLabel = inv.status.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())
  const payLink = invoicePaymentLink(inv)

  const itemRows = inv.items.map((item, i) => {
    const gross   = item.quantity * item.unitPrice
    const disc    = gross * ((item.discount ?? 0) / 100)
    const after   = gross - disc
    const tax     = after * ((item.tax ?? 0) / 100)
    const lineTotal = after + tax
    return `
      <tr style="background:${i % 2 === 0 ? '#fff' : '#F9FAFB'};">
        <td style="padding:10px 16px;font-size:13px;color:#111827;vertical-align:top;">
          <div style="font-weight:600;">${item.name}</div>
          ${item.description ? `<div style="font-size:11px;color:#6B7280;margin-top:2px;">${item.description}</div>` : ''}
        </td>
        <td style="padding:10px 16px;font-size:13px;color:#374151;text-align:right;white-space:nowrap;">${item.quantity}</td>
        <td style="padding:10px 16px;font-size:13px;color:#374151;text-align:right;white-space:nowrap;">${fmt(item.unitPrice, inv.currency)}</td>
        ${item.discount ? `<td style="padding:10px 16px;font-size:13px;color:#B45309;text-align:right;white-space:nowrap;">−${item.discount}%</td>` : `<td style="padding:10px 16px;font-size:13px;color:#9CA3AF;text-align:right;">-</td>`}
        ${item.tax ? `<td style="padding:10px 16px;font-size:13px;color:#374151;text-align:right;white-space:nowrap;">${item.tax}%</td>` : `<td style="padding:10px 16px;font-size:13px;color:#9CA3AF;text-align:right;">-</td>`}
        <td style="padding:10px 16px;font-size:13px;font-weight:600;color:#111827;text-align:right;white-space:nowrap;">${fmt(lineTotal, inv.currency)}</td>
      </tr>`
  }).join('')

  const paymentRows = inv.payments.length > 0 ? inv.payments.map(p => `
    <tr>
      <td style="padding:8px 16px;font-size:12px;color:#374151;">${fmtDate(p.date)}</td>
      <td style="padding:8px 16px;font-size:12px;color:#374151;">${p.note ?? 'Payment received'}</td>
      <td style="padding:8px 16px;font-size:12px;font-weight:600;color:#15803D;text-align:right;">${fmt(p.amount, inv.currency)}</td>
      <td style="padding:8px 16px;font-size:11px;color:#9CA3AF;font-family:monospace;">${p.txHash ? `${p.txHash.slice(0,10)}…${p.txHash.slice(-4)}` : '-'}</td>
    </tr>`).join('') : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Nαn ${docTitle} ${inv.number}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');
    *{box-sizing:border-box;margin:0;padding:0}
    html{-webkit-text-size-adjust:100%}
    body{background:#F3F5F9;font-family:'DM Sans',-apple-system,sans-serif;padding:32px 16px;color:#111827;}
    .page{background:#fff;border-radius:12px;box-shadow:0 1px 12px rgba(0,0,0,0.08);max-width:860px;margin:0 auto;overflow:hidden;}
    table{border-collapse:collapse;width:100%;}
    th{background:#F9FAFB;padding:10px 16px;font-size:11px;font-weight:600;color:#6B7280;text-transform:uppercase;letter-spacing:0.06em;text-align:left;border-bottom:1px solid #E5E7EB;}
    th.right{text-align:right;}
    td{border-bottom:1px solid #F3F4F6;}
    @media(max-width:600px){
      body{padding:12px 4px;}
      .hide-mobile{display:none!important;}
      .page{border-radius:8px;}
    }
    @media print{
      body{background:#fff;padding:0;}
      .page{box-shadow:none;border-radius:0;}
      .no-print{display:none!important;}
      @page{margin:15mm 12mm;}
    }
  </style>
</head>
<body>
<div class="page">

  <!-- ① Header -->
  <div style="background:#1259F5;padding:28px 32px 24px;">
    <div style="display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:16px;">
      <!-- Logo + business -->
      <div>
        <div style="display:inline-flex;align-items:center;gap:10px;margin-bottom:14px;">
          <div style="width:38px;height:38px;border-radius:9px;background:rgba(255,255,255,0.15);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 324 480" width="16" height="24">
              <path d="M255,0 L84,167 L71,163 L0,97 L0,378 L246,132 L255,110 Z" fill="#fff"/>
              <path d="M69,480 L240,313 L253,317 L324,383 L324,102 L78,348 L69,370 Z" fill="#fff"/>
            </svg>
          </div>
          <span style="font-size:18px;font-weight:600;color:#fff;letter-spacing:-0.01em;">Nαn</span>
        </div>
        <div style="font-size:18px;font-weight:600;color:#fff;margin-bottom:4px;">${inv.businessName}</div>
        ${inv.businessAddress ? `<div style="font-size:12px;color:rgba(255,255,255,0.7);line-height:1.5;">${inv.businessAddress.replace(/\n/g,'<br>')}</div>` : ''}
        ${inv.businessEmail ? `<div style="font-size:12px;color:rgba(255,255,255,0.65);margin-top:2px;">${inv.businessEmail}</div>` : ''}
        ${inv.businessPhone ? `<div style="font-size:12px;color:rgba(255,255,255,0.65);">${inv.businessPhone}</div>` : ''}
      </div>
      <!-- Invoice title + status -->
      <div style="text-align:right;">
        <div style="font-size:28px;font-weight:600;color:#fff;letter-spacing:-0.03em;margin-bottom:6px;">${docTitle}</div>
        <div style="font-size:14px;font-weight:600;color:rgba(255,255,255,0.7);margin-bottom:10px;">${inv.number}</div>
        <span style="display:inline-block;background:${ss.bg};color:${ss.color};border-radius:20px;padding:4px 14px;font-size:12px;font-weight:600;">${statusLabel}</span>
      </div>
    </div>
  </div>

  <!-- ② Bill-to + dates -->
  <div style="display:flex;flex-wrap:wrap;gap:0;border-bottom:1px solid #E5E7EB;">
    <div style="flex:1;min-width:180px;padding:20px 32px;border-right:1px solid #E5E7EB;">
      <div style="font-size:10px;font-weight:600;color:#9CA3AF;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">${isQuick ? 'Request To' : 'Bill To'}</div>
      <div style="font-size:15px;font-weight:600;color:#111827;margin-bottom:3px;">${inv.customerName}</div>
      ${inv.customerEmail ? `<div style="font-size:12px;color:#6B7280;">${inv.customerEmail}</div>` : ''}
      ${inv.customerPhone ? `<div style="font-size:12px;color:#6B7280;">${inv.customerPhone}</div>` : ''}
      ${inv.customerAddress ? `<div style="font-size:12px;color:#6B7280;margin-top:2px;line-height:1.5;">${inv.customerAddress.replace(/\n/g,'<br>')}</div>` : ''}
    </div>
    <div style="flex:1;min-width:140px;padding:20px 24px;border-right:1px solid #E5E7EB;">
      <div style="font-size:10px;font-weight:600;color:#9CA3AF;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">Issue Date</div>
      <div style="font-size:14px;font-weight:600;color:#111827;">${fmtDate(inv.issueDate)}</div>
    </div>
    <div style="flex:1;min-width:140px;padding:20px 24px;border-right:1px solid #E5E7EB;">
      <div style="font-size:10px;font-weight:600;color:#9CA3AF;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">Due Date</div>
      <div style="font-size:14px;font-weight:600;color:${inv.status === 'overdue' ? '#EF4444' : '#111827'};">${fmtDate(inv.dueDate)}</div>
    </div>
    <div style="flex:1;min-width:140px;padding:20px 24px;">
      <div style="font-size:10px;font-weight:600;color:#9CA3AF;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">Amount Due</div>
      <div style="font-size:20px;font-weight:600;color:${inv.amountDue > 0 ? 'var(--nan-blue)' : '#15803D'};letter-spacing:-0.03em;">${fmt(inv.amountDue, inv.currency)}</div>
    </div>
  </div>

  <!-- ③ Line items (full invoices only) -->
  ${!isQuick ? `<div style="padding:0;">
    <table>
      <thead>
        <tr>
          <th>Item / Service</th>
          <th class="right">Qty</th>
          <th class="right">Unit Price</th>
          <th class="right">Discount</th>
          <th class="right">Tax</th>
          <th class="right">Total</th>
        </tr>
      </thead>
      <tbody>
        ${itemRows || '<tr><td colspan="6" style="padding:20px;text-align:center;color:#9CA3AF;font-size:13px;">No items</td></tr>'}
      </tbody>
    </table>
  </div>` : ''}

  <!-- ④ Totals -->
  <div style="display:flex;justify-content:flex-end;padding:0 32px 24px;border-bottom:1px solid #E5E7EB;">
    <div style="width:280px;">
      ${inv.subtotal !== inv.total || inv.discountTotal > 0 || inv.taxTotal > 0 ? `
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #F3F4F6;">
        <span style="font-size:13px;color:#6B7280;">Subtotal</span>
        <span style="font-size:13px;font-weight:600;color:#374151;">${fmt(inv.subtotal, inv.currency)}</span>
      </div>` : ''}
      ${inv.discountTotal > 0 ? `
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #F3F4F6;">
        <span style="font-size:13px;color:#B45309;">Discount</span>
        <span style="font-size:13px;font-weight:600;color:#B45309;">−${fmt(inv.discountTotal, inv.currency)}</span>
      </div>` : ''}
      ${inv.taxTotal > 0 ? `
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #F3F4F6;">
        <span style="font-size:13px;color:#6B7280;">Tax</span>
        <span style="font-size:13px;font-weight:600;color:#374151;">${fmt(inv.taxTotal, inv.currency)}</span>
      </div>` : ''}
      <div style="display:flex;justify-content:space-between;padding:12px 0;border-bottom:2px solid #111827;">
        <span style="font-size:15px;font-weight:600;color:#111827;">Total</span>
        <span style="font-size:15px;font-weight:600;color:#111827;">${fmt(inv.total, inv.currency)}</span>
      </div>
      ${inv.amountPaid > 0 ? `
      <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #F3F4F6;">
        <span style="font-size:13px;color:#15803D;">Amount Paid</span>
        <span style="font-size:13px;font-weight:600;color:#15803D;">−${fmt(inv.amountPaid, inv.currency)}</span>
      </div>
      <div style="display:flex;justify-content:space-between;padding:10px 0;background:#EFF6FF;margin-top:2px;border-radius:6px;padding:10px 12px;">
        <span style="font-size:14px;font-weight:600;color:#1259F5;">Balance Due</span>
        <span style="font-size:14px;font-weight:600;color:#1259F5;">${fmt(inv.amountDue, inv.currency)}</span>
      </div>` : ''}
    </div>
  </div>

  <!-- ⑤ Payment history -->
  ${inv.payments.length > 0 ? `
  <div style="padding:20px 32px;border-bottom:1px solid #E5E7EB;">
    <div style="font-size:11px;font-weight:600;color:#9CA3AF;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:12px;">Payment History</div>
    <table>
      <thead>
        <tr>
          <th>Date</th><th>Description</th><th class="right">Amount</th><th>Tx Reference</th>
        </tr>
      </thead>
      <tbody>${paymentRows}</tbody>
    </table>
  </div>` : ''}

  <!-- ⑥ Notes + payment instructions -->
  ${(inv.notes || inv.paymentInstructions || inv.payToAddress) ? `
  <div style="display:flex;flex-wrap:wrap;gap:0;border-bottom:1px solid #E5E7EB;">
    ${inv.notes ? `
    <div style="flex:1;min-width:200px;padding:20px 32px;border-right:1px solid #E5E7EB;">
      <div style="font-size:10px;font-weight:600;color:#9CA3AF;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">Notes</div>
      <div style="font-size:13px;color:#374151;line-height:1.6;white-space:pre-wrap;">${inv.notes}</div>
    </div>` : ''}
    ${(inv.paymentInstructions || inv.payToAddress) ? `
    <div style="flex:1;min-width:200px;padding:20px 32px;">
      <div style="font-size:10px;font-weight:600;color:#9CA3AF;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">Payment Instructions</div>
      ${inv.paymentInstructions ? `<div style="font-size:13px;color:#374151;line-height:1.6;white-space:pre-wrap;margin-bottom:8px;">${inv.paymentInstructions}</div>` : ''}
      ${inv.payToAddress ? `
      <div style="font-size:11px;color:#6B7280;margin-bottom:4px;">Pay to (USDC · Arc):</div>
      <div style="font-size:11px;font-family:monospace;color:#1259F5;word-break:break-all;">${inv.payToAddress}</div>` : ''}
      ${inv.amountDue > 0 ? `
      <div class="no-print" style="margin-top:12px;">
        <a href="${payLink}" style="display:inline-block;background:#1259F5;color:#fff;padding:10px 20px;border-radius:8px;font-size:13px;font-weight:600;text-decoration:none;">Pay ${fmt(inv.amountDue, inv.currency)} →</a>
      </div>` : ''}
    </div>` : ''}
  </div>` : ''}

  <!-- ⑦ Footer -->
  <div style="padding:16px 32px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;background:#F9FAFB;">
    <div style="display:flex;align-items:center;gap:8px;">
      <div style="width:22px;height:22px;border-radius:6px;background:#1259F5;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 324 480" width="9" height="13">
          <path d="M255,0 L84,167 L71,163 L0,97 L0,378 L246,132 L255,110 Z" fill="#fff"/>
          <path d="M69,480 L240,313 L253,317 L324,383 L324,102 L78,348 L69,370 Z" fill="#fff"/>
        </svg>
      </div>
      <span style="font-size:12px;font-weight:600;color:#374151;">Nαn · Powered by Circle &amp; Arc</span>
    </div>
    <div style="text-align:right;">
      <div style="font-size:11px;color:#9CA3AF;">${docTitle} ${inv.number} · Generated ${new Date().toLocaleDateString('en',{year:'numeric',month:'short',day:'numeric'})}</div>
      <div style="font-size:11px;color:#9CA3AF;">nanarc.xyz</div>
    </div>
  </div>

</div>
</body>
</html>`
}

export function downloadInvoicePdf(inv: Invoice) {
  const isQuick = (inv as Invoice & { mode?: string }).mode === 'quick'
  const label   = isQuick ? 'PaymentRequest' : 'Invoice'
  const html = buildInvoiceHtml(inv)
  const blob = new Blob([html], { type: 'text/html' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href = url
  a.download = `NAN_${label}_${inv.number}.html`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 15000)
}

/** Share only the invoice link to other apps (WhatsApp, Telegram, email, ...). */
/** What gets sent when an invoice or request is shared: a title, a friendly line with emoji, and the pay link. */
export function invoiceShareOptions(inv: Invoice): { title: string; text: string; url: string } {
  const isQuick = (inv as Invoice & { mode?: string }).mode === 'quick'
  return {
    title: isQuick ? `Payment Request ${inv.number}` : `Invoice ${inv.number}`,
    text:  `\u{1F4B8} ${inv.businessName || 'Nαn'} sent you ${isQuick ? 'a payment request' : 'an invoice'} for ${fmt(inv.total, inv.currency)}. Pay securely here \u{1F449}`,
    url:   invoicePaymentLink(inv),
  }
}

export async function shareInvoice(inv: Invoice): Promise<void> {
  await shareLink(invoiceShareOptions(inv))
}

/** Print via a hidden iframe (works on phones where window.open + close is blocked). */
export function printHtml(html: string) {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;'
  frame.srcdoc = html
  frame.onload = () => {
    setTimeout(() => {
      try { frame.contentWindow?.focus(); frame.contentWindow?.print() } catch { /* ignore */ }
      setTimeout(() => frame.remove(), 60000)
    }, 300)
  }
  document.body.appendChild(frame)
}

export function printInvoice(inv: Invoice) {
  printHtml(buildInvoiceHtml(inv))
}

/** Shape a simple payment request like a quick invoice so it can share the same print layout. */
export function paymentRequestAsInvoice(req: {
  id: string; refNumber: string; title: string; description?: string; recipientName?: string; recipientContact?: string
  amount: number; currency: string; note?: string; paymentInstructions?: string; dueDate?: string; createdAt: string
  status: string; paidAmount?: number; creatorAddress?: string; creatorName?: string; creatorNanHandle?: string
}): Invoice {
  const status = req.status === 'paid' ? 'paid' : req.status === 'viewed' ? 'viewed'
    : (req.status === 'cancelled' || req.status === 'expired') ? 'cancelled' : 'sent'
  const paid = req.status === 'paid' ? (req.paidAmount ?? req.amount) : 0
  const issue = req.createdAt || new Date().toISOString()
  return {
    id: req.id, number: req.refNumber, status,
    businessName: req.creatorName || (req.creatorNanHandle ? `@${req.creatorNanHandle}` : 'Nαn'),
    customerName: req.recipientName || 'Customer',
    customerEmail: req.recipientContact?.includes('@') ? req.recipientContact : undefined,
    issueDate: issue, dueDate: req.dueDate || issue,
    currency: req.currency,
    notes: req.note || req.description,
    paymentInstructions: req.paymentInstructions,
    items: [{ id: '1', name: req.title || 'Payment request', quantity: 1, unitPrice: req.amount }],
    subtotal: req.amount, discountTotal: 0, taxTotal: 0, total: req.amount,
    payments: [], amountPaid: paid, amountDue: Math.max(0, req.amount - paid),
    payToAddress: req.creatorAddress || undefined, payToNanHandle: req.creatorNanHandle || undefined,
    mode: 'quick', createdAt: issue, updatedAt: issue,
  }
}

export function invoicePaymentLink(inv: Invoice): string {
  const base = typeof window !== 'undefined' ? window.location.origin : 'https://nanarc.xyz'
  // Quick requests use the payment-request pay page (light theme, 4 payment tabs)
  // Full invoices use the invoice pay page (dark theme, itemized)
  if ((inv as Invoice & { mode?: string }).mode === 'quick') {
    return `${base}/?pr=${inv.id}`
  }
  return `${base}/?invoice=${inv.id}`
}
