/**
 * PaymentRequestsPage — NAN Payment Requests management hub
 * Three sub-views: list → create form → detail
 */
import { printInvoice, paymentRequestAsInvoice } from '../../lib/invoice-pdf'
import { shareLink as shareLinkTo } from '../../lib/share-sheet'
import React, { useState, useMemo } from 'react'
import {
  Plus, Search, ChevronRight, Copy, Share2, Printer,
  X, Check, Clock, CheckCircle2, XCircle, Eye,
  Link2, FileText, Users, Trash2,
  AlertCircle, CalendarDays, DollarSign, User, MessageCircle, Bell, ChevronDown,
} from 'lucide-react'
import { requestMessage, requestReminder, splitMessage, splitReminder, splitProgress } from '../../lib/pay-messages'
import { shareOnWhatsApp } from '../../lib/whatsapp'
import { toast } from 'sonner'
import { useAppStore, PaymentRequest, PaymentRequestStatus, GroupPaymentRequest, GroupPaymentSplit } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useAccount } from 'wagmi'
import { syncPrCreate, syncPrUpdate, syncPrDelete, syncGprUpdate } from '../../hooks/useBackendSync'

const F    = "'DM Sans', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
const BLUE = 'var(--nan-blue)'
const GREEN = 'var(--nan-green)'
const RED   = 'var(--nan-red)'
const GOLD  = 'var(--nan-gold)'

// ── Status helpers ─────────────────────────────────────────────────────────────
const STATUS_META: Record<PaymentRequestStatus, { label: string; color: string; bg: string; Icon: React.ElementType }> = {
  pending:   { label: 'Pending',   color: GOLD,  bg: 'rgba(245,158,11,0.10)',   Icon: Clock },
  viewed:    { label: 'Viewed',    color: BLUE,  bg: 'rgba(18,89,245,0.08)',   Icon: Eye },
  paid:      { label: 'Paid',      color: GREEN, bg: 'rgba(16,185,129,0.10)',    Icon: CheckCircle2 },
  expired:   { label: 'Expired',   color: RED,   bg: 'rgba(239,68,68,0.08)',   Icon: XCircle },
  cancelled: { label: 'Cancelled', color: '#8A8FA8', bg: 'rgba(138,143,168,0.08)', Icon: XCircle },
}

function StatusBadge({ status }: { status: PaymentRequestStatus }) {
  const m = STATUS_META[status]
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      padding: '3px 10px', borderRadius: 20,
      background: m.bg, fontSize: 11, fontWeight: 600,
      color: m.color, letterSpacing: '0.04em', whiteSpace: 'nowrap',
    }}>
      <m.Icon size={10} /> {m.label}
    </span>
  )
}

// ── Build the payment link for a request ──────────────────────────────────────
function buildPayLink(req: PaymentRequest): string {
  const base = window.location.origin
  const params = new URLSearchParams()
  params.set('pr', req.id)
  params.set('pay', req.creatorAddress ?? '')
  params.set('amount', String(req.amount))
  if (req.title) params.set('note', req.title)
  return `${base}?${params.toString()}`
}

// ── Row — module-level so it never remounts on parent re-render ───────────────
function Row({ label, value, mono, bdr, t3, text }: {
  label: string; value: string; mono?: boolean
  bdr: string; t3: string; text: string
}) {
  return (
    <div style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
      padding: '10px 0', borderBottom: `1px solid ${bdr}`, gap: 16,
    }}>
      <span style={{ fontSize: 12, color: t3, whiteSpace: 'nowrap', paddingTop: 1 }}>{label}</span>
      <span style={{
        fontSize: 12, fontWeight: 600, color: text, textAlign: 'right',
        wordBreak: 'break-all', fontFamily: mono ? MONO : F,
      }}>{value}</span>
    </div>
  )
}

// ── Field — module-level so it never remounts on parent re-render ─────────────
function Field({ label, error, labelColor = '#6B7280', children }: {
  label: string; error?: string; labelColor?: string; children: React.ReactNode
}) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: labelColor, marginBottom: 6, letterSpacing: '0.03em' }}>
        {label}
      </label>
      {children}
      {error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 5 }}>
          <AlertCircle size={12} color={RED} />
          <span style={{ fontSize: 11, color: RED }}>{error}</span>
        </div>
      )}
    </div>
  )
}

// ── sub-views ──────────────────────────────────────────────────────────────────
type SubView = 'list' | 'create' | 'detail' | 'split-create' | 'split-detail'

