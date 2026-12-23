import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AtSign, Check, Copy, Share2 } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { CenterCard } from './CenterCard'
import { shareLink } from '../../lib/share-sheet'
import { F, ellipsis } from './shared'

/** A small card for the Nαn name: the name and its pay link to copy or share, or an invitation to claim one. */
export function NanNameCard({ C, nanHandle, onClose, onClaim }: { C: NanTheme; nanHandle: string; onClose: () => void; onClaim: () => void }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])

  const handle = nanHandle.replace(/^@/, '')
  const display = handle.charAt(0).toUpperCase() + handle.slice(1)
  const link = handle ? `https://nanarc.xyz/@${handle}` : ''
  const shown = handle ? `nanarc.xyz/@${handle}` : 'nanarc.xyz/@you'

  const copy = () => {
    navigator.clipboard.writeText(link).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2000)
    }).catch(() => toast.error('Could not copy the link'))
  }
  const share = () => { void shareLink({ title: `Pay ${display} with Nαn`, text: `Pay @${handle} on Nαn, no account needed:`, url: link }) }

  const pill = { flex: 1, minWidth: 0, height: 44, borderRadius: 22, border: 'none', fontFamily: F, fontSize: 13.5, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 } as const

  return (
    <CenterCard sky C={C} title="Nαn name" onClose={onClose}>
      <div style={{ fontFamily: F }}>
        <div style={{ fontSize: 28, fontWeight: 500, letterSpacing: '-0.02em', lineHeight: 1.15, color: C.text, margin: '2px 2px 4px' }}>Nαn name</div>
        <div style={{ fontSize: 14.5, color: C.t2, margin: '0 2px 16px' }}>{handle ? 'Share this link so anyone can pay you.' : 'Get a pay link like nanarc.xyz/@you.'}</div>
        <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 24, padding: '20px 18px 18px', color: '#fff', background: 'linear-gradient(160deg, #0B5CEB 0%, #0B4FE0 55%, #0A43C6 100%)' }}>
          <span aria-hidden style={{ position: 'absolute', top: -70, right: -60, width: 200, height: 200, background: 'rgba(255,255,255,0.06)', transform: 'rotate(45deg)', borderRadius: 20 }} />
          <div style={{ position: 'relative' }}>
            <span aria-hidden style={{ width: 44, height: 44, borderRadius: 22, background: '#fff', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <AtSign size={22} strokeWidth={2.2} />
            </span>
            <div style={{ marginTop: 16, fontSize: 12.5, color: 'rgba(255,255,255,0.8)' }}>{handle ? 'Your Nαn name' : 'No Nαn name yet'}</div>
            <div style={{ marginTop: 2, fontSize: 22, fontWeight: 600, letterSpacing: '-0.01em', ...ellipsis }}>{handle ? display : 'Claim yours'}</div>
            <div style={{ marginTop: 14, height: 40, borderRadius: 20, background: 'rgba(255,255,255,0.18)', display: 'flex', alignItems: 'center', padding: '0 14px', fontSize: 13.5, fontWeight: 500, ...ellipsis }}>{shown}</div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          {handle ? (
            <>
              <button onClick={copy} className="nan-home-hit" style={{ ...pill, background: C.isDark ? '#F2F4F8' : '#0B0D12', color: C.isDark ? '#0B0D12' : '#fff' }}>
                {copied ? <Check size={17} /> : <Copy size={17} />} {copied ? 'Copied' : 'Copy link'}
              </button>
              <button onClick={share} className="nan-home-hit" style={{ ...pill, background: C.isDark ? C.surf2 : '#F5F6F8', color: C.text }}>
                <Share2 size={17} /> Share
              </button>
            </>
          ) : (
            <button onClick={onClaim} className="nan-home-hit" style={{ ...pill, background: C.isDark ? '#F2F4F8' : '#0B0D12', color: C.isDark ? '#0B0D12' : '#fff' }}>Claim your name</button>
          )}
        </div>
      </div>
    </CenterCard>
  )
}
