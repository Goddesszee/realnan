/**
 * FullPage - a page that opens over the whole screen, bottom bar included: a plain back arrow and a bold title on the left,
 * the content scrolling under them, and an optional button that stays at the bottom. It follows the phone's visible screen,
 * so the button stays above the keyboard.
 */
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft } from 'lucide-react'
import { useVisibleViewport } from '../pages/InvoiceStepFlow'
import { useNanTheme } from '../../hooks/useNanTheme'

const F = "var(--nan-font, 'DM Sans', -apple-system, sans-serif)"

export function FullPage({ title, onBack, footer, children, zIndex = 1400, label }: {
  title: string
  onBack: () => void
  /** Stays at the bottom of the screen (usually the one main button). */
  footer?: ReactNode
  children: ReactNode
  zIndex?: number
  label?: string
}) {
  const vp = useVisibleViewport()
  const C = useNanTheme()
  // Only a phone keyboard (the visible screen much shorter than it has been) moves the page. The browser's own bar hiding or showing must not make the page jump.
  const keyboard = !!vp && vp.full - vp.height > 120
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onBack])

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={label ?? (title || 'Page')}
      style={{ position: 'fixed', left: 'var(--nan-desk-left, 0px)', right: 0, zIndex, background: C.isDark ? C.bg : '#FFFFFF', color: C.text, fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center',
        top: keyboard && vp ? `calc(var(--nan-desk-top, 0px) + ${vp.top}px)` : 'var(--nan-desk-top, 0px)',
        ...(keyboard && vp ? { height: `calc(${vp.height}px - var(--nan-desk-top, 0px))` } : { bottom: 0 }) }}>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: '0 24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 64, paddingTop: 'max(8px, env(safe-area-inset-top, 0px))', flexShrink: 0 }}>
          <button type="button" onClick={onBack} aria-label="Back" style={{ width: 44, height: 44, marginLeft: -12, padding: 0, border: 'none', background: 'none', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
            <ChevronLeft size={26} strokeWidth={2.2} />
          </button>
          {title && <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.2, minWidth: 0 }}>{title}</h1>}
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', overflowX: 'hidden', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}>{children}</div>
        {footer && <div style={{ flexShrink: 0, padding: '10px 0 calc(20px + env(safe-area-inset-bottom, 0px))' }}>{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/** The one main button at the bottom of a FullPage. Pale and still while it cannot be pressed. */
export function PageButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      style={{ width: '100%', height: 57, borderRadius: 29, border: 'none', background: disabled ? '#EDF0F7' : '#2563EB', color: disabled ? '#525C74' : '#fff', fontFamily: F, fontSize: 17, fontWeight: 600, cursor: disabled ? 'default' : 'pointer' }}>
      {children}
    </button>
  )
}
