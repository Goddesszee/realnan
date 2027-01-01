import { afterEach, expect, mock, test } from 'bun:test'
import { missingFeatures, keyFeatures, REQUIRED_PROXIM_FEATURES, whyForbidden } from '../api/_proxim'

test('the features Proxim lists for the key are read under either name, and "all" covers everything', () => {
  expect(keyFeatures({ scopes: ['wallets', 'onramp'] })).toEqual(['wallets', 'onramp'])
  expect(keyFeatures({ key: { features: [{ id: 'wallets' }, { id: 'bridge' }] } })).toEqual(['wallets', 'bridge'])
  expect(keyFeatures({})).toBeNull()
  expect(missingFeatures({ scopes: ['all'] })).toEqual([])
  expect(missingFeatures({ features: [...REQUIRED_PROXIM_FEATURES] })).toEqual([])
  expect(missingFeatures({ features: ['onramp', 'offramp', 'global_payouts', 'virtual_cards'] })).toEqual(['wallets', 'transfers', 'bridge', 'crypto_deposits'])
  // when Proxim does not say, nothing is claimed
  expect(missingFeatures({ environment: 'live' })).toBeNull()
})

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch; delete process.env.PROXIM_API_KEY })

test('the partner balance is remembered briefly, and a refused key is not asked again for a few minutes', async () => {
  mock.module('../api/_redis', () => ({ getRedis: () => null, REDIS_NOT_CONFIGURED: {} }))
  process.env.PROXIM_API_KEY = 'prx_live_abc123'
  const { partnerBalance, forgetPartnerBalance } = await import('../api/_fees-wallet')
  const urls: string[] = []
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } })
  globalThis.fetch = (async (url: string) => {
    urls.push(String(url))
    if (String(url).endsWith('/accounts/me')) return json({ success: true, arcUsdc: 12.5, fiatBalances: [] })
    return json({ success: false, code: 'feature_forbidden', error: "Feature 'wallets' is not enabled" }, 403)
  }) as unknown as typeof fetch
  forgetPartnerBalance()
  expect((await partnerBalance(5)).usdc).toBe(12.5)
  expect((await partnerBalance(5)).usdc).toBe(12.5)
  expect(urls.length).toBe(1)
  // the own-account read has no figure: the wallet read is tried, is refused, and the refusal is remembered
  forgetPartnerBalance()
  globalThis.fetch = (async (url: string) => { urls.push(String(url)); return String(url).endsWith('/accounts/me') ? json({ success: true }) : json({ success: false, code: 'feature_forbidden', error: 'no' }, 403) }) as unknown as typeof fetch
  urls.length = 0
  await expect(partnerBalance(6)).rejects.toThrow()
  await expect(partnerBalance(6)).rejects.toThrow()
  expect(urls.length).toBe(2)
})

test('a list with no customer in it, refused: the missing key feature is named', () => {
  const me = { scopes: ['wallets', 'transfers', 'onramp', 'offramp', 'virtual_cards', 'bridge', 'crypto_deposits'], compliance: { tier: 'global', globalEnabled: true } }
  expect(whyForbidden(me)).toBe('the key lacks: global_payouts')
})

test('a list with no customer in it, refused: a developer account below the global tier is named', () => {
  expect(whyForbidden({ scopes: ['all'], compliance: { tier: 'naira_only', globalEnabled: false } })).toContain('tier "naira_only"')
})

test('when the key and tier are fine, the allowlist and expiry are the next thing to look at', () => {
  expect(whyForbidden({ scopes: ['all'], compliance: { tier: 'global', globalEnabled: true } })).toContain('allowlist')
})
