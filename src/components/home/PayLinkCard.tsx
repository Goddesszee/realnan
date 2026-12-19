import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AtSign, Check, ChevronRight, Copy, Link2, Share2 } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { shareLink } from '../../lib/share-sheet'
import { F, GAP, HOME_CARD_LIGHT, PAD, R, ellipsis } from './shared'

const TITLE = 'Get paid with NAN'
const SUBTITLE = 'Receive payments from anywhere.'

interface Props {
  C: NanTheme
  /** Resolved NAN handle, with or without the leading @. Empty when the user has none. */
  nanHandle: string
  onGetName: () => void
  /** Compact single-row version that sits inside the balance card. */
  embedded?: boolean
}

export function PayLinkCard({ C, nanHandle, onGetName, embedded }: Props) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])

  const handle = nanHandle ? nanHandle.replace(/^@/, '') : ''
  const payLink = handle ? `https://nanarc.xyz/@${handle}` : ''

  const card = {
    background: C.isDark ? C.surf : HOME_CARD_LIGHT, border: `1px solid ${C.bdr}`, borderRadius: R.card, padding: PAD,
    marginBottom: GAP, fontFamily: F, boxSizing: 'border-box',
  } as const
  const disc = {
    width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.blueDim, color: C.blue,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  } as const
  const copy = (
    <>
      <span style={{ display: 'block', fontSize: 16, fontWeight: 600, color: C.text, lineHeight: 1.3 }}>{TITLE}</span>
      <span style={{ display: 'block', fontSize: 13, color: C.t2, lineHeight: 1.45, marginTop: 2 }}>{SUBTITLE}</span>
    </>
  )

  const doCopy = () => {
    navigator.clipboard.writeText(payLink).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2200)
    }).catch(() => toast.error('Could not copy the link'))
  }
  const doShare = () => {
    void shareLink({ title: `Pay @${handle} with NAN`, text: `Pay @${handle} on NAN, no account needed:`, url: payLink })
  }
  if (embedded) {
    const row = {
      width: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 10,
      padding: '12px 0 0', minHeight: 48, borderTop: `1px solid ${C.bdr}`, fontFamily: F, background: 'transparent',
    } as const
    if (!handle) {
      return (
        <button
          onClick={onGetName}
          className="nan-home-hit"
          aria-label={`${TITLE}. Claim your NAN name`}
          style={{
            width: '100%', boxSizing: 'border-box', minHeight: 48, padding: '8px 8px 8px 10px',
            display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', border: 'none', borderRadius: 14, fontFamily: F,
            background: C.blue, color: '#fff',
          }}
        >
          <span style={{ width: 30, height: 30, borderRadius: 10, flexShrink: 0, background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <AtSign size={17} strokeWidth={2.4} />
          </span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em', ...ellipsis }}>Claim your NAN name</span>
          <span style={{ flexShrink: 0, height: 30, padding: '0 8px 0 12px', borderRadius: 15, background: '#fff', color: C.blue, fontSize: 14, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 1 }}>
            Claim <ChevronRight size={14} strokeWidth={2.6} />
          </span>
        </button>
      )
    }
    const ghost = { width: 40, height: 40, borderRadius: 12, border: 'none', background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, padding: 0 } as const
    return (
      <div role="group" aria-label="Your pay link" style={row}>
        <Link2 size={17} color={C.t2} style={{ flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 600, color: C.text, letterSpacing: '-0.01em', ...ellipsis }}>
          nanarc.xyz/@{handle}
        </span>
        <button onClick={doCopy} className="nan-home-hit" aria-label={copied ? 'Link copied' : 'Copy pay link'} style={{ ...ghost, color: copied ? C.green : C.t2, marginTop: -6 }}>
          {copied ? <Check size={18} strokeWidth={2.4} /> : <Copy size={18} />}
        </button>
        <button onClick={doShare} className="nan-home-hit" aria-label="Share pay link" style={{ ...ghost, color: C.t2, marginTop: -6, marginRight: -8 }}>
          <Share2 size={18} />
        </button>
      </div>
    )
  }

  if (!handle) {
    return (
      <button
        onClick={onGetName}
        className="nan-home-hit"
        aria-label={`${TITLE}. Claim your NAN name`}
        style={{ ...card, width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}
      >
        <span style={disc}><Link2 size={18} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>{copy}</span>
        <ChevronRight size={16} color={C.t3} />
      </button>
    )
  }

  const iconBtn = { width: 42, height: 42, borderRadius: R.control, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 } as const

  return (
    <section aria-label={TITLE} style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={disc}><Link2 size={17} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>{copy}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14 }}>
        <div style={{
          flex: 1, minWidth: 0, height: 42, display: 'flex', alignItems: 'center', padding: '0 14px',
          background: C.surf2, borderRadius: R.control, fontSize: 16, fontWeight: 600, color: C.t2, ...ellipsis,
        }}>
          <span style={ellipsis}>nanarc.xyz/<span style={{ color: C.blue }}>@{handle}</span></span>
        </div>
        <button
          onClick={doCopy}
          className="nan-home-hit"
          aria-label={copied ? 'Link copied' : 'Copy pay link'}
          style={{ ...iconBtn, border: 'none', background: copied ? C.green : C.blue, color: '#fff' }}
        >
          {copied ? <Check size={18} strokeWidth={2.4} /> : <Copy size={18} />}
        </button>
        <button
          onClick={doShare}
          className="nan-home-hit"
          aria-label="Share pay link"
          style={{ ...iconBtn, border: `1px solid ${C.bdr2}`, background: C.isDark ? C.surf : HOME_CARD_LIGHT, color: C.text }}
        >
          <Share2 size={18} />
        </button>
      </div>
    </section>
  )
}
