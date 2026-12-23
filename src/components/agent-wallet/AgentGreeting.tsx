import { AgentRobot } from '../pages/AgentRobot'
import { useAppStore } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'

const F = "'DM Sans', -apple-system, sans-serif"

/** The NAN robot welcomes the person by name at the start of Agent Wallet set-up. */
export function AgentGreeting({ title, body, size = 104 }: { title?: string; body?: string; /** Robot height in px. */ size?: number }) {
  const C = useNanTheme()
  const displayName = useAppStore(s => s.profile.displayName)
  const nanHandle = useAppStore(s => s.nanHandle)
  const first = (displayName?.trim().split(/\s+/)[0] || (nanHandle ? `@${nanHandle.replace(/^@/, '')}` : '')).trim()
  const heading = title ?? (first ? `Hi ${first}, I'm Nαn AI` : "Hi, I'm Nαn AI")
  return (
    <section aria-label="Welcome to your Agent Wallet" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', fontFamily: F, padding: '0 0 10px' }}>
      <AgentRobot size={size} mood="wave" label="Nαn AI robot waving hello" />
      <h2 style={{ margin: '6px 0 0', fontSize: 22, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.2, color: C.text }}>{heading}</h2>
      {body && <p style={{ margin: '6px auto 0', maxWidth: 320, fontSize: 13.5, lineHeight: 1.5, color: C.t2 }}>{body}</p>}
    </section>
  )
}
