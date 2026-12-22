import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Copy, Inbox, Link2, MessageCircle, Share2, ShieldCheck } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox } from '../home/shared'
import { shareLink } from '../../lib/share-sheet'
import { shareOnWhatsApp } from '../../lib/whatsapp'
import { useFxRate } from '../../lib/display-currency'
import { ESCROW_FEE_PERCENT, escrowEnabled, saleUrl, type ChainOrder } from '../../lib/escrow'
import { OrderCard, OrderLookup } from './OrderCard'
import { ClaimCard } from './ClaimCard'
import { EmptyState, SkeletonCards, Spin } from './kit'

interface Props {
  C: NanTheme
  address?: string
  orders: ChainOrder[]
  loading: boolean
  error: string
  reload: () => void
}

type Cur = 'NGN' | 'USD'
const SYMBOL: Record<Cur, string> = { NGN: '₦', USD: '$' }

/** "15000.5" becomes "15,000.5" while typing. */
function groupDigits(raw: string): string {
  const [int, dec] = raw.split('.')
  const g = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return dec === undefined ? g : `${g}.${dec}`
}
/** Keeps digits and one dot, at most 2 decimals and 12 whole digits. */
function cleanAmount(v: string): string {
  const stripped = v.replace(/[^0-9.]/g, '')
  const [int = '', ...rest] = stripped.split('.')
  const whole = int.slice(0, 12).replace(/^0+(?=\d)/, '')
  return rest.length ? `${whole}.${rest.join('').slice(0, 2)}` : whole
}

const STEPS = [
  { n: 1, title: 'Create link', body: 'Share it with your buyer' },
  { n: 2, title: 'Buyer pays', body: 'Money is held in escrow' },
  { n: 3, title: 'Get paid', body: 'After they confirm delivery' },
]

