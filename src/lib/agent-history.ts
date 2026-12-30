/**
 * The agent wallet's own history: what the app saved for it (payments the agent made) plus what its wallet really sent and received on Arc,
 * so money funded into it, or moved by something outside the app, is listed too. Each payment appears once.
 */
import type { ActivityItem } from '../store/appStore'

const MINUTE = 60_000

export function mergeAgentHistory(saved: ActivityItem[], onChain: ActivityItem[]): ActivityItem[] {
  const hashes = new Set(saved.map(i => (i.txHash ?? '').toLowerCase()).filter(Boolean))
  const same = (a: ActivityItem, b: ActivityItem) =>
    a.sign === b.sign && Math.abs(Number(a.amount) - Number(b.amount)) < 0.005 && Math.abs(new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()) <= 2 * MINUTE
  const extra = onChain.filter(c => !(c.txHash && hashes.has(c.txHash.toLowerCase())) && !saved.some(s => same(s, c)))
  return [...saved, ...extra].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
}
