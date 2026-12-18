import { Search } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { NotificationBell } from '../ui/NotificationBell'
import { F, R, ellipsis } from './shared'

interface Props {
  C: NanTheme
  name: string
  onSearch: () => void
}

/** "Hi Name". An email falls back to the part before the @. */
function greetingFor(name: string): string {
  const n = name.trim()
  if (!n) return 'Hi'
  return `Hi ${n.includes('@') && !n.startsWith('@') ? n.split('@')[0] : n}`
}

export function HomeHeader({ C, name, onSearch }: Props) {
  const greeting = greetingFor(name)
  return (
    <header style={{ marginBottom: 12, fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.2, color: C.text, ...ellipsis }}>{greeting}</h1>
        </div>
        <div style={{ flexShrink: 0, marginRight: -6 }}>
          <NotificationBell color={C.t2} size={20} plain />
        </div>
      </div>

      <button
        onClick={onSearch}
        className="nan-home-hit"
        aria-label="Search"
        style={{
          marginTop: 10, width: '100%', height: 42, borderRadius: R.control, border: 'none',
          background: C.surf2, color: C.t3, fontFamily: F, fontSize: 15, textAlign: 'left',
          display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px',
        }}
      >
        <Search size={17} /> Search
      </button>
    </header>
  )
}
