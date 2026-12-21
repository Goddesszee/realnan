import { AgentRobot } from '../pages/AgentRobot'
import { useAppStore } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'

const F = "'Inter', -apple-system, sans-serif"

/** The NAN robot welcomes the person by name at the start of Agent Wallet set-up. */
export function AgentGreeting({ title, body, size = 104 }: { title?: string; body: string; /** Robot height in px. */ size?: number }) {
  const C = useNanTheme()
  const displayName = useAppStore(s => s.profile.displayName)
  const nanHandle = useAppStore(s => s.nanHandle)
  const first = (displayName?.trim().split(/\s+/)[0] || (nanHandle ? `@${nanHandle.replace(/^@/, '')}` : '')).trim()
  const heading = title ?? (first ? `Hi ${first}, I'm NAN AI` : "Hi, I'm NAN AI")
  return (
    <section aria-label="Welcome to your Agent Wallet" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', fontFamily: F, padding: '4px 0 24px' }}>
      <div style={{ padding: 10, borderRadius: '50%', background: C.blueDim, boxShadow: `0 0 0 ${Math.round(size / 14)}px ${C.blueDim}` }}>
        <AgentRobot size={size} mood="wave" label="NAN AI robot waving hello" />
      </div>
      <h2 style={{ margin: '16px 0 0', fontSize: size >= 160 ? 26 : 22, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.2, color: C.text }}>{heading}</h2>
      <p style={{ margin: '8px auto 0', maxWidth: 320, fontSize: 14, lineHeight: 1.55, color: C.t2 }}>{body}</p>
    </section>
  )
}
