/**
 * BottomNav - the phone's floating bar: two pages, a round Nαn blue button in the middle, two more pages.
 * The round button opens the three things people do most (Send, Add money, Trade) so they are one tap from any page.
 * Nothing is drawn behind the bar, so the page shows through the gaps.
 */
import { useEffect, useState, type ElementType } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Plus } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'

const F = "'DM Sans', -apple-system, sans-serif"
const BLUE = '#1259F5'

export interface NavItem { id: string; label: string; Icon: ElementType; active: boolean; onClick: () => void }
export interface QuickAction { id: string; label: string; Icon: ElementType; onClick: () => void }

function Tab({ C, item }: { C: NanTheme; item: NavItem }) {
  const { Icon, label, active } = item
  return (
    <button onClick={item.onClick} aria-label={label} aria-current={active ? 'page' : undefined} className="nan-home-hit"
      style={{ flex: 1, minWidth: 0, height: 54, minHeight: 0, padding: 0, border: 'none', background: 'transparent', fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, color: active ? (C.isDark ? '#FFFFFF' : BLUE) : C.t2, transition: 'color .18s ease' }}>
      <Icon size={22} strokeWidth={active ? 2.1 : 1.7} fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.16 : 0} aria-hidden="true" />
      <span style={{ fontSize: 10.5, fontWeight: active ? 700 : 500, lineHeight: 1, whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )
}

export function BottomNav({ C, navRef, left, right, actions, onOpenMenu }: {
  C: NanTheme
  navRef: React.RefObject<HTMLElement>
  /** Two pages on each side of the round button. */
  left: NavItem[]
  right: NavItem[]
  actions: QuickAction[]
  /** Called when the menu opens, so the page can close anything of its own. */
  onOpenMenu?: () => void
}) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  const toggle = () => { if (!open) onOpenMenu?.(); setOpen(o => !o) }
  const bar = C.isDark ? 'rgba(14,17,24,0.9)' : '#FFFFFF'

  return (
    <nav ref={navRef} aria-label="Primary" className="nan-bottom-nav" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 1001, padding: '0 16px', background: 'none', border: 'none', boxShadow: 'none', backdropFilter: 'none', pointerEvents: 'none' }}>
      {open && <div onClick={() => setOpen(false)} aria-hidden style={{ position: 'fixed', inset: 0, zIndex: -1, pointerEvents: 'auto', background: C.isDark ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.28)' }} />}

      <div style={{ position: 'relative', maxWidth: 440, margin: '0 auto' }}>
        <AnimatePresence>
          {open && (
            <motion.div role="menu" aria-label="Quick actions" initial={{ opacity: 0, y: 14, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10, scale: 0.97 }} transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              style={{ position: 'absolute', left: 0, right: 0, bottom: 'calc(100% + 14px)', pointerEvents: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              {actions.map(({ id, label, Icon, onClick }) => (
                <button key={id} role="menuitem" onClick={() => { setOpen(false); onClick() }} className="nan-home-hit"
                  style={{ width: 'min(240px, 70%)', height: 54, minHeight: 0, padding: '0 20px', borderRadius: 27, border: C.isDark ? `1px solid ${C.bdr}` : 'none', background: C.isDark ? C.surf : '#FFFFFF', color: C.text, fontFamily: F, fontSize: 16, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 12, boxShadow: C.isDark ? 'none' : '0 8px 24px rgba(16,24,40,0.14)' }}>
                  <span style={{ width: 34, height: 34, borderRadius: 17, background: 'rgba(18,89,245,0.12)', color: C.isDark ? '#4F86FF' : BLUE, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={18} strokeWidth={2} /></span>
                  {label}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <div style={{ pointerEvents: 'auto', display: 'flex', alignItems: 'center', height: 64, padding: '0 8px', boxSizing: 'border-box', borderRadius: 32, background: bar, border: C.isDark ? `1px solid ${C.bdr}` : '1px solid rgba(255,255,255,0.9)', backdropFilter: C.isDark ? 'blur(14px)' : undefined, WebkitBackdropFilter: C.isDark ? 'blur(14px)' : undefined, boxShadow: C.isDark ? 'none' : '0 10px 30px rgba(16,24,40,0.12), 0 1px 3px rgba(16,24,40,0.06)' }}>
          {left.map(i => <Tab key={i.id} C={C} item={i} />)}
          <div style={{ width: 78, flexShrink: 0, display: 'flex', justifyContent: 'center' }}>
            <button onClick={toggle} aria-label={open ? 'Close quick actions' : 'Quick actions'} aria-expanded={open} aria-haspopup="menu" className="nan-home-hit"
              style={{ width: 60, height: 60, minHeight: 0, minWidth: 0, padding: 0, borderRadius: 30, border: `3px solid ${C.isDark ? C.bg : '#FFFFFF'}`, background: `linear-gradient(145deg, #2A6BFF 0%, ${BLUE} 55%, #0B3CC1 100%)`, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', transform: 'translateY(-8px)', boxShadow: '0 10px 22px rgba(18,89,245,0.42)', cursor: 'pointer' }}>
              <motion.span animate={{ rotate: open ? 45 : 0 }} transition={{ type: 'spring', stiffness: 420, damping: 26 }} style={{ display: 'flex' }}><Plus size={28} strokeWidth={2.2} /></motion.span>
            </button>
          </div>
          {right.map(i => <Tab key={i.id} C={C} item={i} />)}
        </div>
      </div>
    </nav>
  )
}

