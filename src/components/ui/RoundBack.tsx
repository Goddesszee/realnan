import type { Ref } from 'react'
import { ChevronLeft } from 'lucide-react'

/** The back button for the full-screen pages: a clean round chevron, centred, easy to tap. */
export function RoundBack({ onClick, innerRef }: { onClick: () => void; innerRef?: Ref<HTMLButtonElement> }) {
  return (
    <button ref={innerRef} onClick={onClick} aria-label="Back"
      style={{ width: 38, height: 38, borderRadius: 19, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0, WebkitTapHighlightColor: 'transparent' }}>
      <ChevronLeft size={22} strokeWidth={2.2} style={{ marginLeft: -1 }} />
    </button>
  )
}
