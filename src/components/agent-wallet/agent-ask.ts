/**
 * Hand a request to NAN AI. The text is parked in sessionStorage and read
 * by the chat when it opens, so the message box starts filled in.
 */
export const AGENT_PREFILL_KEY = 'nan_agent_prefill'
export const AGENT_OPEN_CHAT_EVENT = 'nan:agent-open-chat'

export function peekAgentPrefill(): string {
  try { return sessionStorage.getItem(AGENT_PREFILL_KEY) ?? '' } catch { return '' }
}

export function clearAgentPrefill(): void {
  try { sessionStorage.removeItem(AGENT_PREFILL_KEY) } catch { /* storage blocked */ }
}

/** Opens NAN AI with `text` ready in the message box. */
export function askAgent(text: string, setActiveView: (view: string) => void): void {
  try { sessionStorage.setItem(AGENT_PREFILL_KEY, text) } catch { /* storage blocked: chat opens empty */ }
  // Inside the agent page the chat is a tab, so tell it to switch. Elsewhere, open the page.
  const handled = !window.dispatchEvent(new CustomEvent(AGENT_OPEN_CHAT_EVENT, { cancelable: true }))
  if (!handled) setActiveView('agent')
}
