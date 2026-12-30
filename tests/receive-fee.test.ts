import { expect, test } from 'bun:test'
import { collectOwedReceiveFees, owedReceiveFees, recordOwedReceiveFee, type OwedKv } from '../api/_receive-fee'

const store = new Map<string, unknown>()
const sets = new Map<string, Set<string>>()
const kv: OwedKv = {
  get: async <T,>(k: string) => (store.get(k) as T) ?? null,
  set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && store.has(k)) return null; store.set(k, v); return 'OK' },
  del: async (k: string) => { store.delete(k); return 1 },
  incrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) + n; store.set(k, v); return v },
  decrby: async (k: string, n: number) => { const v = Number(store.get(k) ?? 0) - n; store.set(k, v); return v },
  sadd: async (k: string, ...m: string[]) => { const s = sets.get(k) ?? new Set<string>(); m.forEach(x => s.add(x)); sets.set(k, s); return m.length },
  srem: async (k: string, ...m: string[]) => { m.forEach(x => sets.get(k)?.delete(x)); return m.length },
  smembers: async <T,>(k: string) => [...(sets.get(k) ?? [])] as T[],
}

const rateOf = async (code: string) => (code === 'EUR' ? 0.5 : code === 'GBP' ? 0.8 : null)
let sent: Array<{ body: Record<string, unknown>; key: string }> = []
const send = async (body: Record<string, unknown>, key: string) => { sent.push({ body, key }); return {} }
const reset = () => { store.clear(); sets.clear(); sent = [] }

test('a deposit is written down once, however many times it is announced', async () => {
  reset()
  expect(await recordOwedReceiveFee(kv, 7, 'dep_1', { code: 'EUR', amount: 100 })).toBe(true)
  expect(await recordOwedReceiveFee(kv, 7, 'dep_1', { code: 'EUR', amount: 100 })).toBe(false)
  expect((await owedReceiveFees(kv, 7)).map(o => o.ref)).toEqual(['dep_1'])
  expect(await recordOwedReceiveFee(kv, 7, '', { code: 'EUR', amount: 100 })).toBe(false)
  expect(await recordOwedReceiveFee(kv, 7, 'x', { code: 'EUR', amount: 0 })).toBe(false)
})

test('the 3% is taken from the USDC on the real dollar value, once, and the rest is left to move on', async () => {
  reset()
  await recordOwedReceiveFee(kv, 7, 'dep_1', { code: 'EUR', amount: 100 })
  const r = await collectOwedReceiveFees(kv, send, { gid: 7, availableMicro: 200_000_000, rateOf })
  // 100 EUR at 0.5 EUR per dollar is $200: 3% is $6
  expect(r.takenMicro).toBe(6_000_000)
  expect(sent).toHaveLength(1)
  expect(Number(sent[0].body.amountUsdc)).toBeCloseTo(6, 6)
  // a second pass, or a replay of the deposit, takes nothing more
  const again = await collectOwedReceiveFees(kv, send, { gid: 7, availableMicro: 200_000_000, rateOf })
  expect(again.takenMicro).toBe(0)
  expect(await recordOwedReceiveFee(kv, 7, 'dep_1', { code: 'EUR', amount: 100 })).toBe(false)
  expect(sent).toHaveLength(1)
})

test('a fee that does not fit, has no rate, or is refused stays owed and is taken on a later move', async () => {
  reset()
  await recordOwedReceiveFee(kv, 7, 'big', { code: 'EUR', amount: 1000 })
  await recordOwedReceiveFee(kv, 7, 'odd', { code: 'JPY', amount: 1000 })
  // not enough USDC for the $60 fee, and no rate for the yen
  let r = await collectOwedReceiveFees(kv, send, { gid: 7, availableMicro: 10_000_000, rateOf })
  expect(r.takenMicro).toBe(0)
  expect((await owedReceiveFees(kv, 7)).map(o => o.ref).sort()).toEqual(['big', 'odd'])
  // Proxim refuses the transfer: still owed
  r = await collectOwedReceiveFees(kv, async () => { throw new Error('busy') }, { gid: 7, availableMicro: 500_000_000, rateOf })
  expect(r.takenMicro).toBe(0)
  expect((await owedReceiveFees(kv, 7)).map(o => o.ref)).toContain('big')
  // later it is taken
  r = await collectOwedReceiveFees(kv, send, { gid: 7, availableMicro: 500_000_000, rateOf })
  expect(r.paid).toEqual(['big'])
  expect(r.takenMicro).toBe(60_000_000)
  expect((await owedReceiveFees(kv, 7)).map(o => o.ref)).toEqual(['odd'])
})

test('several owed fees are taken oldest first, only as many as the USDC covers', async () => {
  reset()
  await recordOwedReceiveFee(kv, 7, 'a', { code: 'GBP', amount: 80 }) // $100 -> $3
  await new Promise(res => setTimeout(res, 5))
  await recordOwedReceiveFee(kv, 7, 'b', { code: 'EUR', amount: 100 }) // $200 -> $6
  const r = await collectOwedReceiveFees(kv, send, { gid: 7, availableMicro: 5_000_000, rateOf })
  expect(r.paid).toEqual(['a'])
  expect(r.takenMicro).toBe(3_000_000)
  expect((await owedReceiveFees(kv, 7)).map(o => o.ref)).toEqual(['b'])
})
