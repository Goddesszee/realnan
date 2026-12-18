import { useState } from 'react'
import { toast } from 'sonner'
import { Copy, MessageCircle, Plus, Share2, Trash2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, cardBox } from '../home/shared'
import { shareLink } from '../../lib/share-sheet'
import { shareOnWhatsApp } from '../../lib/whatsapp'
import { MAX_SHOP_ITEMS, loadDraft, saveDraft, shopUrl, type Shop, type ShopDraft } from '../../lib/shop'
import { escrowEnabled } from '../../lib/escrow'
import { SellerBadge } from './SellerBadge'

/** Seller side: list what you sell, get one shop link and QR code, and share it. Each Buy opens a safe checkout. */
export function ShopTab({ C, address }: { C: NanTheme; address?: string }) {
  // Keyed by wallet so each wallet starts from its own saved shop.
  return <ShopEditor key={address ?? 'none'} C={C} address={address} />
}

function ShopEditor({ C, address }: { C: NanTheme; address?: string }) {
  const [draft, setDraft] = useState<ShopDraft>(() => (address ? loadDraft(address) : { title: '', items: [{ n: '', p: '', c: 'NGN', d: '' }] }))
  const [link, setLink] = useState('')

  const update = (next: ShopDraft) => {
    setDraft(next); setLink('')
    if (address) saveDraft(address, next)
  }
  const setItem = (idx: number, patch: Partial<ShopDraft['items'][number]>) =>
    update({ ...draft, items: draft.items.map((it, i) => (i === idx ? { ...it, ...patch } : it)) })

  const valid = draft.items.filter(it => it.n.trim() && Number(it.p) > 0)
  const ready = !!address && valid.length > 0

  const make = () => {
    if (!ready || !address) return
    const shop: Shop = {
      m: address,
      t: draft.title.trim(),
      i: valid.map(it => ({ n: it.n.trim(), p: Number(it.p), c: it.c, ...(it.d.trim() ? { d: it.d.trim() } : {}) })),
    }
    setLink(shopUrl(shop))
  }
  const copy = () => { navigator.clipboard.writeText(link).then(() => toast.success('Shop link copied')).catch(() => toast.error('Could not copy the link')) }
  const message = `Hi! Here is ${draft.title.trim() || 'my shop'} on NAN. Pick what you want and pay safely, your money is held until you confirm you got it:`

  const field = { width: '100%', boxSizing: 'border-box', height: 44, padding: '0 12px', borderRadius: 10, border: `1px solid ${C.bdr2}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 15, outline: 'none' } as const
  const pill = (idx: number, c: 'NGN' | 'USD', label: string) => (
    <button type="button" onClick={() => setItem(idx, { c })} aria-pressed={draft.items[idx].c === c} style={{ width: 44, height: 44, minHeight: 0, borderRadius: 10, border: `1px solid ${C.bdr2}`, fontFamily: F, fontSize: 14, fontWeight: 700, background: draft.items[idx].c === c ? C.blue : C.surf2, color: draft.items[idx].c === c ? '#fff' : C.t2 }}>{label}</button>
  )

  return (
    <section style={{ ...cardBox(C), padding: 16 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 600, color: C.text }}>Your shop</h2>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: C.t2, lineHeight: 1.5 }}>List what you sell and share one link or QR code. Buyers pick an item and pay safely, no NAN account needed. Your shop is saved on this device.</p>

      <label style={{ display: 'block', fontSize: 12.5, color: C.t2, marginBottom: 6 }}>Shop name</label>
      <input value={draft.title} onChange={e => update({ ...draft, title: e.target.value })} maxLength={60} placeholder="e.g. Zara's Sneakers" style={field} />

      <div style={{ margin: '14px 0 6px', fontSize: 12.5, color: C.t2 }}>Items ({draft.items.length}/{MAX_SHOP_ITEMS})</div>
      {draft.items.map((it, idx) => (
        <div key={idx} style={{ padding: 10, borderRadius: 12, background: C.surf2, marginBottom: 8 }}>
          <input value={it.n} onChange={e => setItem(idx, { n: e.target.value })} maxLength={60} placeholder="Item name" aria-label={`Item ${idx + 1} name`} style={{ ...field, background: C.surf }} />
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <input value={it.p} onChange={e => setItem(idx, { p: e.target.value.replace(/[^0-9.]/g, '') })} inputMode="decimal" placeholder={it.c === 'NGN' ? '15000' : '10.00'} aria-label={`Item ${idx + 1} price`} style={{ ...field, background: C.surf, flex: 1, minWidth: 0 }} />
            {pill(idx, 'NGN', '₦')}
            {pill(idx, 'USD', '$')}
            <button type="button" onClick={() => update({ ...draft, items: draft.items.length > 1 ? draft.items.filter((_, i) => i !== idx) : [{ n: '', p: '', c: 'NGN', d: '' }] })} aria-label={`Remove item ${idx + 1}`} style={{ width: 44, height: 44, minHeight: 0, borderRadius: 10, border: 'none', background: C.surf, color: C.red, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}><Trash2 size={16} /></button>
          </div>
          <input value={it.d} onChange={e => setItem(idx, { d: e.target.value })} maxLength={120} placeholder="Short description (optional)" aria-label={`Item ${idx + 1} description`} style={{ ...field, background: C.surf, marginTop: 8, height: 40, fontSize: 14 }} />
        </div>
      ))}
      {draft.items.length < MAX_SHOP_ITEMS && (
        <button type="button" onClick={() => update({ ...draft, items: [...draft.items, { n: '', p: '', c: 'NGN', d: '' }] })} style={{ width: '100%', height: 42, minHeight: 0, borderRadius: 21, border: `1px dashed ${C.bdr2}`, background: 'none', color: C.blue, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Plus size={16} /> Add another item</button>
      )}

      {address && escrowEnabled && <div style={{ marginTop: 12 }}><div style={{ fontSize: 12, color: C.t3, marginBottom: 6 }}>Buyers see this on your shop:</div><SellerBadge C={C} merchant={address} /></div>}

      <button onClick={make} disabled={!ready} style={{ marginTop: 14, width: '100%', height: 48, minHeight: 0, borderRadius: 24, border: 'none', background: ready ? C.blue : C.surf2, color: ready ? '#fff' : C.t3, fontFamily: F, fontSize: 15, fontWeight: 600 }}>
        Create shop link
      </button>
      {!address && <div style={{ marginTop: 10, fontSize: 13, color: C.t2 }}>Sign in or connect a wallet to create your shop.</div>}
      {!escrowEnabled && <div style={{ marginTop: 10, fontSize: 13, color: C.t2 }}>Buyers can't pay through your shop until safe payments are switched on.</div>}

      {link && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'center', padding: 14, borderRadius: 14, background: '#fff', marginBottom: 10 }}>
            <QRCodeSVG value={link} size={168} level="M" />
          </div>
          <div style={{ textAlign: 'center', fontSize: 12.5, color: C.t3, marginBottom: 10 }}>Print or show this QR code so customers can scan and shop.</div>
          <button onClick={() => shareOnWhatsApp(`${message}\n${link}`)} style={{ width: '100%', height: 46, minHeight: 0, borderRadius: 23, border: 'none', background: '#25D366', color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}><MessageCircle size={18} /> Send on WhatsApp</button>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button onClick={copy} style={{ flex: 1, height: 44, minHeight: 0, borderRadius: 22, border: 'none', background: C.surf2, color: C.text, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Copy size={16} /> Copy link</button>
            <button onClick={() => { void shareLink({ title: draft.title.trim() || 'My shop', text: message, url: link }) }} style={{ flex: 1, height: 44, minHeight: 0, borderRadius: 22, border: 'none', background: C.surf2, color: C.text, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Share2 size={16} /> More</button>
          </div>
          <div style={{ marginTop: 10, fontSize: 12, color: C.t3, lineHeight: 1.5 }}>The prices are saved inside the link. If you change a price, create the link again and share the new one. Naira prices follow today's rate when a buyer pays.</div>
        </div>
      )}
    </section>
  )
}
