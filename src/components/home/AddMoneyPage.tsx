import { useEffect, useRef, type ReactNode } from 'react'
import { useCloseOnNav } from '../../hooks/useCloseOnNav'
import { X } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'
import { OverlayHeader } from '../ui/PageShell'
import { useDeskCard } from '../ui/deskCard'

/** Full-screen page, laid out like the Send screen: close button, title with a step line, then the content. */
export function AddMoneyPage({ C, onClose, children, title = 'Add money', subtitle = 'Choose how to add funds', bare }: { C: NanTheme; onClose: () => void; children: ReactNode; title?: string; subtitle?: string; /** No header at all: no close button and no title, only the content. Escape and the bottom bar still leave. */ bare?: boolean }) {
  useCloseOnNav(onClose)
  const desk = useDeskCard(C)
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
    <div role="dialog" aria-modal="true" aria-label={title} style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, paddingBottom: 'var(--nan-nav-h, 0px)', boxSizing: 'border-box', zIndex: 1000, background: C.bg, fontFamily: F, overflowY: 'auto' }}>
      {!bare && <OverlayHeader title={title} subtitle={subtitle} onBack={onClose} backRef={closeRef} icon={<X size={18} />} />}
      <div style={{ position: 'relative', background: C.bg, minHeight: bare ? '100%' : 'calc(100% - 70px)' }}>
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: bare ? '10px 16px 12px' : '14px 16px max(24px, env(safe-area-inset-bottom, 0px))', ...(desk.background ? { ...desk, maxWidth: 720, padding: bare ? '24px 32px' : '24px 32px 28px' } : {}) }}>
        {children}
      </div>
      </div>
    </div>
  )
}
