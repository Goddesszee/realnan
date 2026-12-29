import { describe, expect, test } from 'bun:test'
import { buildReceiptHtml } from '../src/lib/receipt'

const base = { amount: '12.50', sign: '-' as const, status: 'confirmed', timestamp: '2026-12-19T10:00:00Z', txHash: '0xabcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789' }

describe('receipt html', () => {
  test('shows the amount, token and a Completed badge for a confirmed payment', () => {
    const html = buildReceiptHtml({ ...base, token: 'USDC' })
    expect(html).toContain('12.50')
    expect(html).toContain('USDC')
    expect(html).toContain('Completed')
  })

  test('pending and failed payments are labelled honestly', () => {
    expect(buildReceiptHtml({ ...base, status: 'pending' })).toContain('Pending')
    expect(buildReceiptHtml({ ...base, status: 'failed' })).toContain('Failed')
  })

  test('outgoing payments show the receiver, incoming show the sender', () => {
    const out = buildReceiptHtml({ ...base, sign: '-', counterparty: '0xAAA', sender: '0xBBB' })
    expect(out).toContain('Receiver')
    expect(out).toContain('0xAAA')
    const inc = buildReceiptHtml({ ...base, sign: '+', counterparty: '0xAAA' })
    expect(inc).toContain('Sender')
  })

  test('links the transaction to the Arc explorer by default', () => {
    expect(buildReceiptHtml(base)).toContain('https://explorer.arc.io/tx/0xabcdef')
  })

  test('has a NAN reference code', () => {
    expect(buildReceiptHtml(base)).toMatch(/NAN-[0-9A-Z]{4}-[0-9A-Z]{4}/)
  })
})

describe('receipt design', () => {
  test('carries the Nαn watermark and the tagline, and has no blue header block', () => {
    const html = buildReceiptHtml({ ...base, token: 'USDC' })
    expect(html).toContain('Borderless payment')
    expect(html).toContain('aria-hidden="true"')
    expect(html).not.toContain('background:#1259F5;display:flex')
  })
  test('the reference is the same on screen and in the picture, and differs between receipts', async () => {
    const { receiptReference } = await import('../src/lib/receipt-image')
    const a = receiptReference({ timestamp: '2026-12-19T10:00:00Z' })
    expect(a).toMatch(/^NAN-[0-9A-Z]{4}-[0-9A-Z]{4}$/)
    expect(receiptReference({ timestamp: '2026-12-19T10:00:00Z' })).toBe(a)
    expect(receiptReference({ timestamp: '2026-12-19T10:00:01Z' })).not.toBe(a)
    expect(buildReceiptHtml(base)).toContain(receiptReference(base))
  })
  test('detail rows given by the caller replace the usual wallet rows', async () => {
    const { receiptFields } = await import('../src/lib/receipt-image')
    expect(receiptFields({ ...base, rows: [{ label: 'Bank', value: 'GTBank' }] }).rows).toEqual([{ label: 'Bank', value: 'GTBank' }])
  })
})

describe('receipt amount and content', () => {
  test('an amount reads as money: two decimals, never a long tail', async () => {
    const { moneyText } = await import('../src/lib/receipt-image')
    expect(moneyText('7.016604137136862')).toBe('7.02')
    expect(moneyText(12.5)).toBe('12.50')
    expect(moneyText('1250')).toBe('1,250.00')
    expect(moneyText('0.004')).toBe('0.004')
    expect(moneyText('0')).toBe('0.00')
    // a figure that carries a currency sign is not touched
    expect(moneyText('₦5,000.00')).toBe('₦5,000.00')
  })
  test('the receipt shows the tidy amount, in the picture fields and the page', async () => {
    const { receiptFields } = await import('../src/lib/receipt-image')
    const r = { ...base, sign: '+' as const, amount: '7.016604137136862' }
    expect(receiptFields(r).amount).toBe('7.02')
    expect(receiptFields(r).narrative).toBe('Received 7.02 USDC')
    expect(buildReceiptHtml(r)).toContain('7.02')
    expect(buildReceiptHtml(r)).not.toContain('7.016604')
  })
  test('a receipt is proof of a payment: it never carries "other ways to pay" bank details', () => {
    expect(buildReceiptHtml({ ...base, sign: '+' as const })).not.toMatch(/other ways to pay/i)
  })
})
