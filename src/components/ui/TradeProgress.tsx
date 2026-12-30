import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, Check } from 'lucide-react'
import { SendingRing, useSendingPercent } from './SendingScreen'

const SANS = "'DM Sans', -apple-system, sans-serif"

export interface ProgressStep { label: string; state: 'done' | 'active' | 'idle' }

/**
 * The "working on it" screen for Swap and Bridge. While money is moving it covers the page and says what is happening, from where to where,
 * which step it is on, and to keep the page open, so nobody is left looking at a frozen form.
 */
/** The ring needs the percent hook, so it is its own component (hooks cannot run after the early return below). */
function StepsRing({ steps }: { steps?: ProgressStep[] }) {
  // With steps the percent is real: each finished step counts in full and the one running counts half. Without them it is the estimate.
  const real = steps && steps.length ? Math.min(95, ((steps.filter(s => s.state === 'done').length + (steps.some(s => s.state === 'active') ? 0.5 : 0)) / steps.length) * 100) : undefined
  return <SendingRing percent={useSendingPercent(real)} title="Working" size={168} />
}

export function TradeProgress({ open, title, subtitle, from, to, steps, note, children }: {
  open: boolean
  title: string
  subtitle: string
  from: { icon: ReactNode; label: string }
  to: { icon: ReactNode; label: string }
  steps?: ProgressStep[]
  note?: string
  children?: ReactNode
}) {
  if (!open) return null
  return createPortal(
    <div role="alertdialog" aria-modal="true" aria-live="polite" aria-label={title}
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1400, background: 'var(--nan-bg, #fff)', color: 'var(--nan-text)', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 'env(safe-area-inset-top, 0px) 20px env(safe-area-inset-bottom, 0px)', overflowY: 'auto' }}>
      <div style={{ width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', margin: 'auto 0', padding: '16px 0' }}>
        <StepsRing steps={steps} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 22 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>{from.icon}<span style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-text2)' }}>{from.label}</span></div>
          <span style={{ width: 40, height: 40, borderRadius: 20, background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'nan-pulse 1.4s ease-in-out infinite' }}><ArrowRight size={20} /></span>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>{to.icon}<span style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-text2)' }}>{to.label}</span></div>
        </div>
        <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em', margin: '24px 0 4px' }}>{title}</div>
        <div style={{ fontSize: 15, color: 'var(--nan-text2)', lineHeight: 1.4, overflowWrap: 'anywhere' }}>{subtitle}</div>

        {steps && (
          <ol style={{ listStyle: 'none', margin: '22px 0 0', padding: '4px 16px', width: '100%', boxSizing: 'border-box', borderRadius: 20, background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', textAlign: 'left' }}>
            {steps.map((s, i) => (
              <li key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48, borderTop: i ? '1px solid var(--nan-bdr)' : 'none' }}>
                <span aria-hidden style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: s.state === 'done' ? '#10B981' : 'transparent', border: s.state === 'done' ? 'none' : `2px solid ${s.state === 'active' ? 'var(--nan-blue)' : 'var(--nan-bdr2)'}`, borderTopColor: s.state === 'active' ? 'transparent' : undefined, animation: s.state === 'active' ? 'nan-spin 0.9s linear infinite' : 'none', boxSizing: 'border-box' }}>
                  {s.state === 'done' && <Check size={14} color="#fff" strokeWidth={3} />}
                </span>
                <span style={{ fontSize: 15, fontWeight: s.state === 'active' ? 600 : 500, color: s.state === 'idle' ? 'var(--nan-text3)' : 'var(--nan-text)' }}>{s.label}</span>
              </li>
            ))}
          </ol>
        )}
        {children && <div style={{ width: '100%', marginTop: 18, textAlign: 'left' }}>{children}</div>}
        <div style={{ fontSize: 13.5, color: 'var(--nan-text3)', lineHeight: 1.45, marginTop: 18 }}>{note ?? 'Keep this page open until it finishes.'}</div>
      </div>
    </div>,
    document.body,
  )
}
