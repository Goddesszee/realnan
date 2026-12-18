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
  return (
    <header style={{ marginBottom: 14, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.15, color: C.text }}>Home</h1>
          {name && <div style={{ fontSize: 14, color: C.t2, marginTop: 2, ...ellipsis }}>{name}</div>}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <button
            onClick={onSearch}
            className="nan-home-hit"
            aria-label="Search"
            style={{
              width: 38, height: 38, borderRadius: 11, border: `1px solid ${C.bdr2}`, background: 'transparent', color: C.t2,
              display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0,
            }}
          >
            <Search size={18} />
          </button>
          <NotificationBell color={C.t2} />
          <button
            onClick={onProfile}
            className="nan-home-hit"
            aria-label="Open profile"
            style={{
              width: 40, height: 40, borderRadius: '50%', padding: 0, overflow: 'hidden',
              background: C.surf2, border: `1px solid ${C.bdr2}`, color: C.text,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 15, fontWeight: 700, fontFamily: F,
            }}
          >
            {avatarUrl
              ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : initial}
          </button>
        </div>
      </div>

    </header>
  )
}
