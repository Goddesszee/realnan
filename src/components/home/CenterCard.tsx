import { useEffect, useRef, useState, type ElementType, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, AtSign, Check, ChevronRight, Coins, Copy, Globe, Landmark, Loader2, MapPin, QrCode, ScanLine, Send, Share2, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { isAddress } from 'viem'
import type { NanTheme } from '../../hooks/useNanTheme'
import { useNanName } from '../../hooks/useNanName'
import { nairaRampVisible } from '../../lib/naira-ramp'
import { F, MONO } from './shared'
import { shareLink } from '../../lib/share-sheet'
import { CoinPair } from './SendIcons'
import { TokenPills, type SendCoin } from './TokenPills'
import { AddMoneyPage } from './AddMoneyPage'
import { useAppStore } from '../../store/appStore'
import { useNearby } from '../../hooks/useNearby'

/** A card in the middle of the screen over a dimmed page, with no header: a small close button and the content. Tap outside, the close button or Escape to dismiss. */
export function CenterCard({ C, title, subtitle, onClose, children, zIndex = 1100, sky, full, bare }: { C: NanTheme; title: string; subtitle?: string; Icon?: ElementType; onClose: () => void; children: ReactNode; zIndex?: number; /** A soft sky-blue face that fades to white, for cards with a big title. */ sky?: boolean; /** Opens as a full page with a back button instead of a card. */ full?: boolean; /** With `full`: no header, so no close button. */ bare?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  if (full) return <AddMoneyPage C={C} onClose={onClose} title={title} subtitle={subtitle} bare={bare}>{children}</AddMoneyPage>
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex, background: 'rgba(4,10,40,0.5)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px 18px' }}>
      <style>{`
        @keyframes nan-center-in { from { transform: scale(0.94) translateY(10px); opacity: 0 } to { transform: none; opacity: 1 } }
        @media (prefers-reduced-motion: reduce) { .nan-center-card { animation: none !important } }
      `}</style>
      <div className="nan-center-card" onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 380, maxHeight: '88dvh', overflowY: 'auto', boxSizing: 'border-box', background: sky && !C.isDark ? 'linear-gradient(180deg, #BBD7FF 0%, #D9E7FA 34%, #F6F8FB 100%)' : C.bg, color: C.text, borderRadius: 28, fontFamily: F, boxShadow: '0 24px 60px rgba(3,10,48,0.4)', animation: 'nan-center-in .22s ease-out' }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 12px 0' }}>
          <button onClick={onClose} aria-label="Close" className="nan-home-hit" style={{ width: 34, height: 34, minHeight: 0, borderRadius: 17, border: 'none', background: sky && !C.isDark ? 'rgba(255,255,255,0.65)' : C.isDark ? C.surf2 : '#F5F6F8', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}><X size={17} /></button>
        </div>
        <div style={{ padding: '4px 18px 22px' }}>{children}</div>
      </div>
    </div>
  )
}

