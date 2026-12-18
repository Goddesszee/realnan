import { Plus } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { NotificationBell } from '../ui/NotificationBell'
import { F, ellipsis } from './shared'

interface Props {
  C: NanTheme
  name: string
  avatarUrl?: string
  /** True once we know the user has no NAN name, so the nudge may show. */
  showNameNudge: boolean
  onProfile: () => void
  onGetName: () => void
  onAddMoney: () => void
}

export function HomeHeader({ C, name, avatarUrl, showNameNudge, onProfile, onGetName, onAddMoney }: Props) {
  const initial = name.replace(/^@/, '').trim().charAt(0).toUpperCase() || 'N'
  return (
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <button
          onClick={onProfile}
          className="nan-home-hit"
          aria-label="Open profile"
          style={{
            width: 44, height: 44, borderRadius: '50%', padding: 0, flexShrink: 0, overflow: 'hidden',
            background: C.surf2, border: `1px solid ${C.bdr2}`, color: C.text,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 16, fontWeight: 700, fontFamily: F,
          }}
        >
          {avatarUrl
            ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : initial}
        </button>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 500, color: C.t2, lineHeight: 1.3 }}>Welcome back</div>
          <div style={{ fontSize: 17, fontWeight: 700, color: C.text, letterSpacing: '-0.01em', lineHeight: 1.3, ...ellipsis }}>{name}</div>
          {showNameNudge && (
            <button
              onClick={onGetName}
              className="nan-home-hit"
              style={{ background: 'none', border: 'none', padding: 0, fontFamily: F, fontSize: 12, fontWeight: 600, color: C.blue }}
            >
              Get your NAN name
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
        <NotificationBell color={C.t2} />
        <button
          onClick={onAddMoney}
          className="nan-home-hit"
          style={{
            height: 40, padding: '0 16px', borderRadius: 20, border: 'none',
            background: C.blue, color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 600,
            display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
          }}
        >
          <Plus size={16} strokeWidth={2.4} /> Add money
        </button>
      </div>
    </header>
  )
}
