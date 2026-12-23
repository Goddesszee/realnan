import type { ReactNode } from 'react'
import { QrCode, ScanLine, UserRound } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { NotificationBell } from '../ui/NotificationBell'
import { useAppStore } from '../../store/appStore'
import { F, ellipsis } from './shared'

interface Props {
  C: NanTheme
  name: string
  onProfile: () => void
  /** Shown as a small prompt when the person has no name yet. */
  onAddName: () => void
  /** Opens the camera to scan a code and pay. */
  onScan: () => void
  /** Shows the user's own code for others to scan. */
  onMyCode: () => void
  /** Sits on the blue hero: white text and icons. */
  onBlue?: boolean
  /** Replaces the greeting (avatar and name) with other content, such as the currency strip. */
  center?: ReactNode
  /** Avatar and "Hello, name" on the left, notifications on the right, nothing else. */
  hello?: boolean
}

/** "Hi Name". An email falls back to the part before the @. */
function greetingFor(name: string): string {
  const n = name.trim()
  if (!n) return 'Hi'
  return `Hi ${n.includes('@') && !n.startsWith('@') ? n.split('@')[0] : n}`
}

/** One compact row: the greeting on the left, scan, your code and notifications on the right. */
export function HomeHeader({ C, name, onProfile, onAddName, onScan, onMyCode, onBlue, center, hello }: Props) {
  const greeting = greetingFor(name)
  const avatarUrl = useAppStore(s => s.profile.avatarUrl)
  const initial = (name.replace(/^@/, '').trim()[0] ?? '').toUpperCase()
  const icon = { width: center ? 34 : 38, height: 38, minHeight: 0, borderRadius: 19, border: 'none', background: 'transparent', color: onBlue ? '#fff' : C.t2, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 } as const
  if (hello) {
    const first = name.trim() ? (name.includes('@') && !name.startsWith('@') ? name.split('@')[0] : name.trim()) : ''
    return (
      <div style={{ fontFamily: F, display: 'flex', alignItems: 'center', gap: 14 }}>
        <button onClick={onProfile} className="nan-home-hit" aria-label="Open Me" style={{ width: 52, height: 52, minHeight: 0, padding: 0, borderRadius: 26, overflow: 'hidden', flexShrink: 0, background: 'rgba(255,255,255,0.22)', color: '#fff', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: F, fontSize: 20, fontWeight: 500 }}>
          {avatarUrl ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (initial || <UserRound size={24} />)}
        </button>
        <h1 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 20, fontWeight: 500, letterSpacing: '-0.01em', color: '#fff', ...ellipsis }}>{first ? `Hello, ${first}` : 'Hello'}</h1>
        {!first && (
          <button onClick={onAddName} className="nan-home-hit" style={{ minHeight: 0, height: 30, padding: '0 14px', borderRadius: 15, border: 'none', background: '#fff', color: C.blue, fontFamily: F, fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', flexShrink: 0 }}>Add your name</button>
        )}
        <div style={{ flexShrink: 0, marginRight: -6 }}>
          <NotificationBell color="#fff" size={24} plain badgeColor={C.red} />
        </div>
      </div>
    )
  }
  return (
    <div style={{ marginBottom: 'clamp(6px, 1.2dvh, 12px)', background: 'transparent', border: 'none', boxShadow: 'none', padding: 0, fontFamily: F, display: 'flex', alignItems: 'center', gap: 10 }}>
      {center ? <div style={{ flex: 1, minWidth: 0 }}>{center}</div> : <button
        onClick={onProfile}
        className="nan-home-hit"
        aria-label="Open Me"
        style={{ display: 'flex', alignItems: 'center', gap: 16, minWidth: 0, flex: name.trim() ? 1 : '0 1 auto', padding: 0, border: 'none', background: 'none', textAlign: 'left', fontFamily: F }}
      >
        <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, flexShrink: 0, overflow: 'hidden', background: onBlue ? 'rgba(255,255,255,0.22)' : C.surf2, color: onBlue ? '#fff' : C.text, border: onBlue ? '1px solid rgba(255,255,255,0.35)' : `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 600 }}>
          {avatarUrl ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (initial || <UserRound size={18} />)}
        </span>
        <h1 style={{ margin: 0, fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.3, color: onBlue ? '#fff' : C.text, ...ellipsis }}>{greeting}</h1>
      </button>}
      {!center && !name.trim() && (
        <button onClick={onAddName} className="nan-home-hit" style={{ minHeight: 0, height: 28, padding: '0 12px', borderRadius: 14, border: 'none', background: onBlue ? '#fff' : C.blueDim, color: C.blue, fontFamily: F, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0 }}>
          Add your name
        </button>
      )}
      <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0, marginRight: -6, marginLeft: 'auto' }}>
        <button onClick={onScan} className="nan-home-hit" aria-label="Scan to pay" style={icon}><ScanLine size={20} /></button>
        <button onClick={onMyCode} className="nan-home-hit" aria-label="My code" style={icon}><QrCode size={20} /></button>
        <NotificationBell color={onBlue ? '#fff' : C.t2} size={20} plain badgeColor={onBlue ? C.red : undefined} />
      </div>
    </div>
  )
}
