import { expect, test } from 'bun:test'
import { unifiedParts } from '../src/lib/unified-balance'

test('the Unified balance lists USDC, EURC, other tokens, held currencies and money on its way, and they add up', () => {
  const u = unifiedParts({ business: false, walletUsdc: 120.5, walletEurcUsd: 54.3, portfolioTotalUsd: 190.8, movingUsd: 2, arrivingUsd: 10, heldCurrenciesUsd: 300.25, heldCodes: ['GBP', 'EUR'] })
  expect(u.parts.find(p => p.label === 'EURC')?.usd).toBe(54.3)
  expect(u.parts.find(p => p.label === 'Other networks and tokens')?.usd).toBe(16)
  expect(u.parts.find(p => p.label === 'Held in other currencies')?.hint).toBe('GBP, EUR')
  expect(u.total).toBe(503.05)
  expect(u.total).toBe(Math.round(u.parts.reduce((n, p) => n + p.usd, 0) * 100) / 100)
})

test('EURC is counted even when it is the only thing held', () => {
  const u = unifiedParts({ business: false, walletUsdc: 0, walletEurcUsd: 25, portfolioTotalUsd: 25, movingUsd: 0, arrivingUsd: 0, heldCurrenciesUsd: 0 })
  expect(u.total).toBe(25)
})

test('a business has no other-networks line, and nothing negative or unreadable is counted', () => {
  const b = unifiedParts({ business: true, walletUsdc: 10, walletEurcUsd: 5, portfolioTotalUsd: 999, movingUsd: 0, arrivingUsd: 0, heldCurrenciesUsd: 0 })
  expect(b.total).toBe(15)
  const odd = unifiedParts({ business: false, walletUsdc: 10, walletEurcUsd: 0, portfolioTotalUsd: 4, movingUsd: Number.NaN, arrivingUsd: -3 as number, heldCurrenciesUsd: 0 })
  expect(odd.parts.find(p => p.label === 'Other networks and tokens')?.usd).toBe(0)
  expect(odd.parts.find(p => p.label === 'Moving to your wallet')?.usd).toBe(0)
})
