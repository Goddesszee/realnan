import { Search } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { NotificationBell } from '../ui/NotificationBell'
import { F, ellipsis } from './shared'

interface Props {
  C: NanTheme
  name: string
  avatarUrl?: string
  onProfile: () => void
  onSearch: () => void
}

export function HomeHeader({ C, name, avatarUrl, onProfile, onSearch }: Props) {
  const initial = name.replace(/^@/, '').trim().charAt(0).toUpperCase() || 'N'
  const icon = { width: 40, height: 40, borderRadius: 20, border: 'none', background: 'transparent', color: C.t2, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 } as const
  return (
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16, fontFamily: F }}>
      <div style={{ minWidth: 0 }}>
        {name ? (
          <>
            <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.3 }}>Welcome</div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.2, color: C.text, ...ellipsis }}>{name}</h1>
          </>
        ) : (
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.2, color: C.text }}>Welcome</h1>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0, marginRight: -6 }}>
        <button onClick={onSearch} className="nan-home-hit" aria-label="Search" style={icon}>
          <Search size={20} />
        </button>
        <NotificationBell color={C.t2} size={20} plain />
        <button
          onClick={onProfile}
          className="nan-home-hit"
          aria-label="Open profile"
          style={{
            width: 34, height: 34, borderRadius: 17, padding: 0, overflow: 'hidden', marginLeft: 6, border: 'none',
            background: C.surf2, color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 14, fontWeight: 700, fontFamily: F,
          }}
        >
          {avatarUrl ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initial}
        </button>
      </div>
    </header>
  )
}
