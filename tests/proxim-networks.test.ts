import { expect, test } from 'bun:test'
import { NAN_NETWORK_FEE_BPS, bridgeFee, chainNames, nanBridgeFee, partnerBridgeFee, parseDepositInfo, validAddress, withdrawRef } from '../src/lib/proxim-networks'

test('reads network names from several shapes and falls back to the documented list', () => {
  expect(chainNames(['Base', 'arbitrum'], ['X'])).toEqual(['Base', 'Arbitrum'])
  expect(chainNames({ chains: [{ name: 'Optimism' }, { chain: 'Polygon' }] }, ['X'])).toEqual(['Optimism', 'Polygon'])
  expect(chainNames(null, ['Base'])).toEqual(['Base'])
  expect(chainNames({ chains: [{}] }, ['Base'])).toEqual(['Base'])
})

test('finds the deposit addresses and ignores anything malformed', () => {
  const evm = '0x4b78a99268f7d983411b0e5192b45100a738491c'
  const out = parseDepositInfo({ addresses: { addresses: { arc: evm, solana: '8F3bNqm8e734tXpG82bM9rC1zP5qK93h12aBsJ83dKL4', near: 'abc.near' } }, evm: { depositAddress: evm }, chains: ['Base', 'Ethereum'] })
  expect(out).toMatchObject({ evm, near: 'abc.near', evmChains: ['Base', 'Ethereum'] })
  expect(out.solana.length).toBeGreaterThan(30)
  expect(parseDepositInfo({ addresses: { solana: 'not valid!' } }).solana).toBe('')
  expect(parseDepositInfo(null).evm).toBe('')
})

test('checks addresses per network and works out the withdrawal fee', () => {
  expect(validAddress('Base', '0x742d35Cc6634C0532925a3b844Bc454e4438f44e')).toBe(true)
  expect(validAddress('Base', '8F3bNqm8e734tXpG82bM9rC1zP5qK93h12aBsJ83dKL4')).toBe(false)
  expect(validAddress('Solana', '8F3bNqm8e734tXpG82bM9rC1zP5qK93h12aBsJ83dKL4')).toBe(true)
  expect(partnerBridgeFee('Base', 100)).toBe(0.5)
  expect(nanBridgeFee('Base', 100)).toBe(0.5)
  expect(bridgeFee('Base', 100)).toBe(1)
  expect(nanBridgeFee('Arc', 100)).toBe(0)
  expect(bridgeFee('Arc', 100)).toBe(0)
  expect(withdrawRef({ success: true, txHash: '0xabc' })).toBe('0xabc')
  expect(withdrawRef({ bridge: { id: 'br_1' } })).toBe('br_1')
})

test('Nαn network fee matches the rate the server sends to Proxim', async () => {
  const { NETWORK_FEE_BPS, networkFeeMicro } = await import('../api/_nan-fees')
  expect(NAN_NETWORK_FEE_BPS).toBe(NETWORK_FEE_BPS)
  expect(networkFeeMicro(100)).toBe(500_000)
  expect(networkFeeMicro(0.5)).toBe(10_000)
  expect(networkFeeMicro(0)).toBe(0)
  // the screen's fee and the server's fee agree (to the cent) for ordinary amounts
  for (const a of [1, 10, 37.5, 250, 1000]) expect(nanBridgeFee('Base', a)).toBeCloseTo(networkFeeMicro(a) / 1e6, 2)
})
