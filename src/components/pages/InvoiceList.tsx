/**
 * InvoiceList - the Requests and Invoices screens: a soft summary of what is still waiting to be paid, then one clean row per
 * request or invoice, grouped as Sent, Draft, Paid and Cancelled. Tapping a row opens it. One main button sits at the bottom.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Invoice } from '../../store/appStore'

const F = "var(--nan-font, 'DM Sans', -apple-system, sans-serif)"
const BLUE = '#2563EB'
const DEEP = '#1D4ED8'
const TEXT = '#0A0F24'
const MUTED = '#525C74'
const LINE = '#E3E8F4'

const OPEN = ['sent', 'viewed', 'partially_paid', 'overdue']
const money = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const short = (iso?: string) => {
  if (!iso) return ''
  try { return new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric' }) } catch { return iso }
}

type Group = 'Sent' | 'Draft' | 'Paid' | 'Cancelled'
const GROUPS: Group[] = ['Sent', 'Draft', 'Paid', 'Cancelled']
const groupOf = (i: Pick<Invoice, 'status'>): Group => (OPEN.includes(i.status) ? 'Sent' : i.status === 'paid' ? 'Paid' : i.status === 'cancelled' ? 'Cancelled' : 'Draft')

/** What is still waiting to be paid, per coin, and how many are waiting. Pure, so it can be tested. */
export function waitingSummary(items: Pick<Invoice, 'status' | 'amountDue' | 'total' | 'currency'>[]): { totals: { currency: string; amount: number }[]; count: number } {
  const open = items.filter(i => OPEN.includes(i.status))
  const by = new Map<string, number>()
  for (const i of open) by.set(i.currency, (by.get(i.currency) ?? 0) + (i.amountDue > 0 ? i.amountDue : i.total))
  const totals = [...by].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => (a.currency === 'USDC' ? -1 : b.currency === 'USDC' ? 1 : b.amount - a.amount))
  return { totals, count: open.length }
}

export function InvoiceList({ items, isRequest, desktop, onBack, onOpen, onNew, onStatement, hasPaid }: {
  items: Invoice[]
  isRequest: boolean
  desktop: boolean
  onBack: () => void
  onOpen: (id: string) => void
  onNew: () => void
  onStatement?: () => void
  hasPaid: boolean
}) {
  const noun = isRequest ? 'request' : 'invoice'
  const { totals, count } = waitingSummary(items)
  const main = totals[0] ?? { currency: 'USDC', amount: 0 }
  const sorted = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  return (
    <div style={{ background: '#FFFFFF', margin: desktop ? '0 auto' : '-12px -16px -20px', maxWidth: desktop ? 760 : undefined, minHeight: desktop ? '100%' : 'calc(100dvh - var(--nan-nav-h, 72px))', fontFamily: F, color: TEXT, boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, padding: desktop ? '4px 0 8px' : '8px 24px 8px', display: 'flex', flexDirection: 'column' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 52 }}>
          {!desktop && (
            <button type="button" onClick={onBack} aria-label="Back" style={{ width: 44, height: 44, marginLeft: -12, padding: 0, border: 'none', background: 'none', color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
              <ChevronLeft size={26} strokeWidth={2.2} />
            </button>
          )}
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1 }}>{isRequest ? 'Requests' : 'Invoices'}</h1>
        </div>

        {items.length === 0 ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '0 12px 40px' }}>
            <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>{isRequest ? <>Get paid with <span style={{ color: BLUE }}>one link.</span></> : <>Send an invoice, <span style={{ color: BLUE }}>get paid.</span></>}</div>
            <div style={{ marginTop: 8, fontSize: 15, color: MUTED, maxWidth: 320, textWrap: 'pretty' }}>
              {isRequest ? 'Ask for an amount, share the link and see when it\u2019s paid.' : 'Add items and tax, share the link and see when it\u2019s paid.'}
            </div>
          </div>
        ) : (
          <>
            {/* Waiting to be paid */}
            <div style={{ marginTop: 4, borderRadius: 22, background: '#EDF4FF', padding: '14px 18px 14px' }}>
              <div style={{ fontSize: 14, color: MUTED }}>Waiting to be paid</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginTop: 2, color: DEEP }}>
                <span style={{ fontSize: 'clamp(28px, 9vw, 36px)', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{money(main.amount)}</span>
                <span style={{ fontSize: 16, fontWeight: 700 }}>{main.currency}</span>
              </div>
              {totals.length > 1 && <div style={{ fontSize: 13, color: MUTED, marginTop: 2 }}>{totals.slice(1).map(t => `+ ${money(t.amount)} ${t.currency}`).join('  ')}</div>}
              <div style={{ fontSize: 13.5, color: MUTED, marginTop: 2 }}>{count} {noun}{count === 1 ? '' : 's'}</div>
            </div>

            {/* Rows by group */}
            {GROUPS.map(g => {
              const rows = sorted.filter(i => groupOf(i) === g)
              if (rows.length === 0) return null
              return (
                <section key={g} aria-label={g} style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: MUTED, marginBottom: 2 }}>{g}</div>
                  {rows.map(inv => {
                    const who = (inv.customerName || 'Customer').trim()
                    const what = inv.notes?.trim() || ((inv as Invoice & { mode?: string }).mode === 'quick' ? '' : inv.items[0]?.name) || inv.number
                    const tail = inv.status === 'paid' ? 'paid' : inv.status === 'cancelled' ? 'cancelled' : inv.dueDate ? `due ${short(inv.dueDate)}` : ''
                    return (
                      <button key={inv.id} type="button" onClick={() => onOpen(inv.id)}
                        style={{ width: '100%', minHeight: 62, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', border: 'none', borderBottom: `1px solid ${LINE}`, background: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: F, color: TEXT }}>
                        <span aria-hidden style={{ width: 42, height: 42, borderRadius: '50%', background: '#E8EFFD', color: DEEP, fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{who[0]?.toUpperCase() ?? '?'}</span>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ display: 'block', fontSize: 15.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{who}</span>
                          <span style={{ display: 'block', marginTop: 1, fontSize: 13, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[what, tail].filter(Boolean).join(' · ')}</span>
                        </span>
                        <span style={{ fontSize: 15.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums', flexShrink: 0, color: inv.status === 'cancelled' ? MUTED : TEXT }}>{money(inv.total)}</span>
                        <ChevronRight size={18} color="#8A94A6" aria-hidden style={{ flexShrink: 0 }} />
                      </button>
                    )
                  })}
                </section>
              )
            })}
            {hasPaid && onStatement && (
              <button type="button" onClick={onStatement} style={{ alignSelf: 'flex-start', minHeight: 44, marginTop: 8, padding: 0, background: 'none', border: 'none', color: BLUE, fontFamily: F, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>Income statement</button>
            )}
          </>
        )}
      </div>

      <div style={{ marginTop: 'auto', padding: desktop ? '16px 0 8px' : '12px 24px calc(16px + env(safe-area-inset-bottom, 0px))' }}>
        <button type="button" onClick={onNew} style={{ width: '100%', height: 54, borderRadius: 27, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 17, fontWeight: 600, cursor: 'pointer' }}>{isRequest ? 'Request money' : 'New invoice'}</button>
      </div>
    </div>
  )
}
