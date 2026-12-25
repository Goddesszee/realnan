import { expect, test } from 'bun:test'
import { chargeFeeFirst, creditFeeBack, type FeeFirstKv } from '../api/_nan-fee-first'
import { readFeeTotals, recordFee } from '../api/_fee-ledger'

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
  }
  return kv as unknown as FeeFirstKv & { mget: (...k: string[]) => Promise<unknown[]> }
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
