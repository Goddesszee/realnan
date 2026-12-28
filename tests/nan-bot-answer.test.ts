import { afterEach, beforeEach, expect, test } from 'bun:test'
import { countCardHolders } from '../api/_card-stats'
import { intentOf } from '../api/_nan-bot-answer'

// A tiny stand-in for Redis that knows scan, mget, get and set.
function fakeKv(rows: Record<string, unknown>) {
  const mem = new Map<string, unknown>()
  return {
    scan: async (_c: string | number, o: { match: string }) => ['0', Object.keys(rows).filter(k => k.startsWith(o.match.replace('*', '')))] as [string, string[]],
    mget: async <T,>(...keys: string[]) => keys.map(k => rows[k] ?? null) as T,
    get: async (k: string) => mem.get(k) ?? null,
    set: async (k: string, v: string) => { mem.set(k, v); return 'OK' },
  }
}
const A = '0x' + 'a'.repeat(40), B = '0x' + 'b'.repeat(40), C = '0x' + 'c'.repeat(40)
const realEnv = process.env.PROXIM_API_KEY
beforeEach(() => { process.env.PROXIM_API_KEY = 'prx_live_abc123' })
afterEach(() => { if (realEnv === undefined) delete process.env.PROXIM_API_KEY; else process.env.PROXIM_API_KEY = realEnv })

test('people with a card are counted once, whichever account holds the card; sandbox and rate-limit keys are ignored', async () => {
  const kv = fakeKv({
    [`proxim:cust:live:${A}`]: JSON.stringify({ cardIds: ['c1', 'c2'] }),
    [`proxim:cust:live:${A}:business`]: JSON.stringify({ cardIds: ['c3'] }),
    [`proxim:cust:live:${B}`]: JSON.stringify({ cardIds: [] }),
    [`proxim:cust:live:${C}:business`]: { meCardIds: ['m1'] },
    [`proxim:cust:test:${B}`]: JSON.stringify({ cardIds: ['t1'] }),
    'proxim:cust:rl:something': '3',
  })
  const s = await countCardHolders(kv as never, { fresh: true })
  expect(s).toMatchObject({ holders: 2, personalHolders: 1, businessHolders: 2, cards: 4, customers: 3, businessAccounts: 2 })
  // The second ask is answered from the five-minute memory.
  expect((await countCardHolders(kv as never)).holders).toBe(2)
})

test('questions in plain words are matched to what NAN BOT can read', () => {
  expect(intentOf('how many users have cards?')).toBe('cards')
  expect(intentOf('how many people signed up today')).toBe('users')
  expect(intentOf('did anything fail today?')).toBe('errors')
  expect(intentOf('how much moved today')).toBe('volume')
  expect(intentOf('give me an update on everything')).toBe('summary')
  expect(intentOf('is the network slow')).toBe('network')
  expect(intentOf('any support tickets open')).toBe('support')
  expect(intentOf('what is nan')).toBe('about')
  expect(intentOf('was there a large transfer')).toBe('money')
  expect(intentOf('purple monkey dishwasher')).toBeNull()
})
