import { useEffect, useRef, useState, type ElementType, type ReactNode } from 'react'
import { ArrowRight, AtSign, Check, Copy, Globe, Landmark, Loader2, QrCode, Send, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { isAddress } from 'viem'
import type { NanTheme } from '../../hooks/useNanTheme'
import { useNanName } from '../../hooks/useNanName'
import { nairaRampVisible } from '../../lib/naira-ramp'
import { F } from './shared'

/** A card in the middle of the screen over a dimmed page, with a blue header. Tap outside, the close button or Escape to dismiss. */
export function CenterCard({ C, title, subtitle, Icon, onClose, children, zIndex = 1100, bare }: { C: NanTheme; title: string; subtitle: string; Icon: ElementType; onClose: () => void; children: ReactNode; zIndex?: number; /** No blue header: just a close button and the content. */ bare?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex, background: 'rgba(4,10,40,0.5)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px 18px' }}>
      <style>{`
        @keyframes nan-center-in { from { transform: scale(0.94) translateY(10px); opacity: 0 } to { transform: none; opacity: 1 } }
        @media (prefers-reduced-motion: reduce) { .nan-center-card { animation: none !important } }
      `}</style>
      <div className="nan-center-card" onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 380, maxHeight: '88dvh', overflowY: 'auto', boxSizing: 'border-box', background: C.bg, color: C.text, borderRadius: 28, fontFamily: F, boxShadow: '0 24px 60px rgba(3,10,48,0.4)', animation: 'nan-center-in .22s ease-out' }}>
        {bare ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 12px 0' }}>
            <button onClick={onClose} aria-label="Close" className="nan-home-hit" style={{ width: 34, height: 34, minHeight: 0, borderRadius: 17, border: 'none', background: C.isDark ? C.surf2 : '#F5F6F8', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}><X size={17} /></button>
          </div>
        ) : (
        <div style={{ position: 'relative', overflow: 'hidden', padding: '20px 20px 24px', color: '#fff', background: 'linear-gradient(160deg, #0B5CEB 0%, #0B4FE0 55%, #0A43C6 100%)' }}>
          <span aria-hidden style={{ position: 'absolute', top: -80, right: -60, width: 220, height: 220, background: 'rgba(255,255,255,0.07)', transform: 'rotate(45deg)', borderRadius: 22 }} />
          <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <span aria-hidden style={{ width: 46, height: 46, borderRadius: 23, background: 'rgba(255,255,255,0.22)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon size={22} strokeWidth={1.9} /></span>
            <div style={{ flex: 1, minWidth: 0, paddingTop: 2 }}>
              <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>{title}</div>
              <div style={{ marginTop: 2, fontSize: 13, color: 'rgba(255,255,255,0.85)' }}>{subtitle}</div>
            </div>
            <button onClick={onClose} aria-label="Close" className="nan-home-hit" style={{ width: 34, height: 34, minHeight: 0, borderRadius: 17, border: 'none', background: 'rgba(255,255,255,0.22)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, flexShrink: 0 }}><X size={17} /></button>
          </div>
        </div>
        )}
        <div style={{ padding: bare ? '4px 18px 22px' : '18px 18px 20px' }}>{children}</div>
      </div>
    </div>
  )
}

function Option({ C, Icon, label, onClick }: { C: NanTheme; Icon: ElementType; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '14px 4px 12px', border: 'none', borderRadius: 20, background: C.isDark ? C.surf2 : '#F5F6F8', fontFamily: F, color: C.text }}>
      <span aria-hidden style={{ width: 42, height: 42, borderRadius: 21, background: C.isDark ? 'rgba(11,79,224,0.22)' : '#E3ECFD', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={20} strokeWidth={1.8} /></span>
      <span style={{ fontSize: 12.5, fontWeight: 500, lineHeight: 1.25, textAlign: 'center' }}>{label}</span>
    </button>
  )
}

/** Send money: type a Nαn name or wallet address, or pick scan, send abroad or send to a bank. */
export function SendMoneyCard({ C, onClose, onGo, onScan }: { C: NanTheme; onClose: () => void; onGo: (view: string) => void; onScan: () => void }) {
  const { lookup } = useNanName()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const next = async () => {
    const v = value.trim()
    if (!v || busy) return
    setError('')
    let to = ''
    if (isAddress(v)) {
      to = v
    } else {
      const handle = `@${v.replace(/^@/, '').replace(/\s+/g, '').toLowerCase()}`
      if (!/^@[a-z0-9_.-]{1,32}$/.test(handle)) { setError('Enter a Nαn name or a 0x wallet address'); return }
      setBusy(true)
      const { address, failed } = await lookup(handle).catch(() => ({ address: null, failed: true }))
      setBusy(false)
      if (failed) { setError('Could not reach the Nαn registry. Check your connection and try again.'); return }
      if (!address) { setError(`${handle} is not registered on Nαn`); return }
      to = address
    }
    try { localStorage.setItem('nan_send_prefill', JSON.stringify({ to, amount: '', note: '', currency: 'USDC' })) } catch { /* ignore */ }
    onGo('send')
  }

  return (
    <CenterCard C={C} title="Send money" subtitle="Pay anyone, anywhere" Icon={Send} onClose={onClose}>
      <label htmlFor="send-to" style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: C.t2, marginBottom: 8 }}>Nαn name or wallet address</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 52, padding: '0 16px', borderRadius: 26, background: C.isDark ? C.surf2 : '#F5F6F8', border: `1.5px solid ${error ? '#DC4652' : 'transparent'}` }}>
        <AtSign size={18} color={C.t3} aria-hidden style={{ flexShrink: 0 }} />
        <input id="send-to" className="nan-bare-input" value={value} onChange={e => { setValue(e.target.value); setError('') }}
          onKeyDown={e => { if (e.key === 'Enter') void next() }} placeholder="@name or 0x…" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          style={{ flex: 1, minWidth: 0, height: 48, padding: 0, fontFamily: F, fontSize: 15, color: C.text }} />
      </div>
      {error && <div role="alert" style={{ marginTop: 8, fontSize: 12.5, color: '#DC4652' }}>{error}</div>}
      <button onClick={() => void next()} disabled={!value.trim() || busy} className="nan-home-hit"
        style={{ width: '100%', height: 48, marginTop: 12, borderRadius: 24, border: 'none', background: '#0B0D12', color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: !value.trim() || busy ? 0.45 : 1 }}>
        {busy ? <Loader2 size={17} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <>Continue <ArrowRight size={17} /></>}
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '20px 0 14px', color: C.t3, fontSize: 12 }}>
        <span style={{ flex: 1, height: 1, background: C.bdr }} />or choose<span style={{ flex: 1, height: 1, background: C.bdr }} />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Option C={C} Icon={QrCode} label="Scan to pay" onClick={onScan} />
        <Option C={C} Icon={Globe} label="Send abroad" onClick={() => onGo('send-abroad')} />
        {nairaRampVisible() && <Option C={C} Icon={Landmark} label="Send to bank" onClick={() => onGo('cashout')} />}
      </div>
    </CenterCard>
  )
}

