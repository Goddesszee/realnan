import type { ElementType } from 'react'
import { Sparkles } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F } from './shared'

export interface QuickAction {
  id: string
  label: string
  Icon: ElementType
  onClick: () => void
  primary?: boolean
  /** Marks the AI entry with a small sparkle badge. */
  ai?: boolean
}

/**
 * Four equal columns on every screen width. Primary action is electric blue; the rest sit on
 * a theme surface with a visible border and a dark (theme text) icon, so nothing depends on
 * the page background. A div with role="group", not <nav>: global light-mode rules restyle <nav>.
 */
export function QuickActions({ C, actions }: { C: NanTheme; actions: QuickAction[] }) {
  return (
    <div
      role="group"
      aria-label="Quick actions"
      style={{ display: 'grid', gridTemplateColumns: `repeat(${actions.length}, minmax(0, 1fr))`, gap: 8, marginBottom: 16, fontFamily: F }}
    >
      {actions.map(({ id, label, Icon, onClick, primary, ai }) => (
        <button
          key={id}
          onClick={onClick}
          className="nan-home-hit"
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
            background: 'none', border: 'none', padding: '2px 0', minWidth: 0, fontFamily: F,
          }}
        >
          <span style={{
            position: 'relative', width: 52, height: 52, borderRadius: 26, flexShrink: 0,
            background: primary ? C.blue : C.surf,
            border: primary ? 'none' : `1px solid ${C.bdr2}`,
            color: primary ? '#FFFFFF' : C.text,
            boxShadow: !primary && !C.isDark ? '0 1px 2px rgba(16,24,40,0.06)' : 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <Icon size={22} strokeWidth={primary ? 2.2 : 1.9} />
            {ai && (
              <span style={{
                position: 'absolute', top: -2, right: -2, width: 16, height: 16, borderRadius: 8,
                background: C.blue, border: `2px solid ${C.bg}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Sparkles size={8} color="#FFFFFF" strokeWidth={2.6} />
              </span>
            )}
          </span>
          <span style={{ fontSize: 12, fontWeight: 600, color: C.text, whiteSpace: 'nowrap' }}>{label}</span>
        </button>
      ))}
    </div>
  )
}
