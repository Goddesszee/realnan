import { useState } from 'react'
import { toast } from 'sonner'
import { Copy, Share2 } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox } from '../home/shared'
import { shareLink } from '../../lib/share-sheet'
import { ESCROW_FEE_PERCENT, encodeSale, escrowEnabled, type ChainOrder } from '../../lib/escrow'
import { OrderCard, OrderLookup } from './OrderCard'

interface Props {
  C: NanTheme
  address?: string
  orders: ChainOrder[]
  loading: boolean
  error: string
  reload: () => void
}

/** Seller side: make a protected payment link, see the orders buyers have paid, and release funds once the wait is over. */
export function SellTab({ C, address, orders, loading, error, reload }: Props) {
  const incoming = address ? orders.filter(o => o.merchant.toLowerCase() === address.toLowerCase()) : []
  const [amount, setAmount] = useState('')
  const [item, setItem] = useState('')
  const [link, setLink] = useState('')
  const num = Number(amount)
  const valid = !!address && Number.isFinite(num) && num > 0

  const make = () => {
    if (!valid || !address) return
    setLink(`${window.location.origin}/?safe=${encodeSale({ m: address, a: String(num), d: item.trim() })}`)
  }
  const copy = () => { navigator.clipboard.writeText(link).then(() => toast.success('Link copied')).catch(() => toast.error('Could not copy the link')) }
  const field = { width: '100%', boxSizing: 'border-box', height: 48, padding: '0 14px', borderRadius: 12, border: `1px solid ${C.bdr2}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 16, outline: 'none' } as const

  return (
    <>
      <section style={{ ...cardBox(C), padding: 16 }}>
        <h2 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 600, color: C.text }}>Create a protected link</h2>
        <label style={{ display: 'block', fontSize: 12.5, color: C.t2, marginBottom: 6 }}>What are you selling?</label>
        <input value={item} onChange={e => { setItem(e.target.value); setLink('') }} maxLength={80} placeholder="e.g. Red sneakers, size 42" style={field} />
        <label style={{ display: 'block', fontSize: 12.5, color: C.t2, margin: '12px 0 6px' }}>Price (USDC)</label>
        <input value={amount} onChange={e => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setLink('') }} inputMode="decimal" placeholder="0.00" style={field} />
        {valid && <div style={{ marginTop: 10, fontSize: 13, color: C.t2 }}>You receive ${(num * (1 - ESCROW_FEE_PERCENT / 100)).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} after a {ESCROW_FEE_PERCENT}% fee, once the buyer confirms.</div>}
        <button onClick={make} disabled={!valid} style={{ marginTop: 14, width: "100%", height: 48, minHeight: 0, borderRadius: 24, border: "none", background: valid ? C.blue : C.surf2, color: valid ? '#fff' : C.t3, fontFamily: F, fontSize: 15, fontWeight: 600 }}>
          Create link
        </button>
        {!address && <div style={{ marginTop: 10, fontSize: 13, color: C.t2 }}>Sign in or connect a wallet to create a link.</div>}
        {!escrowEnabled && <div style={{ marginTop: 10, fontSize: 13, color: C.t2 }}>Buyers can't pay through the link until protected payments are switched on.</div>}
        {link && (
          <div style={{ marginTop: 14 }}>
            <div style={{ padding: '12px 14px', borderRadius: 12, background: C.surf2, fontSize: 13, color: C.text, overflowWrap: 'anywhere', lineHeight: 1.45 }}>{link}</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <button onClick={copy} style={{ flex: 1, height: 44, minHeight: 0, borderRadius: 22, border: 'none', background: C.surf2, color: C.text, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Copy size={16} /> Copy</button>
              <button onClick={() => { void shareLink({ title: 'Pay safely', text: `Pay safely for ${item.trim() || 'my item'}: $${num}`, url: link }) }} style={{ flex: 1, height: 44, minHeight: 0, borderRadius: 22, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Share2 size={16} /> Share</button>
            </div>
          </div>
        )}
      </section>

      {escrowEnabled && address && (
        <section aria-label="Incoming orders" style={{ marginTop: 12 }}>
          <h2 style={{ margin: '0 4px 8px', fontSize: 16, fontWeight: 600, color: C.text }}>Incoming orders</h2>
          {error && <div role="alert" style={{ ...cardBox(C), fontSize: 13, color: C.red, marginBottom: 10 }}>{error} <button onClick={reload} style={{ border: 'none', background: 'none', color: C.blue, fontFamily: F, fontSize: 13, fontWeight: 600, padding: 0, minHeight: 0 }}>Retry</button></div>}
          {loading && incoming.length === 0 && !error && <div style={{ ...cardBox(C), fontSize: 14, color: C.t2 }}>Loading orders…</div>}
          {!loading && !error && incoming.length === 0 && (
            <div style={{ ...cardBox(C), fontSize: 13.5, color: C.t2, lineHeight: 1.5 }}>No orders yet. When a buyer pays through your link, it shows up here and you get an alert.</div>
          )}
          {incoming.map(o => <OrderCard key={o.id.toString()} C={C} id={o.id} me={address} initial={o} onChanged={reload} />)}
        </section>
      )}

      <OrderLookup C={C} address={address} />
    </>
  )
}
