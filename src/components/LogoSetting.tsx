/**
 * LogoSetting - "Your logo": a picture shown on your invoices, payment requests, split requests and receipts.
 * The picture is shrunk on this phone, saved to the account and shown on pay links the moment someone opens them.
 */
import { useRef, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { useAppStore } from '../store/appStore'
import { logoFromFile } from '../lib/logo'
import { profileAddress, pushProfile } from '../lib/profile-sync'

const F = "'DM Sans', -apple-system, sans-serif"

export function LogoSetting() {
  const logoUrl = useAppStore(s => s.profile.logoUrl)
  const setProfile = useAppStore(s => s.setProfile)
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  const pick = async (file?: File) => {
    if (!file) return
    setBusy(true); setError(''); setNote('')
    try {
      const url = await logoFromFile(file)
      const saved = await pushProfile({ logoUrl: url }, profileAddress())
      if (!saved) { setError('Could not save the logo. Check your connection and try again.'); return }
      setProfile({ logoUrl: url })
      setNote('Logo saved. It now shows on your pay links and receipts.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not use that picture.') } finally { setBusy(false); if (input.current) input.current.value = '' }
  }
  const remove = async () => {
    setBusy(true); setError(''); setNote('')
    const saved = await pushProfile({ logoUrl: '' }, profileAddress())
    if (saved) { setProfile({ logoUrl: '' }); setNote('Logo removed.') } else setError('Could not remove the logo. Try again.')
    setBusy(false)
  }

  return (
    <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 20, padding: 14, marginBottom: 18, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 56, height: 56, borderRadius: 14, border: '1px dashed var(--nan-bdr)', background: 'var(--nan-surface2, #F4F6FA)', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0 }}>
          {logoUrl ? <img src={logoUrl} alt="Your logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <ImagePlus size={22} color="var(--nan-text3)" aria-hidden />}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)' }}>Your logo</div>
          <div style={{ fontSize: 12.5, color: 'var(--nan-text3)', lineHeight: 1.4, marginTop: 2 }}>Shown on your invoices, payment requests, split requests and receipts.</div>
        </div>
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }} onChange={e => void pick(e.target.files?.[0])} />
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button onClick={() => input.current?.click()} disabled={busy} style={{ flex: 1, minHeight: 44, borderRadius: 22, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 600, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.7 : 1 }}>
          {busy ? 'Saving…' : logoUrl ? 'Change logo' : 'Add your logo'}
        </button>
        {logoUrl && (
          <button onClick={() => void remove()} disabled={busy} aria-label="Remove logo" style={{ width: 44, minHeight: 44, borderRadius: 22, border: '1px solid var(--nan-bdr)', background: 'transparent', color: 'var(--nan-text2)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Trash2 size={17} />
          </button>
        )}
      </div>
      {error && <div role="alert" style={{ fontSize: 12.5, color: '#EF4444', marginTop: 8 }}>{error}</div>}
      {note && <div role="status" style={{ fontSize: 12.5, color: 'var(--nan-text2)', marginTop: 8 }}>{note}</div>}
    </div>
  )
}
