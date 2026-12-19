/**
 * agent-greeting.ts - how NAN AI welcomes people when the chat opens.
 * Pure helpers (no store, no DOM) so the wording is easy to test.
 */

export function greetingWord(hour: number): string {
  if (hour < 5) return 'Hello'
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

/** "Ada Obi" -> "Ada". A wallet address or an empty value gives no name. */
export function firstName(raw: string | undefined | null): string {
  const v = (raw ?? '').trim().replace(/^@/, '')
  if (!v || /^0x[a-fA-F0-9]{6,}$/.test(v)) return ''
  const first = v.split(/\s+/)[0]
  return first.charAt(0).toUpperCase() + first.slice(1)
}

export interface GreetingInput {
  name?: string
  hour: number
  mainBalance: number
  agentProvisioned: boolean
  agentBalance: number
}

const usdc = (n: number) => `${(Number.isFinite(n) ? n : 0).toFixed(2)} USDC`

/** Shown once per visit to someone who has used the chat before. */
export function buildReturningGreeting(g: GreetingInput): string {
  const who = firstName(g.name)
  const lines = [`${who ? `Welcome back, ${who}!` : 'Welcome back!'} ${greetingWord(g.hour)}.`]
  lines.push(
    g.agentProvisioned
      ? `Your main wallet has ${usdc(g.mainBalance)} and your Agent Wallet has ${usdc(g.agentBalance)}.`
      : `Your main wallet has ${usdc(g.mainBalance)}.`,
  )
  lines.push('Tell me what to do: send, swap, bridge, pay a service or move money to your Agent Wallet.')
  return lines.join('\n\n')
}

/** Heading and body of the card a first-time user sees at the top of the chat. */
export function buildNewUserWelcome(name?: string): { title: string; body: string } {
  const who = firstName(name)
  return {
    title: who ? `Hi ${who}, I'm NAN AI` : "Hi, I'm NAN AI",
    body: 'Welcome to NAN. I can send and receive USDC, swap, bridge, pay for services and run payments from your Agent Wallet. Just tell me what you need.',
  }
}
