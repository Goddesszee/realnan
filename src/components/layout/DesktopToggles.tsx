/**
 * Desktop controls:
 *  - ThemeToggle: the light/dark switch, a row in the sidebar footer above Log out
 *  - DesktopToggles: the Nαn AI toggle, a small pill at the bottom-right that opens the chat (personal accounts only; a business has no AI agent)
 */
import { Moon, Sun } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'
import { AgentRobot } from '../pages/AgentRobot'

const F = "'DM Sans', sans-serif"

/** The light/dark switch as one row for the sidebar footer: a label on the left and the sun/moon pill on the right. */
export function ThemeToggle() {
  const C = useNanTheme()
  const theme = useAppStore(s => s.theme)
  const setTheme = useAppStore(s => s.setTheme)
  const seg = (on: boolean) => ({ width: 32, height: 32, minWidth: 32, minHeight: 32, padding: 0, borderRadius: 999, border: 'none', display: 'grid', placeItems: 'center', cursor: 'pointer', background: on ? C.blue : 'transparent', color: on ? '#fff' : C.t2 })
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '2px 8px 8px 16px', fontFamily: F }}>
      <span style={{ fontSize: 14, fontWeight: 600, color: C.t2 }}>Appearance</span>
      <div role="group" aria-label="Appearance" style={{ display: 'flex', alignItems: 'center', gap: 2, padding: 3, borderRadius: 999, background: C.surf2, border: `1px solid ${C.bdr}` }}>
        <button type="button" aria-label="Light mode" aria-pressed={theme === 'light'} onClick={() => setTheme('light')} style={seg(theme === 'light')}><Sun size={16} /></button>
        <button type="button" aria-label="Dark mode" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')} style={seg(theme === 'dark')}><Moon size={16} /></button>
      </div>
    </div>
  )
}

export function DesktopToggles({ showAi }: { showAi: boolean }) {
  const C = useNanTheme()
  const activeView = useAppStore(s => s.activeView)
  const setActiveView = useAppStore(s => s.setActiveView)
  if (!showAi || activeView === 'agent') return null
  return (
    <button type="button" aria-label="Open Nαn AI" onClick={() => setActiveView('agent')}
      style={{ position: 'fixed', bottom: 20, right: 24, zIndex: 90, display: 'flex', alignItems: 'center', gap: 8, padding: '4px 18px 4px 6px', minHeight: 0, borderRadius: 999, background: C.isDark ? C.surf2 : '#FFFFFF', border: `1px solid ${C.bdr}`, boxShadow: '0 4px 16px rgba(10,22,40,0.12)', fontFamily: F, cursor: 'pointer', color: C.text, fontSize: 14, fontWeight: 600 }}>
      <span style={{ width: 36, height: 36, borderRadius: 999, background: C.blue, display: 'grid', placeItems: 'center', overflow: 'hidden' }}><AgentRobot size={30} mood="idle" label="" /></span>
      Nαn AI
    </button>
  )
}
