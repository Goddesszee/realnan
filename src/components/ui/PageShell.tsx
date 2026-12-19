/**
 * PageShell: the shared page frame for NAN screens.
 * A blue header with a round back button, a title and an optional action,
 * then a rounded sheet for the content. Same family as Home, Gateway and Rewards.
 */
import type { CSSProperties, ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useNanTheme } from '../../hooks/useNanTheme'

const F = "'Inter', -apple-system, sans-serif"
const HERO_BG = 'radial-gradient(120% 90% at 88% -10%, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0) 55%), linear-gradient(165deg, #1677FF 0%, #0B5BE0 100%)'

interface PageShellProps {
  title: string
  subtitle?: string
  onBack: () => void
  /** Small control on the right of the title row (for example a Template or New button). */
  action?: ReactNode
  /** Extra content inside the blue header, under the title (for example a balance). */
  hero?: ReactNode
  children: ReactNode
}

export function PageShell({ title, subtitle, onBack, action, hero, children }: PageShellProps) {
  const C = useNanTheme()
  const pageBg = C.isDark ? C.bg : '#F1F4F9'
  return (
    <div style={{ fontFamily: F, margin: '-6px -16px -20px', minHeight: '100%', boxSizing: 'border-box', background: pageBg }}>
      <div style={{ padding: '10px 16px clamp(40px, 5.5dvh, 52px)', color: '#fff', background: HERO_BG }}>
        <div style={{ maxWidth: 640, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button onClick={onBack} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}>
              <ArrowLeft size={18} />
            </button>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#fff', letterSpacing: '-0.02em' }}>{title}</h1>
              {subtitle && <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.8)', marginTop: 2 }}>{subtitle}</div>}
            </div>
            {action}
          </div>
          {hero}
        </div>
      </div>
      <div style={{ position: 'relative', marginTop: -24, padding: 'clamp(16px, 2.4dvh, 22px) 16px 96px', background: pageBg, borderRadius: '28px 28px 0 0', minHeight: 'calc(100dvh - 190px)' }}>
        <div style={{ maxWidth: 640, margin: '0 auto' }}>{children}</div>
      </div>
    </div>
  )
}

/** A translucent pill button that sits on the blue header. */
export function HeroButton({ onClick, children, label }: { onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button onClick={onClick} aria-label={label} style={{ minHeight: 40, padding: '0 14px', borderRadius: 20, background: 'rgba(255,255,255,0.2)', border: 'none', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F, flexShrink: 0 }}>
      {children}
    </button>
  )
}

/** Shared look for white cards on the sheet. */
export function cardStyle(C: ReturnType<typeof useNanTheme>): CSSProperties {
  return {
    background: C.surf, borderRadius: 20,
    border: C.isDark ? `1px solid ${C.bdr}` : 'none',
    boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.05), 0 6px 20px rgba(16,24,40,0.04)',
  }
}

/** Shared look for text fields: soft blue fill, no border. */
export function fieldStyle(C: ReturnType<typeof useNanTheme>): CSSProperties {
  return {
    width: '100%', boxSizing: 'border-box', minHeight: 50, padding: '0 14px', borderRadius: 14,
    border: '1px solid transparent', background: C.isDark ? C.surf2 : 'rgba(22,119,255,0.06)',
    color: C.text, fontFamily: F, fontSize: 15, outline: 'none',
  }
}
