import type { ReactNode } from 'react'
import { BadgeCheck, Briefcase, ChevronDown, QrCode, ScanLine, UserRound } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { NotificationBell } from '../ui/NotificationBell'
import { SupportButton } from '../ui/SupportButton'
import { useAppStore } from '../../store/appStore'
import { F, ellipsis } from './shared'

interface Props {
  C: NanTheme
  name: string
  onProfile: () => void
  /** Shown as a small prompt when the person has no name yet. */
  onAddName: () => void
  /** Opens the camera to scan a code and pay. Scanning now lives in Transfer, so the header no longer shows it unless given. */
  onScan?: () => void
  /** Shows the user's own code for others to scan. The code is under Top up, Receive crypto, so the header no longer shows it unless given. */
  onMyCode?: () => void
  /** Sits on the blue hero: white text and icons. */
  onBlue?: boolean
  /** Replaces the greeting (avatar and name) with other content, such as the currency strip. */
  center?: ReactNode
  /** Avatar and "Hello, name" on the left, notifications on the right, nothing else. */
  hello?: boolean
  /** Set while the business account is open: the header names it so nobody mistakes it for the personal one. */
  business?: { name: string; /** The business has passed identity checks. */ verified?: boolean }
}

/** "Hi Name". An email falls back to the part before the @. */
function greetingFor(name: string): string {
  const n = name.trim()
  if (!n) return 'Hi'
  return `Hi ${n.includes('@') && !n.startsWith('@') ? n.split('@')[0] : n}`
}

/** One compact row: the greeting on the left, scan, your code and notifications on the right. */
export function HomeHeader({ C, name, onProfile, onAddName, onScan, onMyCode, onBlue, center, hello, business }: Props) {
  const greeting = greetingFor(name)
  const avatarUrl = useAppStore(s => s.profile.avatarUrl)
  const initial = (name.replace(/^@/, '').trim()[0] ?? '').toUpperCase()
  const icon = { width: center ? 34 : 38, height: 38, minHeight: 0, borderRadius: 19, border: 'none', background: 'transparent', color: onBlue ? '#fff' : C.t2, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 } as const
  if (hello) {
    const plain = name.trim().replace(/^@/, '')
    const base = plain.includes('@') ? plain.split('@')[0] : plain
    const first = base.charAt(0).toUpperCase() + base.slice(1)
    return (
      <div style={{ fontFamily: F, display: 'flex', alignItems: 'center', gap: 10 }}>
        <button onClick={onProfile} className="nan-home-hit" aria-label="Switch workspace" aria-haspopup="dialog" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: '0 1 auto', minHeight: 0, padding: 0, border: 'none', background: 'none', textAlign: 'left', fontFamily: F, color: '#fff' }}>
          <span aria-hidden style={{ width: business ? 44 : 38, height: business ? 44 : 38, borderRadius: business ? 14 : 19, overflow: 'hidden', flexShrink: 0, background: 'rgba(255,255,255,0.22)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 500 }}>
            {business ? <Briefcase size={20} /> : avatarUrl ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (initial || <UserRound size={18} />)}
          </span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 5, margin: 0, fontSize: 15, fontWeight: 500, color: '#fff', lineHeight: 1.25 }}><span style={ellipsis}>{business ? business.name : first ? `Hello, ${first}` : 'Hello'}</span>{business?.verified && <BadgeCheck size={16} aria-label="Verified business" style={{ flexShrink: 0 }} />}</span>
            {business && <span style={{ display: 'block', fontSize: 12, color: 'rgba(255,255,255,0.8)', lineHeight: 1.2 }}>Business workspace</span>}
          </span>
          <ChevronDown size={16} aria-hidden style={{ flexShrink: 0, opacity: 0.85 }} />
        </button>
        {!first && !business && (
          <button onClick={onAddName} className="nan-home-hit" style={{ minHeight: 0, height: 26, padding: '0 12px', borderRadius: 13, border: 'none', background: '#fff', color: C.blue, fontFamily: F, fontSize: 12, fontWeight: 500, whiteSpace: 'nowrap', flexShrink: 0 }}>Add your name</button>
        )}
        <div style={{ flexShrink: 0, marginRight: -6, marginLeft: 'auto', display: 'flex', alignItems: 'center' }}>
          <SupportButton color="#fff" size={21} plain />
          <NotificationBell color="#fff" size={21} plain badgeColor={C.red} />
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
        {/* Scan and My code belong to the personal wallet, so a business does not show them. */}
        {!business && onScan && <button onClick={onScan} className="nan-home-hit" aria-label="Scan to pay" style={icon}><ScanLine size={20} /></button>}
        {!business && onMyCode && <button onClick={onMyCode} className="nan-home-hit" aria-label="My code" style={icon}><QrCode size={20} /></button>}
        <SupportButton color={onBlue ? '#fff' : C.t2} size={20} plain />
        <NotificationBell color={onBlue ? '#fff' : C.t2} size={20} plain badgeColor={onBlue ? C.red : undefined} />
      </div>
    </div>
  )
}
