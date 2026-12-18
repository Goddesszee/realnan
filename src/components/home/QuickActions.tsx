import { useState, type ElementType } from 'react'
import { MoreHorizontal, Sparkles } from 'lucide-react'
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

/** Pills shown up front. The rest sit behind the "…" pill, as in the reference. */
const VISIBLE = 2
const HEIGHT = 34

/**
 * Compact pill actions inside the balance card.
 * A plain group, not <nav>: the light theme styles every <nav> element with a page-colored background.
 */
export function QuickActions({ C, actions }: { C: NanTheme; actions: QuickAction[] }) {
  const [expanded, setExpanded] = useState(false)
  const rest = actions.slice(VISIBLE)
  const shown = expanded ? actions : actions.slice(0, VISIBLE)

  const pill = (primary?: boolean) => ({
    flexShrink: 0, height: HEIGHT, minHeight: HEIGHT, padding: '0 14px', borderRadius: HEIGHT / 2, border: 'none',
    background: primary ? C.blue : C.blueDim, color: primary ? '#fff' : C.blue,
    display: 'flex', alignItems: 'center', gap: 6, fontFamily: F, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', lineHeight: 1,
  }) as const

  return (
    <div role="group" aria-label="Quick actions" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontFamily: F, background: 'transparent' }}>
      {shown.map(({ id, label, Icon, onClick, primary, ai }) => (
        <button key={id} onClick={onClick} className="nan-home-hit" style={pill(primary)}>
          <Icon size={15} strokeWidth={2.3} />
          {label}
          {ai && <Sparkles size={11} strokeWidth={2.4} aria-hidden style={{ marginLeft: -2 }} />}
        </button>
      ))}
      {rest.length > 0 && (
        <button
          onClick={() => setExpanded(v => !v)}
          className="nan-home-hit"
          aria-expanded={expanded}
          aria-label={expanded ? 'Show fewer actions' : 'More actions'}
          style={{ ...pill(), width: 44, padding: 0, justifyContent: 'center' }}
        >
          <MoreHorizontal size={18} />
        </button>
      )}
    </div>
  )
}