// ── List view ─────────────────────────────────────────────────────────────────
function ListView({
  onNew,
  onOpen,
  onSplit,
  onOpenGroup,
}: {
  onNew: () => void
  onOpen: (req: PaymentRequest) => void
  onSplit: () => void
  onOpenGroup: (g: GroupPaymentRequest) => void
}) {
  const C = useNanTheme()
  const { paymentRequests, updatePaymentRequest, groupPaymentRequests, removeGroupPaymentRequest } = useAppStore()
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<PaymentRequestStatus | 'all'>('all')

  // Auto-expire past-due pending/viewed requests
  useMemo(() => {
    const now = new Date()
    paymentRequests.forEach(r => {
      if ((r.status === 'pending' || r.status === 'viewed') && r.dueDate) {
        if (new Date(r.dueDate) < now) {
          updatePaymentRequest(r.id, { status: 'expired' })
        }
      }
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentRequests.length])

  const filtered = useMemo(() => {
    return [...paymentRequests]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .filter(r => statusFilter === 'all' || r.status === statusFilter)
      .filter(r => {
        if (!search) return true
        const q = search.toLowerCase()
        return (
          r.title.toLowerCase().includes(q) ||
          r.refNumber.toLowerCase().includes(q) ||
          (r.recipientName?.toLowerCase().includes(q) ?? false) ||
          (r.reference?.toLowerCase().includes(q) ?? false)
        )
      })
  }, [paymentRequests, statusFilter, search])

  const totals = useMemo(() => ({
    pending:  paymentRequests.filter(r => r.status === 'pending' || r.status === 'viewed').reduce((s, r) => s + r.amount, 0),
    paid:     paymentRequests.filter(r => r.status === 'paid').reduce((s, r) => s + r.amount, 0),
    total:    paymentRequests.reduce((s, r) => s + r.amount, 0),
    count:    paymentRequests.filter(r => r.status === 'pending' || r.status === 'viewed').length,
  }), [paymentRequests])

  const statuses: Array<{ id: PaymentRequestStatus | 'all'; label: string }> = [
    { id: 'all',      label: 'All' },
    { id: 'pending',  label: 'Pending' },
    { id: 'viewed',   label: 'Viewed' },
    { id: 'paid',     label: 'Paid' },
    { id: 'expired',  label: 'Expired' },
    { id: 'cancelled',label: 'Cancelled' },
  ]

  return (
    <div style={{ width: '100%', paddingBottom: 16 }}>

      {/* ── Header ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 0 16px' }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 600, color: C.text, margin: 0, letterSpacing: '-0.03em', lineHeight: 1.1 }}>
            Payment Requests
          </h1>
          <p style={{ fontSize: 12, color: C.t3, marginTop: 3, marginBottom: 0 }}>
            Create, share and track payment requests
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          <button
            onClick={onSplit}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '10px 14px', borderRadius: 12,
              background: C.surf, border: `1px solid ${C.bdr}`, color: C.text,
              fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F,
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            <Users size={15} /> Split
          </button>
          <button
            onClick={onNew}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '10px 14px', borderRadius: 12,
              background: BLUE, border: 'none', color: '#fff',
              fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F,
              boxShadow: '0 4px 16px rgba(18,89,245,0.28)',
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            <Plus size={15} /> New
          </button>
        </div>
      </div>

      {/* ── Group/Split requests ── */}
      {groupPaymentRequests.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>Split Bills</div>
          <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, overflow: 'hidden' }}>
            {groupPaymentRequests.map((g, idx) => {
              const paidCount = g.splits.filter(s => s.status === 'paid').length
              const allPaid = paidCount === g.splits.length
              return (
                <div key={g.id} style={{ display: 'flex', borderBottom: idx < groupPaymentRequests.length - 1 ? `1px solid ${C.bdr}` : 'none', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
                  onClick={() => onOpenGroup(g)}>
                  {/* Left green strip for split bills */}
                  <div style={{ width: 4, flexShrink: 0, background: allPaid ? GREEN : 'var(--nan-gold)', borderRadius: idx === 0 ? '0 0 0 0' : '0' }} />
                  <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px' }}>
                    {/* Stacked initials */}
                    <div style={{ position: 'relative', width: 44, height: 44, flexShrink: 0 }}>
                      {g.splits.slice(0, 3).map((sp, i) => {
                        const colors = ['#DBEAFE','#D1FAE5','#FEF3C7','#FCE7F3']
                        const textColors = ['#0E47CC','#065F46','#92400E','#9D174D']
                        return (
                          <div key={sp.id} style={{
                            position: 'absolute',
                            left: i * 10, top: i * 6,
                            width: 28, height: 28,
                            borderRadius: '50%',
                            background: colors[i % colors.length],
                            border: `2px solid ${C.bg}`,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 10, fontWeight: 600,
                            color: textColors[i % textColors.length],
                            zIndex: 3 - i,
                          }}>
                            {sp.name[0]?.toUpperCase() ?? '?'}
                          </div>
                        )
                      })}
                      {g.splits.length > 3 && (
                        <div style={{ position: 'absolute', left: 30, top: 18, width: 22, height: 22, borderRadius: '50%', background: C.surf2, border: `2px solid ${C.bg}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 600, color: C.t2, zIndex: 0 }}>
                          +{g.splits.length - 3}
                        </div>
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                        <span style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.08em', padding: '2px 7px', borderRadius: 99, background: 'rgba(245,158,11,0.10)', color: GOLD, whiteSpace: 'nowrap' }}>
                          SPLIT BILL
                        </span>
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.title}</div>
                      <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>{paidCount}/{g.splits.length} paid · {g.totalAmount.toFixed(2)} {g.currency}</div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                      <span style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 20, background: allPaid ? 'rgba(16,185,129,0.10)' : 'rgba(245,158,11,0.08)', color: allPaid ? GREEN : GOLD }}>
                        {allPaid ? 'Completed' : `${g.splits.length - paidCount} pending`}
                      </span>
                      <button onClick={e => { e.stopPropagation(); removeGroupPaymentRequest(g.id); toast.success('Split deleted') }}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}>
                        <Trash2 size={13} color={C.t3} />
                      </button>
                    </div>
                    <ChevronRight size={14} color={C.t3} />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── Summary cards ── */}
      {paymentRequests.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, marginBottom: 16 }}>
          {[
            { label: 'Pending', count: totals.count, sub: totals.pending.toFixed(2), color: GOLD },
            { label: 'Paid',    count: paymentRequests.filter(r => r.status === 'paid').length, sub: totals.paid.toFixed(2), color: GREEN },
            { label: 'Total',   count: paymentRequests.length, sub: totals.total.toFixed(2), color: BLUE },
          ].map(s => (
            <div key={s.label} style={{
              background: C.surf, border: `1px solid ${C.bdr}`,
              borderRadius: 16, padding: '14px 12px', minWidth: 0,
            }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase' as const, letterSpacing: '0.07em', marginBottom: 6 }}>{s.label}</div>
              <div style={{ fontSize: 22, fontWeight: 600, color: s.color, fontFamily: MONO, lineHeight: 1, marginBottom: 4, overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.count}</div>
              <div style={{ fontSize: 10, fontWeight: 600, color: C.t2, fontFamily: MONO, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.sub} USDC</div>
            </div>
          ))}
        </div>
      )}

      {/* ── Search ── */}
      <div style={{ position: 'relative', marginBottom: 10 }}>
        <Search size={14} color={C.t3} style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search requests…"
          style={{
            width: '100%', padding: '12px 12px 12px 38px', boxSizing: 'border-box',
            background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 12,
            fontSize: 14, fontFamily: F, color: C.text, outline: 'none',
          }}
        />
        {search && (
          <button onClick={() => setSearch('')} style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}>
            <X size={14} color={C.t3} />
          </button>
        )}
      </div>

      {/* ── Filter chips ── */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 16, overflowX: 'auto', paddingBottom: 2, msOverflowStyle: 'none', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}>
        {statuses.map(s => {
          const active = statusFilter === s.id
          return (
            <button key={s.id} onClick={() => setStatusFilter(s.id)} style={{
              padding: '7px 14px', borderRadius: 20, cursor: 'pointer', fontFamily: F,
              fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0,
              background: active ? BLUE : C.surf,
              color: active ? '#fff' : C.t2,
              border: `1px solid ${active ? BLUE : C.bdr}`,
              transition: 'all 0.15s', WebkitTapHighlightColor: 'transparent',
            }}>{s.label}</button>
          )
        })}
      </div>

      {/* ── Empty state ── */}
      {filtered.length === 0 && (
        <div style={{ textAlign: 'center', padding: '64px 20px' }}>
          <div style={{
            width: 60, height: 60, borderRadius: 18,
            background: C.surf, border: `1px solid ${C.bdr}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px',
          }}>
            {search || statusFilter !== 'all' ? <Search size={24} color={C.t3} /> : <FileText size={24} color={C.t3} />}
          </div>
          <div style={{ fontSize: 17, fontWeight: 600, color: C.text, marginBottom: 8 }}>
            {search ? 'No results found' : statusFilter !== 'all' ? `No ${statusFilter} requests` : 'No payment requests yet'}
          </div>
          <div style={{ fontSize: 13, color: C.t3, marginBottom: 28, lineHeight: 1.65, maxWidth: 280, margin: '0 auto 28px' }}>
            {search || statusFilter !== 'all'
              ? 'Try different search terms or clear the filter.'
              : 'Create a payment request and share the link to get paid instantly.'}
          </div>
          {!search && statusFilter === 'all' && (
            <button onClick={onNew} style={{
              display: 'inline-flex', alignItems: 'center', gap: 7,
              padding: '13px 24px', borderRadius: 12,
              background: BLUE, border: 'none', color: '#fff',
              fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F,
              boxShadow: '0 4px 16px rgba(18,89,245,0.25)',
              WebkitTapHighlightColor: 'transparent',
            }}>
              <Plus size={15} /> Create Request
            </button>
          )}
          {(search || statusFilter !== 'all') && (
            <button onClick={() => { setSearch(''); setStatusFilter('all') }} style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '10px 20px', borderRadius: 10,
              background: C.surf, border: `1px solid ${C.bdr}`, color: C.t2,
              fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F,
            }}>
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* ── Request list ── */}
      {filtered.length > 0 && (
        <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, overflow: 'hidden' }}>
          {filtered.map((req, idx) => (
            <div
              key={req.id}
              onClick={() => onOpen(req)}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '16px',
                borderBottom: idx < filtered.length - 1 ? `1px solid ${C.bdr}` : 'none',
                cursor: 'pointer', transition: 'background 0.1s',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              {/* Icon — Link2 distinguishes pay-link requests from invoices */}
              <div style={{
                width: 44, height: 44, borderRadius: 13, flexShrink: 0,
                background: 'rgba(18,89,245,0.07)',
                border: '1px solid rgba(18,89,245,0.15)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Link2 size={18} color={BLUE} />
              </div>

              {/* Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                  <span style={{ fontSize: 9, fontWeight: 600, letterSpacing: '0.08em', padding: '2px 7px', borderRadius: 99, background: 'rgba(18,89,245,0.08)', color: BLUE, whiteSpace: 'nowrap' }}>
                    PAY LINK
                  </span>
                </div>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {req.title}
                </div>
                <div style={{ fontSize: 11, color: C.t3, marginTop: 2, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: MONO }}>{req.refNumber}</span>
                  {req.recipientName && <><span>·</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 80 }}>{req.recipientName}</span></>}
                  {req.dueDate && <><span>·</span><span>Due {new Date(req.dueDate).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</span></>}
                </div>
              </div>

              {/* Amount + status */}
              <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: req.status === 'paid' ? GREEN : C.text, fontFamily: MONO, whiteSpace: 'nowrap' }}>
                  {req.amount.toFixed(2)} <span style={{ fontSize: 10, color: C.t3, fontWeight: 600 }}>{req.currency}</span>
                </div>
                <StatusBadge status={req.status} />
              </div>

              <ChevronRight size={14} color={C.t3} style={{ flexShrink: 0, marginLeft: 2 }} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Create form ───────────────────────────────────────────────────────────────
function CreateForm({
  onBack,
  onCreated,
}: {
  onBack: () => void
  onCreated: (req: PaymentRequest) => void
}) {
  const C = useNanTheme()
  const { addPaymentRequest, mainWalletAddress, auth } = useAppStore()
  const { address: wagmiAddress } = useAccount()
  const ownAddress = wagmiAddress ?? (auth?.circleWalletAddress) ?? mainWalletAddress

  const [title, setTitle] = useState('')
  const [recipient, setRecipient] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<'USDC' | 'EURC'>('USDC')
  const [dueDate, setDueDate] = useState('')
  const [note, setNote] = useState('')
  const [reference, setReference] = useState('')
  const [nanHandle, setNanHandle] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [showMore, setShowMore] = useState(false)

  const validate = () => {
    const e: Record<string, string> = {}
    const n = parseFloat(amount)
    if (!amount || isNaN(n) || n <= 0) e.amount = 'Enter a valid amount greater than 0'
    if (dueDate && new Date(dueDate) < new Date()) e.dueDate = 'Due date must be in the future'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const handleSubmit = () => {
    if (!validate()) return
    if (!ownAddress) {
      toast.error('Connect a wallet first so we know where to receive payment')
      return
    }
    setSubmitting(true)
    const id = addPaymentRequest({
      title: title.trim() || 'Payment request',
      description: note.trim() || undefined,
      recipientName: recipient.trim() || undefined,
      amount: parseFloat(amount),
      currency,
      dueDate: dueDate || undefined,
      note: note.trim() || undefined,
      reference: reference.trim() || undefined,
      status: 'pending',
      creatorAddress: ownAddress,
      creatorNanHandle: nanHandle.trim().replace(/^@/, '') || undefined,
    })
    // Find the newly created request
    const { paymentRequests } = useAppStore.getState()
    const req = paymentRequests.find(r => r.id === id)
    setSubmitting(false)
    if (req) {
      void syncPrCreate(ownAddress, req)
      toast.success(`Request ${req.refNumber} created`)
      onCreated(req)
    }
  }

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '11px 14px', boxSizing: 'border-box',
    background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 10,
    fontSize: 14, fontFamily: F, color: C.text, outline: 'none',
  }

  const errStyle = (key: string): React.CSSProperties => errors[key]
    ? { ...inputStyle, borderColor: RED }
    : inputStyle

  return (
    <div style={{ width: '100%', paddingBottom: 16 }}>

      {/* ── Header ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '20px 0 20px' }}>
        <button onClick={onBack} style={{
          width: 36, height: 36, borderRadius: 10,
          background: C.surf, border: `1px solid ${C.bdr}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', flexShrink: 0, WebkitTapHighlightColor: 'transparent',
        }}>
          <X size={16} color={C.t2} />
        </button>
        <div>
          <h2 style={{ fontSize: 19, fontWeight: 600, color: C.text, margin: 0, letterSpacing: '-0.025em' }}>New Payment Request</h2>
          <p style={{ fontSize: 12, color: C.t3, margin: 0 }}>Enter an amount, then send the link</p>
        </div>
      </div>

      <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: '20px' }}>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 10, marginBottom: 16 }}>
          <Field labelColor={C.t2} label="Amount" error={errors.amount}>
            <div style={{ position: 'relative' }}>
              <DollarSign size={14} color={C.t3} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
              <input
                type="number" inputMode="decimal" min="0" step="0.01" autoFocus
                value={amount} onChange={e => { setAmount(e.target.value); setErrors(p => ({ ...p, amount: '' })) }}
                placeholder="0.00"
                style={{ ...errStyle('amount'), paddingLeft: 34, minHeight: 48, fontSize: 18, fontWeight: 600 }}
              />
            </div>
          </Field>
          <Field labelColor={C.t2} label="Currency">
            <select
              value={currency} onChange={e => setCurrency(e.target.value as 'USDC' | 'EURC')}
              style={{ ...inputStyle, minHeight: 48, cursor: 'pointer' }}
            >
              <option value="USDC">USDC</option>
              <option value="EURC">EURC</option>
            </select>
          </Field>
        </div>

        <Field labelColor={C.t2} label="Who should pay? (optional)">
          <div style={{ position: 'relative' }}>
            <User size={14} color={C.t3} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
            <input
              value={recipient} onChange={e => setRecipient(e.target.value)}
              placeholder="Name, email or name.nan"
              style={{ ...inputStyle, paddingLeft: 34 }}
            />
          </div>
        </Field>

        <Field labelColor={C.t2} label="What is it for? (optional)">
          <input
            value={title} onChange={e => setTitle(e.target.value)}
            placeholder="e.g. Rent, Dinner, Design work"
            style={inputStyle}
          />
        </Field>

        <button
          type="button" onClick={() => setShowMore(v => !v)} aria-expanded={showMore}
          style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 44, padding: 0, marginBottom: showMore ? 8 : 12, background: 'none', border: 'none', color: BLUE, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}
        >
          <ChevronDown size={15} style={{ transform: showMore ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
          {showMore ? 'Hide details' : 'Add details (due date, note, reference)'}
        </button>

        {showMore && (
          <>
            <Field labelColor={C.t2} label="Due date" error={errors.dueDate}>
              <div style={{ position: 'relative' }}>
                <CalendarDays size={14} color={C.t3} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                <input
                  type="date"
                  value={dueDate} onChange={e => { setDueDate(e.target.value); setErrors(p => ({ ...p, dueDate: '' })) }}
                  min={new Date().toISOString().slice(0, 10)}
                  style={{ ...errStyle('dueDate'), paddingLeft: 34, colorScheme: C.isDark ? 'dark' : 'light' }}
                />
              </div>
            </Field>

            <Field labelColor={C.t2} label="Note">
              <textarea
                value={note} onChange={e => setNote(e.target.value)}
                rows={2}
                placeholder="Any additional payment instructions or notes"
                style={{ ...inputStyle, resize: 'vertical', minHeight: 64 }}
              />
            </Field>

            <Field labelColor={C.t2} label="Your reference">
              <input
                value={reference} onChange={e => setReference(e.target.value)}
                placeholder="e.g. Invoice #1234, Project code"
                style={inputStyle}
              />
            </Field>

            <Field labelColor={C.t2} label="Your Nαn name">
              <input
                value={nanHandle} onChange={e => setNanHandle(e.target.value)}
                placeholder="@yourname. Lets payers use your Nαn name"
                style={inputStyle}
              />
            </Field>
          </>
        )}

        {!ownAddress && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '10px 14px', borderRadius: 10,
            background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)',
            marginBottom: 14,
          }}>
            <AlertCircle size={14} color={GOLD} />
            <span style={{ fontSize: 12, color: GOLD, fontWeight: 500 }}>
              Connect a wallet first. Your address is used to receive the payment
            </span>
          </div>
        )}

        <button
          onClick={handleSubmit}
          disabled={submitting}
          style={{
            width: '100%', padding: '14px', borderRadius: 12,
            background: BLUE, border: 'none', color: '#fff',
            fontSize: 15, fontWeight: 600, cursor: submitting ? 'not-allowed' : 'pointer',
            fontFamily: F, opacity: submitting ? 0.7 : 1,
            boxShadow: '0 4px 16px rgba(18,89,245,0.28)',
          }}
        >
          {submitting ? 'Creating…' : 'Create request'}
        </button>
      </div>
    </div>
  )
}

// ── Detail view ───────────────────────────────────────────────────────────────
function DetailView({
  req: initialReq,
  onBack,
}: {
  req: PaymentRequest
  onBack: () => void
}) {
  const C = useNanTheme()
  const { updatePaymentRequest, removePaymentRequest, paymentRequests, setActiveView } = useAppStore()
  const { address: wagmiAddr } = useAccount()
  const _detailWallet = (wagmiAddr ?? '').toLowerCase()
  // Always read from store so status updates are live
  const req = paymentRequests.find(r => r.id === initialReq.id) ?? initialReq

  const [copied, setCopied] = useState(false)
  const payLink = buildPayLink(req)

  const canCancel = req.status === 'pending' || req.status === 'viewed'
  const canDelete = req.status === 'cancelled' || req.status === 'expired'

  const copyLink = () => {
    void navigator.clipboard.writeText(payLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    toast.success('Payment link copied')
    // Mark as viewed once the link is copied (requester shared it)
    if (req.status === 'pending') updatePaymentRequest(req.id, { status: 'viewed' })
  }

  const shareLink = () => {
    void shareLinkTo({ title: `Payment Request: ${req.title}`, text: `${requestMessage(req)} Pay securely here:`, url: payLink })
    if (req.status === 'pending') updatePaymentRequest(req.id, { status: 'viewed' })
  }

  const handleCancel = () => {
    updatePaymentRequest(req.id, { status: 'cancelled' })
    void syncPrUpdate(_detailWallet, req.id, { status: 'cancelled' })
    toast.success('Request cancelled')
    onBack()
  }

  const handleDelete = () => {
    removePaymentRequest(req.id)
    void syncPrDelete(_detailWallet, req.id)
    toast.success('Request deleted')
    onBack()
  }

  // Row is defined at module level — pass theme colors as props
  const rowProps = { bdr: C.bdr, t3: C.t3, text: C.text }

  return (
    <div style={{ width: '100%', paddingBottom: 16 }}>

      {/* ── Header ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '20px 0 20px' }}>
        <button onClick={onBack} style={{
          width: 36, height: 36, borderRadius: 10,
          background: C.surf, border: `1px solid ${C.bdr}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer', flexShrink: 0, WebkitTapHighlightColor: 'transparent',
        }}>
          <X size={16} color={C.t2} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, color: C.text, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', letterSpacing: '-0.025em' }}>
            {req.title}
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <span style={{ fontSize: 11, color: C.t3, fontFamily: MONO }}>{req.refNumber}</span>
            <StatusBadge status={req.status} />
          </div>
        </div>
      </div>

      {/* ── Amount hero ── */}
      <div style={{
        background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18,
        padding: '28px 20px', marginBottom: 12, textAlign: 'center',
      }}>
        <div style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase' as const, letterSpacing: '0.1em', marginBottom: 10 }}>
          Amount Requested
        </div>
        <div style={{ fontSize: 48, fontWeight: 600, color: req.status === 'paid' ? GREEN : C.text, fontFamily: MONO, letterSpacing: '-0.04em', lineHeight: 1, marginBottom: 8 }}>
          {req.amount.toFixed(2)}
          <span style={{ fontSize: 20, fontWeight: 600, color: C.t3, marginLeft: 10 }}>{req.currency}</span>
        </div>
        {req.status === 'paid' && req.paidAt && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: GREEN, fontWeight: 600, background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.2)', borderRadius: 20, padding: '4px 12px' }}>
            <CheckCircle2 size={12} /> Paid {new Date(req.paidAt).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}
          </div>
        )}
        {req.status === 'pending' && req.dueDate && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: GOLD, fontWeight: 600, background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 20, padding: '4px 12px' }}>
            <Clock size={12} /> Due {new Date(req.dueDate).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}
          </div>
        )}
      </div>

      <button onClick={() => printInvoice(paymentRequestAsInvoice(req))} style={{
        width: '100%', marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        padding: '13px', borderRadius: 13, background: C.surf, border: `1px solid ${C.bdr}`, color: C.text,
        fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F, WebkitTapHighlightColor: 'transparent',
      }}>
        <Printer size={15} /> Print
      </button>

      {/* ── Primary actions ── */}
      {req.status !== 'paid' && req.status !== 'cancelled' && req.status !== 'expired' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
          <button onClick={copyLink} style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
            padding: '14px', borderRadius: 13,
            background: BLUE, border: 'none', color: '#fff',
            fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F,
            boxShadow: '0 4px 14px rgba(18,89,245,0.25)', WebkitTapHighlightColor: 'transparent',
          }}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied!' : 'Copy Link'}
          </button>
          <button onClick={shareLink} style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
            padding: '14px', borderRadius: 13,
            background: C.surf, border: `1px solid ${C.bdr}`, color: C.text,
            fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F,
            WebkitTapHighlightColor: 'transparent',
          }}>
            <Share2 size={15} /> Share
          </button>
        </div>
      )}

      {req.status !== 'paid' && req.status !== 'cancelled' && req.status !== 'expired' && (
        <button onClick={() => {
          shareOnWhatsApp(`${requestMessage(req)}\nPay securely here: ${payLink}`)
          if (req.status === 'pending') updatePaymentRequest(req.id, { status: 'viewed' })
        }} style={{
          width: '100%', marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          padding: '14px', borderRadius: 13, background: '#128C7E', border: 'none', color: '#fff',
          fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F, WebkitTapHighlightColor: 'transparent',
        }}>
          <MessageCircle size={16} /> Send on WhatsApp
        </button>
      )}

      {req.status === 'viewed' && (
        <button onClick={() => shareOnWhatsApp(`${requestReminder(req)}\nPay securely here: ${payLink}`)} style={{
          width: '100%', marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          padding: '14px', borderRadius: 13, background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.25)', color: GOLD,
          fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F, WebkitTapHighlightColor: 'transparent',
        }}>
          <Bell size={16} /> Remind to pay
        </button>
      )}

      {/* ── Preview link ── */}
      {req.status !== 'paid' && req.status !== 'cancelled' && req.status !== 'expired' && (
        <a href={payLink} target="_blank" rel="noopener noreferrer"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
            padding: '12px', borderRadius: 12, marginBottom: 12,
            background: C.surf, border: `1px solid ${C.bdr}`,
            color: BLUE, fontSize: 13, fontWeight: 600,
            textDecoration: 'none', fontFamily: F,
          }}
        >
          <Link2 size={13} /> Preview Payment Page
        </a>
      )}

      {/* ── Detail rows ── */}
      <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, padding: '4px 16px', marginBottom: 12 }}>
        <Row {...rowProps} label="Reference" value={req.refNumber} mono />
        {req.recipientName && <Row {...rowProps} label="Recipient" value={req.recipientName} />}
        <Row {...rowProps} label="Amount" value={`${req.amount.toFixed(2)} ${req.currency}`} mono />
        <Row {...rowProps} label="Status" value={STATUS_META[req.status].label} />
        <Row {...rowProps} label="Created" value={new Date(req.createdAt).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })} />
        {req.dueDate && <Row {...rowProps} label="Due date" value={new Date(req.dueDate).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })} />}
        {req.note && <Row {...rowProps} label="Note" value={req.note} />}
        {req.reference && <Row {...rowProps} label="Reference" value={req.reference} mono />}
        {req.paidAt && <Row {...rowProps} label="Paid on" value={new Date(req.paidAt).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })} />}
        {req.paidTxHash && <Row {...rowProps} label="Transaction" value={`${req.paidTxHash.slice(0,10)}…${req.paidTxHash.slice(-6)}`} mono />}
      </div>

      {/* ── Payment destination ── */}
      <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, padding: '14px 16px', marginBottom: 12 }}>
        <div style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase' as const, letterSpacing: '0.08em', marginBottom: 10 }}>
          Payment destination
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, fontSize: 12, fontFamily: MONO, color: C.t2, wordBreak: 'break-all', lineHeight: 1.5 }}>{req.creatorAddress ?? '-'}</span>
          <button
            onClick={() => { if (req.creatorAddress) { void navigator.clipboard.writeText(req.creatorAddress); toast.success('Address copied') } }}
            style={{ flexShrink: 0, background: C.surf2, border: `1px solid ${C.bdr}`, borderRadius: 8, padding: '7px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', WebkitTapHighlightColor: 'transparent' }}
          >
            <Copy size={13} color={C.t2} />
          </button>
        </div>
        <div style={{ fontSize: 11, color: C.t3, marginTop: 8 }}>Arc · USDC</div>
      </div>

      {/* ── If paid — view activity ── */}
      {req.status === 'paid' && (
        <button onClick={() => setActiveView('activity')} style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
          padding: '13px', borderRadius: 12, marginBottom: 12,
          background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)',
          color: GREEN, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F,
          WebkitTapHighlightColor: 'transparent',
        }}>
          <CheckCircle2 size={14} /> View in Activity
        </button>
      )}

      {/* ── Cancel / delete ── */}
      {canCancel && (
        <button onClick={handleCancel} style={{
          width: '100%', padding: '13px', borderRadius: 12,
          background: 'transparent', border: `1px solid ${C.bdr}`, color: C.t3,
          fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F,
          WebkitTapHighlightColor: 'transparent',
        }}>
          Cancel Request
        </button>
      )}
      {canDelete && (
        <button onClick={handleDelete} style={{
          width: '100%', padding: '13px', borderRadius: 12, marginTop: 8,
          background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)',
          color: RED, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F,
          WebkitTapHighlightColor: 'transparent',
        }}>
          Delete Request
        </button>
      )}
    </div>
  )
}

