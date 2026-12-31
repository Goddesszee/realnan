/**
 * BottomNav - the phone's bottom bar: a plain full-width bar that touches the bottom of the screen, with a thin line on top.
 * Each page is an icon over its name; the page you are on has a soft Nαn blue bubble behind its icon and a bold blue name.
 */
import type { ElementType } from 'react'
import type { NanTheme } from '../../hooks/useNanTheme'

const F = "'DM Sans', -apple-system, sans-serif"
const BLUE = '#1259F5'

export interface NavItem { id: string; label: string; Icon: ElementType; active: boolean; onClick: () => void }

function Tab({ C, item }: { C: NanTheme; item: NavItem }) {
  const { Icon, label, active } = item
  const accent = C.isDark ? '#4F86FF' : BLUE
  return (
    <button onClick={item.onClick} aria-label={label} aria-current={active ? 'page' : undefined} className="nan-home-hit"
      style={{ flex: 1, minWidth: 0, minHeight: 0, padding: '8px 0 6px', border: 'none', background: 'transparent', fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, color: active ? accent : C.t2, cursor: 'pointer' }}>
      <span style={{ width: 58, height: 32, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', background: active ? (C.isDark ? 'rgba(18,89,245,0.22)' : '#E3ECFF') : 'transparent', transition: 'background-color .18s ease' }}>
        <Icon size={22} strokeWidth={active ? 2.1 : 1.8} aria-hidden="true" />
      </span>
      <span style={{ fontSize: 12, fontWeight: active ? 700 : 500, lineHeight: '14px', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

export function BottomNav({ C, navRef, items }: { C: NanTheme; navRef: React.RefObject<HTMLElement>; items: NavItem[] }) {
  return (
    <nav ref={navRef} aria-label="Primary" className="nan-bottom-nav"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 1001, background: C.isDark ? C.bg : '#FFFFFF', borderTop: `1px solid ${C.isDark ? C.bdr : '#E6EAF2'}`, boxSizing: 'border-box' }}>
      <div style={{ maxWidth: 520, margin: '0 auto', display: 'flex', alignItems: 'stretch', padding: '0 6px' }}>
        {items.map(i => <Tab key={i.id} C={C} item={i} />)}
      </div>
    </nav>
  )
}
