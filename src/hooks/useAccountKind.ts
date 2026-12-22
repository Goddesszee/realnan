/** Which of the person's two accounts (personal or business) is open on this device. Every Proxim call follows it. */
import { useCallback, useSyncExternalStore } from 'react'
import { getKind, setKind, subscribeKind, type AccountKind } from '../lib/proxim-customer'

export function useAccountKind(address: string): [AccountKind, (k: AccountKind) => void] {
  const kind = useSyncExternalStore(subscribeKind, () => getKind(address), (): AccountKind => 'personal')
  const set = useCallback((k: AccountKind) => setKind(address, k), [address])
  return [kind, set]
}
