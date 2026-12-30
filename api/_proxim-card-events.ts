/**
 * api/_proxim-card-events.ts - what Proxim's card events add to a card's own history (the lines under "History" on the card).
 *
 *   card.topup.completed             a top-up that was shown as pending is now done
 *   card.frozen / card.unfrozen      the card was frozen or unfrozen (from the app, Proxim's site or a support request)
 *   card.deleted                     the card was closed
 * Purchases, declined payments and refunds are read from Proxim's own card transactions when the card opens (`card.transaction` only marks the account as changed, so the screen refreshes).
 * Every entry is written once per delivery. Never throws.
 */
import { getRedis } from './_redis.js'
import { logCardEntry, type CardLogEntry } from './_proxim-customer.js'

type Kv = NonNullable<ReturnType<typeof getRedis>>
const asEntry = (r: unknown): CardLogEntry | null => { try { const v = (typeof r === 'string' ? JSON.parse(r) : r) as CardLogEntry; return v && typeof v.at === 'string' ? v : null } catch { return null } }

/** Marks the newest pending top-up of about this amount as done. Returns whether one was found. */
export async function settleCardTopup(kv: Kv, gid: string | number, cardId: string, amountUsd: number): Promise<boolean> {
  const key = `cardlog:${gid}:${cardId}`
  const raw = await (kv as unknown as { lrange: (k: string, a: number, b: number) => Promise<unknown[]> }).lrange(key, 0, 99).catch(() => [] as unknown[])
  const entries = raw.map(asEntry)
  const at = entries.findIndex(e => e?.type === 'topup' && e.status === 'pending' && (!(amountUsd > 0) || Math.abs(e.amountUsd - amountUsd) < 0.02))
  if (at < 0) return false
  const next = entries.map((e, i) => (i === at && e ? { ...e, status: undefined } : e)).filter((e): e is CardLogEntry => !!e)
  await kv.del(key)
  if (next.length) await (kv as unknown as { rpush: (k: string, ...v: string[]) => Promise<unknown> }).rpush(key, ...next.map(e => JSON.stringify(e)))
  return true
}

export async function handleCardEvent(event: string, payload: unknown, deliveryId: string): Promise<void> {
  try {
    if (!/^card\.(topup\.completed|frozen|unfrozen|deleted)$/.test(event)) return
    const kv = getRedis(); if (!kv) return
    const data = payload && typeof payload === 'object' ? (payload as { data?: Record<string, unknown> }).data : undefined
    const gid = data?.userId, cardId = String(data?.cardId ?? '')
    if ((typeof gid !== 'number' && !/^-?\d{1,20}$/.test(String(gid))) || !/^[A-Za-z0-9_-]{6,80}$/.test(cardId)) return
    if (event === 'card.topup.completed') { await settleCardTopup(kv, gid as number, cardId, Number(data?.amountUsd)); return }
    const type = event === 'card.frozen' ? 'freeze' : event === 'card.unfrozen' ? 'unfreeze' : 'close'
    await logCardEntry(kv as unknown as Parameters<typeof logCardEntry>[0], gid as number, cardId, `ev_${event.replace(/\W/g, '_')}_${deliveryId || Date.now()}`, type, 0)
  } catch { /* the card's history is a convenience: never fail a delivery over it */ }
}
