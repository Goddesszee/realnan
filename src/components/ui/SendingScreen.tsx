/**
 * SendingScreen - the full-screen "your money is on its way" moment: a glowing Nαn blue ring with the percentage inside it, the amount and who it goes to.
 * Dark in dark mode and clean white in light mode, always in Nαn blue.
 *
 * The percentage is an estimate of how far along the send is, not a count from the network: it moves quickly at first and slows as it nears 95%, and it
 * never claims 100% by itself. The screen is removed the moment the real result arrives, and the success or error screen takes over.
 */
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNanTheme } from '../../hooks/useNanTheme'

const F = "'DM Sans', -apple-system, sans-serif"
const BLUE = '#1259F5'
const SIZE = 236
const STROKE = 7
const R = (SIZE - STROKE * 2) / 2
const CIRC = 2 * Math.PI * R

/** Hook: a percentage that follows `real` when the caller knows how far along it is, otherwise the estimate above. */
export function useSendingPercent(real?: number): number {
  const [est, setEst] = useState(0)
  useEffect(() => {
    if (real !== undefined) return
    const t0 = Date.now()
    const id = setInterval(() => setEst(sendingPercent(Date.now() - t0)), 120)
    return () => clearInterval(id)
  }, [real])
  return real !== undefined ? Math.max(0, Math.min(99, Math.round(real))) : est
}

/** How far along a send probably is after `ms` milliseconds: fast at first, then slower, never above 95. */
export const sendingPercent = (ms: number): number => Math.min(95, Math.floor(95 * (1 - Math.exp(-ms / 7000))))

/** The ring itself: Nαn blue, glowing in dark mode, with the percentage and a word inside. Used by the full-screen sending page and by Swap and Bridge. */
export function SendingRing({ percent, title = 'Sending', size = SIZE }: { percent: number; title?: string; size?: number }) {
  const C = useNanTheme()
  const dark = C.isDark
  const k = size / SIZE
  const glow = dark ? '0 0 38px rgba(18,89,245,0.55), inset 0 0 38px rgba(18,89,245,0.22)' : '0 12px 44px rgba(18,89,245,0.22)'
  const track = dark ? 'rgba(18,89,245,0.22)' : 'rgba(18,89,245,0.12)'
  return (
    <div style={{ position: 'relative', width: size, height: size, color: dark ? '#FFFFFF' : '#0B0D12' }}>
      <style>{`
        @keyframes nan-sending-spin { to { transform: rotate(360deg) } }
        @keyframes nan-sending-pulse { 0%, 100% { opacity: .75 } 50% { opacity: 1 } }
        @media (prefers-reduced-motion: reduce) { .nan-sending-orbit, .nan-sending-glow { animation: none !important } }
      `}</style>
      <span aria-hidden className="nan-sending-glow" style={{ position: 'absolute', inset: 0, borderRadius: '50%', boxShadow: glow, animation: 'nan-sending-pulse 2.4s ease-in-out infinite' }} />
      <svg width={size} height={size} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke={track} strokeWidth={STROKE} />
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke={BLUE} strokeWidth={STROKE} strokeLinecap="round"
          strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - percent / 100)} style={{ transition: 'stroke-dashoffset 0.4s ease-out', filter: dark ? 'drop-shadow(0 0 7px rgba(18,89,245,0.9))' : 'none' }} />
      </svg>
      {/* a small bright dot that circles the ring while it works */}
      <span aria-hidden className="nan-sending-orbit" style={{ position: 'absolute', inset: 0, animation: 'nan-sending-spin 2.6s linear infinite' }}>
        <span style={{ position: 'absolute', left: '50%', top: STROKE * k / 2 - 3, width: 6, height: 6, marginLeft: -3, borderRadius: 3, background: dark ? '#9DBBFF' : BLUE, boxShadow: dark ? '0 0 10px #4F86FF' : 'none' }} />
      </span>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontSize: 56 * k, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{percent}<span style={{ fontSize: 26 * k, fontWeight: 600, marginLeft: 2 }}>%</span></div>
        <div style={{ marginTop: 8 * k, fontSize: 15 * k, fontWeight: 600, letterSpacing: '0.04em', color: dark ? '#9DBBFF' : BLUE }}>{title}…</div>
      </div>
    </div>
  )
}

export function SendingScreen({ title = 'Sending', detail, note, percent }: {
  /** The word in the ring, under the percentage ("Sending", "Paying"). */
  title?: string
  /** Under the ring: what is going where, for example "₦1,000 to Zara". */
  detail?: string
  /** A smaller line under that, such as the step the server is on. */
  note?: string
  /** The real progress, when the caller knows it. Without it the estimate is shown. */
  percent?: number
}) {
  const C = useNanTheme()
  const dark = C.isDark
  const pct = useSendingPercent(percent)
  const bg = dark ? '#03060D' : '#FFFFFF'
  const ink = dark ? '#FFFFFF' : '#0B0D12'
  const soft = dark ? 'rgba(255,255,255,0.62)' : '#5A6577'
  return createPortal(
    <div role="alertdialog" aria-modal="true" aria-live="polite" aria-label={`${title}, ${pct} percent`}
      style={{ position: 'fixed', inset: 0, zIndex: 1700, background: bg, color: ink, fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px 28px', boxSizing: 'border-box' }}>
      <SendingRing percent={pct} title={title} />
      {detail && <div style={{ marginTop: 34, fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em', textAlign: 'center', maxWidth: 320, overflowWrap: 'anywhere' }}>{detail}</div>}
      <div style={{ marginTop: detail ? 8 : 34, fontSize: 14, color: soft, textAlign: 'center', maxWidth: 300, minHeight: 20 }}>{note || 'Please keep this screen open.'}</div>
    </div>,
    document.body,
  )
}
