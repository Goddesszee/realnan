import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Check, ChevronRight, Copy, Link2, Share2 } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { shareLink } from '../../lib/share-sheet'
import { F, R, SECTION_GAP, ellipsis } from './shared'

const TITLE = 'Get paid with NAN'
const SUBTITLE = 'Your money, your link. Receive payments from anywhere.'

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
    background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: R.card, padding: 16,
    marginBottom: SECTION_GAP, fontFamily: F, boxSizing: 'border-box',
  } as const
  const disc = {
    width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.blueDim, color: C.blue,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  } as const
  const copy = (
    <>
      <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: C.text, lineHeight: 1.3 }}>{TITLE}</span>
      <span style={{ display: 'block', fontSize: 12, color: C.t2, lineHeight: 1.45, marginTop: 2 }}>{SUBTITLE}</span>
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
      padding: '8px 8px 8px 12px', minHeight: 56, borderRadius: 14, background: C.surf2, fontFamily: F,
    } as const
    if (!handle) {
      return (
        <button onClick={onGetName} className="nan-home-hit" aria-label={`${TITLE}. Claim your NAN name`} style={{ ...row, border: 'none', textAlign: 'left', paddingRight: 12 }}>
          <span style={{ ...disc, width: 36, height: 36, borderRadius: 18 }}><Link2 size={16} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: C.text, lineHeight: 1.3 }}>{TITLE}</span>
            <span style={{ display: 'block', fontSize: 12, color: C.t2, lineHeight: 1.3 }}>Claim your NAN name to get a pay link</span>
          </span>
          <ChevronRight size={16} color={C.t3} />
        </button>
      )
    }
    const small = { width: 40, height: 40, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 } as const
    return (
      <div role="group" aria-label="Your pay link" style={row}>
        <span style={{ ...disc, width: 36, height: 36, borderRadius: 18 }}><Link2 size={16} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 12, color: C.t2, lineHeight: 1.3 }}>Your pay link</span>
          <span style={{ display: 'block', fontSize: 15, fontWeight: 700, color: C.text, letterSpacing: '-0.01em', lineHeight: 1.3, ...ellipsis }}>
            nanarc.xyz/<span style={{ color: C.blue }}>@{handle}</span>
          </span>
        </span>
        <button onClick={doCopy} className="nan-home-hit" aria-label={copied ? 'Link copied' : 'Copy pay link'} style={{ ...small, border: 'none', background: copied ? C.green : C.blue, color: '#fff' }}>
          {copied ? <Check size={17} strokeWidth={2.4} /> : <Copy size={17} />}
        </button>
        <button onClick={doShare} className="nan-home-hit" aria-label="Share pay link" style={{ ...small, border: `1px solid ${C.bdr2}`, background: C.surf, color: C.text }}>
          <Share2 size={17} />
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

  const iconBtn = { width: 44, height: 44, borderRadius: R.control, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 } as const

  return (
    <section aria-label={TITLE} style={card}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        <span style={disc}><Link2 size={18} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>{copy}</div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14 }}>
        <div style={{
          flex: 1, minWidth: 0, height: 44, display: 'flex', alignItems: 'center', padding: '0 14px',
          background: C.surf2, borderRadius: R.control, fontSize: 14, fontWeight: 600, color: C.t2, ...ellipsis,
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
          style={{ ...iconBtn, border: `1px solid ${C.bdr2}`, background: C.surf, color: C.text }}
        >
          <Share2 size={18} />
        </button>
      </div>
    </section>
  )
}
