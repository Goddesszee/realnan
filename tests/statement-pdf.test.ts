import { describe, expect, test } from 'bun:test'
import { buildStatementPdf, type StatementInput } from '../src/lib/statement-pdf'
import { buildStatementData, type StatementRecord } from '../src/lib/statement-data'
import { Pdf, fit, pdfSafe, textWidth } from '../src/lib/pdf-lite'

const at = new Date('2026-12-25T19:03:26')
const sample = (n: number, kind: 'personal' | 'business' = 'personal'): StatementInput => ({
  kind, accountName: 'Zara ₦ Test', details: [{ label: 'Email', value: 'zara@example.com' }, { label: 'Wallet address (Arc)', value: '0xCF81a5B4D6b205b6ba805b418388e388513eF9C2' }],
  dateRange: '25 Nov 2026 to 25 Dec 2026', statementId: 'NAN-TEST', generatedAt: at,
  accounts: [{ currency: 'USDC', opening: 10, moneyIn: n, moneyOut: 0, closing: 10 + n }, { currency: 'NGN', opening: 2.27, moneyIn: 0, moneyOut: 0, closing: 2.27 }],
  rows: Array.from({ length: n }, (_, i) => ({ at, narration: `Payment (test) number ${i} \\ ok`, counterparty: 'Acme Ltd', ref: '0xabcdef12…123456', currency: 'USDC', deposit: 1, withdrawal: 0, balance: 11 + i })),
  balances: [{ label: 'Agent Wallet', detail: '0xCF81a5…', value: '10.00 USDC' }],
})

async function text(blob: Blob) { return new TextDecoder('latin1').decode(await blob.arrayBuffer()) }

describe('pdf-lite', () => {
  test('makes text safe for the PDF font', () => {
    expect(pdfSafe('a…b')).toBe('a...b')
    expect(pdfSafe('₦5')).toBe('NGN 5')
    expect(pdfSafe('日本')).toBe('??')
  })
  test('fit shortens long text to the width', () => {
    const t = fit('A very long narration that cannot fit in a small column', 9, 80)
    expect(textWidth(t, 9)).toBeLessThanOrEqual(80)
    expect(t.endsWith('...')).toBe(true)
  })
  test('xref offsets point at the objects', async () => {
    const pdf = new Pdf(); pdf.text(10, 10, 'Hello (world)'); pdf.logo(10, 10, 40, [18, 89, 245], { alpha: 0.06 })
    const s = await text(pdf.toBlob())
    const xrefAt = Number(/startxref\n(\d+)/.exec(s)?.[1])
    expect(s.slice(xrefAt, xrefAt + 4)).toBe('xref')
    const entries = [...s.slice(xrefAt).matchAll(/(\d{10}) 00000 n/g)].map(m => Number(m[1]))
    entries.forEach((off, i) => expect(s.slice(off, off + String(i + 1).length + 6)).toBe(`${i + 1} 0 obj`))
  })
  test('the logo is drawn as vector shapes, filled with the even-odd rule for the alpha, and can be see-through', async () => {
    const pdf = new Pdf(); pdf.logo(0, 0, 100, [18, 89, 245], { alpha: 0.06 })
    const s = await text(pdf.toBlob())
    expect(s).toContain('f*')
    expect(s).toContain('/ExtGState')
    expect(s).toContain('/ca 0.06')
  })
})

describe('statement pdf', () => {
  test('is a PDF with every row, for a person', async () => {
    const s = await text(buildStatementPdf(sample(5)))
    expect(s.startsWith('%PDF-1.4')).toBe(true)
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true)
    expect((s.match(/Payment/g) ?? []).length).toBe(5)
    expect(s).toContain('Personal statement')
    expect(s).toContain('Account name')
    expect(s).not.toContain('Authorised signatory')
  })
  test('a business statement is its own layout: business name, activity strip and a signature line', async () => {
    const s = await text(buildStatementPdf({ ...sample(3, 'business'), accountName: 'Acme Ltd', details: [{ label: 'Account type', value: 'Business account' }] }))
    expect(s).toContain('Business statement')
    expect(s).toContain('Business name')
    expect(s).toContain('PAYMENTS RECEIVED')
    expect(s).toContain('Authorised signatory')
    expect(s).not.toContain('Other balances')
  })
  test('every page carries the faint logo behind the content', async () => {
    const s = await text(buildStatementPdf(sample(120)))
    const pages = Number(/\/Count (\d+)/.exec(s)?.[1])
    expect(pages).toBeGreaterThan(2)
    expect((s.match(/q \/GS\d gs 0\.07 0\.35 0\.96 rg [\d.]+ [\d.]+ m/g) ?? []).length).toBe(pages)
    expect(s).toContain(`Page ${pages} of ${pages}`)
  })
  test('shows an opening, money in, money out and closing line for each currency', async () => {
    const s = await text(buildStatementPdf(sample(2)))
    expect(s).toContain('Opening balance')
    expect(s).toContain('Closing balance')
    expect(s).toContain('NGN 2.27')
    expect(s).toContain('USDC 12.00')
  })
  test('empty period still produces a document', async () => {
    const s = await text(buildStatementPdf(sample(0)))
    expect(s).toContain('No transactions in this period')
  })
})

describe('statement figures', () => {
  const rec = (date: string, sign: '+' | '-', amount: number, status = 'confirmed', currency = 'USDC'): StatementRecord => ({ date, currency, sign, amount, description: 'x', ref: '', counterparty: '', status })
  const from = new Date('2026-12-01T00:00:00Z'), to = new Date('2026-12-20T23:59:59Z')

  test('opening, in, out and closing add up, and the closing is the balance at the END of the period', () => {
    // Balance now is 100. After the period: +10 on the 22nd. In the period: +50 on the 5th and -20 on the 9th.
    const d = buildStatementData([rec('2026-12-05T10:00:00Z', '+', 50), rec('2026-12-09T10:00:00Z', '-', 20), rec('2026-12-22T10:00:00Z', '+', 10), rec('2026-11-20T10:00:00Z', '+', 5)], from, to, { USDC: 100 })
    expect(d.accounts).toEqual([{ currency: 'USDC', opening: 60, moneyIn: 50, moneyOut: 20, closing: 90 }])
    expect(d.rows.map(r => r.balance)).toEqual([110, 90])
  })
  test('failed and pending records move no money, so they are left out', () => {
    const d = buildStatementData([rec('2026-12-05T10:00:00Z', '+', 50), rec('2026-12-06T10:00:00Z', '+', 99, 'failed'), rec('2026-12-07T10:00:00Z', '-', 30, 'pending')], from, to, { USDC: 50 })
    expect(d.rows.length).toBe(1)
    expect(d.accounts[0]).toMatchObject({ opening: 0, moneyIn: 50, moneyOut: 0, closing: 50 })
  })
  test('each currency is worked out on its own, and one whose balance is unknown is named, never invented', () => {
    const d = buildStatementData([rec('2026-12-05T10:00:00Z', '+', 5000, 'confirmed', 'NGN'), rec('2026-12-05T10:00:00Z', '+', 7, 'confirmed', 'EUR')], from, to, { USDC: 1, NGN: 5002.27, EUR: undefined })
    expect(d.accounts.map(a => a.currency)).toEqual(['NGN', 'USDC'])
    expect(d.accounts.find(a => a.currency === 'NGN')).toMatchObject({ opening: 2.27, closing: 5002.27 })
    expect(d.unknown).toEqual(['EUR'])
  })
})
