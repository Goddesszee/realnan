/**
 * Two small floating controls at the bottom of the desktop screen, like the light/dark switch on Relay's site:
 *  - bottom-left: the light/dark toggle
 *  - bottom-right: the Nαn AI toggle, which opens the chat (personal accounts only; a business has no AI agent)
 */
import { Moon, Sun } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'
import { AgentRobot } from '../pages/AgentRobot'

const F = "'DM Sans', sans-serif"

export function DesktopToggles({ left, showAi }: { left: number; showAi: boolean }) {
  const C = useNanTheme()
  const theme = useAppStore(s => s.theme)
  const setTheme = useAppStore(s => s.setTheme)
  const activeView = useAppStore(s => s.activeView)
  const setActiveView = useAppStore(s => s.setActiveView)
  const pill = { position: 'fixed' as const, bottom: 20, zIndex: 90, display: 'flex', alignItems: 'center', gap: 4, padding: 4, borderRadius: 999, background: C.isDark ? C.surf2 : '#FFFFFF', border: `1px solid ${C.bdr}`, boxShadow: '0 4px 16px rgba(10,22,40,0.12)', fontFamily: F }
  const seg = (on: boolean) => ({ width: 36, height: 36, minWidth: 36, minHeight: 36, padding: 0, borderRadius: 999, border: 'none', display: 'grid', placeItems: 'center', cursor: 'pointer', background: on ? C.blue : 'transparent', color: on ? '#fff' : C.t2 })
  return (
    <>
      <div role="group" aria-label="Appearance" style={{ ...pill, left }}>
        <button type="button" aria-label="Light mode" aria-pressed={theme === 'light'} onClick={() => setTheme('light')} style={seg(theme === 'light')}><Sun size={18} /></button>
        <button type="button" aria-label="Dark mode" aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')} style={seg(theme === 'dark')}><Moon size={18} /></button>
      </div>
      {showAi && activeView !== 'agent' && (
        <button type="button" aria-label="Open Nαn AI" onClick={() => setActiveView('agent')}
          style={{ ...pill, right: 24, padding: '4px 18px 4px 6px', gap: 8, cursor: 'pointer', color: C.text, fontSize: 14, fontWeight: 600, minHeight: 0 }}>
          <span style={{ width: 36, height: 36, borderRadius: 999, background: C.blue, display: 'grid', placeItems: 'center', overflow: 'hidden' }}><AgentRobot size={30} mood="idle" label="" /></span>
          Nαn AI
        </button>
      )}
    </>
  )
}
