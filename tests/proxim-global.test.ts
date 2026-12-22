import { expect, test } from 'bun:test'
import { readGlobalAccount } from '../api/_proxim-global'

test('deposit details are found when Proxim nests them or spells them differently', () => {
  const a = readGlobalAccount({
    id: 'acc_1', currency: 'usd', status: 'active',
    bank: 'NUV', accountHolderName: 'Nan Imperial Limited',
    depositDetails: { account_no: '123456789', abaRoutingNumber: '026073150', bankAddress: '1 Main St, New York' },
  })
  expect(a).toMatchObject({ currency: 'USD', bankName: 'NUV', beneficiaryName: 'Nan Imperial Limited', accountNumber: '123456789', routingNumber: '026073150' })
  expect(a.extra).toEqual([['Bank address', '1 Main St, New York']])
})

test('flat details still work, and ids and statuses are not shown as extra rows', () => {
  const a = readGlobalAccount({ id: 'x', currency: 'GBP', status: 'active', accountNumber: '111', sortCode: '04-00-04', iban: 'GB11AAAA' })
  expect(a).toMatchObject({ accountNumber: '111', sortCode: '04-00-04', iban: 'GB11AAAA' })
  expect(a.extra).toBeUndefined()
})
