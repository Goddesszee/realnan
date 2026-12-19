import type { ReactNode } from 'react'
import { Check, Loader2 } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from '../home/shared'
import { fmtDate, type Step, type Tone } from '../../lib/escrow-ui'

export const toneColors = (C: NanTheme, tone: Tone) => {
  switch (tone) {
    case 'green': return { fg: C.green, bg: C.isDark ? 'rgba(34,197,94,0.14)' : 'rgba(18,161,80,0.10)' }
    case 'red': return { fg: C.red, bg: C.isDark ? 'rgba(239,68,68,0.14)' : 'rgba(239,68,68,0.09)' }
    case 'amber': return { fg: C.gold, bg: C.isDark ? 'rgba(245,158,11,0.14)' : 'rgba(245,158,11,0.12)' }
    case 'grey': return { fg: C.t2, bg: C.surf2 }
    default: return { fg: C.blue, bg: C.blueDim }
  }
}

/** Small colour-coded status chip. A dot plus text, so colour is never the only signal. */
export function StatusPill({ C, label, tone }: { C: NanTheme; label: string; tone: Tone }) {
  const c = toneColors(C, tone)
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 26, padding: '0 10px', borderRadius: 13, background: c.bg, color: c.fg, fontFamily: F, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0 }}>
      <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 3, background: c.fg }} />
      {label}
    </span>
  )
}

export function Spin({ size = 16 }: { size?: number }) {
  return (
    <>
      <style>{'@keyframes nan-safe-spin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion: reduce){.nan-safe-spin{animation:none!important}}'}</style>
      <Loader2 size={size} className="nan-safe-spin" style={{ animation: 'nan-safe-spin 0.9s linear infinite' }} aria-hidden="true" />
    </>
  )
}

/** A friendly empty state with an icon disc, a title, a short line and an optional action. */
export function EmptyState({ C, icon, title, body, action }: { C: NanTheme; icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div style={{ textAlign: 'center', padding: '32px 20px', fontFamily: F }}>
      <span aria-hidden="true" style={{ width: 52, height: 52, borderRadius: 26, margin: '0 auto 14px', background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{icon}</span>
      <div style={{ fontSize: 16, fontWeight: 600, color: C.text, marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 13.5, color: C.t2, lineHeight: 1.55, maxWidth: 300, margin: '0 auto' }}>{body}</div>
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  )
}

/** Soft grey placeholder rows while orders load. */
export function SkeletonCards({ C, count = 2 }: { C: NanTheme; count?: number }) {
  return (
    <>
      <style>{'@keyframes nan-safe-pulse{0%,100%{opacity:1}50%{opacity:.55}}@media (prefers-reduced-motion: reduce){.nan-safe-skel{animation:none!important}}'}</style>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} aria-hidden="true" className="nan-safe-skel" style={{ background: C.surf, borderRadius: 20, padding: 16, marginBottom: 12, animation: 'nan-safe-pulse 1.4s ease-in-out infinite' }}>
          <div style={{ display: 'flex', gap: 12 }}>
            <div style={{ width: 44, height: 44, borderRadius: 14, background: C.surf2 }} />
            <div style={{ flex: 1 }}>
              <div style={{ height: 14, width: '55%', borderRadius: 7, background: C.surf2, marginBottom: 8 }} />
              <div style={{ height: 11, width: '35%', borderRadius: 6, background: C.surf2 }} />
            </div>
          </div>
        </div>
      ))}
    </>
  )
}

/** Vertical timeline of an order. Shows only what the chain confirms plus the fixed rules. */
export function Timeline({ C, steps }: { C: NanTheme; steps: Step[] }) {
  return (
    <ol style={{ listStyle: 'none', margin: 0, padding: 0, fontFamily: F }}>
      {steps.map((s, i) => {
        const last = i === steps.length - 1
        const done = s.state === 'done'
        const current = s.state === 'current'
        const stopped = s.state === 'stopped'
        const dot = done ? C.green : current ? C.blue : stopped ? C.t2 : C.bdr2
        return (
          <li key={s.title} style={{ display: 'flex', gap: 14, position: 'relative', paddingBottom: last ? 0 : 20 }}>
            {!last && <span aria-hidden="true" style={{ position: 'absolute', left: 11, top: 26, bottom: 2, width: 2, background: done ? C.green : C.bdr, opacity: done ? 0.35 : 1 }} />}
            <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, background: done ? C.green : 'transparent', border: done ? 'none' : `2px solid ${dot}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: current ? `0 0 0 4px ${C.blueDim}` : 'none' }}>
              {done && <Check size={14} color="#fff" strokeWidth={3} />}
              {current && <span style={{ width: 8, height: 8, borderRadius: 4, background: C.blue }} />}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                <span style={{ fontSize: 14.5, fontWeight: 600, color: s.state === 'upcoming' ? C.t2 : C.text }}>{s.title}</span>
                {s.at && s.state === 'done' && <span style={{ fontSize: 12, color: C.t3, flexShrink: 0 }}>{fmtDate(s.at)}</span>}
                <span className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{done ? 'Done' : current ? 'In progress' : stopped ? 'Stopped' : 'Upcoming'}</span>
              </div>
              <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.5, marginTop: 2 }}>{s.detail}</div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
