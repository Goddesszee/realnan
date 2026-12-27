/** One shared signal: "money just moved, read the balances again now". The activity watcher sends it, the balance hook listens. */
export const BALANCES_REFRESH_EVENT = 'nan:refresh-balances'

export function refreshBalancesNow(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(BALANCES_REFRESH_EVENT))
}
