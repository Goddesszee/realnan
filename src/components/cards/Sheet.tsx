/** A bottom sheet that slides over the Cards page. Tap outside or the close button to dismiss. */
import { useEffect, type ReactNode } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { F, T2, TEXT } from './ui'

export function Sheet({ title, onClose, children, zIndex = 1100, full = false }: { title: string; onClose: () => void; children: ReactNode; /** A whole page instead of a sheet: back arrow, title, and the content scrolls under it. */ full?: boolean; /** Above the full-screen pages (1000) and the bottom bar (1001), so the buttons in a sheet are never hidden behind the bar. */ zIndex?: number }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  if (full) {
    return (
      <div role="dialog" aria-modal="true" aria-label={title}
        style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, zIndex, background: 'var(--nan-bg, #fff)', color: TEXT, fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ width: '100%', maxWidth: 560, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 'max(10px, env(safe-area-inset-top, 0px)) 16px 8px', flexShrink: 0 }}>
            <button onClick={onClose} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, border: 'none', background: 'var(--nan-surface2)', color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}><ChevronLeft size={22} /></button>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-0.01em' }}>{title}</h1>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '8px 16px max(24px, env(safe-area-inset-bottom))' }}>{children}</div>
        </div>
      </div>
    )
  }
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: '88vh', overflowY: 'auto', boxSizing: 'border-box', background: 'var(--nan-bg, var(--nan-surface))', color: TEXT, borderRadius: '22px 22px 0 0', padding: '18px 18px max(22px, env(safe-area-inset-bottom))', fontFamily: F, boxShadow: '0 -8px 30px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 18, fontWeight: 600 }}>{title}</div>
          <button onClick={onClose} aria-label="Close" style={{ width: 34, height: 34, borderRadius: 17, border: 'none', background: 'var(--nan-surface2)', color: T2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={17} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}
