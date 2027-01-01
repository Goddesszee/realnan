/** A bottom sheet that slides over the Cards page. Tap outside or the close button to dismiss. */
import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { FullPage } from '../ui/FullPage'
import { F, T2, TEXT } from './ui'

export function Sheet({ title, onClose, children, zIndex = 1500, full = false }: { title: string; onClose: () => void; children: ReactNode; /** A whole page instead of a sheet: back arrow, title, and the content scrolls under it. */ full?: boolean; /** Above the full-screen pages (1000) and the bottom bar (1001), so the buttons in a sheet are never hidden behind the bar. */ zIndex?: number }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  if (full) return <FullPage title={title} onBack={onClose} zIndex={zIndex + 300}>{children}</FullPage>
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
