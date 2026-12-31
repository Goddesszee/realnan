/**
 * BottomNav - the phone's floating bar: one rounded white bar with every page in it (Home, Cards, Agent Wallet, More and Profile),
 * lifted off the bottom edge so there is clear space under it. Nothing is drawn behind the bar, so the page shows through.
 */
import type { ElementType } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'

const F = "'DM Sans', -apple-system, sans-serif"
const BLUE = '#1259F5'

export interface NavItem { id: string; label: string; Icon: ElementType; active: boolean; onClick: () => void; /** A wider slot for a longer name. */ wide?: boolean }

function Tab({ C, item }: { C: NanTheme; item: NavItem }) {
  const { Icon, label, active } = item
  return (
    <button onClick={item.onClick} aria-label={label} aria-current={active ? 'page' : undefined} className="nan-home-hit"
      style={{ flex: item.wide ? 1.5 : 1, minWidth: 0, height: 54, minHeight: 0, padding: 0, border: 'none', background: 'transparent', fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, color: active ? (C.isDark ? '#FFFFFF' : BLUE) : C.t2, transition: 'color .18s ease' }}>
      <Icon size={22} strokeWidth={active ? 2.1 : 1.7} fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.16 : 0} aria-hidden="true" />
      <span style={{ fontSize: 10.5, fontWeight: active ? 700 : 500, lineHeight: 1, whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

export function BottomNav({ C, navRef, items }: { C: NanTheme; navRef: React.RefObject<HTMLElement>; items: NavItem[] }) {
  return (
    <nav ref={navRef} aria-label="Primary" className="nan-bottom-nav"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 1001, padding: '0 16px calc(18px + env(safe-area-inset-bottom, 0px))', background: 'none', border: 'none', boxShadow: 'none', backdropFilter: 'none', pointerEvents: 'none' }}>
      <div style={{ pointerEvents: 'auto', maxWidth: 440, margin: '0 auto', display: 'flex', alignItems: 'center', height: 64, padding: '0 8px', boxSizing: 'border-box', borderRadius: 32, background: C.isDark ? 'rgba(14,17,24,0.9)' : '#FFFFFF', border: C.isDark ? `1px solid ${C.bdr}` : '1px solid rgba(255,255,255,0.9)', backdropFilter: C.isDark ? 'blur(14px)' : undefined, WebkitBackdropFilter: C.isDark ? 'blur(14px)' : undefined, boxShadow: C.isDark ? 'none' : '0 10px 30px rgba(16,24,40,0.12), 0 1px 3px rgba(16,24,40,0.06)' }}>
        {items.map(i => <Tab key={i.id} C={C} item={i} />)}
      </div>
    </nav>
  )
}
