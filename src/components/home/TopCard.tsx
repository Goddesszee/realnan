import { useEffect, type ElementType, type ReactNode } from 'react'
import { ChevronRight, Globe, Landmark, QrCode, Send, ArrowDownLeft, X } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { nairaRampVisible } from '../../lib/naira-ramp'
import { F } from './shared'

/** A card that drops down from the top of the screen over a dimmed page. Tap outside, the close button or Escape to dismiss. */
export function TopCard({ C, title, onClose, children, zIndex = 1100 }: { C: NanTheme; title: string; onClose: () => void; children: ReactNode; zIndex?: number }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex, background: 'rgba(4,10,40,0.45)' }}>
      <style>{`
        @keyframes nan-top-in { from { transform: translateY(-28px); opacity: 0 } to { transform: none; opacity: 1 } }
        @media (prefers-reduced-motion: reduce) { .nan-top-card { animation: none !important } }
      `}</style>
      <div className="nan-top-card" onClick={e => e.stopPropagation()}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, margin: '0 auto', maxWidth: 480, maxHeight: '90dvh', overflowY: 'auto', boxSizing: 'border-box', background: C.bg, color: C.text, borderRadius: '0 0 28px 28px', padding: 'max(16px, env(safe-area-inset-top)) 18px 20px', fontFamily: F, boxShadow: '0 12px 36px rgba(3,10,48,0.28)', animation: 'nan-top-in .22s ease-out' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em' }}>{title}</div>
          <button onClick={onClose} aria-label="Close" className="nan-home-hit" style={{ width: 34, height: 34, minHeight: 0, borderRadius: 17, border: 'none', background: C.surf2, color: C.t2, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}><X size={17} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function Row({ C, Icon, title, onClick }: { C: NanTheme; Icon: ElementType; title: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit" style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', border: 'none', borderRadius: 20, background: C.surf, textAlign: 'left', fontFamily: F, color: C.text }}>
      <span aria-hidden style={{ width: 36, height: 36, borderRadius: 18, flexShrink: 0, background: '#0B0D12', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={17} strokeWidth={1.9} /></span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 500 }}>{title}</span>
      <ChevronRight size={17} color={C.t3} style={{ flexShrink: 0 }} />
    </button>
  )
}

/** The ways to send money, each opening its page. */
export function SendOptions({ C, onGo, onScan }: { C: NanTheme; onGo: (view: string) => void; onScan: () => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Row C={C} Icon={Send} title="To a wallet or Nαn name" onClick={() => onGo('send')} />
      <Row C={C} Icon={QrCode} title="Scan to pay" onClick={onScan} />
      <Row C={C} Icon={Globe} title="Send abroad" onClick={() => onGo('send-abroad')} />
      {nairaRampVisible() && <Row C={C} Icon={Landmark} title="To a bank account" onClick={() => onGo('cashout')} />}
      <Row C={C} Icon={ArrowDownLeft} title="Receive money" onClick={() => onGo('receive')} />
    </div>
  )
}
