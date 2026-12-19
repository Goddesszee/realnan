import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { QRCodeSVG } from 'qrcode.react'
import { Check, Copy } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { AccountsSheet } from './AccountsSheet'
import { F, MONO, shortName } from './shared'

/** The user's own QR code: anyone can scan it to pay them on Arc. */
export function MyCodeSheet({ C, address, nanHandle, onClose }: { C: NanTheme; address?: string; nanHandle: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])
  const handle = nanHandle ? `@${nanHandle.replace(/^@/, '')}` : ''

  const copy = () => {
    if (!address) return
    navigator.clipboard.writeText(address).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2200)
    }).catch(() => toast.error('Could not copy the address'))
  }

  return (
    <AccountsSheet C={C} title="My code" onClose={onClose}>
      <div style={{ fontFamily: F, textAlign: 'center', paddingBottom: 8 }}>
        {address ? (
          <>
            <div style={{ display: 'inline-block', background: '#fff', padding: 14, borderRadius: 18, lineHeight: 0, border: `1px solid ${C.bdr}` }}>
              <QRCodeSVG value={address} size={190} level="M" role="img" aria-label="Your wallet QR code" />
            </div>
            {handle && <div style={{ marginTop: 14, fontSize: 18, fontWeight: 700, color: C.blue, letterSpacing: '-0.01em' }}>{handle}</div>}
            <div style={{ marginTop: handle ? 2 : 14, fontFamily: MONO, fontSize: 13, color: C.t2 }}>{shortName(address)}</div>
            <p style={{ margin: '10px 0 14px', fontSize: 12.5, lineHeight: 1.5, color: C.t2 }}>Anyone can scan this to pay you USDC or EURC on the Arc network.</p>
            <button
              onClick={copy}
              className="nan-home-hit"
              style={{ width: '100%', height: 46, borderRadius: 23, border: 'none', fontFamily: F, fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: copied ? C.green : C.blue, color: '#fff' }}
            >
              {copied ? <Check size={18} strokeWidth={2.4} /> : <Copy size={18} />}
              {copied ? 'Copied' : 'Copy address'}
            </button>
          </>
        ) : (
          <div style={{ padding: '16px 0', fontSize: 13, color: C.t2, lineHeight: 1.5 }}>Connect or create a wallet to get your code.</div>
        )}
      </div>
    </AccountsSheet>
  )
}
