import type { Ref } from 'react'
import { ChevronLeft } from 'lucide-react'

/** The back button for every page: a plain chevron in a 44px tap area, lined up with the page's left edge. */
export function RoundBack({ onClick, innerRef }: { onClick: () => void; innerRef?: Ref<HTMLButtonElement> }) {
  return (
    <button ref={innerRef} type="button" onClick={onClick} aria-label="Back"
      style={{ width: 44, height: 44, marginLeft: -12, border: 'none', background: 'none', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0, WebkitTapHighlightColor: 'transparent' }}>
      <ChevronLeft size={26} strokeWidth={2.2} />
    </button>
  )
}
