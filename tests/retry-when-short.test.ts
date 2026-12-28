import { expect, test } from 'bun:test'
import { readShort, retryWhenShort } from '../src/components/cards/retryWhenShort'

const short = (needed: number, available: number) => new Error(`Insufficient balance. Needed $${needed.toFixed(2)}, available $${available.toFixed(2)}.`)

test('the partner\'s "Needed $X, available $Y" is read, and anything else is not', () => {
  expect(readShort('Insufficient balance. Needed $2.65, available $1.56. Your $2.40 left your wallet')).toEqual({ needed: 2.65, available: 1.56 })
  expect(readShort('Needed $1,002.50, available $2.00')).toEqual({ needed: 1002.5, available: 2 })
  expect(readShort('Wrong PIN')).toBeNull()
  expect(readShort('Needed $1.00, available $5.00')).toBeNull()
})

test('a short account is topped up by exactly what is missing, then the same request is asked again with a new attempt', async () => {
  const sent: number[] = []; let fresh = 0; let calls = 0
  const out = await retryWhenShort(async () => { calls++; if (calls < 3) throw short(2.65, calls === 1 ? 1.56 : 2.0); return 'ok' },
    async s => { sent.push(s) }, { notify: () => undefined, fresh: () => { fresh++ }, pollMs: 0 })
  expect(out).toBe('ok')
  expect(sent).toEqual([1.11])
  expect(calls).toBe(3); expect(fresh).toBe(2)
})

test('when the partner still shows the same balance after the money was sent, it says so and stops', async () => {
  const sent: number[] = []
  await expect(retryWhenShort(async () => { throw short(2.65, 1.56) }, async s => { sent.push(s) }, { notify: () => undefined, fresh: () => undefined, pollMs: 0, maxWaitMs: 5 }))
    .rejects.toThrow(/still shows \$1\.56 after \$1\.11 was sent/)
  expect(sent).toEqual([1.11])
})

test('other refusals pass straight through, and money is never sent for them', async () => {
  const sent: number[] = []
  await expect(retryWhenShort(async () => { throw new Error('Wrong PIN') }, async s => { sent.push(s) }, { notify: () => undefined, fresh: () => undefined })).rejects.toThrow('Wrong PIN')
  expect(sent).toEqual([])
})