/** Seller side: create a secure payment link, share it, see the orders buyers have paid, and get paid. */
export function SellTab({ C, address, orders, loading, error, reload }: Props) {
  const incoming = address ? orders.filter(o => o.merchant.toLowerCase() === address.toLowerCase()) : []
  const perUsd = useFxRate('NGN')
  const [cur, setCur] = useState<Cur>('NGN')
  const [amount, setAmount] = useState('')
  const [item, setItem] = useState('')
  const [desc, setDesc] = useState('')
  const [delivery, setDelivery] = useState('')
  const [touched, setTouched] = useState(false)
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)

  const num = Number(amount)
  // The buyer is charged in USDC (a digital dollar), so a naira price is converted at today's rate and rounded to the cent.
  const usd = cur === 'USD' ? num : perUsd ? num / perUsd : NaN
  const usdRounded = Math.round(usd * 100) / 100
  const rateLoading = cur === 'NGN' && !perUsd
  const nameOk = item.trim().length >= 2
  const priceOk = Number.isFinite(num) && num > 0 && Number.isFinite(usdRounded) && usdRounded >= 0.01
  const valid = !!address && nameOk && priceOk
  const nameError = touched && !nameOk ? 'Enter what you are selling.' : ''
  const priceError = touched && !priceOk && !rateLoading ? (num > 0 ? 'The price must be at least $0.01.' : 'Enter a price greater than zero.') : ''

  const fmt = (v: number, c: Cur) => c === 'NGN' ? `₦${Math.round(v).toLocaleString('en')}` : `$${v.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  const fee = priceOk ? num * ESCROW_FEE_PERCENT / 100 : 0
  const payout = priceOk ? num - fee : 0
  const priceText = priceOk ? fmt(num, cur) : ''
  const message = `Hi! You can pay ${priceText} for ${item.trim() || 'my item'} safely. Your money is held until you confirm you got it. Pay here:`

  const make = () => {
    setTouched(true)
    if (!valid || !address) return
    setLink(saleUrl({
      m: address, a: usdRounded.toFixed(2), d: item.trim(),
      ...(cur === 'NGN' ? { n: num } : {}),
      ...(desc.trim() ? { x: desc.trim() } : {}),
      ...(delivery.trim() ? { v: delivery.trim() } : {}),
    }))
  }
  const copy = () => {
    navigator.clipboard.writeText(link).then(() => { setCopied(true); toast.success('Link copied'); setTimeout(() => setCopied(false), 2000) }).catch(() => toast.error('Could not copy the link'))
  }
  const reset = () => { setLink(''); setCopied(false) }
  const startOver = () => { setLink(''); setItem(''); setDesc(''); setDelivery(''); setAmount(''); setTouched(false) }

  const label = { display: 'block', fontSize: 13, fontWeight: 500, color: C.t2, marginBottom: 8 } as const
  const field = (invalid = false) => ({ width: '100%', boxSizing: 'border-box', minHeight: 50, padding: '0 16px', borderRadius: 14, border: `1px solid ${invalid ? C.red : 'transparent'}`, background: C.isDark ? C.surf2 : 'rgba(22,119,255,0.06)', color: C.text, fontFamily: F, fontSize: 16, outline: 'none' }) as const
  const help = (text: string, tone: 'err' | 'hint' = 'hint') => text ? <div role={tone === 'err' ? 'alert' : undefined} style={{ marginTop: 6, fontSize: 12.5, color: tone === 'err' ? C.red : C.t3, lineHeight: 1.45 }}>{text}</div> : null
  const pill = (c: Cur, text: string) => (
    <button type="button" onClick={() => { setCur(c); reset() }} aria-pressed={cur === c} style={{ height: 28, minHeight: 0, padding: '0 12px', borderRadius: 14, border: 'none', fontFamily: F, fontSize: 12.5, fontWeight: 600, background: cur === c ? C.surf : 'transparent', color: cur === c ? C.blue : C.t2, boxShadow: cur === c ? '0 1px 2px rgba(16,24,40,0.1)' : 'none' }}>{text}</button>
  )
  const row = (name: string, value: string, strong = false) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', fontSize: strong ? 15 : 14, fontWeight: strong ? 700 : 500, color: strong ? C.text : C.t2 }}>
      <span>{name}</span><span style={{ color: C.text, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
    </div>
  )

  return (
    <>
      <ClaimCard C={C} address={address} onClaimed={reload} />
      <section aria-label="Create a secure sale" style={{ ...cardBox(C), padding: 20 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ShieldCheck size={22} /></span>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', color: C.text }}>Create a secure sale</h2>
            <p style={{ margin: '4px 0 0', fontSize: 13.5, color: C.t2, lineHeight: 1.5 }}>Create a payment link, receive payment securely and get paid after buyer confirmation.</p>
          </div>
        </div>

        <ol style={{ listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, margin: '18px 0 22px', padding: 0 }}>
          {STEPS.map(s => (
            <li key={s.n} style={{ padding: '10px 10px 12px', borderRadius: 14, background: C.surf2, minWidth: 0 }}>
              <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 11, background: C.blue, color: '#fff', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>{s.n}</span>
              <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{s.title}</div>
              <div style={{ fontSize: 11.5, color: C.t2, lineHeight: 1.4, marginTop: 2 }}>{s.body}</div>
            </li>
          ))}
        </ol>

        <label htmlFor="sale-name" style={label}>Product or service name</label>
        <input id="sale-name" value={item} onChange={e => { setItem(e.target.value); reset() }} maxLength={80} placeholder="e.g. Red sneakers, size 42" aria-invalid={!!nameError} style={field(!!nameError)} />
        {help(nameError, 'err')}

        <label htmlFor="sale-desc" style={{ ...label, marginTop: 18 }}>Description <span style={{ color: C.t3, fontWeight: 400 }}>(optional)</span></label>
        <textarea id="sale-desc" value={desc} onChange={e => { setDesc(e.target.value); reset() }} maxLength={240} rows={3} placeholder="Condition, colour, what is included…" style={{ ...field(), padding: '14px 16px', resize: 'none', lineHeight: 1.5 }} />
        {help(`${desc.length}/240`)}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '18px 0 8px' }}>
          <label htmlFor="sale-price" style={{ fontSize: 13, fontWeight: 500, color: C.t2 }}>Sale price</label>
          <div role="group" aria-label="Currency" style={{ display: 'flex', gap: 2, padding: 2, borderRadius: 16, background: C.surf2 }}>
            {pill('NGN', 'NGN ₦')}
            {pill('USD', 'USD $')}
          </div>
        </div>
        <div style={{ position: 'relative' }}>
          <span aria-hidden="true" style={{ position: 'absolute', left: 16, top: 0, bottom: 0, display: 'flex', alignItems: 'center', fontSize: 16, fontWeight: 600, color: C.t2 }}>{SYMBOL[cur]}</span>
          <input id="sale-price" value={groupDigits(amount)} onChange={e => { setAmount(cleanAmount(e.target.value)); reset() }} inputMode="decimal" autoComplete="off" placeholder={cur === 'NGN' ? '15,000' : '0.00'} aria-invalid={!!priceError} style={{ ...field(!!priceError), paddingLeft: 36, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }} />
        </div>
        {help(priceError, 'err')}
        {rateLoading && <div style={{ marginTop: 8, fontSize: 13, color: C.t2, display: 'flex', alignItems: 'center', gap: 8 }}><Spin size={14} /> Loading today's naira rate…</div>}

        <label htmlFor="sale-delivery" style={{ ...label, marginTop: 18 }}>Delivery information <span style={{ color: C.t3, fontWeight: 400 }}>(optional)</span></label>
        <input id="sale-delivery" value={delivery} onChange={e => { setDelivery(e.target.value); reset() }} maxLength={160} placeholder="e.g. Delivery within Lagos in 2 days" style={field()} />

        {priceOk && (
          <div aria-label="Payment breakdown" style={{ marginTop: 20, padding: '6px 16px', borderRadius: 16, background: C.surf2 }}>
            {row('Sale amount', fmt(num, cur))}
            {row(`Platform fee (${ESCROW_FEE_PERCENT}%)`, `− ${fmt(fee, cur)}`)}
            <div style={{ height: 1, background: C.bdr }} />
            {row('Estimated payout', fmt(payout, cur), true)}
            {cur === 'NGN' && Number.isFinite(usdRounded) && <div style={{ fontSize: 12, color: C.t3, paddingBottom: 10, lineHeight: 1.45 }}>The buyer is charged about ${usdRounded.toFixed(2)} in USDC (a digital dollar) at today's rate.</div>}
          </div>
        )}

        {link ? (
          <div role="status" style={{ marginTop: 20, padding: 16, borderRadius: 16, background: C.isDark ? 'rgba(34,197,94,0.12)' : 'rgba(18,161,80,0.08)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: C.green, fontSize: 15, fontWeight: 700 }}><Check size={18} strokeWidth={3} /> Payment link ready</div>
            <div style={{ marginTop: 4, fontSize: 13, color: C.t2, lineHeight: 1.5 }}>Send it to your buyer. Nothing is charged until they pay.</div>
          </div>
        ) : (
          <button onClick={make} disabled={rateLoading || (touched && !valid) || !address} style={{ marginTop: 20, width: '100%', height: 52, minHeight: 0, borderRadius: 26, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 15.5, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, boxShadow: '0 8px 20px rgba(22,119,255,0.28)', opacity: (rateLoading || (touched && !valid) || !address) ? 0.45 : 1 }}>
            {rateLoading ? <><Spin /> Loading rate…</> : <><Link2 size={18} /> Create secure payment link</>}
          </button>
        )}
        {!address && <div style={{ marginTop: 10, fontSize: 13, color: C.t2 }}>Sign in or connect a wallet to create a link.</div>}
        {!escrowEnabled && <div style={{ marginTop: 10, fontSize: 13, color: C.t2, lineHeight: 1.5 }}>Buyers can't pay through the link until safe payments are switched on.</div>}

        {link && (
          <div style={{ marginTop: 14 }}>
            <button onClick={() => shareOnWhatsApp(`${message}\n${link}`)} style={{ width: '100%', height: 48, minHeight: 0, borderRadius: 24, border: 'none', background: '#25D366', color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}><MessageCircle size={18} /> Send on WhatsApp</button>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button onClick={copy} style={{ flex: 1, height: 46, minHeight: 0, borderRadius: 23, border: 'none', background: C.surf2, color: C.text, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy link'}</button>
              <button onClick={() => { void shareLink({ title: 'Pay safely', text: message, url: link }) }} style={{ flex: 1, height: 46, minHeight: 0, borderRadius: 23, border: 'none', background: C.surf2, color: C.text, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Share2 size={16} /> More</button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', padding: 14, borderRadius: 16, background: '#fff', marginTop: 12 }}>
              <QRCodeSVG value={link} size={150} level="M" />
            </div>
            <div style={{ marginTop: 6, textAlign: 'center', fontSize: 12.5, color: C.t3 }}>Show this QR code for in-person sales.</div>
            <button onClick={startOver} style={{ marginTop: 12, width: '100%', height: 44, minHeight: 0, borderRadius: 22, border: `1px solid ${C.bdr2}`, background: 'transparent', color: C.blue, fontFamily: F, fontSize: 14, fontWeight: 600 }}>Create another link</button>
          </div>
        )}
      </section>

      {escrowEnabled && address && (
        <section aria-label="Incoming orders" style={{ marginTop: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 4px 12px' }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', color: C.text }}>Incoming orders</h2>
            {incoming.length > 0 && <span style={{ fontSize: 13, color: C.t2 }}>{incoming.length} {incoming.length === 1 ? 'order' : 'orders'}</span>}
          </div>
          {error && <div role="alert" style={{ ...cardBox(C), fontSize: 13.5, color: C.red }}>{error} <button onClick={reload} style={{ border: 'none', background: 'none', color: C.blue, fontFamily: F, fontSize: 13.5, fontWeight: 600, padding: 0, minHeight: 0 }}>Retry</button></div>}
          {loading && incoming.length === 0 && !error && <SkeletonCards C={C} />}
          {!loading && !error && incoming.length === 0 && (
            <div style={cardBox(C)}>
              <EmptyState C={C} icon={<Inbox size={24} />} title="No orders yet" body="When a buyer pays through your link, the order shows up here and you get an alert." />
            </div>
          )}
          {incoming.map(o => <OrderCard key={o.id.toString()} C={C} id={o.id} me={address} initial={o} onChanged={reload} />)}
        </section>
      )}

      <OrderLookup C={C} address={address} />
    </>
  )
}
