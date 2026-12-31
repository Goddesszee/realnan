import { afterEach, expect, test } from 'bun:test'
import { DEFAULT_PARTNER_FEES, markupWarning, parsePartnerFees, partnerFeeText, partnerFees, resetPartnerFees } from '../api/_proxim-fees'
import { checkRecipient, readRiskReply, riskBody } from '../api/_proxim-risk'
import { PROXIM_EVENTS, isKnownEvent, touchesAccount } from '../api/_proxim-webhook'

/** The shape of Proxim's live GET /fees schedule (30 Dec 2026), cut down to the parts read. */
const LIVE = {
  rails: [
    { id: 'naira_offramp', proximFee: '0.50% (₦50–₦500 cap)', bps: 50, capNgn: 500 },
    { id: 'global_payouts', proximFee: 'Partner rail fee + 0.60% (min $0.50)', bps: 60, minUsd: 0.5 },
    { id: 'virtual_cards', reusableIssueUsd: 1.25, disposableIssueUsd: 0, loadBps: 75, loadMinUsd: 0.25 },
    { id: 'checkout', bps: 75, capNgn: 1500, capUsd: 15 },
    { id: 'bridge', proximFee: '$0.35 + 0.15%', flatUsd: 0.35, bps: 15 },
    { id: 'savings', proximFee: '10% of realized yield profit' },
  ],
  developerMarkup: { enabled: true, minBps: 0, maxBps: 500 },
  monthlyGlobalVaBilling: { rates: { USD: { amount: 2 }, EUR: { amount: 2 }, GBP: { amount: 2 }, CAD: { amount: 2 }, AED: { amount: 10 }, NGN: { amount: 0 } } },
}

test("Proxim's live schedule is read into typed prices", () => {
  const f = parsePartnerFees(LIVE)
  expect(f.nairaPayout).toEqual({ bps: 50, minNgn: 50, capNgn: 500 })
  expect(f.globalPayout).toEqual({ bps: 60, minUsd: 0.5 })
  expect(f.cards).toEqual({ reusableIssueUsd: 1.25, disposableIssueUsd: 0, loadBps: 75, loadMinUsd: 0.25 })
  expect(f.checkout).toEqual({ bps: 75, capNgn: 1500, capUsd: 15 })
  expect(f.bridge).toEqual({ flatUsd: 0.35, bps: 15 })
  expect(f.savingsYieldBps).toBe(1000)
  expect(f.markup).toEqual({ minBps: 0, maxBps: 500 })
  expect(f.monthly.AED).toBe(10)
})

test('a changed price is followed, and a bad or missing field keeps the built-in value', () => {
  const changed = parsePartnerFees({ rails: [{ id: 'bridge', flatUsd: 0.5, bps: 20 }, { id: 'global_payouts', bps: 'x', minUsd: -1 }, { id: 'savings', proximFee: '12% of realized yield' }], developerMarkup: { maxBps: 300 } })
  expect(changed.bridge).toEqual({ flatUsd: 0.5, bps: 20 })
  expect(changed.globalPayout).toEqual(DEFAULT_PARTNER_FEES.globalPayout)
  expect(changed.savingsYieldBps).toBe(1200)
  expect(changed.markup.maxBps).toBe(300)
  expect(parsePartnerFees(null)).toEqual(DEFAULT_PARTNER_FEES)
  expect(parsePartnerFees({ rails: 'nope' })).toEqual(DEFAULT_PARTNER_FEES)
  // the built-in copy is not changed by reading
  expect(DEFAULT_PARTNER_FEES.bridge).toEqual({ flatUsd: 0.35, bps: 15 })
})

test('the admin sentence names every Proxim rail and says Nαn fees are separate', () => {
  const t = partnerFeeText(parsePartnerFees(LIVE))
  expect(t).toContain('0.50% (at most ₦500, at least ₦50) on naira payouts')
  expect(t).toContain('partner rail fee + 0.60% (at least $0.50)')
  expect(t).toContain('$1.25 to make a reusable card ($0.00 single use) plus 0.75% per load (at least $0.25)')
  expect(t).toContain('0.75% on checkout and payment links (at most ₦1,500 or $15)')
  expect(t).toContain('$0.35 + 0.15% on cross-chain withdrawals')
  expect(t).toContain('10% of realized yield on savings')
  expect(t).toContain('(USD $2, EUR €2, GBP £2, CAD CA$2, AED 10)')
  expect(t).toContain('AED 10')
  expect(t).not.toContain('NGN 0')
  expect(t).toContain('and a monthly charge')
})

test("the owner is warned when Proxim's markup range is below what Nαn adds", () => {
  expect(markupWarning(parsePartnerFees(LIVE), 300)).toBeNull()
  const low = parsePartnerFees({ developerMarkup: { maxBps: 200 } })
  expect(markupWarning(low, 300)).toContain('at most 2%')
})

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch; resetPartnerFees(); delete process.env.PROXIM_API_KEY })

test('the schedule is read once and kept; when it cannot be read the built-in prices are used', async () => {
  let calls = 0
  globalThis.fetch = (async () => { calls++; return new Response(JSON.stringify({ success: true, schedule: { ...LIVE, rails: [{ id: 'bridge', flatUsd: 0.4, bps: 15 }] } }), { status: 200 }) }) as unknown as typeof fetch
  const a = await partnerFees(); const b = await partnerFees()
  expect(a.live).toBe(true)
  expect(a.fees.bridge.flatUsd).toBe(0.4)
  expect(b.fees).toBe(a.fees)
  expect(calls).toBe(1)

  resetPartnerFees()
  globalThis.fetch = (async () => { throw new Error('offline') }) as unknown as typeof fetch
  const c = await partnerFees()
  expect(c.live).toBe(false)
  expect(c.fees).toEqual(DEFAULT_PARTNER_FEES)
})

