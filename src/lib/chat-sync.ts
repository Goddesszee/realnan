/**
 * NAN AI chat history that follows you to a new phone or browser.
 * Only for people signed in with a NAN session. The chat is kept on this device too,
 * so it still works offline and when the sync service is down.
 */
import type { AgentMessage } from '../store/appStore'

const MAX_KEPT = 80
const MAX_SENT = 60
const SYNCED_KEY = 'nan_chat_synced_at'

export function getLastSync(): number {
  try { return Number(localStorage.getItem(SYNCED_KEY)) || 0 } catch { return 0 }
}
export function setLastSync(ms: number): void {
  try { localStorage.setItem(SYNCED_KEY, String(ms)) } catch { /* ignore */ }
}

const time = (m: AgentMessage) => new Date(m.timestamp).getTime()

/**
 * Combine this device's chat with the saved one.
 * First time on this device (lastSync 0): keep everything from both.
 * After that: the saved chat wins, plus anything typed here since the last sync, so a chat
 * cleared on another device does not come back.
 */
export function mergeChat(local: AgentMessage[], remote: AgentMessage[], lastSync: number): AgentMessage[] {
  const keepLocal = lastSync === 0 ? local : local.filter(m => time(m) > lastSync)
  const byId = new Map<string, AgentMessage>()
  for (const m of [...remote, ...keepLocal]) if (!byId.has(m.id)) byId.set(m.id, m)
  const merged = [...byId.values()].sort((a, b) => time(a) - time(b))
  return merged.slice(-MAX_KEPT)
}

/** What gets sent: the latest messages, text first. Big attachments are dropped if the chat is large. */
export function trimForSync(messages: AgentMessage[]): AgentMessage[] {
  const recent = messages.slice(-MAX_SENT)
  if (JSON.stringify(recent).length < 120_000) return recent
  return recent.map(m => ({ ...m, nanAction: undefined, marketplaceServices: undefined }))
}

interface PullResult { messages: AgentMessage[]; updatedAt: number }

export async function pullChat(token: string): Promise<PullResult | null> {
  try {
    const r = await fetch('/api/payments-data?type=agent-chat', { headers: { authorization: `Bearer ${token}` } })
    if (!r.ok) return null
    const d = await r.json() as { success?: boolean; messages?: AgentMessage[]; updatedAt?: number }
    if (!d.success || !Array.isArray(d.messages)) return null
    return { messages: d.messages.map(m => ({ ...m, timestamp: new Date(m.timestamp) })), updatedAt: d.updatedAt ?? 0 }
  } catch { return null }
}

export async function pushChat(token: string, messages: AgentMessage[]): Promise<number | null> {
  try {
    const r = await fetch('/api/payments-data?type=agent-chat', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messages: trimForSync(messages) }),
    })
    if (!r.ok) return null
    const d = await r.json() as { success?: boolean; updatedAt?: number }
    return d.success ? (d.updatedAt ?? Date.now()) : null
  } catch { return null }
}
