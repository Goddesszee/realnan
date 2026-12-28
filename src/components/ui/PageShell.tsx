/**
 * PageShell: the shared page frame for NAN screens.
 * A plain header with a round back button, a title and an optional action,
 * then the content. Only the Home dashboard keeps the blue header.
 */
import type { CSSProperties, ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useNanTheme } from '../../hooks/useNanTheme'
import { InHeaderFrame } from './header-context'
import { useIsDesktop } from '../../hooks/useIsDesktop'

const F = "'DM Sans', -apple-system, sans-serif"

interface PageShellProps {
  title: string
  /** Kept so existing pages compile; screens no longer show a line of explanation under the title. */
  subtitle?: string
  onBack: () => void
  /** Small control on the right of the title row (for example a Template or New button). */
  action?: ReactNode
  /** Extra content in the header, under the title (for example a balance). */
  hero?: ReactNode
  /** Hide the back arrow (for the main tabs). */
  noBack?: boolean
  /** The page draws its own big title: hide it, the header already shows one. */
  hideInnerTitle?: boolean
  children: ReactNode
}

export function PageShell({ title, onBack, action, hero, noBack, hideInnerTitle, children }: PageShellProps) {
  const C = useNanTheme()
  const desktop = useIsDesktop()
  const pageBg = C.isDark ? C.bg : '#FFFFFF'

  // Desktop: the top bar already names the page and the sidebar is the way back, so the page has no header of its own.
  // A page's own action button (for example New) and hero still show, on one line at the right.
  if (desktop) {
    return (
      <div style={{ fontFamily: F, boxSizing: 'border-box' }}>
        {(action || hero) && (
          <div style={{ maxWidth: 760, margin: '0 auto 14px', color: C.text }}>
            {action && <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 12 }}>{action}</div>}
            {hero}
          </div>
        )}
        <InHeaderFrame.Provider value><div className={hideInnerTitle ? 'nan-hide-h1' : undefined} style={{ maxWidth: 760, margin: '0 auto' }}>{children}</div></InHeaderFrame.Provider>
      </div>
    )
  }

  return (
    <div style={{ fontFamily: F, margin: '-12px -16px -20px', minHeight: '100%', boxSizing: 'border-box', background: pageBg, transition: 'background-color .25s ease' }}>
      <div style={{ padding: '10px 16px 6px', color: C.text, background: pageBg }}>
        <div style={{ maxWidth: 640, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {!noBack && (
              <button onClick={onBack} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, background: C.surf, border: 'none', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}>
                <ArrowLeft size={18} />
              </button>
            )}
            <div style={{ flex: 1, minWidth: 0 }}>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, color: C.text, letterSpacing: '-0.01em', lineHeight: 1.2 }}>{title}</h1>
            </div>
            {action}
          </div>
          {hero}
        </div>
      </div>
      <div style={{ position: 'relative', padding: 'clamp(10px, 1.6dvh, 14px) 16px 28px', background: pageBg, transition: 'background-color .25s ease' }}>
        <InHeaderFrame.Provider value><div className={hideInnerTitle ? 'nan-hide-h1' : undefined} style={{ maxWidth: 640, margin: '0 auto' }}>{children}</div></InHeaderFrame.Provider>
      </div>
    </div>
  )
}

/** A soft grey pill button for the page header. */
export function HeroButton({ onClick, children, label }: { onClick: () => void; children: ReactNode; label?: string }) {
  const C = useNanTheme()
  return (
    <button onClick={onClick} aria-label={label} style={{ minHeight: 40, padding: '0 14px', borderRadius: 20, background: C.surf, border: 'none', color: C.text, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 500, cursor: 'pointer', fontFamily: F, flexShrink: 0 }}>
      {children}
    </button>
  )
}

/** Shared look for white cards on the sheet. */
export function cardStyle(C: ReturnType<typeof useNanTheme>): CSSProperties {
  return {
    background: C.surf, borderRadius: 22,
    border: `1px solid ${C.bdr}`,
    boxShadow: 'none',
  }
}

/** Shared look for text fields: soft blue fill, no border. */
export function fieldStyle(C: ReturnType<typeof useNanTheme>): CSSProperties {
  return {
    width: '100%', boxSizing: 'border-box', minHeight: 50, padding: '0 14px', borderRadius: 14,
    border: '1px solid transparent', background: C.surf2,
    color: C.text, fontFamily: F, fontSize: 15, outline: 'none',
  }
}

/** Plain header for full-screen overlays (Add money, Accounts, Transactions): back arrow and title, then the content. */
export function OverlayHeader({ title, onBack, backRef, icon, action }: { title: string; subtitle?: string; onBack: () => void; backRef?: React.Ref<HTMLButtonElement>; icon?: ReactNode; action?: ReactNode }) {
  const C = useNanTheme()
  return (
    <div style={{ padding: '12px 16px 8px', color: C.text, background: C.isDark ? C.bg : '#FFFFFF', fontFamily: F }}>
      <div style={{ maxWidth: 560, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 12 }}>
        <button ref={backRef} onClick={onBack} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, background: C.surf, border: 'none', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}>
          {icon ?? <ArrowLeft size={18} />}
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, color: C.text, letterSpacing: '-0.01em', lineHeight: 1.2 }}>{title}</h1>
        </div>
        {action}
      </div>
    </div>
  )
}
