import { useRef, useState } from 'react'
import { ArrowRight, Loader2 } from 'lucide-react'
import { SendingScreen } from './SendingScreen'

const SANS = "'DM Sans', -apple-system, sans-serif"
const H = 60
const PAD = 5

/**
 * A slide-to-confirm pill in Nαn blue: drag the round handle across to confirm. It springs back when let go early, so a stray touch never moves money.
 * The handle is also a button: Enter or Space confirms for keyboard and screen reader users.
 */
export function SwipeToConfirm({ label, disabled, busy, onConfirm, detail }: { label: string; disabled?: boolean; busy?: boolean; onConfirm: () => void; /** What is being sent, shown on the sending screen while busy. */ detail?: string }) {
  const track = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; at: number } | null>(null)
  const [x, setX] = useState(0)
  const [drag, setDrag] = useState(false)
  const [limit, setLimit] = useState(240)
  const max = () => Math.max(0, (track.current?.clientWidth ?? 300) - H)
  const off = disabled || busy

  const down = (e: React.PointerEvent) => {
    if (off) return
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    setLimit(max() || 240)
    start.current = { x: e.clientX - x, at: Date.now() }
    setDrag(true)
  }
  const move = (e: React.PointerEvent) => { if (start.current) setX(Math.min(max(), Math.max(0, e.clientX - start.current.x))) }
  const up = () => {
    if (!start.current) return
    start.current = null
    setDrag(false)
    if (x >= max() * 0.82) { setX(max()); onConfirm(); setTimeout(() => setX(0), 600) } else setX(0)
  }
  const progress = limit ? Math.min(1, x / limit) : 0

  return (
    <>
    {busy && <SendingScreen detail={detail} />}
    <div ref={track} style={{ position: 'relative', height: H, borderRadius: H / 2, background: off ? 'var(--nan-surface2)' : 'var(--nan-blue, #1259F5)', overflow: 'hidden', fontFamily: SANS, userSelect: 'none', touchAction: 'pan-y', transition: 'background .2s' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', paddingLeft: H * 0.6, fontSize: 16, fontWeight: 600, color: off ? 'var(--nan-text3)' : '#fff', opacity: 1 - progress * 0.9 }}>
        {busy ? 'Sending…' : label}
      </div>
      <button type="button" aria-label={label} disabled={off}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onConfirm() } }}
        style={{ position: 'absolute', left: PAD, top: PAD, width: H - PAD * 2, height: H - PAD * 2, borderRadius: '50%', border: 'none', background: off ? 'var(--nan-surface)' : '#fff', color: off ? 'var(--nan-text3)' : 'var(--nan-blue, #1259F5)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: off ? 'default' : 'grab', transform: `translateX(${x}px)`, transition: drag ? 'none' : 'transform .25s cubic-bezier(.2,.8,.2,1)', boxShadow: '0 2px 8px rgba(0,0,0,0.16)', touchAction: 'none' }}>
        {busy ? <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /> : <ArrowRight size={21} strokeWidth={2.2} />}
      </button>
    </div>
    </>
  )
}
