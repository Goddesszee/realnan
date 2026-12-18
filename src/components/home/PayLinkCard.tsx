import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AtSign, Check, ChevronRight, Copy, Link2, Share2 } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { shareLink } from '../../lib/share-sheet'
import { F, ellipsis } from './shared'

interface Props {
  C: NanTheme
  /** Resolved NAN handle, with or without the leading @. Empty when the user has none. */
  nanHandle: string
  onGetName: () => void
}

export function PayLinkCard({ C, nanHandle, onGetName }: Props) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])

  const handle = nanHandle ? nanHandle.replace(/^@/, '') : ''
  const payLink = handle ? `https://nanarc.xyz/@${handle}` : ''

  const card = {
    background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: 14, marginBottom: 20,
    boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.04)', fontFamily: F,
  } as const
  const disc = {
    width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.blueDim, color: C.blue,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  } as const

  if (!handle) {
    return (
      <button
        onClick={onGetName}
        className="nan-home-hit"
        style={{ ...card, width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', boxSizing: 'border-box' }}
      >
        <span style={disc}><AtSign size={18} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: C.text }}>Get your pay link</span>
          <span style={{ display: 'block', fontSize: 12, color: C.t2, marginTop: 2 }}>Claim a NAN name so anyone can pay you</span>
        </span>
        <ChevronRight size={16} color={C.t3} />
      </button>
    )
  }

  const copy = () => {
    navigator.clipboard.writeText(payLink).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2200)
    }).catch(() => toast.error('Could not copy the link'))
  }

  const share = () => {
    void shareLink({ title: `Pay @${handle} with NAN`, text: `Pay @${handle} on NAN, no account needed:`, url: payLink })
  }

  const iconBtn = {
    width: 44, height: 44, borderRadius: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  } as const

  return (
    <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 12 }}>
      <span style={disc}><Link2 size={18} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 500, color: C.t2 }}>Your pay link</div>
        <div style={{ fontSize: 15, fontWeight: 700, color: C.text, letterSpacing: '-0.01em', marginTop: 1, ...ellipsis }}>
          nanarc.xyz/<span style={{ color: C.blue }}>@{handle}</span>
        </div>
      </div>
      <button
        onClick={copy}
        className="nan-home-hit"
        aria-label={copied ? 'Link copied' : 'Copy pay link'}
        style={{ ...iconBtn, border: 'none', background: copied ? C.green : C.blue, color: '#fff' }}
      >
        {copied ? <Check size={18} strokeWidth={2.4} /> : <Copy size={18} />}
      </button>
      <button
        onClick={share}
        className="nan-home-hit"
        aria-label="Share pay link"
        style={{ ...iconBtn, border: `1px solid ${C.bdr2}`, background: C.surf, color: C.text }}
      >
        <Share2 size={18} />
      </button>
    </div>
  )
}
