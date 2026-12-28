/**
 * useVisibleNotifications - the notifications of the workspace that is open. Business and personal keep their own: a payment received
 * in the personal wallet never shows in business, and the other way round. Support replies belong to the person, so both see them.
 * The agent keeps its own list too, which only the personal side can open.
 * Money received comes first, then the rest, newest first.
 */
import { useAccount } from 'wagmi'
import { useAppStore, visibleNotifications, type AppNotification } from '../store/appStore'
import { payerAddress } from '../lib/ramp-fund'
import { useAccountKind } from './useAccountKind'

const isReceived = (n: AppNotification) => n.type === 'payment' && /received/i.test(n.title)

/** Unread money received first, then other unread, then the ones already read. Each group is newest first. */
export function sortNotifications(list: AppNotification[]): AppNotification[] {
  const rank = (n: AppNotification) => (n.read ? 2 : isReceived(n) ? 0 : 1)
  return [...list].sort((a, b) => rank(a) - rank(b) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
}

export function useVisibleNotifications() {
  const { address: wagmiAddress } = useAccount()
  let addr = ''
  try { addr = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const [kind] = useAccountKind(addr)
  const all = useAppStore(s => s.notifications)
  const items = sortNotifications(visibleNotifications(all, kind))
  const agentItems = kind === 'business' ? [] : sortNotifications(visibleNotifications(all, 'agent'))
  return { kind, items, unread: items.filter(n => !n.read).length, agentItems, agentUnread: agentItems.filter(n => !n.read).length }
}
