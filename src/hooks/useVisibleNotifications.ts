/**
 * useVisibleNotifications - the notifications of the workspace that is open. Business and personal keep their own: a payment received
 * in the personal wallet never shows in business, and the other way round. Support replies belong to the person, so both see them.
 */
import { useAccount } from 'wagmi'
import { useAppStore, visibleNotifications } from '../store/appStore'
import { payerAddress } from '../lib/ramp-fund'
import { useAccountKind } from './useAccountKind'

export function useVisibleNotifications() {
  const { address: wagmiAddress } = useAccount()
  let addr = ''
  try { addr = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const [kind] = useAccountKind(addr)
  const all = useAppStore(s => s.notifications)
  const items = visibleNotifications(all, kind)
  return { kind, items, unread: items.filter(n => !n.read).length }
}
