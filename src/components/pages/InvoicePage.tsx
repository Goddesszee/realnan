/**
 * InvoicePage — the Payment requests page (kind 'request') and the Invoices page (kind 'invoice'). Two screens, one set of records.
 *
 * Quick Request mode  — amount + recipient + note. 10 seconds to create.
 * Full Invoice mode   — business info, line items, tax, Net terms, PDF.
 *
 * Both save as Invoice records (mode: 'quick' | 'full').
 * Each screen lists and creates only its own kind: a request is a quick one, an invoice is a full one.
 */
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { useGoBack } from '../../hooks/useGoBack'
import { useState, useMemo, useCallback } from 'react'
import {
  Plus, X, Check, AlertCircle,
  ArrowRight, Clock, ExternalLink,
  ChevronDown, RefreshCw,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore, type Invoice, type InvoiceLineItem, type InvoiceStatus, type RecurringTask } from '../../store/appStore'
import { NanDatePicker } from '../ui/NanSelect'
import { useDisplayCurrency } from '../../lib/display-currency'
import { showIncomeStatement } from '../../lib/income-statement'
import { useAccount } from 'wagmi'
import { useWorkspace } from '../../hooks/useWorkspace'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { TokenLogo } from '../ui/TokenLogo'
import { useNanTheme } from '../../hooks/useNanTheme'
import { InvoiceStepFlow } from './InvoiceStepFlow'
import { RequestMoneyFlow } from './RequestMoneyFlow'
import { InvoiceDetailScreen } from './InvoiceDetailScreen'
import { InvoiceList } from './InvoiceList'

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

export function InvoicePage({ kind = 'invoice' }: { kind?: 'invoice' | 'request' }) {
  const isRequestPage = kind === 'request'
  const goBackFromInvoices = useGoBack(isRequestPage ? 'payment-requests' : 'invoices')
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
  const { auth, profile, invoices, addInvoice, updateInvoice, removeInvoice, addContact, recurringTasks, addRecurringTask, updateRecurringTask } = useAppStore()
  const personalWallet = wagmiAddress ?? auth?.circleWalletAddress ?? auth?.walletAddress ?? ''
  // In the business workspace an invoice is paid into the business account's own Arc address and is listed only there.
  const { business, bizArc } = useBusinessMode()
  // The company name is already on the business account, so it fills in by itself (the personal name in the personal workspace).
  const ws = useWorkspace(personalWallet)
  const walletAddress = business ? bizArc : personalWallet
  const scope = business ? { workspace: 'business' as const } : {}
  // The address an invoice pays to: the business address in business, otherwise what was typed or the wallet.
  const payTo = (typed: string): string | undefined => business ? (bizArc || undefined) : (typed.trim() || undefined)

  type View = 'list' | 'new' | 'detail' | 'edit'
  type NewMode = 'quick' | 'full'

  const [view,        setView]        = useState<View>(kind === 'request' ? 'new' : 'list')
  const [newMode,     setNewMode]     = useState<NewMode>('quick')
  const [selectedId,  setSelectedId]  = useState<string | null>(null)
  const [form,        setForm]        = useState<DraftForm>(() => emptyForm(walletAddress))
  const [errors,      setErrors]      = useState<Partial<Record<keyof DraftForm | 'items', string>>>({})
  const [filterStatus] = useState<InvoiceStatus | 'all' | 'unpaid'>('all')

  const selected = useMemo(() => invoices.find(i => i.id === selectedId) ?? null, [invoices, selectedId])
  const totals   = useMemo(() => computeTotals(form.items), [form.items])
  const scoped = useMemo(() => invoices.filter(i => (business ? i.workspace === 'business' : i.workspace !== 'business')
    && (((i as Invoice & { mode?: string }).mode === 'quick') === isRequestPage)), [invoices, business, isRequestPage])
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
      customerName: form.quickRecipient.trim() || 'Customer',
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



  const updateItem = (id: string, patch: Partial<InvoiceLineItem>) =>
    setForm(f => ({ ...f, items: f.items.map(it => it.id === id ? { ...it, ...patch } : it) }))
  const addItem    = () => setForm(f => ({ ...f, items: [...f.items, emptyItem()] }))
  const removeItem = (id: string) => setForm(f => ({ ...f, items: f.items.filter(it => it.id !== id) }))

  const openNew = () => {
    setFilledFor(senderKey)
    setForm(emptyForm(walletAddress, senderDefaults))
    setErrors({})
    setNewMode(isRequestPage ? 'quick' : 'full')
    setView('new')
  }

  const renderHeader = (title: string, onBack?: () => void) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '4px 0 2px', marginBottom: 12 }}>
      {onBack && <RoundBack onClick={onBack} bg={SURF} border={`1px solid ${BDR}`} color={TEXT} />}
      <h1 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 22, fontWeight: 700, color: TEXT, letterSpacing: '-0.02em' }}>{title}</h1>
    </div>
  )

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW: LIST
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === 'list') {
    return (
      <InvoiceList items={filtered} isRequest={isRequestPage} desktop={desktop}
        onBack={isRequestPage ? openNew : goBackFromInvoices} onOpen={id => { setSelectedId(id); setView('detail') }} onNew={openNew}
        hasPaid={stats.revenue > 0} onStatement={() => showIncomeStatement(scoped)} />
    )
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW: DETAIL
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === 'detail' && selected) {
    const isQuick = (selected as Invoice & { mode?: string }).mode === 'quick'
    return (
      <InvoiceDetailScreen
        inv={selected}
        approx={(selected.currency === 'USDC' || selected.currency === 'USD') ? localCcy.approx(selected.total) : null}
        onBack={() => setView('list')}
        onUpdate={patch => updateInvoice(selected.id, { ...patch, updatedAt: new Date().toISOString() })}
        onEdit={() => openEdit(selected)}
        onDelete={() => { removeInvoice(selected.id); setView('list'); toast.success('Deleted') }}
        extra={!isQuick || selected.payments.length > 0 ? (
          <>
          {/* ── Autopay toggle ── */}
          {!isQuick && !business && ['sent', 'viewed', 'partially_paid', 'overdue'].includes(selected.status) && (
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

          </>
        ) : undefined}
      />
    )
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW: NEW — mode chooser + quick form + full form
  // ═══════════════════════════════════════════════════════════════════════════
  if (view === 'new') {

    // ── Quick form ────────────────────────────────────────────────────────────
    if (newMode === 'quick') return (
      <RequestMoneyFlow form={form} setForm={setForm as never} error={errors.quickAmount} business={business}
        onExit={() => (isRequestPage ? goBackFromInvoices() : setView('list'))} onCreate={handleCreateQuick}
        onHistory={isRequestPage && scoped.length > 0 ? () => setView('list') : undefined} />
    )
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // VIEW: NEW (full) / EDIT — shared full invoice form
  // ═══════════════════════════════════════════════════════════════════════════
  // A new full invoice is made in three steps; they fill in this same form and end in the same Save draft and Create & send.
  if (view === 'new' && newMode === 'full') return (
    <InvoiceStepFlow form={form} setForm={setForm} total={totals.total} business={business} bizArc={bizArc}
      onExit={() => setView('list')} onSaveDraft={() => handleCreate('draft')} onCreate={() => handleCreate('sent')} />
  )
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
