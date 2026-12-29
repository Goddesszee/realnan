import { expect, test } from 'bun:test'
import { chargeFeeFirst, creditFeeBack, requestFingerprint, type FeeFirstKv } from '../api/_nan-fee-first'
import { readFeeLog, readFeeTotals, recordFee } from '../api/_fee-ledger'

// A small in-memory stand-in for Redis with just what the fee code uses.
function fakeKv() {
  const m = new Map<string, unknown>()
  const kv = {
    get: async (k: string) => m.get(k) ?? null,
    set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && m.has(k)) return null; m.set(k, v); return 'OK' },
    del: async (k: string) => { m.delete(k); return 1 },
    incrby: async (k: string, n: number) => { const v = (Number(m.get(k)) || 0) + n; m.set(k, v); return v },
    decrby: async (k: string, n: number) => { const v = (Number(m.get(k)) || 0) - n; m.set(k, v); return v },
    mget: async (...keys: string[]) => keys.map(k => m.get(k) ?? null),
    lpush: async (k: string, ...v: string[]) => { const l = (m.get(k) as string[] | undefined) ?? []; l.unshift(...v); m.set(k, l); return l.length },
    ltrim: async (k: string, a: number, b: number) => { m.set(k, ((m.get(k) as string[]) ?? []).slice(a, b + 1)) },
    lrange: async (k: string, a: number, b: number) => ((m.get(k) as string[]) ?? []).slice(a, b + 1),
  }
  return kv as unknown as FeeFirstKv & { mget: (...k: string[]) => Promise<unknown[]>; lpush: (k: string, ...v: string[]) => Promise<number>; ltrim: (k: string, a: number, b: number) => Promise<unknown>; lrange: (k: string, a: number, b: number) => Promise<unknown[]> }
}

test('a fee taken first is counted once per attempt, by kind, and taken off again when the payout is refused', async () => {
  const kv = fakeKv()
  const send = async () => ({ ok: true })
  await chargeFeeFirst(kv, send, { gid: 7, attempt: 'a1', feeMicro: 2_000_000, kind: 'intl' })
  await chargeFeeFirst(kv, send, { gid: 7, attempt: 'a1', feeMicro: 2_000_000, kind: 'intl' }) // the same attempt again: no second fee
  await chargeFeeFirst(kv, send, { gid: 7, attempt: 'n1', feeMicro: 500_000, kind: 'naira_first' })
  let t = await readFeeTotals(kv)
  expect(t.intl.today).toBe(2); expect(t.intl.count30).toBe(1)
  expect(t.naira_first.today).toBe(0.5)
  await creditFeeBack(kv, 7, 'a1')
  t = await readFeeTotals(kv)
  expect(t.intl.today).toBe(0); expect(t.intl.count30).toBe(0)
  expect(t.naira_first.d30).toBe(0.5)
})

test('recording a fee never throws, even with no storage', async () => {
  await recordFee(null, 'card', 1_000_000)
  await recordFee({ incrby: async () => { throw new Error('down') } }, 'card', 1_000_000)
})

test('fees stay visible for a year and every one is listed with its reference, newest first', async () => {
  const kv = fakeKv()
  await recordFee(kv, 'naira_markup', 4_100, 'order_1')
  await recordFee(kv, 'card', 2_000_000, '0xabc')
  const t = await readFeeTotals(kv)
  expect(t.naira_markup.d365).toBeCloseTo(0.0041, 6); expect(t.naira_markup.count365).toBe(1)
  expect(t.card.d90).toBe(2)
  const log = await readFeeLog(kv)
  expect(log.map(e => e.ref)).toEqual(['0xabc', 'order_1'])
})

test('a paid attempt id cannot be reused for a different payout to skip its fee', async () => {
  const kv = fakeKv()
  let sent = 0
  const send = async () => { sent++; return { ok: true } }
  const small = requestFingerprint('USD', 100, { iban: 'A' })
  await chargeFeeFirst(kv, send, { gid: 9, attempt: 'r1', feeMicro: 3_000_000, kind: 'intl', fingerprint: small })
  // The same payout again is one fee.
  await chargeFeeFirst(kv, send, { gid: 9, attempt: 'r1', feeMicro: 3_000_000, kind: 'intl', fingerprint: small })
  expect(sent).toBe(1)
  // A bigger payout or another recipient under the same id is refused, and nothing more is charged or counted.
  await expect(chargeFeeFirst(kv, send, { gid: 9, attempt: 'r1', feeMicro: 30_000_000, kind: 'intl', fingerprint: requestFingerprint('USD', 1000, { iban: 'A' }) })).rejects.toThrow()
  await expect(chargeFeeFirst(kv, send, { gid: 9, attempt: 'r1', feeMicro: 3_000_000, kind: 'intl', fingerprint: requestFingerprint('USD', 100, { iban: 'B' }) })).rejects.toThrow()
  expect(sent).toBe(1)
})

test('each kind of fee has its own line: opening and monthly account fees, deposits and payouts are never added together', async () => {
  const kv = fakeKv()
  await recordFee(kv, 'acct_open', 1_000_000, '0xopen')
  await recordFee(kv, 'acct_monthly', 2_500_000, 'month_1')
  await recordFee(kv, 'naira_deposit', 40_000, 'dep_1')
  await recordFee(kv, 'naira_markup', 60_000, 'pay_1')
  await recordFee(kv, 'card', 300_000, '0xcard')
  const t = await readFeeTotals(kv)
  expect(t.acct_open.today).toBe(1)
  expect(t.acct_monthly.today).toBe(2.5)
  expect(t.acct.today).toBe(0)
  expect(t.naira_deposit.today).toBeCloseTo(0.04, 6)
  expect(t.naira_markup.today).toBeCloseTo(0.06, 6)
  expect(t.card.today).toBeCloseTo(0.3, 6)
})

test('the last 14 days are kept per kind for the bar chart, oldest first, and today is the last bar', async () => {
  const kv = fakeKv()
  await recordFee(kv, 'card', 2_000_000, '0xa')
  await recordFee(kv, 'card', 1_000_000, '0xb', undefined, Date.now() - 3 * 86_400_000)
  const t = await readFeeTotals(kv)
  expect(t.card.daily).toHaveLength(14)
  expect(t.card.daily[13]).toBe(2)
  expect(t.card.daily[10]).toBe(1)
  expect(t.card.countToday).toBe(1)
})
