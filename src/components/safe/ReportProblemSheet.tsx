import { useRef, useState } from 'react'
import { Camera, X } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from '../home/shared'
import { compressPhoto, rememberContact, rememberedContact, submitStatement } from '../../lib/escrow-cases'

interface Props {
  C: NanTheme
  orderId: string
  side: 'buyer' | 'seller'
  /** For the buyer, true means the problem is not yet reported on the order, so sending also puts the money on hold for review. */
  startsReport?: boolean
  wallet?: string
  /** Runs before the message is sent. Return false to stop (for example when the buyer cancels the wallet prompt). */
  beforeSend?: () => Promise<boolean>
  onClose: () => void
  onSent: () => void
}

/** A short form: what went wrong, how to reach you, and an optional photo. Opens from "Report a problem" and "Add your side". */
export function ReportProblemSheet({ C, orderId, side, startsReport, wallet, beforeSend, onClose, onSent }: Props) {
  const [text, setText] = useState('')
  const [contact, setContact] = useState(rememberedContact())
  const [photo, setPhoto] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const ready = text.trim().length >= 10 && contact.trim().length >= 5

  const pick = async (f?: File) => {
    if (!f) return
    setError('')
    try { setPhoto(await compressPhoto(f)) } catch (e) { setError(e instanceof Error ? e.message : 'That photo could not be used.') }
  }

  const send = async () => {
    if (!ready || busy) return
    setBusy(true); setError('')
    try {
      if (beforeSend && !(await beforeSend())) return
      const r = await submitStatement({ orderId, side, text: text.trim(), contact: contact.trim(), wallet, photo: photo || undefined })
      if (!r.ok) { setError(r.error); return }
      rememberContact(contact.trim())
      onSent()
    } finally { setBusy(false) }
  }

  const field = { width: '100%', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 12, border: `1px solid ${C.bdr2}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 16, outline: 'none' } as const
  const title = side === 'buyer' ? (startsReport ? 'Report a problem' : 'Tell us what went wrong') : 'Add your side'

  return (
    <div onClick={busy ? undefined : onClose} style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-label={title} style={{ width: '100%', maxWidth: 480, maxHeight: '92dvh', overflowY: 'auto', background: C.surf, color: C.text, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: '18px 16px calc(18px + env(safe-area-inset-bottom))', fontFamily: F }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <div style={{ fontSize: 17, fontWeight: 700 }}>{title}</div>
          <button onClick={onClose} disabled={busy} aria-label="Close" style={{ width: 32, height: 32, minHeight: 0, borderRadius: 16, border: 'none', background: C.surf2, color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}><X size={16} /></button>
        </div>
        <p style={{ margin: '0 0 14px', fontSize: 13, color: C.t2, lineHeight: 1.5 }}>
          {side === 'buyer'
            ? (startsReport
              ? 'The seller will not be paid while we look into it. Tell us what happened and NAN will contact you. Your message is only seen by NAN.'
              : 'Your money is already on hold. Tell us what happened so NAN can decide fairly. Your message is only seen by NAN.')
            : 'The buyer reported a problem with this order. Tell NAN your side, with a photo if you can (for example proof of delivery). Only NAN sees your message.'}
        </p>

        <label style={{ display: 'block', fontSize: 12.5, color: C.t2, marginBottom: 6 }}>What went wrong?</label>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={4} maxLength={800} placeholder={side === 'buyer' ? 'e.g. The shoes arrived in the wrong size' : 'e.g. I delivered on Monday, here is the receipt'} style={{ ...field, resize: 'vertical' }} />

        <label style={{ display: 'block', fontSize: 12.5, color: C.t2, margin: '12px 0 6px' }}>Your email or phone number</label>
        <input value={contact} onChange={e => setContact(e.target.value)} maxLength={80} placeholder="you@email.com or 0801 234 5678" autoComplete="email" style={{ ...field, height: 48, padding: '0 14px' }} />

        <input ref={fileRef} type="file" accept="image/*" onChange={e => { void pick(e.target.files?.[0]); e.target.value = '' }} style={{ display: 'none' }} />
        <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy} style={{ height: 40, minHeight: 0, padding: '0 14px', borderRadius: 20, border: `1px solid ${C.bdr2}`, background: C.surf, color: C.text, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Camera size={16} /> {photo ? 'Change photo' : 'Add a photo (optional)'}
          </button>
          {photo && <img src={photo} alt="Your photo" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8 }} />}
        </div>

        {error && <div role="alert" style={{ marginTop: 12, fontSize: 13, color: C.red }}>{error}</div>}

        <button onClick={() => { void send() }} disabled={!ready || busy} style={{ marginTop: 16, width: '100%', height: 48, minHeight: 0, borderRadius: 24, border: 'none', background: ready && !busy ? C.blue : C.surf2, color: ready && !busy ? '#fff' : C.t3, fontFamily: F, fontSize: 15, fontWeight: 600 }}>
          {busy ? 'Sending…' : side === 'buyer' && startsReport ? 'Report the problem' : 'Send to NAN'}
        </button>
        {side === 'buyer' && startsReport && <div style={{ marginTop: 8, fontSize: 12, color: C.t3, textAlign: 'center' }}>Your wallet will ask you to confirm once.</div>}
      </div>
    </div>
  )
}
