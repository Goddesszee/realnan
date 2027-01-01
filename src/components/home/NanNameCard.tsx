import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { NanTheme } from '../../hooks/useNanTheme'
import { shareLink } from '../../lib/share-sheet'
import { useAppStore } from '../../store/appStore'
import { F } from './shared'

const BLUE = '#2563EB'
const clean = (raw: string) => raw.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32)

/** The pay link as a sheet from the bottom: claim a Nαn name for it, or copy and share the one you have. */
export function NanNameCard({ nanHandle, onClose, onClaim }: { C: NanTheme; nanHandle: string; onClose: () => void; onClaim: (name?: string) => void }) {
  const profileName = useAppStore(s => s.profile?.displayName ?? '')
  const handle = nanHandle.replace(/^@/, '')
  const [draft, setDraft] = useState(() => clean(profileName.trim().split(/\s+/)[0] ?? ''))
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const link = handle ? `https://nanarc.xyz/@${handle}` : ''
  const copy = () => {
    navigator.clipboard.writeText(link).then(() => {
      setCopied(true); clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), 2000)
    }).catch(() => toast.error('Could not copy the link'))
  }
  const share = () => { void shareLink({ title: `Pay @${handle} with Nαn`, text: `\u{1F4B8} Pay @${handle} on Nαn, no account needed \u{1F449}`, url: link }) }
  const ready = draft.length >= 2

  return (
    <div role="dialog" aria-modal="true" aria-label={handle ? 'Your pay link' : 'Claim your pay link'} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 1500, background: 'rgba(10,15,36,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: F }}>
      <div onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, boxSizing: 'border-box', background: '#FFFFFF', color: '#0A0F24', borderRadius: '32px 32px 0 0', padding: '18px 24px calc(24px + env(safe-area-inset-bottom, 0px))' }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} aria-label="Close" style={{ width: 44, height: 44, borderRadius: 22, border: 'none', background: '#EEF1F8', color: '#0A0F24', fontSize: 22, lineHeight: 1, cursor: 'pointer', padding: 0 }}>×</button>
        </div>
        <h2 style={{ margin: '4px 0 0', fontSize: 30, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.15 }}>{handle ? 'Your pay link' : 'Claim your pay link'}</h2>
        <p style={{ margin: '8px 0 0', fontSize: 18, color: '#525C74' }}>People open it to pay you.</p>

        <div style={{ marginTop: 24, height: 62, borderRadius: 22, background: '#EDF3FF', display: 'flex', alignItems: 'center', padding: '0 20px', fontSize: 21, color: '#525C74', overflow: 'hidden', whiteSpace: 'nowrap' }}>
          <span>nanarc.xyz/@</span>
          {handle
            ? <b style={{ color: '#1D4ED8', overflow: 'hidden', textOverflow: 'ellipsis' }}>{handle}</b>
            : <input value={draft} onChange={e => setDraft(clean(e.target.value))} placeholder="yourname" aria-label="Your name" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" className="nan-bare-input"
                style={{ flex: 1, minWidth: 0, height: 44, border: 'none', outline: 'none', background: 'transparent', fontFamily: F, fontSize: 21, fontWeight: 700, color: '#1D4ED8' }} />}
        </div>

        {handle ? (
          <>
            <button type="button" onClick={copy} style={{ marginTop: 16, width: '100%', height: 57, borderRadius: 29, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 17, fontWeight: 600, cursor: 'pointer' }}>{copied ? 'Copied' : 'Copy link'}</button>
            <button type="button" onClick={share} style={{ marginTop: 4, width: '100%', minHeight: 50, border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 17, fontWeight: 700, cursor: 'pointer' }}>Share</button>
          </>
        ) : (
          <button type="button" onClick={() => onClaim(ready ? draft : undefined)} disabled={!ready}
            style={{ marginTop: 16, width: '100%', height: 57, borderRadius: 29, border: 'none', background: ready ? BLUE : '#EDF0F7', color: ready ? '#fff' : '#525C74', fontFamily: F, fontSize: 17, fontWeight: 600, cursor: ready ? 'pointer' : 'default' }}>
            {ready ? `Claim @${draft}` : 'Enter a name'}
          </button>
        )}
      </div>
    </div>
  )
}