// ── Split bill create form ─────────────────────────────────────────────────────
export function SplitCreateForm({ onBack, onCreated }: { onBack: () => void; onCreated: (g: GroupPaymentRequest) => void }) {
  const C = useNanTheme()
  const { addGroupPaymentRequest, mainWalletAddress, auth } = useAppStore()
  const { address: wagmiAddress } = useAccount()
  const ownAddress = wagmiAddress ?? (auth?.circleWalletAddress) ?? mainWalletAddress

  const [title, setTitle]       = useState('')
  const [currency, setCurrency] = useState<'USDC' | 'EURC'>('USDC')
  const [dueDate, setDueDate]   = useState('')
  const [nanHandle, setNanHandle] = useState('')
  const [splits, setSplits]     = useState<{ id: string; name: string; email: string; amount: string }[]>([
    { id: '1', name: '', email: '', amount: '' },
    { id: '2', name: '', email: '', amount: '' },
  ])
  const [errors, setErrors]     = useState<Record<string, string>>({})

  const addSplit    = () => setSplits(s => [...s, { id: Date.now().toString(), name: '', email: '', amount: '' }])
  const removeSplit = (id: string) => setSplits(s => s.filter(sp => sp.id !== id))
  const updateSplit = (id: string, patch: Partial<typeof splits[0]>) =>
    setSplits(s => s.map(sp => sp.id === id ? { ...sp, ...patch } : sp))

  const totalAmt = splits.reduce((s, sp) => s + (parseFloat(sp.amount) || 0), 0)

  const handleCreate = () => {
    const e: Record<string, string> = {}
    if (!title.trim()) e.title = 'Required'
    splits.forEach((sp, i) => {
      if (!sp.name.trim()) e[`name-${i}`] = 'Required'
      if (!sp.amount || parseFloat(sp.amount) <= 0) e[`amount-${i}`] = 'Enter amount'
    })
    setErrors(e)
    if (Object.keys(e).length > 0) return
    if (!ownAddress) { toast.error('Connect a wallet first'); return }

    const g = addGroupPaymentRequest({
      title: title.trim(),
      currency,
      dueDate: dueDate || undefined,
      creatorAddress: ownAddress,
      creatorNanHandle: nanHandle.trim().replace(/^@/, '') || undefined,
      splits: splits.map(sp => ({
        id: sp.id,
        name: sp.name.trim(),
        email: sp.email.trim() || undefined,
        amount: parseFloat(sp.amount),
        status: 'pending' as const,
        uniqueToken: Math.random().toString(36).slice(2, 10),
      })),
    })
    toast.success('Split bill created')
    onCreated(g)
  }

  const inp: React.CSSProperties = { width: '100%', padding: '10px 12px', boxSizing: 'border-box', background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 10, fontSize: 14, fontFamily: F, color: C.text, outline: 'none' }
  const errInp = (key: string): React.CSSProperties => errors[key] ? { ...inp, borderColor: RED } : inp

  return (
    <div style={{ width: '100%', paddingBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '20px 0 20px' }}>
        <button onClick={onBack} style={{ width: 36, height: 36, borderRadius: 10, background: C.surf, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
          <X size={16} color={C.t2} />
        </button>
        <div>
          <h2 style={{ fontSize: 19, fontWeight: 600, color: C.text, margin: 0, letterSpacing: '-0.025em' }}>Split Bill</h2>
          <p style={{ fontSize: 12, color: C.t3, margin: 0 }}>Each person gets their own unique pay link</p>
        </div>
      </div>

      <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Field labelColor={C.t2} label="What's this for? *" error={errors.title}>
          <input value={title} onChange={e => { setTitle(e.target.value); setErrors(p => ({ ...p, title: '' })) }} placeholder="e.g. Dinner, team trip, shared subscription" style={errInp('title')} />
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 10 }}>
          <Field labelColor={C.t2} label="Currency">
            <select value={currency} onChange={e => setCurrency(e.target.value as 'USDC' | 'EURC')} style={{ ...inp, cursor: 'pointer' }}>
              <option value="USDC">USDC</option>
              <option value="EURC">EURC</option>
            </select>
          </Field>
          <Field labelColor={C.t2} label="Due date">
            <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} min={new Date().toISOString().slice(0, 10)} style={{ ...inp, colorScheme: C.isDark ? 'dark' : 'light' }} />
          </Field>
        </div>
        <Field labelColor={C.t2} label="Your Nαn handle (optional)">
          <input value={nanHandle} onChange={e => setNanHandle(e.target.value)} placeholder="@yourname" style={inp} />
        </Field>
      </div>

      <div style={{ margin: '16px 0 8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>People · {splits.length}</span>
        <button onClick={addSplit} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 600, color: BLUE, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F }}>
          <Plus size={14} /> Add person
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {splits.map((sp, i) => (
          <div key={sp.id} style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Person {i + 1}</span>
              {splits.length > 2 && (
                <button onClick={() => removeSplit(sp.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}>
                  <Trash2 size={13} color={C.t3} />
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Field labelColor={C.t2} label="Name *" error={errors[`name-${i}`]}>
                <input value={sp.name} onChange={e => { updateSplit(sp.id, { name: e.target.value }); setErrors(p => ({ ...p, [`name-${i}`]: '' })) }} placeholder="Full name" style={errInp(`name-${i}`)} />
              </Field>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <Field labelColor={C.t2} label={`Amount (${currency})`} error={errors[`amount-${i}`]}>
                  <input type="number" min="0" step="0.01" value={sp.amount} onChange={e => { updateSplit(sp.id, { amount: e.target.value }); setErrors(p => ({ ...p, [`amount-${i}`]: '' })) }} placeholder="0.00" style={errInp(`amount-${i}`)} />
                </Field>
                <Field labelColor={C.t2} label="Email (optional)">
                  <input type="email" value={sp.email} onChange={e => updateSplit(sp.id, { email: e.target.value })} placeholder="email@example.com" style={inp} />
                </Field>
              </div>
            </div>
          </div>
        ))}
      </div>

      {totalAmt > 0 && (
        <div style={{ margin: '12px 0', padding: '12px 16px', background: 'rgba(18,89,245,0.06)', border: '1px solid rgba(18,89,245,0.12)', borderRadius: 12, display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 13, color: C.t2 }}>Total</span>
          <span style={{ fontSize: 14, fontWeight: 600, color: BLUE }}>{totalAmt.toFixed(2)} {currency}</span>
        </div>
      )}

      <button onClick={handleCreate} style={{ width: '100%', padding: '14px', borderRadius: 12, background: BLUE, border: 'none', color: '#fff', fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: F, marginTop: 8, boxShadow: '0 4px 16px rgba(18,89,245,0.28)' }}>
        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}><Users size={16} /> Create Split Bill</span>
      </button>
    </div>
  )
}

// ── Split bill detail view ─────────────────────────────────────────────────────
export function SplitDetailView({ group, onBack }: { group: GroupPaymentRequest; onBack: () => void }) {
  const C = useNanTheme()
  const { groupPaymentRequests, updateGroupPaymentRequest } = useAppStore()
  const g = groupPaymentRequests.find(r => r.id === group.id) ?? group
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const buildSplitLink = (split: GroupPaymentSplit) => {
    const base = window.location.origin
    const params = new URLSearchParams()
    params.set('pay', g.creatorAddress ?? '')
    params.set('amount', String(split.amount))
    params.set('note', `${g.title}. ${split.name}`)
    params.set('split', split.uniqueToken)
    if (g.creatorNanHandle) params.set('nan', g.creatorNanHandle)
    return `${base}?${params.toString()}`
  }

  const copyLink = (split: GroupPaymentSplit) => {
    void navigator.clipboard.writeText(buildSplitLink(split))
      .then(() => { setCopiedId(split.id); toast.success(`Link copied for ${split.name}`); setTimeout(() => setCopiedId(null), 2000) })
      .catch(() => toast.error('Could not copy the link'))
  }

  const sendOne = (split: GroupPaymentSplit, remind: boolean) => {
    const text = remind ? splitReminder(g, split) : splitMessage(g, split)
    void shareLinkTo({ title: g.title, text: `${text} Pay securely here:`, url: buildSplitLink(split) })
  }

  const progress = splitProgress(g)
  const allPaid = progress.total > 0 && progress.paid === progress.total

  // One message for the group chat: everyone still owing, with their own link.
  const sendToGroup = (remind: boolean) => {
    const list = remind ? progress.unpaid : g.splits
    if (list.length === 0) return
    const lines = list.map(sp => `${sp.name} (${sp.amount.toFixed(2)} ${g.currency}): ${buildSplitLink(sp)}`).join('\n')
    const head = remind ? `Reminder for ${g.title}. Please pay your share:` : `${g.title}. Please pay your share:`
    shareOnWhatsApp(`${head}\n${lines}`)
  }

  const markCash = (split: GroupPaymentSplit) => {
    const splits = g.splits.map(sp => sp.id === split.id ? { ...sp, status: 'paid' as const, paidAt: new Date().toISOString() } : sp)
    const done = splits.every(sp => sp.status === 'paid')
    const patch = { splits, status: done ? ('completed' as const) : g.status }
    updateGroupPaymentRequest(g.id, patch)
    if (g.creatorAddress) void syncGprUpdate(g.creatorAddress, g.id, patch)
    toast.success(`${split.name} marked as paid`)
  }

  return (
    <div style={{ width: '100%', paddingBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '20px 0 16px' }}>
        <button onClick={onBack} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 10, background: C.surf, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
          <X size={16} color={C.t2} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, color: C.text, margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{g.title}</h2>
          <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>{g.refNumber}</div>
        </div>
      </div>

      <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: '18px 20px', marginBottom: 12 }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Total split</div>
          <div style={{ fontSize: 40, fontWeight: 600, color: C.text, fontFamily: 'var(--nan-mono)', letterSpacing: '-0.04em' }}>
            {g.totalAmount.toFixed(2)} <span style={{ fontSize: 16, color: C.t3, fontWeight: 600 }}>{g.currency}</span>
          </div>
        </div>
        <div
          role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}
          aria-label={`${progress.paid} of ${progress.total} paid`}
          style={{ height: 8, borderRadius: 4, background: C.surf2, overflow: 'hidden', marginTop: 16 }}
        >
          <div style={{ width: `${progress.percent}%`, height: '100%', background: allPaid ? GREEN : BLUE, borderRadius: 4, transition: 'width 0.3s' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 12, fontWeight: 600 }}>
          <span style={{ color: allPaid ? GREEN : C.t2 }}>{allPaid ? 'All paid' : `${progress.paid} of ${progress.total} paid`}</span>
          <span style={{ color: C.t3, fontFamily: 'var(--nan-mono)' }}>{progress.paidAmount.toFixed(2)} / {progress.totalAmount.toFixed(2)}</span>
        </div>
      </div>

      {!allPaid && (
        <div style={{ display: 'grid', gridTemplateColumns: progress.paid > 0 ? '1fr' : '1fr 1fr', gap: 10, marginBottom: 12 }}>
          {progress.paid === 0 && (
            <button onClick={() => sendToGroup(false)} style={{ minHeight: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '13px', borderRadius: 13, background: '#128C7E', border: 'none', color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
              <MessageCircle size={15} /> Send to group
            </button>
          )}
          <button onClick={() => sendToGroup(true)} style={{ minHeight: 48, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '13px', borderRadius: 13, background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.25)', color: GOLD, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
            <Bell size={15} /> Remind {progress.unpaid.length} unpaid
          </button>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {g.splits.map(sp => (
          <div key={sp.id} style={{ background: C.surf, border: `1px solid ${sp.status === 'paid' ? 'rgba(16,185,129,0.3)' : C.bdr}`, borderRadius: 14, padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: sp.status === 'paid' ? 0 : 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sp.name}</div>
                {sp.email && <div style={{ fontSize: 11, color: C.t3, marginTop: 1 }}>{sp.email}</div>}
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 600, color: sp.status === 'paid' ? GREEN : C.text, fontFamily: 'var(--nan-mono)' }}>{sp.amount.toFixed(2)}</div>
                <span style={{ fontSize: 10, fontWeight: 600, padding: '2px 8px', borderRadius: 20, background: sp.status === 'paid' ? 'rgba(16,185,129,0.10)' : 'rgba(245,158,11,0.10)', color: sp.status === 'paid' ? GREEN : GOLD }}>
                  {sp.status === 'paid' ? 'Paid' : 'Pending'}
                </span>
              </div>
            </div>
            {sp.status !== 'paid' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <button onClick={() => sendOne(sp, false)} style={{ minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px', borderRadius: 10, background: BLUE, border: 'none', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
                    <Share2 size={14} /> Send
                  </button>
                  <button onClick={() => copyLink(sp)} style={{ minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '10px', borderRadius: 10, background: 'rgba(18,89,245,0.06)', border: '1px solid rgba(18,89,245,0.15)', color: BLUE, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
                    {copiedId === sp.id ? <Check size={14} /> : <Copy size={14} />}
                    {copiedId === sp.id ? 'Copied' : 'Copy link'}
                  </button>
                </div>
                <button onClick={() => markCash(sp)} style={{ width: '100%', minHeight: 44, marginTop: 4, background: 'none', border: 'none', color: C.t3, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
                  Paid in cash? Mark as paid
                </button>
              </>
            )}
            {sp.paidAt && <div style={{ fontSize: 11, color: C.t3, marginTop: 6, textAlign: 'right' }}>Paid {new Date(sp.paidAt).toLocaleDateString('en', { month: 'short', day: 'numeric' })}{sp.paidTxHash ? '' : ' (cash)'}</div>}
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Root ──────────────────────────────────────────────────────────────────────
export function PaymentRequestsPage() {
  const [subView, setSubView] = useState<SubView>('list')
  const [selectedReq, setSelectedReq] = useState<PaymentRequest | null>(null)
  const [selectedGroup, setSelectedGroup] = useState<GroupPaymentRequest | null>(null)

  if (subView === 'create') return <CreateForm onBack={() => setSubView('list')} onCreated={req => { setSelectedReq(req); setSubView('detail') }} />
  if (subView === 'detail' && selectedReq) return <DetailView req={selectedReq} onBack={() => setSubView('list')} />
  if (subView === 'split-create') return <SplitCreateForm onBack={() => setSubView('list')} onCreated={g => { setSelectedGroup(g); setSubView('split-detail') }} />
  if (subView === 'split-detail' && selectedGroup) return <SplitDetailView group={selectedGroup} onBack={() => setSubView('list')} />

  return (
    <ListView
      onNew={() => setSubView('create')}
      onOpen={req => { setSelectedReq(req); setSubView('detail') }}
      onSplit={() => setSubView('split-create')}
      onOpenGroup={g => { setSelectedGroup(g); setSubView('split-detail') }}
    />
  )
}
