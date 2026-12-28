/**
 * InvoicePage — unified Invoices & Requests hub.
 *
 * Quick Request mode  — amount + recipient + note. 10 seconds to create.
 * Full Invoice mode   — business info, line items, tax, Net terms, PDF.
 *
 * Both save as Invoice records (mode: 'quick' | 'full').
 * Payment Requests page is retired; this page replaces it entirely.
 */
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { useGoBack } from '../../hooks/useGoBack'
import { useState, useMemo, useCallback } from 'react'
import {
  FileText, Plus, Download, Share2, Printer, Copy,
  Trash2, X, Check, AlertCircle, Users,
  ArrowRight, CheckCircle2, Clock, ExternalLink,
  ChevronDown, Eye, Zap, MessageCircle, RefreshCw,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore, type Invoice, type InvoiceLineItem, type InvoiceStatus, type RecurringTask, type GroupPaymentRequest, type GroupPaymentSplit } from '../../store/appStore'
import { downloadInvoicePdf, shareInvoice, printInvoice, invoicePaymentLink } from '../../lib/invoice-pdf'
import { NanDatePicker } from '../ui/NanSelect'
import { syncGprCreate } from '../../hooks/useBackendSync'
import { useDisplayCurrency } from '../../lib/display-currency'
import { showIncomeStatement } from '../../lib/income-statement'
import { shareOnWhatsApp, invoiceChaseText, isInvoiceOverdue } from '../../lib/whatsapp'
import { useAccount } from 'wagmi'
import { useWorkspace } from '../../hooks/useWorkspace'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { TokenLogo } from '../ui/TokenLogo'
import { useNanTheme } from '../../hooks/useNanTheme'

const F = "'DM Sans', -apple-system, sans-serif"
const AMBER = '#F59E0B'

// ── Shared look: matches Home and Sell Safely ────────────────────────────────
const cardLook = (dark: boolean, bdr: string): React.CSSProperties => ({
  border: dark ? `1px solid ${bdr}` : 'none',
  boxShadow: dark ? 'none' : '0 1px 2px rgba(16,24,40,0.05), 0 6px 20px rgba(16,24,40,0.04)',
  borderRadius: 20,
})
const fieldFill = (dark: boolean, surf2: string) => (dark ? surf2 : 'rgba(18,89,245,0.06)')

function RoundBack({ onClick, bg, border, color }: { onClick: () => void; bg: string; border: string; color: string }) {
  return (
    <button onClick={onClick} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, background: bg, border, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}>
      <ArrowRight size={18} color={color} style={{ transform: 'rotate(180deg)' }} />
    </button>
  )
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function uid() { return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }
function today() { return new Date().toISOString().slice(0, 10) }
function inDays(n: number) {
  const d = new Date(); d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}
function fmtDate(iso?: string) {
  if (!iso) return '-'
  try { return new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }) }
  catch { return iso }
}
function fmtAmt(n: number, cur = 'USDC') {
  return `${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`
}
function lineTotal(item: InvoiceLineItem) {
  const gross = item.quantity * item.unitPrice
  const disc  = gross * ((item.discount ?? 0) / 100)
  const after = gross - disc
  return after + after * ((item.tax ?? 0) / 100)
}
function computeTotals(items: InvoiceLineItem[]) {
  const subtotal      = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0)
  const discountTotal = items.reduce((s, i) => s + i.quantity * i.unitPrice * ((i.discount ?? 0) / 100), 0)
  const taxBase       = subtotal - discountTotal
  const taxTotal      = items.reduce((s, i) => {
    const base = i.quantity * i.unitPrice * (1 - (i.discount ?? 0) / 100)
    return s + base * ((i.tax ?? 0) / 100)
  }, 0)
  return { subtotal, discountTotal, taxTotal, total: taxBase + taxTotal }
}

function makeStatusMeta(blue: string, green: string, red: string, t3: string, surf2: string): Record<InvoiceStatus, { label: string; color: string; bg: string }> {
  return {
    draft:          { label: 'Draft',     color: t3,    bg: surf2 },
    sent:           { label: 'Sent',      color: blue,  bg: 'rgba(18,89,245,0.10)' },
    viewed:         { label: 'Viewed',    color: blue,  bg: 'rgba(18,89,245,0.10)' },
    partially_paid: { label: 'Partial',   color: AMBER, bg: 'rgba(245,158,11,0.10)' },
    paid:           { label: 'Paid',      color: green, bg: 'rgba(16,185,129,0.10)' },
    overdue:        { label: 'Overdue',   color: red,   bg: 'rgba(239,68,68,0.10)' },
    cancelled:      { label: 'Cancelled', color: t3,    bg: surf2 },
  }
}

// ── Shared sub-components ────────────────────────────────────────────────────
function Field({ label, error, t2, red, children }: { label: string; error?: string; t2: string; red: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 13, fontWeight: 500, color: t2, marginBottom: 8 }}>{label.replace(/ \*$/, '')}{/\*$/.test(label) && <span style={{ color: red }}> *</span>}</div>
      {children}
      {error && <div style={{ fontSize: 11, color: red, marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}><AlertCircle size={10} />{error}</div>}
    </div>
  )
}

function emptyItem(): InvoiceLineItem {
  return { id: uid(), name: '', quantity: 1, unitPrice: 0 }
}

const CURRENCIES = ['USDC', 'EURC']

function CurrencyPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false)
  const Cx = useNanTheme()
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        style={{ width: '100%', boxSizing: 'border-box', minHeight: 48, padding: '0 14px', border: '1px solid transparent', borderRadius: 14, fontFamily: F, fontSize: 15, outline: 'none', color: 'var(--nan-text)', background: fieldFill(Cx.isDark, Cx.surf2), cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, WebkitTapHighlightColor: 'transparent' }}>
        <TokenLogo symbol={value} size={20} />
        <span style={{ flex: 1, textAlign: 'left', fontWeight: 600 }}>{value}</span>
        <ChevronDown size={14} color="var(--nan-text-2)" />
      </button>
      {open && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} onClick={() => setOpen(false)}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 480, background: 'var(--nan-surface)', borderRadius: '20px 20px 0 0', padding: '0 0 max(20px, env(safe-area-inset-bottom)) 0', fontFamily: F }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px 12px' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--nan-text)' }}>Currency</div>
              <button type="button" onClick={() => setOpen(false)} style={{ width: 28, height: 28, borderRadius: 8, background: 'var(--nan-surface-2)', border: '1px solid var(--nan-border)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={14} color="var(--nan-text-3)" /></button>
            </div>
            <div style={{ height: 1, background: 'var(--nan-border)' }} />
            {CURRENCIES.map(c => (
              <button key={c} type="button" onClick={() => { onChange(c); setOpen(false) }}
                style={{ width: '100%', padding: '14px 20px', display: 'flex', alignItems: 'center', gap: 12, background: c === value ? 'rgba(18,89,245,0.08)' : 'transparent', border: 'none', borderBottom: '1px solid var(--nan-border)', cursor: 'pointer', fontFamily: F, WebkitTapHighlightColor: 'transparent' }}>
                <TokenLogo symbol={c} size={24} />
                <span style={{ fontSize: 15, fontWeight: 600, color: c === value ? 'var(--nan-blue)' : 'var(--nan-text)', flex: 1, textAlign: 'left' }}>{c}</span>
                {c === value && <Check size={16} color="var(--nan-blue)" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

// ── Autopay toggle component ─────────────────────────────────────────────────
function AutopayToggle({ invoice, recurringTasks, addRecurringTask, updateRecurringTask, surf, surf2, bdr, blue, text, t3 }: {
  invoice: Invoice
  recurringTasks: RecurringTask[]
  addRecurringTask: (t: Omit<RecurringTask, 'id' | 'createdAt' | 'runCount'>) => string
  updateRecurringTask: (id: string, patch: Partial<RecurringTask>) => void
  surf: string; surf2: string; bdr: string; blue: string; text: string; t3: string
}) {
  // RecurringTask uses `name` as the identifier — encode invoice ID in name with a prefix
  const autopayTask = recurringTasks.find(t => t.name === `autopay:${invoice.id}`)
  const isEnabled = !!autopayTask && autopayTask.active === true

  const toggle = useCallback(() => {
    if (autopayTask) {
      updateRecurringTask(autopayTask.id, { active: !isEnabled })
      toast.success(isEnabled ? 'Autopay paused' : 'Autopay resumed')
    } else {
      if (!invoice.dueDate) { toast.error('Set a due date on this invoice first'); return }
      addRecurringTask({
        name: `autopay:${invoice.id}`,
        recipient: invoice.payToAddress ?? (invoice as Invoice & { payToNanHandle?: string }).payToNanHandle ?? '',
        amount: String(invoice.amountDue),
        active: true,
        frequency: 'monthly', // 'once' not a valid frequency — use monthly and cancel after first run
        nextRunAt: invoice.dueDate,
      })
      toast.success('Autopay enabled. Agent wallet will pay on the due date')
    }
  }, [autopayTask, isEnabled, invoice, addRecurringTask, updateRecurringTask])

  return (
    <div style={{ background: surf, border: `1px solid ${isEnabled ? 'rgba(18,89,245,0.3)' : bdr}`, borderRadius: 14, padding: '14px 16px', marginBottom: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 38, height: 38, borderRadius: 11, background: isEnabled ? 'rgba(18,89,245,0.08)' : surf2, border: `1px solid ${isEnabled ? 'rgba(18,89,245,0.2)' : bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <RefreshCw size={17} color={isEnabled ? blue : t3} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: text }}>Autopay</div>
        <div style={{ fontSize: 12, color: t3, marginTop: 1 }}>
          {isEnabled
            ? `Scheduled: ${invoice.amountDue.toFixed(2)} ${invoice.currency} on ${fmtDate(invoice.dueDate)}`
            : 'Auto-pay this invoice from your Agent Wallet on the due date'}
        </div>
      </div>
      <button onClick={toggle} style={{ flexShrink: 0, width: 44, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer', background: isEnabled ? blue : t3, position: 'relative', transition: 'background 0.2s' }}>
        <div style={{ position: 'absolute', top: 3, left: isEnabled ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)' }} />
      </button>
    </div>
  )
}

// ── Form state ────────────────────────────────────────────────────────────────
interface DraftForm {
  businessName: string; businessEmail: string; businessAddress: string
  customerName: string; customerEmail: string; customerAddress: string
  issueDate: string; dueDate: string; currency: string
  notes: string; paymentInstructions: string; payToAddress: string
  payToNanHandle: string
  items: InvoiceLineItem[]
  // quick mode fields
  quickAmount: string; quickNote: string; quickRecipient: string
}

/** What is already known about the sender, so a new invoice or payment request never starts with these blank. */
interface SenderDefaults { businessName: string; businessEmail: string; businessAddress: string }

function emptyForm(defaultAddress = '', who: SenderDefaults = { businessName: '', businessEmail: '', businessAddress: '' }): DraftForm {
  return {
    businessName: who.businessName, businessEmail: who.businessEmail, businessAddress: who.businessAddress,
    customerName: '', customerEmail: '', customerAddress: '',
    issueDate: today(), dueDate: inDays(30),
    currency: 'USDC', notes: '', paymentInstructions: '',
    payToAddress: defaultAddress,
    payToNanHandle: '',
    items: [emptyItem()],
    quickAmount: '', quickNote: '', quickRecipient: '',
  }
}

// ── Native-friendly date input (works on all Android/iOS browsers) ────────────
// NativeDateInput replaced by NanDatePicker (mobile-friendly bottom sheet)

// ── Split Bill form (embedded in InvoicePage) ─────────────────────────────────
function InvoiceSplitForm({ walletAddress, groupPaymentRequests: _gpr, addGroupPaymentRequest, onBack, C }: {
  walletAddress: string
  groupPaymentRequests: GroupPaymentRequest[]
  addGroupPaymentRequest: (g: Omit<GroupPaymentRequest, 'id' | 'createdAt' | 'refNumber' | 'status' | 'totalAmount'>) => GroupPaymentRequest
  onBack: () => void
  C: { SURF: string; SURF2: string; BDR: string; TEXT: string; T2: string; T3: string; BLUE: string; GREEN: string; RED: string; DARK: boolean }
}) {
  const [title, setTitle]       = useState('')
  const [currency, setCurrency] = useState('USDC')
  const [dueDate, setDueDate]   = useState('')
  const [splits, setSplits]     = useState([
    { id: '1', name: '', email: '', amount: '' },
    { id: '2', name: '', email: '', amount: '' },
  ])
  const [created, setCreated]   = useState<GroupPaymentRequest | null>(null)

  const addSplit    = () => setSplits(s => [...s, { id: Date.now().toString(), name: '', email: '', amount: '' }])
  const removeSplit = (id: string) => setSplits(s => s.filter(sp => sp.id !== id))
  const updateSplit = (id: string, patch: Partial<typeof splits[0]>) =>
    setSplits(s => s.map(sp => sp.id === id ? { ...sp, ...patch } : sp))

  const total = splits.reduce((s, sp) => s + (parseFloat(sp.amount) || 0), 0)

  const buildPayLink = (sp: { id: string; amount: string }, token: string) =>
    `${window.location.origin}?split=${token}&to=${encodeURIComponent(walletAddress)}&amount=${sp.amount}&note=${encodeURIComponent(title)}`

  const handleCreate = () => {
    if (!title.trim()) { toast.error('Add a title'); return }
    const valid = splits.filter(sp => sp.name.trim() && parseFloat(sp.amount) > 0)
    if (valid.length < 2) { toast.error('Add at least 2 people with amounts'); return }
    const g = addGroupPaymentRequest({
      title: title.trim(), currency, dueDate,
      creatorAddress: walletAddress,
      splits: valid.map(sp => ({
        id: sp.id, name: sp.name.trim(), email: sp.email.trim() || undefined,
        amount: parseFloat(sp.amount), status: 'pending' as GroupPaymentSplit['status'],
        uniqueToken: `${sp.id}-${Date.now()}`,
      })),
    })
    setCreated(g)
    void syncGprCreate(walletAddress, g)
    toast.success('Split bill created!')
  }

  const copyAll = () => {
    if (!created) return
    const text = created.splits.map(s => `${s.name}: ${buildPayLink({ id: s.id, amount: String(s.amount) }, s.uniqueToken)}`).join('\n')
    void navigator.clipboard.writeText(text).then(() => toast.success('All links copied')).catch(() => toast.error('Could not copy the links'))
  }

  const look = cardLook(C.DARK, C.BDR)
  const fill = fieldFill(C.DARK, C.SURF2)
  const fieldStyle: React.CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 48, padding: '0 14px', border: '1px solid transparent', borderRadius: 14, fontFamily: F, fontSize: 15, color: C.TEXT, background: fill, outline: 'none' }
  const caption: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 500, color: C.T2, marginBottom: 8 }
  const header = (text: string) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0 4px', marginBottom: 18 }}>
      <RoundBack onClick={onBack} bg={C.SURF} border={`1px solid ${C.BDR}`} color={C.TEXT} />
      <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, color: C.TEXT, letterSpacing: '-0.03em' }}>{text}</h1>
    </div>
  )

  if (created) return (
    <div style={{ fontFamily: F, paddingBottom: 16 }}>
      {header('Split created')}
      <div role="status" style={{ background: C.SURF, ...look, padding: 20, marginBottom: 14, textAlign: 'center' }}>
        <div aria-hidden="true" style={{ width: 52, height: 52, borderRadius: 26, margin: '0 auto 10px', background: C.DARK ? 'rgba(16,185,129,0.14)' : 'rgba(18,161,80,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <CheckCircle2 size={26} color={C.GREEN} />
        </div>
        <div style={{ fontSize: 17, fontWeight: 600, color: C.TEXT }}>{created.title}</div>
        <div style={{ fontSize: 13.5, color: C.T2, marginTop: 4 }}>{created.splits.length} people · {total.toFixed(2)} {currency}</div>
      </div>
      <div style={{ background: C.SURF, ...look, padding: '4px 16px', marginBottom: 16 }}>
        {created.splits.map((s2, i) => (
          <div key={s2.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, borderTop: i === 0 ? 'none' : `1px solid ${C.BDR}` }}>
            <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 19, background: 'rgba(18,89,245,0.10)', color: C.BLUE, fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{(s2.name[0] ?? '?').toUpperCase()}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: C.TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s2.name}</div>
              <div style={{ fontSize: 13, color: C.T2, fontVariantNumeric: 'tabular-nums' }}>{s2.amount.toFixed(2)} {currency}</div>
            </div>
            <button onClick={() => { void navigator.clipboard.writeText(buildPayLink({ id: s2.id, amount: String(s2.amount) }, s2.uniqueToken)).then(() => toast.success(`${s2.name}'s link copied`)).catch(() => toast.error('Could not copy the link')) }}
              style={{ height: 36, padding: '0 14px', borderRadius: 18, background: 'rgba(18,89,245,0.10)', border: 'none', fontSize: 13, fontWeight: 600, color: C.BLUE, cursor: 'pointer', fontFamily: F }}>
              Copy link
            </button>
          </div>
        ))}
      </div>
      <button onClick={copyAll} style={{ width: '100%', height: 52, borderRadius: 26, background: C.BLUE, color: '#fff', border: 'none', fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: F, boxShadow: '0 8px 20px rgba(18,89,245,0.28)' }}>
        Copy all links
      </button>
    </div>
  )

  return (
    <div style={{ fontFamily: F, paddingBottom: 16 }}>
      {header('Split bill')}

      <div style={{ background: C.SURF, ...look, padding: 18, marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <label htmlFor="split-title" style={caption}>What's it for?</label>
          <input id="split-title" value={title} onChange={e => setTitle(e.target.value)} placeholder="Dinner, trip, rent..." style={fieldStyle} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <span style={caption}>Currency</span>
            <CurrencyPicker value={currency} onChange={setCurrency} />
          </div>
          <div>
            <span style={caption}>Due date</span>
            <NanDatePicker value={dueDate} onChange={setDueDate} placeholder="Optional" />
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 4px 10px' }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: C.TEXT }}>People <span style={{ color: C.T3, fontWeight: 500 }}>{splits.length}</span></h2>
        <button onClick={addSplit} style={{ display: 'flex', alignItems: 'center', gap: 6, height: 36, padding: '0 14px', borderRadius: 18, background: 'rgba(18,89,245,0.10)', border: 'none', fontSize: 13.5, fontWeight: 600, color: C.BLUE, cursor: 'pointer', fontFamily: F }}>
          <Plus size={14} /> Add person
        </button>
      </div>
      {splits.map((sp, idx) => (
        <div key={sp.id} style={{ background: C.SURF, ...look, padding: 16, marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: C.T2 }}>Person {idx + 1}</span>
            {splits.length > 2 && <button onClick={() => removeSplit(sp.id)} aria-label={`Remove person ${idx + 1}`} style={{ width: 32, height: 32, borderRadius: 16, background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={16} color={C.T3} /></button>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 104px', gap: 10 }}>
            <input value={sp.name} onChange={e => updateSplit(sp.id, { name: e.target.value })} placeholder="Name" aria-label={`Name of person ${idx + 1}`} style={fieldStyle} />
            <input value={sp.amount} onChange={e => updateSplit(sp.id, { amount: e.target.value })} placeholder="0.00" type="number" inputMode="decimal" min="0" aria-label={`Amount for person ${idx + 1}`} style={{ ...fieldStyle, fontVariantNumeric: 'tabular-nums', fontWeight: 600 }} />
          </div>
        </div>
      ))}

      <div style={{ background: C.SURF, ...look, padding: '14px 18px', margin: '4px 0 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontSize: 14, color: C.T2 }}>Total</span>
        <span style={{ fontSize: 20, fontWeight: 600, color: C.TEXT, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>{total.toFixed(2)} <span style={{ fontSize: 13, fontWeight: 600, color: C.T2 }}>{currency}</span></span>
      </div>

      <button onClick={handleCreate} style={{ width: '100%', height: 52, borderRadius: 26, background: C.BLUE, color: '#fff', border: 'none', fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: F, boxShadow: '0 8px 20px rgba(18,89,245,0.28)' }}>
        Create split bill
      </button>
    </div>
  )
}

export function InvoicePage() {
  const goBackFromInvoices = useGoBack('invoices')
  // Desktop: the top bar names the page and the sidebar is the way back, so there is no blue header here.
  const desktop = useIsDesktop()
  const C = useNanTheme()
  // Theme-reactive shorthand locals (replaces module-level static vars)
  const SURF  = C.surf
  const SURF2 = C.surf2
  const BDR   = C.bdr
  const BLUE  = C.blue
  const TEXT  = C.text
  const T2    = C.t2
  const T3    = C.t3
  const GREEN = C.green
  const RED   = C.red
  const STATUS_META = makeStatusMeta(BLUE, GREEN, RED, T3, SURF2)

  const inputBase: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box', padding: '12px 16px', minHeight: 50,
    border: '1px solid transparent', borderRadius: 14,
    fontFamily: F, fontSize: 16, outline: 'none',
    color: TEXT, background: fieldFill(C.isDark, SURF2),
  }
  const look = cardLook(C.isDark, BDR)
  const btnPrimary: React.CSSProperties = {
    flex: 1, height: 52, background: BLUE, color: '#fff',
    border: 'none', borderRadius: 26, fontSize: 15, fontWeight: 600,
    boxShadow: '0 8px 20px rgba(18,89,245,0.28)',
    cursor: 'pointer', fontFamily: F, display: 'flex',
    alignItems: 'center', justifyContent: 'center', gap: 6,
  }
  const btnGhost: React.CSSProperties = {
    flex: 1, height: 52, background: 'transparent', color: T2,
    border: `1px solid ${BDR}`, borderRadius: 26, fontSize: 15,
    fontWeight: 600, cursor: 'pointer', fontFamily: F,
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  }

  const localCcy = useDisplayCurrency()
  const { address: wagmiAddress } = useAccount()
  const { auth, profile, invoices, addInvoice, updateInvoice, removeInvoice, addContact, recurringTasks, addRecurringTask, updateRecurringTask, groupPaymentRequests, addGroupPaymentRequest } = useAppStore()
  const personalWallet = wagmiAddress ?? auth?.circleWalletAddress ?? auth?.walletAddress ?? ''
  // In the business workspace an invoice is paid into the business account's own Arc address and is listed only there.
  const { business, bizArc } = useBusinessMode()
  // The company name is already on the business account, so it fills in by itself (the personal name in the personal workspace).
  const ws = useWorkspace(personalWallet)
  const walletAddress = business ? bizArc : personalWallet
  const scope = business ? { workspace: 'business' as const } : {}
  // The address an invoice pays to: the business address in business, otherwise what was typed or the wallet.
  const payTo = (typed: string): string | undefined => business ? (bizArc || undefined) : (typed.trim() || undefined)

  type View = 'list' | 'new' | 'detail' | 'edit' | 'split'
  type NewMode = 'quick' | 'full'

  const [view,        setView]        = useState<View>('list')
  const [newMode,     setNewMode]     = useState<NewMode>('quick')
  const [selectedId,  setSelectedId]  = useState<string | null>(null)
  const [form,        setForm]        = useState<DraftForm>(() => emptyForm(walletAddress))
  const [errors,      setErrors]      = useState<Partial<Record<keyof DraftForm | 'items', string>>>({})
  const [delConfirm,  setDelConfirm]  = useState<string | null>(null)
  const [filterStatus, setFilterStatus] = useState<InvoiceStatus | 'all' | 'unpaid'>('all')

  const selected = useMemo(() => invoices.find(i => i.id === selectedId) ?? null, [invoices, selectedId])
  const totals   = useMemo(() => computeTotals(form.items), [form.items])
  const scoped = useMemo(() => invoices.filter(i => business ? i.workspace === 'business' : i.workspace !== 'business'), [invoices, business])
  const senderName = (business ? ws.info.businessName : '') || profile?.displayName?.trim() || ''
  const senderDefaults = useMemo<SenderDefaults>(() => ({
    businessName: senderName,
    // A business never borrows the person's own sign-in email: it would end up on the public invoice.
    businessEmail: business ? '' : (auth?.email ?? ''),
    // The address last used on an invoice in this workspace.
    businessAddress: [...scoped].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).find(i => i.businessAddress)?.businessAddress ?? '',
  }), [senderName, auth?.email, scoped, business])
  // The name can arrive a moment after the form opens: fill it in then, but never over something the person typed.
  const senderKey = `${senderDefaults.businessName}|${senderDefaults.businessEmail}|${senderDefaults.businessAddress}`
  const [filledFor, setFilledFor] = useState(senderKey)
  if (view === 'new' && filledFor !== senderKey) {
    setFilledFor(senderKey)
    setForm(f => ({ ...f, businessName: f.businessName || senderDefaults.businessName, businessEmail: f.businessEmail || senderDefaults.businessEmail, businessAddress: f.businessAddress || senderDefaults.businessAddress }))
  }
  const filtered = useMemo(() => {
    const list = [...scoped].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    if (filterStatus === 'all') return list
    if (filterStatus === 'unpaid') return list.filter(i => ['sent', 'viewed', 'partially_paid', 'overdue'].includes(i.status))
    return list.filter(i => i.status === filterStatus)
  }, [scoped, filterStatus])

  const stats = useMemo(() => ({
    total:   scoped.length,
    unpaid:  scoped.filter(i => ['sent', 'viewed', 'partially_paid', 'overdue'].includes(i.status)).length,
    overdue: scoped.filter(i => i.status === 'overdue').length,
    revenue: scoped.filter(i => i.status === 'paid').reduce((s, i) => s + i.total, 0),
  }), [scoped])

  // ── Validation ────────────────────────────────────────────────────────────
  const validateFull = (): boolean => {
    const e: typeof errors = {}
    if (!form.businessName.trim()) e.businessName = 'Required'
    if (!form.customerName.trim()) e.customerName = 'Required'
    if (!form.dueDate)             e.dueDate       = 'Required'
    const hasItems = form.items.some(i => i.name.trim() && i.unitPrice > 0)
    if (!hasItems) e.items = 'Add at least one item with a name and price'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const validateQuick = (): boolean => {
    const e: typeof errors = {}
    if (!form.quickRecipient.trim()) e.quickRecipient = 'Required'
    const n = parseFloat(form.quickAmount)
    if (!form.quickAmount || isNaN(n) || n <= 0) e.quickAmount = 'Enter a valid amount'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  // ── Create quick request ──────────────────────────────────────────────────
  const handleCreateQuick = () => {
    if (!validateQuick()) return
    if (business && !bizArc) { toast.error('Create your business wallet first. It gives you the address invoices are paid to.'); return }
    const amount = parseFloat(form.quickAmount)
    const inv = addInvoice({
      businessName: senderName || (business ? '' : auth?.email) || form.quickRecipient.trim(),
      businessEmail: business ? '' : (auth?.email ?? ''),
      customerName: form.quickRecipient.trim(),
      issueDate: today(), dueDate: inDays(30),
      currency: form.currency,
      notes: form.quickNote.trim() || undefined,
      payToAddress: walletAddress || undefined,
      payToNanHandle: business ? undefined : form.payToNanHandle.trim().replace(/^@/, '') || undefined,
      ...scope,
      items: [{ id: uid(), name: form.quickNote.trim() || 'Payment', quantity: 1, unitPrice: amount }],
      subtotal: amount, discountTotal: 0, taxTotal: 0, total: amount,
      payments: [], amountPaid: 0, amountDue: amount,
      status: 'sent',
      mode: 'quick' as const,
    })
    // Auto-save recipient as a contact (use name-derived id as pseudo-address for dedup)
    // Contacts are the person's own, so a business does not add its customers to them.
    if (!business && form.quickRecipient.trim()) {
      const seed = form.quickRecipient.trim().toLowerCase().replace(/[^a-z0-9]/g, '')
      const pseudoAddr = `0x${seed.padEnd(40, '0').slice(0, 40)}`
      addContact({ address: pseudoAddr, name: form.quickRecipient.trim(), note: form.quickNote.trim() || undefined })
    }
    toast.success('Payment request created')
    setSelectedId(inv.id)
    setView('detail')
  }

  // ── Create full invoice ───────────────────────────────────────────────────
  const handleCreate = (status: InvoiceStatus = 'draft') => {
    if (!validateFull()) return
    if (business && !bizArc) { toast.error('Create your business wallet first. It gives you the address invoices are paid to.'); return }
    const t = computeTotals(form.items)
    const inv = addInvoice({
      businessName: form.businessName.trim(),
      businessEmail: form.businessEmail.trim() || undefined,
      businessAddress: form.businessAddress.trim() || undefined,
      customerName: form.customerName.trim(),
      customerEmail: form.customerEmail.trim() || undefined,
      customerAddress: form.customerAddress.trim() || undefined,
      issueDate: form.issueDate, dueDate: form.dueDate,
      currency: form.currency,
      notes: form.notes.trim() || undefined,
      paymentInstructions: form.paymentInstructions.trim() || undefined,
      payToAddress: payTo(form.payToAddress),
      payToNanHandle: business ? undefined : form.payToNanHandle.trim().replace(/^@/, '') || undefined,
      ...scope,
      items: form.items.filter(i => i.name.trim()),
      ...t, payments: [], amountPaid: 0, amountDue: t.total,
      status, mode: 'full' as const,
    })
    // Auto-add customer as a contact when they have a wallet address
    const custAddr = form.customerAddress.trim()
    if (!business && custAddr && /^0x[0-9a-fA-F]{40}$/.test(custAddr) && form.customerName.trim()) {
      addContact({ address: custAddr, name: form.customerName.trim(), note: form.customerEmail.trim() || undefined })
    }
    toast.success(status === 'draft' ? 'Invoice saved as draft' : 'Invoice created')
    setSelectedId(inv.id)
    setView('detail')
  }

  // ── Update invoice ────────────────────────────────────────────────────────
  const handleUpdate = () => {
    if (!selectedId || !validateFull()) return
    const t = computeTotals(form.items)
    updateInvoice(selectedId, {
      businessName: form.businessName.trim(),
      businessEmail: form.businessEmail.trim() || undefined,
      businessAddress: form.businessAddress.trim() || undefined,
      customerName: form.customerName.trim(),
      customerEmail: form.customerEmail.trim() || undefined,
      customerAddress: form.customerAddress.trim() || undefined,
      issueDate: form.issueDate, dueDate: form.dueDate,
      currency: form.currency,
      notes: form.notes.trim() || undefined,
      paymentInstructions: form.paymentInstructions.trim() || undefined,
      payToAddress: business ? (selected?.payToAddress ?? (bizArc || undefined)) : form.payToAddress.trim() || undefined,
      payToNanHandle: business ? undefined : form.payToNanHandle.trim().replace(/^@/, '') || undefined,
      items: form.items.filter(i => i.name.trim()),
      ...t, amountDue: Math.max(0, t.total - (selected?.amountPaid ?? 0)),
      updatedAt: new Date().toISOString(),
    })
    toast.success('Invoice updated')
    setView('detail')
  }

  const openEdit = (inv: Invoice) => {
    setForm({
      businessName: inv.businessName, businessEmail: inv.businessEmail ?? '',
      businessAddress: inv.businessAddress ?? '',
      customerName: inv.customerName, customerEmail: inv.customerEmail ?? '',
      customerAddress: inv.customerAddress ?? '',
      issueDate: inv.issueDate, dueDate: inv.dueDate, currency: inv.currency,
      notes: inv.notes ?? '', paymentInstructions: inv.paymentInstructions ?? '',
      payToAddress: inv.payToAddress ?? '',
      payToNanHandle: (inv as Invoice & { payToNanHandle?: string }).payToNanHandle ?? '',
      items: inv.items.length > 0 ? inv.items : [emptyItem()],
      quickAmount: '', quickNote: '', quickRecipient: '',
    })
    setErrors({})
    setSelectedId(inv.id)
    setView('edit')
  }

  const doShare = (inv: Invoice) => { void shareInvoice(inv) }

  const copyLink = (inv: Invoice) => {
    const link = invoicePaymentLink(inv)
    navigator.clipboard.writeText(link).then(() => toast.success('Pay link copied')).catch(() => toast.error('Copy failed'))
  }

  const updateItem = (id: string, patch: Partial<InvoiceLineItem>) =>
    setForm(f => ({ ...f, items: f.items.map(it => it.id === id ? { ...it, ...patch } : it) }))
  const addItem    = () => setForm(f => ({ ...f, items: [...f.items, emptyItem()] }))
  const removeItem = (id: string) => setForm(f => ({ ...f, items: f.items.filter(it => it.id !== id) }))

  const openNew = () => {
    setFilledFor(senderKey)
    setForm(emptyForm(walletAddress, senderDefaults))
    setErrors({})
    setNewMode('quick')
    setView('new')
  }

  const renderHeader = (title: string, onBack?: () => void) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0 4px', marginBottom: 18 }}>
      {onBack && <RoundBack onClick={onBack} bg={SURF} border={`1px solid ${BDR}`} color={TEXT} />}
      <h1 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 24, fontWeight: 600, color: TEXT, letterSpacing: '-0.03em' }}>{title}</h1>
    </div>
  )

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW: LIST
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === 'split') return (
    <InvoiceSplitForm
      walletAddress={walletAddress}
      groupPaymentRequests={groupPaymentRequests}
      addGroupPaymentRequest={(g) => addGroupPaymentRequest(g)}
      onBack={() => setView('list')}
      C={{ SURF, SURF2, BDR, TEXT, T2, T3, BLUE, GREEN, RED, DARK: C.isDark }}
    />
  )

  if (view === 'list') {
  const openStatuses = ['sent', 'viewed', 'partially_paid', 'overdue']
  const outstanding = scoped.filter(i => openStatuses.includes(i.status)).reduce((sum, i) => sum + i.amountDue, 0)
  const fmt0 = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const chips: { id: InvoiceStatus | 'all' | 'unpaid'; label: string; n: number }[] = [
    { id: 'all',     label: 'All',     n: stats.total },
    { id: 'unpaid',  label: 'Unpaid',  n: stats.unpaid },
    { id: 'paid',    label: 'Paid',    n: scoped.filter(i => i.status === 'paid').length },
    { id: 'overdue', label: 'Overdue', n: stats.overdue },
    { id: 'draft',   label: 'Drafts',  n: scoped.filter(i => i.status === 'draft').length },
  ]
  const pageBg = C.isDark ? C.bg : '#FFFFFF'
  const startQuick = () => { openNew(); setNewMode('quick') }
  const startFull = () => { openNew(); setNewMode('full') }
  const action = (Icon: React.ElementType, label: string, sub: string, onClick: () => void) => (
    <button key={label} onClick={onClick} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10, padding: 14, background: SURF, ...look, borderRadius: 20, cursor: 'pointer', fontFamily: F, textAlign: 'left' }}>
      <span aria-hidden="true" style={{ width: 42, height: 42, borderRadius: 14, background: BLUE, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={19} /></span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em', color: TEXT }}>{label}</span>
        <span style={{ display: 'block', fontSize: 12, color: T2, marginTop: 2, lineHeight: 1.35 }}>{sub}</span>
      </span>
    </button>
  )
  return (
    <div style={{ background: pageBg, margin: desktop ? '0 auto' : '-12px -16px -20px', maxWidth: desktop ? 760 : undefined, minHeight: '100%', fontFamily: F, boxSizing: 'border-box' }}>
      {desktop && (
        <div style={{ margin: '0 auto 14px', maxWidth: 760, padding: '16px 20px', background: SURF, ...look, borderRadius: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 13, color: T2 }}>Waiting to be paid</div>
            <div style={{ marginTop: 2, display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={{ fontSize: 32, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', color: TEXT }}>{fmt0(outstanding)}</span>
              <span style={{ fontSize: 14, fontWeight: 600, color: T2 }}>USDC</span>
            </div>
          </div>
          {scoped.length > 0 && (
            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 13, color: T2 }}>
              <span><b style={{ color: TEXT }}>{stats.unpaid}</b> unpaid</span>
              <span><b style={{ color: TEXT }}>{stats.overdue}</b> overdue</span>
              <span><b style={{ color: TEXT }}>{fmt0(stats.revenue)}</b> collected</span>
            </div>
          )}
        </div>
      )}
      {!desktop && (<>
      <div style={{ position: 'relative', overflow: 'hidden', padding: '12px 16px 52px', color: '#fff', background: '#1259F5' }}>
        <span aria-hidden style={{ position: 'absolute', top: -90, right: -70, width: 300, height: 300, background: 'rgba(255,255,255,0.05)', transform: 'rotate(45deg)', borderRadius: 24 }} />
        <div style={{ position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <RoundBack onClick={goBackFromInvoices} bg="rgba(255,255,255,0.18)" border="none" color="#fff" />
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: '-0.03em', color: '#fff' }}>Invoices &amp; Requests</h1>
          </div>
          <div style={{ marginTop: 18 }}>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)' }}>Waiting to be paid</div>
            <div style={{ marginTop: 4, display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={{ fontSize: 'clamp(30px, 9vw, 38px)', fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{fmt0(outstanding)}</span>
              <span style={{ fontSize: 14, fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>USDC</span>
            </div>
            {scoped.length > 0 && (
              <div style={{ marginTop: 10, display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, color: 'rgba(255,255,255,0.85)' }}>
                <span><b style={{ color: '#fff' }}>{stats.unpaid}</b> unpaid</span>
                <span><b style={{ color: '#fff' }}>{stats.overdue}</b> overdue</span>
                <span><b style={{ color: '#fff' }}>{fmt0(stats.revenue)}</b> collected</span>
              </div>
            )}
          </div>
        </div>
      </div>
      </>)}

      <div style={{ position: 'relative', marginTop: desktop ? 0 : -28, padding: desktop ? '0 0 24px' : '18px 16px 24px', background: pageBg, borderRadius: desktop ? 0 : '30px 30px 0 0' }}>
      <div style={{ display: 'flex', gap: 10, marginBottom: 'clamp(14px, 2dvh, 20px)' }}>
        {action(Zap, 'Quick request', 'Amount and a note', startQuick)}
        {action(FileText, 'Full invoice', 'Items, tax, PDF', startFull)}
        {action(Users, 'Split bill', 'Share the cost', () => setView('split'))}
      </div>

      {scoped.length > 0 && (
        <>
          <div role="tablist" aria-label="Filter" style={{ display: 'flex', gap: 8, overflowX: 'auto', margin: '0 -16px 14px', padding: '0 16px', scrollbarWidth: 'none' }}>
            {chips.map(c => {
              const on = filterStatus === c.id
              return (
                <button key={c.id} role="tab" aria-selected={on} onClick={() => setFilterStatus(c.id)}
                  style={{ flexShrink: 0, height: 34, padding: '0 14px', borderRadius: 999, border: 'none', background: on ? BLUE : SURF, color: on ? '#fff' : T2, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F, display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', boxShadow: on || C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.06)' }}>
                  {c.label} {c.n > 0 && <span style={{ fontSize: 11.5, fontWeight: 600, opacity: on ? 0.85 : 0.55 }}>{c.n}</span>}
                </button>
              )
            })}
          </div>
          <button onClick={() => showIncomeStatement(scoped)} style={{ margin: '0 0 14px', minHeight: 40, padding: 0, background: 'none', border: 'none', color: BLUE, fontSize: 13.5, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>Income statement</button>
        </>
      )}

      {scoped.length === 0 && (
        <div style={{ textAlign: 'center', padding: '28px 24px 8px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <div aria-hidden="true" style={{ width: 52, height: 52, borderRadius: 26, background: C.blueDim, color: BLUE, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <FileText size={24} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: TEXT, marginTop: 6 }}>No invoices or requests yet</div>
          <div style={{ fontSize: 13.5, color: T2, maxWidth: 300, lineHeight: 1.55 }}>Pick an option above to start.</div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {filtered.map(inv => {
          const isQuick = (inv as Invoice & { mode?: string }).mode === 'quick'
          const meta = STATUS_META[inv.status] ?? STATUS_META.draft
          const who = (inv.customerName || 'Customer').trim()
          const hue = [...who].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % 360
          const amountStr = inv.total.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          const iconBg = `hsl(${hue},55%,${C.isDark ? '22%' : '88%'})`
          const iconColor = `hsl(${hue},60%,${C.isDark ? '72%' : '38%'})`
          const actionBtn: React.CSSProperties = {
            height: 34, padding: '0 10px', borderRadius: 17,
            border: '1px solid transparent', background: fieldFill(C.isDark, SURF2), color: T2,
            fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center',
            gap: 5, cursor: 'pointer', fontFamily: F, whiteSpace: 'nowrap', flexShrink: 0,
          }
          return (
            <div key={inv.id} style={{
              background: SURF, ...look,
              overflow: 'hidden',
              display: 'flex',
            }}>
              {/* ── Card content ── */}
              <div style={{ flex: 1, minWidth: 0 }}>
              {/* ── Clickable row ── */}
              <button
                onClick={() => { setSelectedId(inv.id); setView('detail') }}
                style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', padding: '16px 16px 12px', textAlign: 'left', fontFamily: F, display: 'flex', alignItems: 'center', gap: 12 }}
              >
                {/* Avatar */}
                <div style={{ position: 'relative', width: 42, height: 42, borderRadius: 21, flexShrink: 0, background: iconBg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 600, color: iconColor }}>
                  {who[0]?.toUpperCase() ?? '?'}
                </div>
                {/* Name + ref + type pill */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                    <span style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.08em', padding: '2px 7px', borderRadius: 99, background: isQuick ? 'rgba(16,185,129,0.10)' : 'rgba(18,89,245,0.08)', color: isQuick ? 'var(--nan-green)' : BLUE, whiteSpace: 'nowrap', flexShrink: 0 }}>
                      {isQuick ? 'REQUEST' : 'INVOICE'}
                    </span>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{inv.customerName}</div>
                  <div style={{ fontSize: 11, color: T3, marginTop: 1 }}>{inv.number}</div>
                </div>
                {/* Status dot */}
                <span style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 6, height: 26, padding: '0 10px', borderRadius: 13, background: meta.bg, fontSize: 12, fontWeight: 600, color: meta.color }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: meta.color, flexShrink: 0 }} />
                  {meta.label}
                </span>
              </button>

              {/* ── Amount + due row ── */}
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, padding: '0 16px 12px', flexWrap: 'wrap' }}>
                <div style={{ fontSize: 17, fontWeight: 600, color: inv.status === 'paid' ? GREEN : TEXT, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>
                  {amountStr} <span style={{ fontSize: 11, fontWeight: 500, color: T3 }}>{inv.currency}</span>
                </div>
                <div style={{ fontSize: 11, color: inv.status === 'overdue' ? RED : T3 }}>
                  {inv.amountDue > 0 && inv.amountDue < inv.total ? `${fmtAmt(inv.amountDue, inv.currency)} left · ` : ''}Due {fmtDate(inv.dueDate)}
                </div>
              </div>

              {/* ── Action row ── */}
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: delConfirm === inv.id ? 'wrap' : 'nowrap', gap: 6, padding: '10px 16px 12px', borderTop: `1px solid ${BDR}` }}>
                <button onClick={() => copyLink(inv)} style={{ ...actionBtn, flex: 1, padding: '0 6px', justifyContent: 'center', background: C.blueDim, borderColor: C.blueBd, color: BLUE }}>
                  <Copy size={13} style={{ flexShrink: 0 }} /> Copy link
                </button>
                <button onClick={() => doShare(inv)} style={{ ...actionBtn, flex: 1, padding: '0 6px', justifyContent: 'center' }}>
                  <Share2 size={13} style={{ flexShrink: 0 }} /> Share
                </button>
                <button onClick={() => printInvoice(inv)} aria-label="Print" style={{ ...actionBtn, padding: 0, width: 32, justifyContent: 'center' }}><Printer size={13} /></button>
                <button onClick={() => shareOnWhatsApp(invoiceChaseText(inv, invoicePaymentLink(inv)))} aria-label="Send on WhatsApp" style={{ ...actionBtn, padding: 0, width: 32, justifyContent: 'center', color: '#128C7E', borderColor: 'rgba(18,140,126,0.25)', background: 'rgba(18,140,126,0.08)' }}><MessageCircle size={13} /></button>
                {delConfirm === inv.id ? (
                  <>
                    <button onClick={() => setDelConfirm(null)} style={actionBtn}>Cancel</button>
                    <button onClick={() => { removeInvoice(inv.id); setDelConfirm(null); toast.success('Deleted') }} style={{ ...actionBtn, background: RED, borderColor: RED, color: '#fff' }}>Delete</button>
                  </>
                ) : (
                  <button onClick={() => setDelConfirm(inv.id)} aria-label="Delete" style={{ ...actionBtn, padding: 0, width: 32, justifyContent: 'center' }}><Trash2 size={13} /></button>
                )}
              </div>
              </div>{/* end flex-1 content wrapper */}
            </div>
          )
        })}
      </div>
      {filtered.length === 0 && scoped.length > 0 && (
        <div style={{ textAlign: 'center', padding: '32px 0', color: T3, fontSize: 13 }}>No items match this filter.</div>
      )}
      </div>
    </div>
  )
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW: DETAIL
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === 'detail' && selected) {
    const payLink = invoicePaymentLink(selected)
    const isQuick = (selected as Invoice & { mode?: string }).mode === 'quick'
    return (
      <div style={{ fontFamily: F, width: '100%', paddingBottom: 16 }}>
        {renderHeader(isQuick ? `Request ${selected.number}` : selected.number, () => setView('list'))}

        {(() => {
          const meta = STATUS_META[selected.status] ?? STATUS_META.draft
          const who = (selected.customerName || 'Customer').trim()
          const amountStr = selected.total.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          return (
            <div style={{ background: SURF, ...look, borderRadius: 20, padding: '16px 16px 14px', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ width: 40, height: 40, borderRadius: 12, flexShrink: 0, background: SURF2, border: `1px solid ${BDR}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: BLUE, fontSize: 16, fontWeight: 600 }}>{who[0]?.toUpperCase() ?? '?'}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: T3, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{isQuick ? 'Requesting from' : 'Bill to'}</div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: TEXT, overflowWrap: 'anywhere' }}>{selected.customerName}</div>
                  {selected.customerEmail && <div style={{ fontSize: 12, color: T3, overflowWrap: 'anywhere' }}>{selected.customerEmail}</div>}
                </div>
                <span style={{ flexShrink: 0, alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 999, background: SURF2, border: `1px solid ${BDR}`, color: T2, fontSize: 12, fontWeight: 600 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: selected.status === 'paid' ? GREEN : selected.status === 'overdue' ? RED : BLUE }} />{meta.label}
                </span>
              </div>
              <div style={{ marginTop: 16, display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 'clamp(28px, 9vw, 36px)', fontWeight: 600, color: TEXT, letterSpacing: '-0.03em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums' }}>{amountStr}</span>
                <span style={{ fontSize: 14, fontWeight: 600, color: T3 }}>{selected.currency}</span>
              </div>
              {(selected.currency === 'USDC' || selected.currency === 'USD') && localCcy.approx(selected.total) && (
                <div style={{ fontSize: 13, color: T3, marginTop: 2 }}>{localCcy.approx(selected.total)}</div>
              )}
              {selected.amountDue > 0 && selected.amountDue < selected.total && (
                <div style={{ fontSize: 13, color: '#F59E0B', marginTop: 4 }}>{fmtAmt(selected.amountDue, selected.currency)} remaining</div>
              )}
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${BDR}`, display: 'flex', gap: 28 }}>
                <div><div style={{ fontSize: 12, color: T3 }}>Issued</div><div style={{ fontSize: 14, fontWeight: 600, color: TEXT, marginTop: 2 }}>{fmtDate(selected.issueDate)}</div></div>
                <div><div style={{ fontSize: 12, color: T3 }}>Due</div><div style={{ fontSize: 14, fontWeight: 600, color: selected.status === 'overdue' ? RED : TEXT, marginTop: 2 }}>{fmtDate(selected.dueDate)}</div></div>
              </div>
            </div>
          )
        })()}

        <div style={{ background: 'rgba(18,89,245,0.06)', border: `1px solid rgba(18,89,245,0.12)`, borderRadius: 12, padding: '12px 14px', marginBottom: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: TEXT, marginBottom: 8 }}>Payment link</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ flex: 1, fontSize: 12, color: T2, fontFamily: 'var(--nan-mono)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{payLink}</div>
            <button onClick={() => copyLink(selected)} style={{ flexShrink: 0, height: 30, padding: '0 12px', background: BLUE, color: '#fff', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', gap: 5 }}>
              <Copy size={11} /> Copy
            </button>
          </div>
          {((selected as Invoice & { payToNanHandle?: string }).payToNanHandle || selected.payToAddress) && (
            <div style={{ marginTop: 8, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {(selected as Invoice & { payToNanHandle?: string }).payToNanHandle && (
                <span style={{ fontSize: 11, color: BLUE, fontWeight: 600 }}>
                  @{(selected as Invoice & { payToNanHandle?: string }).payToNanHandle}
                </span>
              )}
              {selected.payToAddress && (
                <span style={{ fontSize: 11, color: T3, fontFamily: 'var(--nan-mono)' }}>
                  {selected.payToAddress.slice(0, 10)}…{selected.payToAddress.slice(-6)}
                </span>
              )}
            </div>
          )}
        </div>

        {selected.notes && (
          <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 12, padding: '12px 14px', marginBottom: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: T2, marginBottom: 4 }}>Note</div>
            <div style={{ fontSize: 13, color: T2, lineHeight: 1.5 }}>{selected.notes}</div>
          </div>
        )}

        {/* ── Autopay toggle ── */}
        {!business && ['sent', 'viewed', 'partially_paid', 'overdue'].includes(selected.status) && (
          <AutopayToggle
            invoice={selected}
            recurringTasks={recurringTasks}
            addRecurringTask={addRecurringTask}
            updateRecurringTask={updateRecurringTask}
            surf={SURF} surf2={SURF2} bdr={BDR} blue={BLUE} text={TEXT} t3={T3}
          />
        )}

        {!isQuick && selected.items.length > 0 && (
          <div style={{ background: SURF, ...look, borderRadius: 20, overflow: 'hidden', marginBottom: 14 }}>
            <div style={{ padding: '12px 14px', borderBottom: `1px solid ${BDR}` }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>Line Items</div>
            </div>
            {selected.items.map((item, i) => (
              <div key={item.id} style={{ padding: '12px 14px', borderBottom: i < selected.items.length - 1 ? `1px solid ${BDR}` : 'none' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: TEXT }}>{item.name}</div>
                    <div style={{ fontSize: 11, color: T2, marginTop: 2 }}>{item.quantity} × {fmtAmt(item.unitPrice, selected.currency)}</div>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>{fmtAmt(lineTotal(item), selected.currency)}</div>
                </div>
              </div>
            ))}
            <div style={{ padding: '12px 14px', background: SURF2 }}>
              {(selected.discountTotal > 0 || selected.taxTotal > 0) && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><span style={{ fontSize: 12, color: T2 }}>Subtotal</span><span style={{ fontSize: 12, fontWeight: 600, color: TEXT }}>{fmtAmt(selected.subtotal, selected.currency)}</span></div>
                  {selected.discountTotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><span style={{ fontSize: 12, color: AMBER }}>Discount</span><span style={{ fontSize: 12, fontWeight: 600, color: AMBER }}>−{fmtAmt(selected.discountTotal, selected.currency)}</span></div>}
                  {selected.taxTotal > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}><span style={{ fontSize: 12, color: T2 }}>Tax</span><span style={{ fontSize: 12, fontWeight: 600, color: TEXT }}>{fmtAmt(selected.taxTotal, selected.currency)}</span></div>}
                </>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 8, borderTop: `1px solid ${BDR}` }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>Total</span>
                <span style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>{fmtAmt(selected.total, selected.currency)}</span>
              </div>
            </div>
          </div>
        )}

        {selected.payments.length > 0 && (
          <div style={{ background: SURF, ...look, borderRadius: 20, overflow: 'hidden', marginBottom: 14 }}>
            <div style={{ padding: '12px 14px', borderBottom: `1px solid ${BDR}` }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>Payments Received</div>
            </div>
            {selected.payments.map(p => (
              <div key={p.id} style={{ padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `1px solid ${BDR}` }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: GREEN }}>{fmtAmt(p.amount, selected.currency)}</div>
                  <div style={{ fontSize: 11, color: T3 }}>{fmtDate(p.date)}{p.note ? ` · ${p.note}` : ''}</div>
                </div>
                {p.txHash && <a href={`https://explorer.arc.io/tx/${p.txHash}`} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, color: BLUE, textDecoration: 'none', fontWeight: 600 }}>Tx <ExternalLink size={10} /></a>}
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
          {selected.status === 'draft' && (
            <button onClick={() => updateInvoice(selected.id, { status: 'sent', updatedAt: new Date().toISOString() })} style={{ ...btnPrimary, gridColumn: '1 / -1' }}>
              <Eye size={15} /> Mark as Sent
            </button>
          )}
          {['sent', 'viewed', 'overdue'].includes(selected.status) && (
            <button onClick={() => updateInvoice(selected.id, { status: 'paid', amountPaid: selected.total, amountDue: 0, updatedAt: new Date().toISOString() })} style={btnPrimary}>
              <CheckCircle2 size={15} /> Mark Paid
            </button>
          )}
          {selected.status !== 'cancelled' && selected.status !== 'paid' && (
            <button onClick={() => updateInvoice(selected.id, { status: 'cancelled', updatedAt: new Date().toISOString() })} style={btnGhost}>
              <X size={15} /> Cancel
            </button>
          )}
        </div>

        {selected.status !== 'paid' && selected.status !== 'cancelled' && (
          <button onClick={() => shareOnWhatsApp(invoiceChaseText(selected, payLink))}
            style={{ width: '100%', height: 48, marginBottom: 10, background: '#128C7E', color: '#fff', border: 'none', borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <MessageCircle size={16} /> {isInvoiceOverdue(selected) ? 'Send reminder on WhatsApp' : 'Send on WhatsApp'}
          </button>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8 }}>
          {[
            { icon: <Download size={14} />, label: 'Download', action: () => downloadInvoicePdf(selected) },
            { icon: <Share2 size={14} />, label: 'Share', action: () => doShare(selected) },
            { icon: <Printer size={14} />, label: 'Print', action: () => printInvoice(selected) },
            { icon: <FileText size={14} />, label: 'Edit', action: () => openEdit(selected) },
          ].map(btn => (
            <button key={btn.label} onClick={btn.action} style={{ height: 44, background: SURF, border: `1px solid ${BDR}`, borderRadius: 11, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: T2, cursor: 'pointer', fontFamily: F }}>
              {btn.icon} {btn.label}
            </button>
          ))}
        </div>
      </div>
    )
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW: NEW — mode chooser + quick form + full form
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === 'new') {

    // ── Quick form ────────────────────────────────────────────────────────────
    if (newMode === 'quick') return (
      <div style={{ fontFamily: F, width: '100%', paddingBottom: 16 }}>
        {renderHeader('Quick Request', () => setView('list'))}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <style>{`.nan-amt::placeholder{color:var(--nan-text3, rgba(255,255,255,0.4))} input.nan-amt{font-size:clamp(40px,13vw,56px) !important}`}</style>
          <div style={{ background: SURF, ...look, borderRadius: 20, padding: '20px 16px 18px', textAlign: 'center' }}>
            <div style={{ fontSize: 13, color: T2 }}>How much are you requesting?</div>
            <input className="nan-amt" type="number" inputMode="decimal" min="0" step="0.01" value={form.quickAmount}
              onChange={e => setForm(f => ({ ...f, quickAmount: e.target.value }))} placeholder="0.00" aria-label="Amount"
              style={{ width: '100%', boxSizing: 'border-box', background: 'transparent', border: 'none', outline: 'none', textAlign: 'center', color: TEXT, fontSize: 'clamp(40px, 13vw, 56px)', fontWeight: 600, letterSpacing: '-0.04em', fontFamily: F, margin: '8px 0 12px', fontVariantNumeric: 'tabular-nums' }} />
            {errors.quickAmount && <div style={{ fontSize: 13, color: RED, marginBottom: 10 }}>{errors.quickAmount}</div>}
            <div style={{ maxWidth: 200, margin: '0 auto', textAlign: 'left' }}>
              <CurrencyPicker value={form.currency} onChange={v => setForm(f => ({ ...f, currency: v }))} />
            </div>
          </div>

          <div style={{ background: SURF, ...look, borderRadius: 20, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Field t2={T2} red={RED} label="Who should pay? *" error={errors.quickRecipient}>
              <input value={form.quickRecipient} onChange={e => setForm(f => ({ ...f, quickRecipient: e.target.value }))}
                placeholder="Name or email" style={{ ...inputBase, borderColor: errors.quickRecipient ? 'rgba(239,68,68,0.5)' : BDR }} />
            </Field>
            <Field t2={T2} red={RED} label="What's it for? (optional)">
              <input value={form.quickNote} onChange={e => setForm(f => ({ ...f, quickNote: e.target.value }))}
                placeholder="Dinner, rent, design work…" style={inputBase} />
            </Field>
          </div>

          <div style={{ background: SURF, ...look, borderRadius: 20, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: TEXT }}>Where should the money go?</div>
              <div style={{ fontSize: 13, color: T2, marginTop: 3, lineHeight: 1.5 }}>Add your Nαn handle or a wallet address so payers can send crypto.</div>
            </div>
            {business ? (
              <div style={{ fontSize: 13, color: T2, lineHeight: 1.5 }}>Payers send USDC on Arc to your business account{bizArc ? `: ${bizArc.slice(0, 8)}…${bizArc.slice(-6)}` : '. Create your business wallet first to get its address'}.</div>
            ) : (
              <>
            <Field t2={T2} red={RED} label="Your Nαn handle">
              <input value={form.payToNanHandle} onChange={e => setForm(f => ({ ...f, payToNanHandle: e.target.value }))}
                placeholder="@yourname" style={inputBase} />
            </Field>
            <Field t2={T2} red={RED} label="Your wallet address">
              <input value={form.payToAddress} onChange={e => setForm(f => ({ ...f, payToAddress: e.target.value }))}
                placeholder="0x…" style={{ ...inputBase, fontFamily: 'var(--nan-mono)', fontSize: 13 }} />
            </Field>
              </>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setView('list')} style={btnGhost}>Cancel</button>
            <button onClick={handleCreateQuick} style={btnPrimary}>
              <Zap size={15} /> Create & share
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW: NEW (full) / EDIT — shared full invoice form
  // ═══════════════════════════════════════════════════════════════════════════
  const isEdit = view === 'edit'
  return (
    <div style={{ fontFamily: F, width: '100%', paddingBottom: 16 }}>
      {renderHeader(isEdit ? 'Edit Invoice' : 'New Invoice', () => isEdit ? setView('detail') : setView('list'))}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ background: SURF, ...look, borderRadius: 20, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: TEXT }}>Your Business</div>
          <Field t2={T2} red={RED} label="Business name *" error={errors.businessName}>
            <input value={form.businessName} onChange={e => setForm(f => ({ ...f, businessName: e.target.value }))} placeholder="Your name or company" style={{ ...inputBase, borderColor: errors.businessName ? 'rgba(239,68,68,0.5)' : BDR }} />
          </Field>
          <Field t2={T2} red={RED} label="Email">
            <input value={form.businessEmail} onChange={e => setForm(f => ({ ...f, businessEmail: e.target.value }))} placeholder="you@email.com" style={inputBase} />
          </Field>
          {business ? (
            <div style={{ fontSize: 12, color: T3, lineHeight: 1.5 }}>Payers send USDC on Arc to your business account{bizArc ? `: ${bizArc.slice(0, 8)}…${bizArc.slice(-6)}` : '. Create your business wallet first to get its address'}.</div>
          ) : (
            <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            <Field t2={T2} red={RED} label="Nαn handle (optional)">
              <input value={form.payToNanHandle} onChange={e => setForm(f => ({ ...f, payToNanHandle: e.target.value }))} placeholder="@yourname" style={inputBase} />
            </Field>
            <Field t2={T2} red={RED} label="Wallet address (optional)">
              <input value={form.payToAddress} onChange={e => setForm(f => ({ ...f, payToAddress: e.target.value }))} placeholder="0x…" style={{ ...inputBase, fontFamily: 'var(--nan-mono)', fontSize: 12 }} />
            </Field>
          </div>
          <div style={{ fontSize: 11, color: T3 }}>Payers can use either your Nαn handle or wallet address.</div>
            </>
          )}
        </div>

        <div style={{ background: SURF, ...look, borderRadius: 20, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: TEXT }}>Bill To</div>
          <Field t2={T2} red={RED} label="Client name *" error={errors.customerName}>
            <input value={form.customerName} onChange={e => setForm(f => ({ ...f, customerName: e.target.value }))} placeholder="Client name or company" style={{ ...inputBase, borderColor: errors.customerName ? 'rgba(239,68,68,0.5)' : BDR }} />
          </Field>
          <Field t2={T2} red={RED} label="Client email">
            <input value={form.customerEmail} onChange={e => setForm(f => ({ ...f, customerEmail: e.target.value }))} placeholder="client@email.com" style={inputBase} />
          </Field>
        </div>

        <div style={{ background: SURF, ...look, borderRadius: 20, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            <Field t2={T2} red={RED} label="Issue date">
              <NanDatePicker value={form.issueDate} onChange={v => setForm(f => ({ ...f, issueDate: v }))} placeholder="Select date" />
            </Field>
            <Field t2={T2} red={RED} label="Due date *" error={errors.dueDate}>
              <NanDatePicker value={form.dueDate} onChange={v => setForm(f => ({ ...f, dueDate: v }))} placeholder="Select date" />
            </Field>
          </div>
          <Field t2={T2} red={RED} label="Currency">
            <CurrencyPicker value={form.currency} onChange={v => setForm(f => ({ ...f, currency: v }))} />
          </Field>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {[7, 14, 30, 60].map(d => (
              <button key={d} onClick={() => setForm(f => ({ ...f, dueDate: inDays(d) }))} style={{ height: 26, padding: '0 10px', background: SURF2, border: `1px solid ${BDR}`, borderRadius: 7, fontSize: 11, fontWeight: 600, color: T2, cursor: 'pointer', fontFamily: F, whiteSpace: 'nowrap' }}>
                Net {d}
              </button>
            ))}
          </div>
        </div>

        <div style={{ background: SURF, ...look, borderRadius: 20, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: `1px solid ${BDR}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: TEXT }}>Line Items</div>
            <button onClick={addItem} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: BLUE, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F }}>
              <Plus size={13} /> Add item
            </button>
          </div>
          {errors.items && <div style={{ padding: '8px 16px', fontSize: 12, color: RED, display: 'flex', alignItems: 'center', gap: 5 }}><AlertCircle size={12} />{errors.items}</div>}
          {form.items.map((item, idx) => (
            <div key={item.id} style={{ padding: 14, borderBottom: idx < form.items.length - 1 ? `1px solid ${BDR}` : 'none' }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8 }}>
                <input value={item.name} onChange={e => updateItem(item.id, { name: e.target.value })} placeholder="Item name" style={{ ...inputBase, flex: 2 }} />
                {form.items.length > 1 && (
                  <button onClick={() => removeItem(item.id)} style={{ width: 34, height: 38, flexShrink: 0, background: SURF2, border: `1px solid ${BDR}`, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                    <X size={13} color={T2} />
                  </button>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 8, marginBottom: 8 }}>
                <Field t2={T2} red={RED} label="Qty"><input type="number" min="1" value={item.quantity} onChange={e => updateItem(item.id, { quantity: Math.max(1, parseFloat(e.target.value) || 1) })} style={inputBase} /></Field>
                <Field t2={T2} red={RED} label={`Unit price (${form.currency})`}><input type="number" min="0" step="0.01" value={item.unitPrice || ''} onChange={e => updateItem(item.id, { unitPrice: parseFloat(e.target.value) || 0 })} placeholder="0.00" style={inputBase} /></Field>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <Field t2={T2} red={RED} label="Discount %"><input type="number" min="0" max="100" value={item.discount ?? ''} onChange={e => updateItem(item.id, { discount: parseFloat(e.target.value) || 0 })} placeholder="0" style={inputBase} /></Field>
                <Field t2={T2} red={RED} label="Tax %"><input type="number" min="0" max="100" value={item.tax ?? ''} onChange={e => updateItem(item.id, { tax: parseFloat(e.target.value) || 0 })} placeholder="0" style={inputBase} /></Field>
              </div>
              {item.name && item.unitPrice > 0 && (
                <div style={{ marginTop: 6, fontSize: 12, color: T2, textAlign: 'right' }}>
                  Line total: <strong style={{ color: TEXT }}>{fmtAmt(lineTotal(item), form.currency)}</strong>
                </div>
              )}
            </div>
          ))}
          <div style={{ padding: '12px 16px', background: SURF2, borderTop: `1px solid ${BDR}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>Total</span>
              <span style={{ fontSize: 18, fontWeight: 600, color: BLUE }}>{fmtAmt(totals.total, form.currency)}</span>
            </div>
          </div>
        </div>

        <div style={{ background: SURF, ...look, borderRadius: 20, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: TEXT }}>Notes & Instructions</div>
          <Field t2={T2} red={RED} label="Notes (optional)">
            <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Thank you for your business!" rows={3} style={{ ...inputBase, resize: 'vertical', lineHeight: 1.5 }} />
          </Field>
          <Field t2={T2} red={RED} label="Payment instructions">
            <textarea value={form.paymentInstructions} onChange={e => setForm(f => ({ ...f, paymentInstructions: e.target.value }))} placeholder="Pay via the link below, or send USDC directly to the address above." rows={2} style={{ ...inputBase, resize: 'vertical', lineHeight: 1.5 }} />
          </Field>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => isEdit ? setView('detail') : setView('list')} style={btnGhost}>Cancel</button>
          {!isEdit && (
            <button onClick={() => handleCreate('draft')} style={{ ...btnGhost, flex: 1 }}>
              <Clock size={15} /> Save draft
            </button>
          )}
          <button onClick={() => isEdit ? handleUpdate() : handleCreate('sent')} style={btnPrimary}>
            <Check size={15} /> {isEdit ? 'Save changes' : 'Create & send'}
          </button>
        </div>
      </div>
    </div>
  )
}