/** Receive crypto: the wallet address as a QR code, with a copy button. */
export function ReceiveCryptoCard({ C, address, onClose }: { C: NanTheme; address: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = () => {
    navigator.clipboard.writeText(address).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2200)
    }).catch(() => toast.error('Could not copy the address'))
  }
  return (
    <CenterCard C={C} title="Receive crypto" subtitle="Your wallet address on Arc" Icon={QrCode} onClose={onClose}>
      {address ? (
        <>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
            <div style={{ background: '#fff', padding: 12, borderRadius: 20, lineHeight: 0, border: `1px solid ${C.bdr}` }}>
              <QRCodeSVG value={address} size={176} level="M" role="img" aria-label="Wallet address QR code" />
            </div>
          </div>
          <div style={{ fontSize: 12.5, fontWeight: 500, color: C.t2, marginBottom: 8 }}>Wallet address</div>
          <div style={{ background: C.isDark ? C.surf2 : '#F5F6F8', borderRadius: 18, padding: '12px 14px', fontFamily: "'JetBrains Mono', 'SF Mono', Menlo, monospace", fontSize: 12.5, lineHeight: 1.55, color: C.text, overflowWrap: 'anywhere' }}>{address}</div>
          <button onClick={copy} className="nan-home-hit" style={{ width: '100%', height: 48, marginTop: 12, borderRadius: 24, border: 'none', background: copied ? C.green : '#0B0D12', color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            {copied ? <Check size={17} /> : <Copy size={17} />}{copied ? 'Copied' : 'Copy address'}
          </button>
          <p style={{ margin: '14px 2px 0', fontSize: 12.5, lineHeight: 1.5, color: C.t3 }}>Send only USDC or EURC on the Arc network to this address. Funds sent on another network will not arrive.</p>
        </>
      ) : (
        <div style={{ fontSize: 13.5, color: C.t2, lineHeight: 1.5, padding: '8px 0' }}>Connect or create a wallet to get an address you can receive to.</div>
      )}
    </CenterCard>
  )
}
