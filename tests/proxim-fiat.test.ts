import { expect, test } from 'bun:test'
import { mergeProxFiat } from '../src/lib/proxim-fiat'

test('pockets win, a currency they miss is filled from the accounts, and the naira account counts once', () => {
  expect(mergeProxFiat({ USD: 10 }, { USD: 99, GBP: 4 }, undefined)).toEqual({ USD: 10, GBP: 4 })
  // The naira account holds N5,000 and Proxim's pockets do not list it: it is counted.
  expect(mergeProxFiat({ USD: 10 }, {}, 5000)).toEqual({ USD: 10, NGN: 5000 })
  // Proxim lists the naira pocket: the account's own figure is not added on top.
  expect(mergeProxFiat({ NGN: 5000 }, { NGN: 5000 }, 5000)).toEqual({ NGN: 5000 })
  // Zero and broken figures are dropped.
  expect(mergeProxFiat({ EUR: 0 }, { KES: Number.NaN }, 0)).toEqual({})
})
