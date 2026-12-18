import type { ElementType } from 'react'
import { Sparkles } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'

export interface QuickAction {
  id: string
  label: string
  Icon: ElementType
  onClick: () => void
  /** The single solid-blue action. All others are blue-tint pills. */
  primary?: boolean
  /** Adds the small sparkle badge for the AI entry. */
  ai?: boolean
}

/** Pill actions that sit inside the balance card. Scrolls sideways if they do not fit. */
export function QuickActions({ C, actions }: { C: NanTheme; actions: QuickAction[] }) {
  return (
    <nav
      aria-label="Quick actions"
      style={{
        display: 'flex', flexWrap: 'nowrap', gap: 8, overflowX: 'auto', scrollbarWidth: 'none',
        WebkitOverflowScrolling: 'touch', fontFamily: F, margin: '0 -2px', padding: '2px',
      }}
    >
      {actions.map(({ id, label, Icon, onClick, primary, ai }) => (
        <button
          key={id}
          onClick={onClick}
          className="nan-home-hit"
          style={{
            position: 'relative', flexShrink: 0, height: 40, padding: '0 14px', borderRadius: 20, border: 'none',
            background: primary ? C.blue : C.blueDim, color: primary ? '#fff' : C.blue,
            display: 'flex', alignItems: 'center', gap: 7, fontFamily: F, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap',
          }}
        >
          <Icon size={16} strokeWidth={2.2} />
          {label}
          {ai && <Sparkles size={11} strokeWidth={2.4} aria-hidden style={{ marginLeft: -2 }} />}
        </button>
      ))}
    </nav>
  )
}
