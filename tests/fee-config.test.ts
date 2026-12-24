import { beforeEach, expect, test } from 'bun:test'
import { bridgeFeeConfig, feeWallet, swapFeeConfig } from '../api/_fee-config'
import { NAN_FEE_WALLET } from '../src/lib/nan-wallet'

const NAMES = ['FEE_WALLET', 'VITE_FEE_WALLET', 'FEE_SWAP_BPS', 'VITE_FEE_SWAP_BPS', 'FEE_BRIDGE_BPS', 'VITE_FEE_BRIDGE_BPS', 'FEE_BRIDGE_MIN_USDC', 'VITE_FEE_BRIDGE_MIN_USDC']
beforeEach(() => { for (const n of NAMES) delete process.env[n] })

test('every server-side fee goes to NAN\'s wallet by default', () => {
  expect(feeWallet()).toBe(NAN_FEE_WALLET)
  expect(swapFeeConfig()).toEqual({ customFee: { percentageBps: 30, recipientAddress: NAN_FEE_WALLET } })
  expect(bridgeFeeConfig('100')).toEqual({ customFee: { value: '0.500000', recipientAddress: NAN_FEE_WALLET } })
})

test('a bad wallet setting falls back to NAN\'s wallet, never to an invalid address', () => {
  process.env.FEE_WALLET = '0x123'
  expect(feeWallet()).toBe(NAN_FEE_WALLET)
})

test('the bridge fee has a floor and a missing amount carries no fee object', () => {
  process.env.FEE_BRIDGE_MIN_USDC = '0.25'
  expect(bridgeFeeConfig(10)).toEqual({ customFee: { value: '0.250000', recipientAddress: NAN_FEE_WALLET } })
  expect(bridgeFeeConfig('0')).toEqual({})
  expect(bridgeFeeConfig('abc')).toEqual({})
})
