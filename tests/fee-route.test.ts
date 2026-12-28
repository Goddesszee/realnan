import { expect, test } from 'bun:test'
import { chargeFeeFirst, type FeeFirstKv } from '../api/_nan-fee-first'
import { ProximError } from '../api/_proxim'
import { NAN_FEE_WALLET } from '../src/lib/nan-wallet'

function kv(): FeeFirstKv {
  const m = new Map<string, unknown>()
  return {
    get: async <T,>(k: string) => (m.get(k) ?? null) as T | null,
    set: async (k: string, v: unknown, o?: { nx?: boolean }) => { if (o?.nx && m.has(k)) return null; m.set(k, v); return 'OK' },
    del: async (k: string) => { m.delete(k); return 1 },
    incrby: async (k: string, n: number) => { const v = (Number(m.get(k)) || 0) + n; m.set(k, v); return v },
    decrby: async (k: string, n: number) => { const v = (Number(m.get(k)) || 0) - n; m.set(k, v); return v },
  } as unknown as FeeFirstKv
}

test('a fee is sent straight to the fee wallet', async () => {
  const sent: Array<Record<string, unknown>> = []
  await chargeFeeFirst(kv(), async b => { sent.push(b) }, { gid: -5, attempt: 'a1', feeMicro: 600_000, kind: 'card' })
  expect(sent).toHaveLength(1)
  expect(sent[0]).toMatchObject({ fromUserId: -5, toAddress: NAN_FEE_WALLET, amountUsdc: 0.6, autoConvert: true })
  expect(sent[0].toUserId).toBeUndefined()
})

test('if Proxim will not make that external transfer, the fee goes to the partner account for the nightly sweep', async () => {
  const sent: Array<Record<string, unknown>> = []
  await chargeFeeFirst(kv(), async b => {
    sent.push(b)
    if (b.toAddress) throw new ProximError(422, 'amount_too_small', 'External transfers need a larger amount.')
  }, { gid: -5, attempt: 'a2', feeMicro: 30_000, kind: 'card' })
  expect(sent.map(b => b.toAddress ?? b.toUserId)).toEqual([NAN_FEE_WALLET, 'me'])
})

test('a shortfall is never retried another way and stops the payment', async () => {
  const sent: Array<Record<string, unknown>> = []
  await expect(chargeFeeFirst(kv(), async b => { sent.push(b); throw new ProximError(400, 'insufficient_balance', 'Insufficient balance') }, { gid: -5, attempt: 'a3', feeMicro: 600_000, kind: 'card' })).rejects.toThrow()
  expect(sent).toHaveLength(1)
})
