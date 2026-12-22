import { AgentRobot } from '../pages/AgentRobot'

const F = "'DM Sans', -apple-system, sans-serif"

/** The robot waves hello to someone opening NAN AI for the first time. */
export function AgentWelcomeHero({ title, body }: { title: string; body: string }) {
  return (
    <section
      aria-label="Welcome to NAN AI"
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center',
        padding: '14px 16px 16px', marginBottom: 6, fontFamily: F,
        background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 20,
      }}
    >
      <AgentRobot size={96} mood="wave" label="NAN AI robot waving hello" />
      <div style={{ marginTop: 4, fontSize: 19, fontWeight: 700, color: 'var(--nan-text)', letterSpacing: '-0.02em' }}>{title}</div>
      <div style={{ marginTop: 6, fontSize: 14, lineHeight: 1.5, color: 'var(--nan-text2)', maxWidth: 320 }}>{body}</div>
    </section>
  )
}
