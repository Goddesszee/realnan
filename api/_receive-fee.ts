/**
 * api/_receive-fee.ts - Nαn's 3% on money received in another currency, kept as a fee that is OWED and taken from the person's USDC at the moment
 * their held money is converted and moved on to their own wallet.
 *
 *   1. A bank deposit completes. Nothing is charged yet: the deposit is written down as owed (its currency, amount and reference).
 *   2. The held money is converted to USDC by Proxim (only from $5 up: the banking partner refuses less, so a small balance waits).
 *   3. Before the USDC leaves for the wallet, each owed fee is worked out on the real dollar value and transferred from the person's account to the
 *      fee wallet, the way every other "fee first" charge is. Whatever is left goes on to the wallet.
 *   4. A fee that cannot be taken (Proxim busy, not enough yet) stays owed and is tried again on the next move. It is never dropped.
 * One deposit reference is one owed fee and one charge: a repeated notice from Proxim adds nothing, and the charge itself carries a fixed attempt id.
 * Amounts are whole micro-USDC (1e-6) integers.
 */
import { chargeFeeFirst, intlFeeMicro, type FeeFirstKv, type FeeSender } from './_nan-fee-first.js'

/** The slice of Redis this needs. The set calls are optional so a store without them simply collects nothing. */
export interface OwedKv extends FeeFirstKv {
  sadd?: (k: string, ...v: string[]) => Promise<unknown>
  srem?: (k: string, ...v: string[]) => Promise<unknown>
  smembers?: <T = string>(k: string) => Promise<T[]>
}

interface Owed { code: string; amount: number; at: number }
type Slot = Owed | 'paid'

const OWED_TTL = 60 * 60 * 24 * 90
const setKey = (gid: number | string) => `nanfee:owedset:${gid}`
const slotKey = (gid: number | string, ref: string) => `nanfee:owed:${gid}:${ref}`
const read = (raw: unknown): Slot | null => {
  if (raw === 'paid') return 'paid'
  try {
    const v = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Owed | null
    return v && typeof v === 'object' && Number.isFinite(Number(v.amount)) && typeof v.code === 'string' ? v : null
  } catch { return null }
}

/** Writes a deposit down as owing the 3%. Safe to call again for the same reference: it is only ever written once. */
export async function recordOwedReceiveFee(kv: OwedKv, gid: number | string, ref: string, deposit: { code: string; amount: number }): Promise<boolean> {
  if (!ref || !(deposit.amount > 0) || !/^[A-Z]{3}$/.test(deposit.code)) return false
  const won = await kv.set(slotKey(gid, ref), JSON.stringify({ code: deposit.code, amount: deposit.amount, at: Date.now() } satisfies Owed), { nx: true, ex: OWED_TTL })
  if (!won) return false
  await kv.sadd?.(setKey(gid), ref)
  return true
}

/** What is still owed, as { ref, code, amount } (oldest first). */
export async function owedReceiveFees(kv: OwedKv, gid: number | string): Promise<Array<{ ref: string } & Owed>> {
  const refs = ((await kv.smembers?.(setKey(gid)).catch(() => [] as string[])) ?? []).slice(0, 50)
  const out: Array<{ ref: string } & Owed> = []
  for (const ref of refs) {
    const slot = read(await kv.get<unknown>(slotKey(gid, ref)).catch(() => null))
    if (slot === 'paid' || slot === null) { await kv.srem?.(setKey(gid), ref).catch(() => undefined); continue }
    out.push({ ref, ...slot })
  }
  return out.sort((a, b) => a.at - b.at)
}

/**
 * Takes the owed fees out of `availableMicro` of the person's own USDC. A fee that does not fit, or whose rate is not known right now, stays owed.
 * Returns what was taken, so the caller moves only the rest. Never throws.
 */
export async function collectOwedReceiveFees(
  kv: OwedKv,
  send: FeeSender,
  o: { gid: number | string; availableMicro: number; rateOf: (code: string) => Promise<number | null> },
): Promise<{ takenMicro: number; paid: string[] }> {
  let left = Math.max(0, Math.floor(o.availableMicro))
  let takenMicro = 0
  const paid: string[] = []
  try {
    for (const owed of await owedReceiveFees(kv, o.gid)) {
      const rate = await o.rateOf(owed.code).catch(() => null)
      if (!rate) continue
      const fee = intlFeeMicro(owed.amount / rate)
      if (!(fee > 0) || fee > left) continue
      try {
        await chargeFeeFirst(kv, send, { gid: o.gid, attempt: `recv_${owed.ref}`, feeMicro: fee, kind: 'receive' })
      } catch { continue /* stays owed: tried again on the next move */ }
      await kv.set(slotKey(o.gid, owed.ref), 'paid', { ex: OWED_TTL }).catch(() => undefined)
      await kv.srem?.(setKey(o.gid), owed.ref).catch(() => undefined)
      left -= fee
      takenMicro += fee
      paid.push(owed.ref)
    }
  } catch { /* the money is never held back by its fee */ }
  return { takenMicro, paid }
}
