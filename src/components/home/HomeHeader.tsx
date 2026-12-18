import { Search } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { NotificationBell } from '../ui/NotificationBell'
import { F, R, ellipsis } from './shared'

interface Props {
  C: NanTheme
  name: string
  avatarUrl?: string
  /** True once we know the user has no NAN name, so the nudge may show. */
  showNameNudge: boolean
  onProfile: () => void
  onGetName: () => void
  onSearch: () => void
}

export function HomeHeader({ C, name, avatarUrl, showNameNudge, onProfile, onGetName, onSearch }: Props) {
  const initial = name.replace(/^@/, '').trim().charAt(0).toUpperCase() || 'N'
  return (
    <header style={{ marginBottom: 16, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.15, color: C.text }}>Home</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2, minWidth: 0 }}>
            {name && <span style={{ fontSize: 14, color: C.t2, ...ellipsis }}>{name}</span>}
            {showNameNudge && (
              <button
                onClick={onGetName}
                className="nan-home-hit"
                style={{ background: 'none', border: 'none', padding: 0, fontFamily: F, fontSize: 13, fontWeight: 600, color: C.blue, whiteSpace: 'nowrap' }}
              >
                Get your NAN name
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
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

      <button
        onClick={onSearch}
        className="nan-home-hit"
        aria-label="Search"
        style={{
          marginTop: 14, width: '100%', height: 44, borderRadius: R.control, border: 'none',
          background: C.surf2, color: C.t3, fontFamily: F, fontSize: 15, textAlign: 'left',
          display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px',
        }}
      >
        <Search size={17} /> Search
      </button>
    </header>
  )
}
