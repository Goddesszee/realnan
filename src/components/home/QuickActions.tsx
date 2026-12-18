import type { ElementType } from 'react'
import { Sparkles } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, SECTION_GAP } from './shared'

export interface QuickAction {
  id: string
  label: string
  Icon: ElementType
  onClick: () => void
  /** The single blue action. */
  primary?: boolean
  /** Adds the small sparkle badge for the AI entry. */
  ai?: boolean
}

export function QuickActions({ C, actions }: { C: NanTheme; actions: QuickAction[] }) {
  return (
    <nav
      aria-label="Quick actions"
      style={{
        display: 'grid', gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))`, gap: 8,
        marginBottom: SECTION_GAP, fontFamily: F,
      }}
    >
      {actions.map(({ id, label, Icon, onClick, primary, ai }) => (
        <button
          key={id}
          onClick={onClick}
          className="nan-home-hit"
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
            background: 'none', border: 'none', padding: '2px 0', fontFamily: F, minWidth: 0, color: C.text,
          }}
        >
          <span style={{
            position: 'relative', width: 56, height: 56, borderRadius: 28,
            background: primary ? C.blue : C.surf,
            border: primary ? 'none' : `1px solid ${C.bdr2}`,
            color: primary ? '#fff' : C.text,
            boxShadow: primary ? '0 6px 16px rgba(22,119,255,0.28)' : 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Icon size={22} strokeWidth={primary ? 2.1 : 1.8} />
            {ai && (
              <span style={{
                position: 'absolute', top: -1, right: -1, width: 17, height: 17, borderRadius: 9,
                background: C.blue, border: `2px solid ${C.bg}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Sparkles size={8} color="#fff" strokeWidth={2.6} />
              </span>
            )}
          </span>
          <span style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>{label}</span>
        </button>
      ))}
    </nav>
  )
}
