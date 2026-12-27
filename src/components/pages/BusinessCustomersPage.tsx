/**
 * BusinessCustomersPage: the people who pay the business (built from its invoices and the payments it received),
 * and the payees it pays often, saved once so payroll takes a tap.
 */
import { useMemo, useState } from 'react'
import { isAddress } from 'viem'
import { toast } from 'sonner'
import { ChevronDown, Plus, Trash2, UserRound } from 'lucide-react'
import { PageShell, cardStyle } from '../ui/PageShell'
import { useNanTheme, type NanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { useAppStore, type Invoice } from '../../store/appStore'
import { useBusinessActivity } from '../../hooks/useBusinessActivity'
import { useMoneyFmt } from '../../hooks/useMoneyFmt'
import { useFxRate } from '../../lib/display-currency'
import { activityToken } from '../../lib/activity-token'
import { addPayee, removePayee, useBizBooks } from '../../lib/biz-books'
import { F, NUM, ellipsis, shortName } from '../home/shared'

type Tab = 'customers' | 'payees'
const OPEN = new Set(['sent', 'viewed', 'partially_paid', 'overdue'])

interface Customer { key: string; name: string; invoices: Invoice[]; invoiced: number; paid: number; owed: number; received: number; last: number }

export function BusinessCustomersPage() {
  const C = useNanTheme()
  const goBack = useGoBack('business-customers')
  const [tab, setTab] = useState<Tab>('customers')
  const tabBtn = (t: Tab, label: string) => (
    <button role="tab" aria-selected={tab === t} onClick={() => setTab(t)} style={{ flex: 1, height: 40, minHeight: 40, borderRadius: 20, border: 'none', fontFamily: F, fontSize: 14, fontWeight: 500, cursor: 'pointer', background: tab === t ? C.blue : 'transparent', color: tab === t ? '#fff' : C.t2 }}>{label}</button>
  )
  return (
    <PageShell title="Customers and payees" onBack={goBack}>
      <div style={{ fontFamily: F }}>
        <div role="tablist" aria-label="Customers or payees" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 24, background: C.surf }}>
          {tabBtn('customers', 'Customers')}{tabBtn('payees', 'Saved payees')}
        </div>
        <div style={{ marginTop: 14 }}>{tab === 'customers' ? <Customers C={C} /> : <Payees C={C} />}</div>
      </div>
    </PageShell>
  )
}

