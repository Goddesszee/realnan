import { useEffect, useRef, type ReactNode } from 'react'
import { useDeskCard } from '../ui/deskCard'
import { useCloseOnNav } from '../../hooks/useCloseOnNav'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'
import { OverlayHeader } from '../ui/PageShell'

interface Props {
  C: NanTheme
  title: string
  onClose: () => void
  children: ReactNode
  /** Skip the side padding when the content already pads its own rows. */
  flush?: boolean
}

/**
 * Full-screen page with a back arrow, like every other page in the app.
 * (The file keeps its old name because several screens already import it.)
 * Goes back on the arrow or Escape, and returns focus to what opened it.
 */
export function AccountsSheet({ C, title, onClose, children, flush }: Props) {
  const desk = useDeskCard(C)
  useCloseOnNav(onClose)
  const backRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    backRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus?.() }
  }, [])

  return (
    <div
      className="nan-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, paddingBottom: 'var(--nan-nav-h, 0px)', boxSizing: 'border-box', zIndex: 1000, background: C.bg, color: C.text, fontFamily: F, overflowY: 'auto' }}
    >
      <OverlayHeader title={title} onBack={onClose} backRef={backRef} />
      <div style={{ position: 'relative', background: C.bg, minHeight: 'calc(100% - 60px)' }}>
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: '18px 16px max(40px, env(safe-area-inset-bottom, 0px))', ...(desk.background ? { ...desk, maxWidth: 720 } : {}) }}>
        <div style={{ margin: flush ? '0 -16px' : 0, boxSizing: 'border-box', minWidth: 0 }}>{children}</div>
      </div>
      </div>
    </div>
  )
}
