import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, Share2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import type { NanTheme } from '../../hooks/useNanTheme'
import { shareLink } from '../../lib/share-sheet'
import { F } from './shared'
import { TopCard } from './TopCard'

type Tab = 'scan' | 'receive'

/**
 * The big button in the bottom bar: one card with two sides. "Scan" pays someone by their code; "Receive" shows your own code
 * (your Nαn pay link, or your wallet address when you have no name yet) for someone else to scan.
 */
export function ScanReceiveCard({ C, address, handle, scan, onClose }: { C: NanTheme; address: string; handle: string; /** The camera view, shown on the Scan side. */ scan: ReactNode; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('scan')
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])

  const name = handle.replace(/^@/, '')
  const link = name ? `https://nanarc.xyz/@${name}` : ''
  const code = link || address
  const copy = () => {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2200)
    }).catch(() => toast.error('Could not copy'))
  }
  const btn = { flex: 1, height: 46, borderRadius: 23, fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer', border: 'none' } as const

  return (
    <TopCard C={C} title={tab === 'scan' ? 'Scan to pay' : 'Receive'} onClose={onClose}>
      <div role="tablist" aria-label="Scan or receive" style={{ display: 'flex', gap: 6, padding: 3, borderRadius: 14, marginBottom: 14, background: C.isDark ? C.surf2 : 'rgba(18,89,245,0.06)' }}>
        {([['scan', 'Scan'], ['receive', 'Receive']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            style={{ flex: 1, minHeight: 38, minWidth: 0, borderRadius: 11, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 14.5, fontWeight: tab === id ? 600 : 500, background: tab === id ? C.surf : 'transparent', color: tab === id ? C.text : C.t2, WebkitTapHighlightColor: 'transparent' }}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'scan' ? scan : code ? (
        <div style={{ textAlign: 'center' }}>
          <div style={{ display: 'inline-block', background: '#fff', padding: 14, borderRadius: 22, lineHeight: 0, border: `1px solid ${C.bdr}` }}>
            <QRCodeSVG value={code} size={190} level="M" role="img" aria-label="Your code to receive money" />
          </div>
          <div style={{ marginTop: 12, fontSize: 17, fontWeight: 600, color: C.text, letterSpacing: '-0.01em', overflowWrap: 'anywhere' }}>{name ? `@${name}` : `${address.slice(0, 6)}…${address.slice(-4)}`}</div>
          {name && <div style={{ marginTop: 2, fontSize: 13, color: C.t3 }}>nanarc.xyz/@{name}</div>}
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button onClick={copy} className="nan-home-hit" style={{ ...btn, background: copied ? C.green : C.blue, color: '#fff' }}>
              {copied ? <Check size={17} /> : <Copy size={17} />}{copied ? 'Copied' : name ? 'Copy link' : 'Copy address'}
            </button>
            <button onClick={() => { void shareLink({ title: 'Pay me on Nαn', text: 'Send me money on Nαn:', url: link || `${window.location.origin}/?pay=${address}` }) }} className="nan-home-hit" style={{ ...btn, background: C.isDark ? C.surf2 : '#F5F6F8', color: C.text }}>
              <Share2 size={17} />Share
            </button>
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 13.5, color: C.t2, lineHeight: 1.5, padding: '8px 0 14px' }}>Sign in to get a code to receive on.</div>
      )}
    </TopCard>
  )
}