function Customers({ C }: { C: NanTheme }) {
  const invoices = useAppStore(s => s.invoices)
  const setActiveView = useAppStore(s => s.setActiveView)
  const items = useBusinessActivity()
  const { fmt } = useMoneyFmt()
  const eurPerUsd = useFxRate('EUR')
  const [open, setOpen] = useState<string | null>(null)

  const list = useMemo<Customer[]>(() => {
    const toUsd = (n: number, cur: string) => (cur === 'EURC' && eurPerUsd ? n / eurPerUsd : n)
    const map = new Map<string, Customer>()
    const get = (name: string) => {
      const key = name.trim().toLowerCase()
      let c = map.get(key)
      if (!c) { c = { key, name: name.trim(), invoices: [], invoiced: 0, paid: 0, owed: 0, received: 0, last: 0 }; map.set(key, c) }
      return c
    }
    for (const inv of invoices) {
      if (inv.workspace !== 'business' || !inv.customerName?.trim()) continue
      const c = get(inv.customerName)
      c.invoices.push(inv)
      if (inv.status !== 'draft' && inv.status !== 'cancelled') c.invoiced += toUsd(inv.total, inv.currency)
      c.paid += toUsd(inv.amountPaid, inv.currency)
      if (OPEN.has(inv.status)) c.owed += toUsd(inv.amountDue, inv.currency)
      c.last = Math.max(c.last, new Date(inv.updatedAt || inv.createdAt).getTime() || 0)
    }
    // People who paid the business directly, without an invoice.
    for (const i of items ?? []) {
      const who = typeof i.counterparty === 'string' ? i.counterparty.trim() : ''
      if (i.sign !== '+' || i.status !== 'confirmed' || i.type === 'swap' || i.type === 'bridge' || !who) continue
      const raw = Math.abs(Number(i.amount)) || 0
      const c = get(shortName(who))
      c.received += activityToken(i) === 'EURC' && eurPerUsd ? raw / eurPerUsd : raw
      c.last = Math.max(c.last, new Date(i.timestamp).getTime() || 0)
    }
    return [...map.values()].sort((a, b) => (b.owed - a.owed) || (b.last - a.last))
  }, [invoices, items, eurPerUsd])

  if (list.length === 0) {
    return (
      <div style={{ ...cardStyle(C), padding: 22, textAlign: 'center' }}>
        <UserRound size={28} color={C.t3} aria-hidden />
        <div style={{ marginTop: 8, fontSize: 15, fontWeight: 600, color: C.text }}>No customers yet</div>
        <div style={{ marginTop: 4, fontSize: 13.5, color: C.t2 }}>Customers appear here when you send an invoice or get paid.</div>
        <button onClick={() => setActiveView('invoices')} style={{ marginTop: 14, height: 44, padding: '0 22px', borderRadius: 22, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, cursor: 'pointer' }}>Create an invoice</button>
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {list.map(c => {
        const on = open === c.key
        return (
          <div key={c.key} style={{ ...cardStyle(C), padding: 0, overflow: 'hidden' }}>
            <button onClick={() => setOpen(on ? null : c.key)} aria-expanded={on} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: 'none', background: 'none', textAlign: 'left', fontFamily: F, cursor: 'pointer' }}>
              <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600 }}>{(c.name[0] ?? '?').toUpperCase()}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text, ...ellipsis }}>{c.name}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: c.owed > 0 ? C.gold : C.t2, ...NUM }}>{c.owed > 0 ? `Owes ${fmt(c.owed)}` : `Paid ${fmt(c.paid + c.received)}`}</span>
              </span>
              <ChevronDown size={18} color={C.t3} aria-hidden style={{ transform: on ? 'rotate(180deg)' : 'none', transition: 'transform .15s ease' }} />
            </button>
            {on && (
              <div style={{ padding: '0 14px 14px', borderTop: `1px solid ${C.bdr}` }}>
                {([['Invoiced', fmt(c.invoiced)], ['Paid', fmt(c.paid + c.received)], ['Still owed', fmt(c.owed)], ['Invoices', String(c.invoices.length)]] as const).map(([k, v]) => (
                  <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 0', fontSize: 13.5, color: C.t2 }}><span>{k}</span><span style={{ color: C.text, fontWeight: 500, ...NUM }}>{v}</span></div>
                ))}
                {c.invoices.slice(0, 4).map(i => (
                  <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 12.5, color: C.t3 }}><span>{i.number} · {i.status.replace('_', ' ')}</span><span style={NUM}>{i.total.toLocaleString('en', { minimumFractionDigits: 2 })} {i.currency}</span></div>
                ))}
                <button onClick={() => setActiveView('invoices')} style={{ marginTop: 10, width: '100%', height: 42, borderRadius: 21, border: `1px solid ${C.bdr2}`, background: 'transparent', color: C.text, fontFamily: F, fontSize: 13.5, fontWeight: 500, cursor: 'pointer' }}>Open invoices</button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function Payees({ C }: { C: NanTheme }) {
  const { payees } = useBizBooks()
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const field = { width: '100%', boxSizing: 'border-box', height: 48, padding: '0 14px', borderRadius: 14, border: `1px solid ${C.bdr}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 14.5, outline: 'none' } as const
  const add = () => {
    if (!name.trim()) { toast.error('Enter a name'); return }
    if (!isAddress(address.trim())) { toast.error('That is not a valid wallet address'); return }
    try { addPayee(name, address.trim()); setName(''); setAddress(''); toast.success('Payee saved') } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save') }
  }
  return (
    <div>
      <div style={{ ...cardStyle(C), padding: 14 }}>
        <div style={{ fontSize: 14.5, fontWeight: 600, color: C.text, marginBottom: 10 }}>Save a payee</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Name (a supplier or team member)" aria-label="Payee name" style={field} />
          <input value={address} onChange={e => setAddress(e.target.value)} placeholder="0x wallet address" aria-label="Payee wallet address" style={{ ...field, fontSize: 13 }} />
          <button onClick={add} className="nan-home-hit" style={{ height: 46, borderRadius: 23, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 14.5, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, cursor: 'pointer' }}><Plus size={17} /> Save payee</button>
        </div>
      </div>
      <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {payees.length === 0 && <div style={{ fontSize: 13.5, color: C.t2, textAlign: 'center', padding: 12 }}>No saved payees yet. Saved payees show up in Payroll, so you only type them once.</div>}
        {payees.map(p => (
          <div key={p.id} style={{ ...cardStyle(C), padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text, ...ellipsis }}>{p.name}</span>
              <span style={{ display: 'block', fontSize: 12.5, color: C.t2, ...ellipsis }}>{shortName(p.address)}</span>
            </span>
            <button onClick={() => removePayee(p.id)} aria-label={`Remove ${p.name}`} style={{ width: 40, height: 40, borderRadius: 20, border: 'none', background: 'transparent', color: C.t3, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><Trash2 size={17} /></button>
          </div>
        ))}
      </div>
    </div>
  )
}
