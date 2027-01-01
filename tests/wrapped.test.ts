import { describe, expect, test } from 'bun:test'
import { computeWrapped, personaFor, wrappedOpen, fmtUsd } from '../src/lib/wrapped'
import type { ActivityItem } from '../src/store/appStore'

let n = 0
const act = (p: Partial<ActivityItem>): ActivityItem => ({ id: `a${n++}`, type: 'sent', description: 'Lunch', amount: 10, sign: '-', timestamp: new Date(2026, 5, 10, 13), status: 'confirmed', ...p })
const recv = (p: Partial<ActivityItem> = {}) => act({ type: 'received', sign: '+', ...p })

describe('wrapped', () => {
  test('a person with no payments gets an empty year, never made-up figures', () => {
    const w = computeWrapped([])
    expect(w.count).toBe(0)
    expect(w.volume).toBe(0)
    expect(w.busiestMonth).toBeNull()
    expect(w.biggest).toBeNull()
    expect(w.topPerson).toBeNull()
    expect(w.persona.id).toBe('starter')
  })

  test('counts only this year, personal, completed payments', () => {
    const w = computeWrapped([
      act({}),
      recv({ amount: 40 }),
      act({ timestamp: new Date(2025, 11, 31, 23, 59) }),
      act({ timestamp: new Date(2027, 0, 1, 0, 1) }),
      act({ status: 'pending' }),
      act({ status: 'failed' }),
      act({ scope: 'business' }),
      act({ agentInitiated: true }),
      act({ amount: 0 }),
    ])
    expect(w.count).toBe(2)
    expect(w.sentTotal).toBe(10)
    expect(w.receivedTotal).toBe(40)
    expect(w.volume).toBe(50)
  })

  test('finds the busiest month and the biggest payment', () => {
    const w = computeWrapped([
      act({ timestamp: new Date(2026, 2, 1) }),
      act({ timestamp: new Date(2026, 2, 5) }),
      recv({ timestamp: new Date(2026, 7, 5), amount: 300, description: 'Rent back' }),
    ])
    expect(w.busiestMonth).toBe(2)
    expect(w.months[2].count).toBe(2)
    expect(w.biggest?.amount).toBe(300)
    expect(w.biggest?.sign).toBe('+')
    expect(w.biggest?.description).toBe('Rent back')
  })

  test('top person needs at least two payments and ignores letter case', () => {
    const one = computeWrapped([act({ counterparty: '0xAB' }), act({ counterparty: '0xCD' })])
    expect(one.topPerson).toBeNull()
    const two = computeWrapped([act({ counterparty: '0xAB' }), recv({ counterparty: '0xab', amount: 5 }), act({ counterparty: '0xCD' })])
    expect(two.topPerson).toMatchObject({ key: '0xab', count: 2, total: 15 })
  })

  test('streak counts consecutive calendar days, across a month end', () => {
    const w = computeWrapped([
      act({ timestamp: new Date(2026, 0, 30, 9) }),
      act({ timestamp: new Date(2026, 0, 31, 22) }),
      act({ timestamp: new Date(2026, 1, 1, 0, 30) }),
      act({ timestamp: new Date(2026, 1, 1, 18) }),
      act({ timestamp: new Date(2026, 1, 5, 9) }),
    ])
    expect(w.streak).toBe(3)
    expect(w.activeDays).toBe(4)
  })

  test('habits appear only once there is enough to say', () => {
    expect(computeWrapped([act({}), act({})]).weekday).toBeNull()
    const w = computeWrapped([
      act({ timestamp: new Date(2026, 5, 1, 8) }),
      act({ timestamp: new Date(2026, 5, 8, 9) }),
      act({ timestamp: new Date(2026, 5, 9, 9) }),
    ])
    expect(w.weekday).toBe(1)
    expect(w.dayPart).toBe('morning')
  })

  test('personas follow what the person actually did', () => {
    expect(personaFor({ count: 1, sentTotal: 5, receivedTotal: 0, networkMoves: 0 })).toBe('starter')
    expect(personaFor({ count: 10, sentTotal: 500, receivedTotal: 100, networkMoves: 0 })).toBe('giver')
    expect(personaFor({ count: 10, sentTotal: 100, receivedTotal: 500, networkMoves: 0 })).toBe('magnet')
    expect(personaFor({ count: 10, sentTotal: 100, receivedTotal: 120, networkMoves: 0 })).toBe('balanced')
    expect(personaFor({ count: 6, sentTotal: 100, receivedTotal: 500, networkMoves: 4 })).toBe('explorer')
  })

  test('bridges and swaps are counted as moves, not payments', () => {
    const w = computeWrapped([act({ type: 'bridge', sign: '+' }), act({ type: 'swap' }), act({})])
    expect(w.count).toBe(1)
    expect(w.networkMoves).toBe(2)
  })

  test('on offer from December to the end of March', () => {
    expect(wrappedOpen(new Date(2026, 10, 30).getTime())).toBe(false)
    expect(wrappedOpen(new Date(2026, 11, 1).getTime())).toBe(true)
    expect(wrappedOpen(new Date(2027, 0, 1).getTime())).toBe(true)
    expect(wrappedOpen(new Date(2027, 2, 31).getTime())).toBe(true)
    expect(wrappedOpen(new Date(2027, 3, 1).getTime())).toBe(false)
  })

  test('money is shown in whole dollars from a thousand up', () => {
    expect(fmtUsd(12.5)).toBe('$12.50')
    expect(fmtUsd(12345.67)).toBe('$12,346')
  })
})
