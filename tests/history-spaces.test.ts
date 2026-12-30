import { expect, test } from 'bun:test'
import { bankActivity } from '../src/lib/bank-activity'
import { buildAccounts } from '../src/components/cards/accounts-model'
import { buildMotion } from '../src/lib/money-motion'
import { onlyActivity } from '../src/lib/scope'
import type { ActivityItem } from '../src/store/appStore'

test('bank rows keep their own currency, and a cancelled or pending one says so', () => {
  const rows = bankActivity([
    { id: 'a', code: 'USD', at: '2026-12-30T10:00:00Z', kind: 'credit', amount: 25, fee: 0, status: 'completed', note: 'Deposit', from: 'Acme' },
    { id: 'b', code: 'EUR', at: '2026-12-30T11:00:00Z', kind: 'debit', amount: 10, fee: 0, status: 'CANCELLED', note: '', from: '' },
    { id: 'c', code: 'NGN', at: '2026-12-30T12:00:00Z', kind: 'credit', amount: 5000, fee: 0, status: 'PENDING', note: '', from: '' },
  ], { USD: 1, EUR: 0.9, NGN: 1500 }, 'business account')
  expect(rows.map(r => [r.status, r.statusLabel])).toEqual([['confirmed', undefined], ['failed', 'Cancelled'], ['pending', undefined]])
  expect(rows[1]).toMatchObject({ sign: '-', fiat: { code: 'EUR', amount: 10 }, chain: 'EUR business account' })
  expect(rows[0].amount).toBe(25)
})

test("each space reads only its own records: personal, business and the agent wallet never mix", () => {
  const mk = (id: string, scope?: ActivityItem['scope'], agent = false): ActivityItem => ({ id, type: 'sent', description: id, amount: 1, sign: '-', timestamp: new Date(), status: 'confirmed', scope, agentInitiated: agent })
  const all = [mk('p', 'personal'), mk('b', 'business'), mk('a', 'agent'), mk('old-agent', undefined, true), mk('old-personal')]
  expect(onlyActivity(all, 'personal').map(i => i.id)).toEqual(['p', 'old-personal'])
  expect(onlyActivity(all, 'business').map(i => i.id)).toEqual(['b'])
  expect(onlyActivity(all, 'agent').map(i => i.id)).toEqual(['a', 'old-agent'])
})

test('account details drop Proxim\'s own labels (account type, rail, id) and keep what a sender needs', () => {
  const [a] = buildAccounts(null, [{ id: 'x', currency: 'USD', bankName: 'Bank', beneficiaryName: 'Ada', accountNumber: '123', routingNumber: '026', extra: [['Account type', 'personal'], ['Account rail', 'global'], ['Bank address', '1 Main St']] } as never])
  const keys = a.rows.map(([k]) => k)
  expect(keys).toContain('Account number')
  expect(keys).toContain('Bank address')
  expect(keys).not.toContain('Account type')
  expect(keys).not.toContain('Account rail')
})

test("Nαn's fee is said when money converts, not before", () => {
  const usd = buildMotion({ conversions: [{ currency: 'USD', amountMajor: 10, status: 'converting', inReview: false, actionNeeded: false }] })
  expect(usd[0].text).toContain('3% fee')
  const ngn = buildMotion({ conversions: [{ currency: 'NGN', amountMajor: 10000, status: 'converting', inReview: false, actionNeeded: false }] })
  expect(ngn[0].text).not.toContain('3%')
})

import { mergeAgentHistory } from '../src/lib/agent-history'
test("the agent wallet's history lists what the wallet really did once, with money in and out", () => {
  const mk = (id: string, sign: '+' | '-', amount: number, at: string, txHash?: string): ActivityItem => ({ id, type: sign === '+' ? 'received' : 'sent', description: id, amount, sign, timestamp: new Date(at), status: 'confirmed', txHash })
  const saved = [mk('paid', '-', 2, '2026-12-30T10:00:00Z', '0xAAA')]
  const chain = [mk('chain-paid', '-', 2, '2026-12-30T10:00:20Z', '0xaaa'), mk('funded', '+', 10, '2026-12-30T09:00:00Z', '0xbbb'), mk('other', '-', 5, '2026-12-30T11:00:00Z', '0xccc')]
  expect(mergeAgentHistory(saved, chain).map(i => i.id)).toEqual(['other', 'paid', 'funded'])
  expect(mergeAgentHistory([], [])).toEqual([])
})
