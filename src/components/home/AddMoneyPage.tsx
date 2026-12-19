import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'

/** Full-screen page, laid out like the Send screen: close button, title with a step line, then the content. */
export function AddMoneyPage({ C, onClose, children, title = 'Add money', subtitle = 'Choose how to add funds' }: { C: NanTheme; onClose: () => void; children: ReactNode; title?: string; subtitle?: string }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [])

  return (
    <div role="dialog" aria-modal="true" aria-label={title} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000, background: C.bg, fontFamily: F, overflowY: 'auto' }}>
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: '16px 16px max(100px, env(safe-area-inset-bottom, 0px))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Close"
            className="nan-home-hit"
            style={{ width: 36, height: 36, borderRadius: 10, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={16} />
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 800, letterSpacing: '-0.02em', color: C.text }}>{title}</h1>
            <div style={{ fontSize: 12, color: C.t3, marginTop: 1 }}>{subtitle}</div>
          </div>
        </div>
        {children}
      </div>
    </div>
  )
}