test('a fraud-shield reply is read defensively: unknown shapes are "not checked", never "safe"', () => {
  expect(readRiskReply(null)).toEqual({ checked: false, flagged: false })
  expect(readRiskReply({ success: true })).toEqual({ checked: false, flagged: false })
  expect(readRiskReply({ success: true, flagged: false, reportCount: 0 })).toMatchObject({ checked: true, flagged: false, level: 'low' })
  const bad = readRiskReply({ success: true, riskLevel: 'HIGH' })
  expect(bad).toMatchObject({ checked: true, flagged: true, level: 'high' })
  expect(bad.message).toContain('reported for fraud')
  expect(readRiskReply({ result: { reports: [{}, {}] } })).toMatchObject({ flagged: true, level: 'medium', reports: 2 })
  expect(readRiskReply({ safe: false })).toMatchObject({ flagged: true, level: 'high' })
})

test('the shield sends only the fields of the recipient type, and never blocks when it fails', async () => {
  expect(riskBody({ type: 'bank', bankCode: '058', accountNumber: '0123456789', accountName: 'Ada' })).toEqual({ type: 'bank', bankCode: '058', accountNumber: '0123456789', accountName: 'Ada' })
  expect(riskBody({ type: 'crypto', address: '0xabc', chain: 'Base' })).toEqual({ type: 'crypto', address: '0xabc', chain: 'Base' })
  expect(riskBody({ type: 'email', email: 'a@b.co' })).toEqual({ type: 'email', email: 'a@b.co' })
  // no key: not checked
  expect(await checkRecipient({ type: 'email', email: 'a@b.co' })).toEqual({ checked: false, flagged: false })
  process.env.PROXIM_API_KEY = 'prx_test_abc123'
  let sent: unknown
  globalThis.fetch = (async (_u: string, init?: RequestInit) => { sent = JSON.parse(String(init?.body)); return new Response(JSON.stringify({ success: true, flagged: true }), { status: 200, headers: { 'content-type': 'application/json' } }) }) as unknown as typeof fetch
  expect((await checkRecipient({ type: 'email', email: 'a@b.co' })).flagged).toBe(true)
  expect(sent).toEqual({ type: 'email', email: 'a@b.co' })
  globalThis.fetch = (async () => new Response('{"success":false,"error":"down"}', { status: 503, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch
  expect(await checkRecipient({ type: 'email', email: 'a@b.co' })).toEqual({ checked: false, flagged: false })
})

test("every event on Proxim's webhooks page is known, and each account event refreshes the screens", () => {
  expect(new Set(PROXIM_EVENTS).size).toBe(PROXIM_EVENTS.length)
  for (const e of ['deposit.completed', 'deposit.conversion_updated', 'withdrawal.updated', 'kyc.naira.liveness_updated', 'rfi.expired', 'card.deleted', 'checkout.session.cancelled', 'capital.payout_completed', 'invoice.paid', 'account.ready']) {
    expect(isKnownEvent(e)).toBe(true)
    expect(touchesAccount(e)).toBe(true)
  }
  expect(isKnownEvent('developer.ping')).toBe(true)
  expect(touchesAccount('developer.ping')).toBe(false)
  expect(isKnownEvent('something.new')).toBe(false)
})

test('the volume tier is read: Starter prices, the held-naira payout rate and what the next tier needs', async () => {
  const { parsePartnerFees, partnerFeeText } = await import('../api/_proxim-fees')
  const f = parsePartnerFees({
    rails: [{ id: 'global_payouts', bps: 75, minUsd: 0.4 }, { id: 'virtual_cards', reusableIssueUsd: 1.5, disposableIssueUsd: 0, loadBps: 75, loadMinUsd: 0.25 }],
    volumeTier: { id: 'starter', label: 'Starter (25% off retail)', discountPct: 25, nextTierThresholdUsd: 5000, remainingToScaleUsd: 5000, trailing30dVolumeUsd: 0, heldFiatNairaBps: 38, heldFiatNairaMinNgn: 35, heldFiatNairaCapNgn: 375, globalPayoutBps: 75, globalPayoutMinUsd: 0.4, virtualCardIssueUsd: 1.5, cardLoadBps: 75, cardLoadMinUsd: 0.25 },
  })
  expect(f.globalPayout).toEqual({ bps: 75, minUsd: 0.4 })
  expect(f.cards.reusableIssueUsd).toBe(1.5)
  expect(f.heldNairaPayout).toEqual({ bps: 38, minNgn: 35, capNgn: 375 })
  expect(f.tier).toMatchObject({ id: 'starter', discountPct: 25, remainingToNextUsd: 5000 })
  const text = partnerFeeText(f)
  expect(text).toContain('Tier: Starter (25% off retail). $5,000 more in 30-day volume unlocks the next tier.')
  expect(text).toContain('0.75% (at least $0.40)')
  // A schedule with no tier keeps the built-in Starter prices.
  expect(parsePartnerFees({ rails: [] }).tier.id).toBe('starter')
})
