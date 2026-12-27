import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Camera, Trash2 } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { CATEGORIES, getReceipt, photoToReceipt, removeReceipt, saveReceipt, setTxMeta, useBizBooks } from '../../lib/biz-books'
import { F } from './shared'

/** Business bookkeeping for one transaction: what it was for, a note, and a receipt photo. Kept on this device. */
export function TxBooks({ C, id }: { C: NanTheme; id: string }) {
  const meta = useBizBooks().meta[id] ?? {}
  const [note, setNote] = useState(meta.note ?? '')
  const pick = useRef<HTMLInputElement>(null)
  const receipt = meta.receipt ? getReceipt(id) : null

  const attach = async (file: File) => {
    try { saveReceipt(id, await photoToReceipt(file)); toast.success('Receipt saved') }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save the receipt') }
  }
  const chip = (on: boolean) => ({ height: 34, minHeight: 34, padding: '0 12px', borderRadius: 17, border: on ? 'none' : `1px solid ${C.bdr2}`, background: on ? C.blue : 'transparent', color: on ? '#fff' : C.t2, fontFamily: F, fontSize: 13, fontWeight: 500, cursor: 'pointer' } as const)

  return (
    <section aria-label="Business records" style={{ marginTop: 16, paddingTop: 14, borderTop: `1px solid ${C.bdr}`, fontFamily: F }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>Business records</div>
      <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Category">
        {CATEGORIES.map(c => (
          <button key={c} aria-pressed={meta.category === c} onClick={() => setTxMeta(id, { category: meta.category === c ? undefined : c })} style={chip(meta.category === c)}>{c}</button>
        ))}
      </div>
      <input
        value={note} onChange={e => setNote(e.target.value)} onBlur={() => { if (note.trim() !== (meta.note ?? '')) setTxMeta(id, { note: note.trim() || undefined }) }}
        placeholder="Add a note (what was this for?)" aria-label="Note" maxLength={200}
        style={{ width: '100%', boxSizing: 'border-box', marginTop: 10, height: 46, padding: '0 14px', borderRadius: 14, border: `1px solid ${C.bdr}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 14, outline: 'none' }}
      />
      {receipt ? (
        <div style={{ marginTop: 10 }}>
          <img src={receipt} alt="Receipt" style={{ width: '100%', maxHeight: 260, objectFit: 'contain', borderRadius: 14, background: C.surf2 }} />
          <button onClick={() => removeReceipt(id)} style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 6, border: 'none', background: 'none', color: C.red, fontFamily: F, fontSize: 13, fontWeight: 500, padding: 0, cursor: 'pointer' }}><Trash2 size={14} /> Remove receipt</button>
        </div>
      ) : (
        <button onClick={() => pick.current?.click()} className="nan-home-hit" style={{ marginTop: 10, width: '100%', height: 46, borderRadius: 14, border: `1px dashed ${C.bdr2}`, background: 'transparent', color: C.t2, fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' }}>
          <Camera size={17} /> Attach a receipt photo
        </button>
      )}
      <input ref={pick} type="file" accept="image/*" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void attach(f) }} />
      <div style={{ marginTop: 8, fontSize: 12, color: C.t3 }}>Saved on this device only.</div>
    </section>
  )
}
