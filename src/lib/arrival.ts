/**
 * Which incoming payments are told to the person as "received while you were away".
 *
 * On every refresh the app reads the chain again and compares it with what it saved. A payment it cannot match to a saved entry (the money out of a
 * swap, a payment saved under another reference, a list that was trimmed) looks new. Telling the person about it again, with its old time, made old
 * payments come up as unread news after each refresh. A payment is only news when it arrived AFTER the app was last open.
 */
export interface ArrivalItem { timestamp: Date | string | number; amount: number; sign?: string }
export interface SavedEntry { timestamp: Date | string | number; amount: number | string; type?: string }

const OPEN_KEY = (address: string) => `nan:last-open:${address.toLowerCase()}`
/** A little slack, so a payment that landed while the app was closing is still told. */
export const ARRIVAL_SLACK_MS = 2 * 60_000

/** When the app was last open for this wallet (ms), or 0 when never (a new phone or a cleared browser: nothing is "news"). */
export function readLastOpen(address: string, storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): number {
  try { const n = Number(storage?.getItem(OPEN_KEY(address))); return Number.isFinite(n) && n > 0 ? n : 0 } catch { return 0 }
}

export function stampLastOpen(address: string, now = Date.now(), storage: Pick<Storage, 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): void {
  try { storage?.setItem(OPEN_KEY(address), String(now)) } catch { /* private mode: nothing is told twice anyway, because nothing is told without a stamp */ }
}

const ms = (t: Date | string | number) => new Date(t).getTime()

/** A swap or bridge the app recorded itself, at about the same time and for the same amount: the money coming out of it is not a payment received. */
export function isOwnSwapOutput(item: ArrivalItem, saved: SavedEntry[]): boolean {
  const t = ms(item.timestamp)
  return saved.some(a => (a.type === 'swap' || a.type === 'bridge') && Math.abs(ms(a.timestamp) - t) < 10 * 60_000 && Math.abs(Number(a.amount) - item.amount) < 0.011)
}

/** True when this incoming payment arrived after the app was last open and is not the output of the person's own swap. */
export function arrivedWhileAway(item: ArrivalItem, lastOpen: number, saved: SavedEntry[]): boolean {
  if (!(lastOpen > 0)) return false
  const t = ms(item.timestamp)
  if (!Number.isFinite(t) || t < lastOpen - ARRIVAL_SLACK_MS) return false
  return !isOwnSwapOutput(item, saved)
}
