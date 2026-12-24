import { expect, test } from 'bun:test'
import { BUSINESS_WALLET_REF, findBusinessWallet } from '../api/_business-wallet'

const personal = { id: 'w-personal', address: '0xAAA', blockchain: 'ARC', state: 'LIVE' }
const business = { id: 'w-biz', address: '0xBBB', blockchain: 'ARC', state: 'LIVE', refId: BUSINESS_WALLET_REF }

test('the business wallet is the Arc wallet made with the business reference, in any order', () => {
  expect(findBusinessWallet([personal, business])).toEqual({ walletId: 'w-biz', address: '0xBBB' })
  expect(findBusinessWallet([business, personal])).toEqual({ walletId: 'w-biz', address: '0xBBB' })
})

test('the personal wallet is never taken for the business wallet', () => {
  expect(findBusinessWallet([personal])).toBeNull()
  expect(findBusinessWallet([])).toBeNull()
  expect(findBusinessWallet([{ ...personal, name: 'Nαn Business' }])).toBeNull()
})

test('a business-reference wallet on another chain or one that is not live is ignored', () => {
  expect(findBusinessWallet([{ ...business, blockchain: 'ETH' }])).toBeNull()
  expect(findBusinessWallet([{ ...business, state: 'FROZEN' }])).toBeNull()
  expect(findBusinessWallet([{ ...business, address: undefined }])).toBeNull()
  expect(findBusinessWallet([{ ...business, blockchain: 'ARC-TESTNET' }])).toEqual({ walletId: 'w-biz', address: '0xBBB' })
})
