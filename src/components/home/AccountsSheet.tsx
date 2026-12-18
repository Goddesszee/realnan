import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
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

/** Bottom sheet: closes on backdrop tap, the close button or Escape, and returns focus to what opened it. */
export function AccountsSheet({ C, title, onClose, children, flush }: Props) {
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
    <div
      className="nan-sheet-backdrop"
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(8,12,20,0.45)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="nan-sheet"
        onClick={e => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 560, maxHeight: '85dvh', overflowY: 'auto', boxSizing: 'border-box',
          background: C.surf, color: C.text, fontFamily: F,
          borderRadius: '24px 24px 0 0', border: `1px solid ${C.bdr}`, borderBottom: 'none',
          paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
        }}
      >
        <div aria-hidden style={{ width: 40, height: 4, borderRadius: 2, background: C.bdr2, margin: '10px auto 0' }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px 4px 16px' }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>{title}</h2>
          <button
            ref={closeRef}
            onClick={onClose}
            className="nan-home-hit"
            aria-label="Close"
            style={{ width: 40, height: 40, borderRadius: 20, border: 'none', background: C.surf2, color: C.t2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={18} />
          </button>
        </div>
        <div style={{ padding: flush ? 0 : '0 16px', boxSizing: 'border-box', minWidth: 0 }}>{children}</div>
      </div>
    </div>
  )
}
