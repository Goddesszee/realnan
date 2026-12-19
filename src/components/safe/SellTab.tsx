import { useState } from 'react'
import { toast } from 'sonner'
import { Copy, MessageCircle, Share2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox } from '../home/shared'
import { shareLink } from '../../lib/share-sheet'
import { shareOnWhatsApp } from '../../lib/whatsapp'
import { useFxRate } from '../../lib/display-currency'
import { ESCROW_FEE_PERCENT, escrowEnabled, saleUrl, type ChainOrder } from '../../lib/escrow'
import { OrderCard, OrderLookup } from './OrderCard'

interface Props {
  C: NanTheme
  address?: string
  orders: ChainOrder[]
  loading: boolean
  error: string
  reload: () => void
}

/** Seller side: make a pay-safely link priced in naira or dollars, share it, see the orders buyers have paid, and get paid. */
export function SellTab({ C, address, orders, loading, error, reload }: Props) {
  const incoming = address ? orders.filter(o => o.merchant.toLowerCase() === address.toLowerCase()) : []
  const perUsd = useFxRate('NGN')
  const [cur, setCur] = useState<'NGN' | 'USD'>('NGN')
  const [amount, setAmount] = useState('')
  const [item, setItem] = useState('')
  const [link, setLink] = useState('')
  const num = Number(amount)
  // The buyer is charged in USDC (a digital dollar), so a naira price is converted at today's rate and rounded to the cent.
  const usd = cur === 'USD' ? num : perUsd ? num / perUsd : NaN
  const usdRounded = Math.round(usd * 100) / 100
  const valid = !!address && Number.isFinite(num) && num > 0 && Number.isFinite(usdRounded) && usdRounded >= 0.01
  const naira = (v: number) => `₦${Math.round(v).toLocaleString('en')}`
  const usdText = (v: number) => `$${v.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const priceText = cur === 'NGN' ? naira(num) : usdText(num)
  const receive = valid ? (cur === 'NGN' ? naira(num * (1 - ESCROW_FEE_PERCENT / 100)) : usdText(usdRounded * (1 - ESCROW_FEE_PERCENT / 100))) : ''
  const message = `Hi! You can pay ${priceText} for ${item.trim() || 'my item'} safely. Your money is held until you confirm you got it. Pay here:`

  const make = () => {
    if (!valid || !address) return
    setLink(saleUrl({ m: address, a: usdRounded.toFixed(2), d: item.trim(), ...(cur === 'NGN' ? { n: num } : {}) }))
  }
  const copy = () => { navigator.clipboard.writeText(link).then(() => toast.success('Link copied')).catch(() => toast.error('Could not copy the link')) }
  const reset = () => setLink('')
  const field = { width: '100%', boxSizing: 'border-box', height: 48, padding: '0 16px', borderRadius: 14, border: '1px solid transparent', background: C.surf2, color: C.text, fontFamily: F, fontSize: 16, outline: 'none' } as const
  const pill = (c: 'NGN' | 'USD', label: string) => (
    <button type="button" onClick={() => { setCur(c); reset() }} aria-pressed={cur === c} style={{ height: 28, minHeight: 0, padding: '0 12px', borderRadius: 14, border: 'none', fontFamily: F, fontSize: 12.5, fontWeight: 600, background: cur === c ? C.surf : 'transparent', color: cur === c ? C.blue : C.t2, boxShadow: cur === c ? '0 1px 2px rgba(16,24,40,0.1)' : 'none' }}>{label}</button>
  )

  return (
    <>
      <section style={{ ...cardBox(C), padding: 18 }}>
        <h2 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 600, color: C.text }}>Get paid safely</h2>
        <p style={{ margin: '0 0 18px', fontSize: 13, color: C.t2, lineHeight: 1.55 }}>Send your buyer a link. They pay, we hold the money, and you are paid once they confirm. Buyers don't need a NAN account to open it.</p>
        <label htmlFor="sell-item" style={{ display: 'block', fontSize: 13, fontWeight: 500, color: C.t2, marginBottom: 8 }}>What are you selling?</label>
        <input id="sell-item" value={item} onChange={e => { setItem(e.target.value); reset() }} maxLength={80} placeholder="e.g. Red sneakers, size 42" style={field} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '16px 0 8px' }}>
          <label htmlFor="sell-price" style={{ fontSize: 13, fontWeight: 500, color: C.t2 }}>Price</label>
          <div role="group" aria-label="Currency" style={{ display: 'flex', gap: 2, padding: 2, borderRadius: 16, background: C.surf2 }}>
            {pill('NGN', 'Naira ₦')}
            {pill('USD', 'Dollars $')}
          </div>
        </div>
        <input id="sell-price" value={amount} onChange={e => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); reset() }} inputMode="decimal" placeholder={cur === 'NGN' ? '15000' : '0.00'} aria-label="Price" style={field} />
        {cur === 'NGN' && !perUsd && <div style={{ marginTop: 10, fontSize: 13, color: C.t2 }}>Loading today's naira rate…</div>}
        {valid && (
          <div style={{ marginTop: 10, fontSize: 13, color: C.t2, lineHeight: 1.5 }}>
            Your buyer pays {priceText}{cur === 'NGN' ? ` (about ${usdText(usdRounded)} in USDC, a digital dollar)` : ''}. You receive about {receive} after our {ESCROW_FEE_PERCENT}% fee, once they confirm.
          </div>
        )}
        <button onClick={make} disabled={!valid} style={{ marginTop: 18, width: '100%', height: 50, minHeight: 0, borderRadius: 25, border: 'none', background: C.blue, color: '#fff', opacity: valid ? 1 : 0.4, fontFamily: F, fontSize: 15, fontWeight: 600 }}>
          Create link
        </button>
        {!address && <div style={{ marginTop: 10, fontSize: 13, color: C.t2 }}>Sign in or connect a wallet to create a link.</div>}
        {!escrowEnabled && <div style={{ marginTop: 10, fontSize: 13, color: C.t2 }}>Buyers can't pay through the link until safe payments are switched on.</div>}
        {link && (
          <div style={{ marginTop: 14 }}>
            <button onClick={() => shareOnWhatsApp(`${message}\n${link}`)} style={{ width: '100%', height: 46, minHeight: 0, borderRadius: 23, border: 'none', background: '#25D366', color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}><MessageCircle size={18} /> Send on WhatsApp</button>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button onClick={copy} style={{ flex: 1, height: 44, minHeight: 0, borderRadius: 22, border: 'none', background: C.surf2, color: C.text, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Copy size={16} /> Copy link</button>
              <button onClick={() => { void shareLink({ title: 'Pay safely', text: message, url: link }) }} style={{ flex: 1, height: 44, minHeight: 0, borderRadius: 22, border: 'none', background: C.surf2, color: C.text, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Share2 size={16} /> More</button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', padding: 14, borderRadius: 14, background: '#fff', marginTop: 10 }}>
              <QRCodeSVG value={link} size={150} level="M" />
            </div>
            <div style={{ marginTop: 6, textAlign: 'center', fontSize: 12.5, color: C.t3 }}>Show this QR code for in-person sales.</div>
            <div style={{ marginTop: 10, fontSize: 12.5, color: C.t3, lineHeight: 1.5, overflowWrap: 'anywhere' }}>{link}</div>
          </div>
        )}
      </section>

      {escrowEnabled && address && (
        <section aria-label="Incoming orders" style={{ marginTop: 20 }}>
          <h2 style={{ margin: '0 4px 10px', fontSize: 15, fontWeight: 600, color: C.text }}>Incoming orders</h2>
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
