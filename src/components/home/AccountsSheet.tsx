import { useEffect, useRef, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'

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
      style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000, background: C.bg, color: C.text, fontFamily: F, overflowY: 'auto' }}
    >
      <div style={{ width: '100%', maxWidth: 560, margin: '0 auto', boxSizing: 'border-box', padding: '12px 16px max(40px, env(safe-area-inset-bottom, 0px))' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, marginBottom: 12 }}>
          <button
            ref={backRef}
            onClick={onClose}
            className="nan-home-hit"
            aria-label="Back"
            style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <ArrowLeft size={20} />
          </button>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.15, minWidth: 0 }}>{title}</h1>
        </div>
        <div style={{ margin: flush ? '0 -16px' : 0, boxSizing: 'border-box', minWidth: 0 }}>{children}</div>
      </div>
    </div>
  )
}
