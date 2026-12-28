import { describe, expect, test } from 'bun:test'
import { INTL_FEE_BPS, NAIRA_FEE_CAP_NGN, intlFee, intlMarkupBps, nairaFee, nairaMarkupBps, withMarkup } from '../api/_nan-fees'
import { ProximError } from '../api/_proxim'
import { intlFee as uiIntlFee, nairaFeeNgn } from '../src/lib/nan-fees'


describe('naira fee', () => {
  test('is 0.6% of the amount', () => {
    expect(nairaFee(50_000)).toBe(300)
    expect(nairaFeeNgn(50_000)).toBe(300)
  })
  test('never passes 1,000 naira', () => {
    expect(nairaFee(10_000_000)).toBe(NAIRA_FEE_CAP_NGN)
    expect(nairaFeeNgn(10_000_000)).toBe(NAIRA_FEE_CAP_NGN)
    expect(nairaFee(2_500_000)).toBe(15_000)
  })
  test('markup is 60 bps for small amounts and shrinks for big ones so the fee stays at the cap', () => {
    expect(nairaMarkupBps(50_000)).toBe(60)
    expect(nairaMarkupBps(1_000_000)).toBe(60)
    expect(nairaMarkupBps(5_000_000)).toBe(30)
    expect((nairaMarkupBps(500_000) / 10_000) * 500_000).toBeLessThanOrEqual(NAIRA_FEE_CAP_NGN)
  })
  test('is zero for no amount', () => {
    expect(nairaMarkupBps(0)).toBe(0)
    expect(nairaFee(NaN)).toBe(0)
  })
})

describe('other currencies', () => {
  test('3% fee and 300 bps markup', () => {
    expect(intlFee(100)).toBe(3)
    expect(uiIntlFee(100)).toBe(3)
    expect(intlMarkupBps()).toBe(INTL_FEE_BPS)
  })
})

describe('fees cannot be switched off', () => {
  test('NAN_FEES=off changes nothing', () => {
    process.env.NAN_FEES = 'off'
    try {
      expect(nairaMarkupBps(50_000)).toBe(60)
      expect(intlMarkupBps()).toBe(300)
      expect(nairaFee(50_000)).toBe(300)
    } finally { delete process.env.NAN_FEES }
  })
})

describe('withMarkup', () => {
  test('never sends the request again without the fee: a refused markup stops the payment', async () => {
    const seen: Array<[number | undefined, string]> = []
    const out = withMarkup(60, async (bps, sfx) => {
      seen.push([bps, sfx])
      throw new ProximError(403, 'markup_not_allowed', 'markupBps is not allowed for this key')
    })
    await expect(out).rejects.toMatchObject({ status: 400, code: 'nan_fee_unavailable' })
    expect(seen).toEqual([[60, '']])
  })
  test('does not retry other failures', async () => {
    let n = 0
    await expect(withMarkup(60, async () => { n++; throw new ProximError(401, 'wrong_pin', 'PIN') })).rejects.toThrow()
    expect(n).toBe(1)
  })
  test('sends nothing extra when there is no markup', async () => {
    expect(await withMarkup(0, async (bps) => bps)).toBeUndefined()
  })
})