export function Option({ C, Icon, emoji, art, label, onClick, flag, sub, subColor, extra }: { C: NanTheme; /** Line icon, used when there is no emoji. */ Icon?: ElementType; /** An emoji in a soft rounded square, like the Manage business shortcuts. */ emoji?: string; /** A picture in the same soft square instead of an emoji (a card, a pair of logos). */ art?: ReactNode; label: string; onClick: () => void; /** A small badge on the icon (a country flag), a short line under the label, and a picture under that (a row of flags). */ flag?: ReactNode; sub?: string; subColor?: string; extra?: ReactNode }) {
  const soft = !!emoji || !!art
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ minWidth: 0, minHeight: soft ? 112 : 104, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: soft ? 10 : 6, padding: '12px 8px 10px', border: soft ? `1px solid ${C.isDark ? 'rgba(18,89,245,0.28)' : '#DCE6FB'}` : 'none', borderRadius: soft ? 24 : 22, background: soft ? (C.isDark ? 'rgba(18,89,245,0.10)' : '#F5F8FF') : (C.isDark ? C.surf2 : '#F5F6F8'), fontFamily: F, color: C.text }}>
      <span aria-hidden style={soft
        ? { width: 58, height: 58, borderRadius: 18, boxSizing: 'border-box', background: C.isDark ? 'rgba(18,89,245,0.22)' : '#E3ECFD', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', fontSize: 28, lineHeight: 1, fontFamily: MONO }
        : { width: 46, height: 46, borderRadius: 23, background: C.isDark ? 'rgba(18,89,245,0.22)' : '#E3ECFD', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
        {art ?? emoji ?? (Icon && <Icon size={22} strokeWidth={1.8} />)}
        {flag && <span style={{ position: 'absolute', right: -6, bottom: -6, width: 24, height: 24, borderRadius: 12, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 2px ' + (C.isDark ? '#1B1D22' : '#F3F4F7') }}>{flag}</span>}
      </span>
      <span style={{ fontSize: 14.5, fontWeight: 500, lineHeight: 1.2, textAlign: 'center' }}>{label}{sub && <span style={{ display: 'block', marginTop: 1, fontSize: 12, fontWeight: 600, color: subColor ?? '#00693F', letterSpacing: '0.03em' }}>{sub}</span>}</span>
      {extra}
    </button>
  )
}

/** Send money: type a Nαn name or wallet address, or pick scan, send abroad or send to a bank. */
export function SendMoneyCard({ C, address, onClose, onGo, onScan }: { C: NanTheme; address?: string; onClose: () => void; onGo: (view: string) => void; onScan: () => void }) {
  const [nearbyOpen, setNearbyOpen] = useState(false)
  const { lookup } = useNanName()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [coin, setCoin] = useState<SendCoin>('USDC')
  const [step, setStep] = useState<'list' | 'crypto'>('list')

  const next = async () => {
    const v = value.trim()
    if (!v || busy) return
    setError('')
    let to = ''
    if (isAddress(v)) {
      to = v
    } else {
      const handle = `@${v.replace(/^@/, '').replace(/\s+/g, '').toLowerCase()}`
      // Same rule as the registry contract: 2 to 32 letters, numbers or hyphens.
      if (!/^@[a-z0-9-]{2,32}$/.test(handle)) { setError('A Nαn name or a 0x address'); return }
      setBusy(true)
      const { address, failed } = await lookup(handle).catch(() => ({ address: null, failed: true }))
      setBusy(false)
      if (failed) { setError('Could not reach the Nαn registry. Check your connection and try again.'); return }
      if (!address) { setError(`${handle} is not registered on Nαn`); return }
      to = address
    }
    try { localStorage.setItem('nan_send_prefill', JSON.stringify({ to, amount: '', note: '', currency: coin })) } catch { /* ignore */ }
    onGo('send')
  }

  const contacts = useAppStore(st => st.contacts).slice(0, 6)
  const ways = [
    { id: 'scan', Icon: ScanLine, title: 'Scan to pay', sub: 'Point your camera at a Nαn code', tag: 'No fee', run: onScan },
    { id: 'crypto', Icon: Coins, title: 'Send crypto', sub: 'USDC or EURC to a Nαn name or wallet', tag: 'No fee', run: () => setStep('crypto') },
    { id: 'withdraw', Icon: ArrowUpRight, title: 'Withdraw to crypto', sub: 'USDC to a wallet on another network', tag: 'Fee first', run: () => onGo('withdraw-crypto') },
    ...(address ? [{ id: 'nearby', Icon: MapPin, title: 'Nearby', sub: 'Pay someone standing next to you', tag: 'No fee', run: () => setNearbyOpen(true) }] : []),
    { id: 'abroad', Icon: Globe, title: 'Send abroad', sub: 'A bank account in another country', tag: 'Fee first', run: () => onGo('send-abroad') },
    ...(nairaRampVisible() ? [{ id: 'bank', Icon: Landmark, title: 'Send to bank', sub: 'Any Nigerian bank account', tag: 'Fee first', run: () => onGo('cashout') }] : []),
  ]
  const initial = (n: string) => (n.trim()[0] ?? '?').toUpperCase()
  const round = { width: 36, height: 36, borderRadius: 18, border: 'none', background: C.isDark ? C.surf2 : '#F1F3F6', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 } as const

  return (
    <CenterCard full bare C={C} title="Send money" subtitle="Pay anyone, anywhere" Icon={Send} onClose={onClose}>
      <div style={{ fontFamily: F }}>
        {/* One slim header: back arrow and title, no close button. */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <button onClick={() => (step === 'crypto' ? setStep('list') : onClose())} aria-label="Back" className="nan-home-hit" style={round}><ArrowLeft size={17} /></button>
          <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', color: C.text }}>{step === 'crypto' ? 'Send crypto' : 'Send money'}</div>
        </div>

        {step === 'list' ? (
          <>
            {contacts.length > 0 && (
              <>
                <div style={{ fontSize: 12.5, fontWeight: 500, color: C.t2, margin: '0 4px 10px' }}>Recent</div>
                <div style={{ display: 'flex', gap: 14, overflowX: 'auto', padding: '0 4px 6px', marginBottom: 14 }}>
                  {contacts.map(c => (
                    <button key={c.id} onClick={() => { setValue(c.address); setError(''); setStep('crypto') }} className="nan-home-hit" aria-label={`Pay ${c.name}`}
                      style={{ flexShrink: 0, width: 58, border: 'none', background: 'none', padding: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, cursor: 'pointer', fontFamily: F }}>
                      <span style={{ width: 48, height: 48, borderRadius: 24, background: 'var(--nan-blue-dim)', color: C.blue, fontSize: 18, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                        {c.avatarUrl ? <img src={c.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initial(c.name)}
                      </span>
                      <span style={{ maxWidth: 58, fontSize: 12, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <div style={{ borderRadius: 22, background: C.isDark ? C.surf2 : '#F5F6F8', overflow: 'hidden' }}>
              {ways.map((w, i) => (
                <button key={w.id} onClick={w.run} className="nan-home-hit"
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: 'none', borderTop: i ? `1px solid ${C.bdr}` : 'none', background: 'none', textAlign: 'left', fontFamily: F, color: C.text, cursor: 'pointer' }}>
                  <span aria-hidden style={{ width: 40, height: 40, borderRadius: 13, background: C.isDark ? C.bg : '#fff', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><w.Icon size={20} strokeWidth={1.9} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{w.title}</span>
                    <span style={{ display: 'block', fontSize: 12.5, color: C.t2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{w.sub}</span>
                  </span>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: w.tag === 'No fee' ? '#00693F' : C.t2, whiteSpace: 'nowrap' }}>{w.tag}</span>
                  <ChevronRight size={15} color={C.t3} aria-hidden />
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <TokenPills C={C} value={coin} onChange={setCoin} />
            <div style={{ fontSize: 12.5, fontWeight: 500, color: C.t2, margin: '2px 4px 8px' }}>Who are you paying?</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 54, padding: '0 8px 0 18px', borderRadius: 27, background: C.isDark ? C.surf2 : '#F5F6F8', border: `1.5px solid ${error ? '#EF4444' : 'transparent'}` }}>
              <AtSign size={18} color={C.t3} aria-hidden style={{ flexShrink: 0 }} />
              <input id="send-to" className="nan-bare-input" value={value} onChange={e => { setValue(e.target.value); setError('') }} autoFocus
                onKeyDown={e => { if (e.key === 'Enter') void next() }} placeholder="@name or wallet address" aria-label="Nαn name or wallet address" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                style={{ flex: 1, minWidth: 0, height: 50, padding: 0, fontFamily: F, fontSize: 16, color: C.text }} />
              <button onClick={() => void next()} disabled={!value.trim() || busy} aria-label="Continue" className="nan-home-hit"
                style={{ width: 40, height: 40, borderRadius: 20, border: 'none', background: C.blue, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, opacity: !value.trim() || busy ? 0.4 : 1 }}>
                {busy ? <Loader2 size={18} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <ArrowRight size={18} />}
              </button>
            </div>
            {error && <div role="alert" style={{ marginTop: 8, marginLeft: 4, fontSize: 13, color: '#EF4444' }}>{error}</div>}
            <div style={{ fontSize: 12.5, color: C.t3, margin: '10px 6px 0' }}>No Nαn fee. Sent on Arc in seconds.</div>
            {contacts.length > 0 && (
              <>
                <div style={{ fontSize: 12.5, fontWeight: 500, color: C.t2, margin: '22px 4px 10px' }}>Recent</div>
                <div style={{ display: 'flex', gap: 14, overflowX: 'auto', padding: '0 4px 6px' }}>
                  {contacts.map(c => (
                    <button key={c.id} onClick={() => { setValue(c.address); setError('') }} className="nan-home-hit" aria-label={`Pay ${c.name}`}
                      style={{ flexShrink: 0, width: 58, border: 'none', background: 'none', padding: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, cursor: 'pointer', fontFamily: F }}>
                      <span style={{ width: 48, height: 48, borderRadius: 24, background: 'var(--nan-blue-dim)', color: C.blue, fontSize: 18, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                        {c.avatarUrl ? <img src={c.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initial(c.name)}
                      </span>
                      <span style={{ maxWidth: 58, fontSize: 12, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
      {nearbyOpen && address && <NearbyCard C={C} address={address} onClose={() => setNearbyOpen(false)} onGo={onGo} />}
    </CenterCard>
  )
}

const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** Pay someone close by: show up for ten minutes, see who else is showing up, tap a name to pay them. Closing this screen stops it. */
export function NearbyCard({ C, address, onClose, onGo }: { C: NanTheme; address: string; onClose: () => void; onGo: (view: string) => void }) {
  const { state, people, until, error, start, stop } = useNearby(address)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { if (state !== 'on') return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [state])
  const pay = (to: string) => {
    try { localStorage.setItem('nan_send_prefill', JSON.stringify({ to, amount: '', note: '', currency: 'USDC' })) } catch { /* ignore */ }
    stop(); onGo('send')
  }
  const btn = { width: '100%', height: 48, borderRadius: 24, fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' } as const
  return (
    <CenterCard full C={C} title="Nearby" subtitle="People close to you" Icon={MapPin} onClose={onClose}>
      {state !== 'on' ? (
        <button onClick={() => void start()} disabled={state === 'locating'} className="nan-home-hit" style={{ ...btn, border: 'none', background: C.blue, color: '#fff', opacity: state === 'locating' ? 0.7 : 1 }}>
          {state === 'locating' ? <Loader2 size={17} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <MapPin size={17} />}
          {state === 'locating' ? 'Finding you' : 'Show me nearby'}
        </button>
      ) : (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, fontSize: 13, color: C.t2 }}>
            <span>Visible for {clock(until - now)}</span>
            <button onClick={stop} style={{ border: 'none', background: 'none', color: C.blue, fontFamily: F, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>Stop</button>
          </div>
          {people.length === 0 ? (
            <div style={{ padding: '28px 0', textAlign: 'center', fontSize: 14, color: C.t3 }}>No one nearby yet</div>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {people.map(p => (
                <button key={p.address} onClick={() => pay(p.address)} className="nan-home-hit" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderRadius: 18, border: 'none', background: C.isDark ? C.surf2 : '#F5F6F8', color: C.text, fontFamily: F, cursor: 'pointer', textAlign: 'left' }}>
                  <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, background: C.isDark ? 'rgba(18,89,245,0.22)' : '#E3ECFD', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 600, flexShrink: 0 }}>{(p.name || 'N').replace('@', '').charAt(0).toUpperCase()}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name || 'Nαn user'}</span>
                    <span style={{ display: 'block', fontSize: 12, color: C.t3, fontFamily: 'var(--nan-mono)' }}>···{p.address.slice(-4)}</span>
                  </span>
                  <ChevronRight size={18} color={C.t3} />
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {error && <div role="alert" style={{ marginTop: 12, fontSize: 12.5, color: '#EF4444' }}>{error}</div>}
    </CenterCard>
  )
}

/** Receive crypto: the wallet address as a QR code, with a copy button. */
export function ReceiveCryptoCard({ C, address, onClose, business, nanHandle }: { C: NanTheme; address: string; onClose: () => void; business?: boolean; /** The person's Nαn name, shown above the address when they have one. */ nanHandle?: string }) {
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
    <CenterCard full C={C} title="Receive crypto" Icon={QrCode} onClose={onClose}>
      {address ? (
        <>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <div style={{ background: '#fff', padding: 12, borderRadius: 20, lineHeight: 0, border: `1px solid ${C.bdr}` }}>
              <QRCodeSVG value={address} size={150} level="M" role="img" aria-label="Wallet address QR code" />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}><CoinPair size={30} /></div>
          {nanHandle && (
            <div style={{ background: C.isDark ? C.surf2 : '#F5F6F8', borderRadius: 18, padding: '12px 14px', marginBottom: 10, fontSize: 15, fontWeight: 600, color: C.text, overflowWrap: 'anywhere' }}>@{nanHandle.replace(/^@/, '')}</div>
          )}
          <div style={{ background: C.isDark ? C.surf2 : '#F5F6F8', borderRadius: 18, padding: '12px 14px', fontFamily: 'var(--nan-mono)', fontSize: 12.5, lineHeight: 1.55, color: C.text, overflowWrap: 'anywhere' }}>{address}</div>
          <button onClick={copy} className="nan-home-hit" style={{ width: '100%', height: 48, marginTop: 12, borderRadius: 24, border: 'none', background: copied ? C.green : C.blue, color: copied ? '#fff' : '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            {copied ? <Check size={17} /> : <Copy size={17} />}{copied ? 'Copied' : 'Copy address'}
          </button>
          {/* The phone's own share menu lists AirDrop (iPhone) and Nearby Share (Android), so someone close by gets a payment link without typing anything. */}
          <button onClick={() => { void shareLink({ title: 'Pay me on Nαn', text: 'Send me money on Nαn:', url: `${window.location.origin}/?pay=${address}` }) }} className="nan-home-hit" style={{ width: '100%', height: 48, marginTop: 10, borderRadius: 24, border: `1px solid ${C.bdr}`, background: 'transparent', color: C.text, fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer', fontFamily: F }}>
            <Share2 size={17} />Share
          </button>
                  </>
      ) : (
        <div style={{ fontSize: 13.5, color: C.t2, lineHeight: 1.5, padding: '8px 0' }}>{business ? 'Create your business wallet first. It gives you the address to receive on.' : 'Connect a wallet to receive.'}</div>
      )}
    </CenterCard>
  )
}
