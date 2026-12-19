import { describe, expect, test } from 'bun:test'
import { buildStatementPdf } from '../src/lib/statement-pdf'
import { Pdf, fit, pdfSafe, textWidth } from '../src/lib/pdf-lite'

const sample = (n: number) => ({
  accountName: 'Zara ₦ Test', accountLine2: 'zara@example.com', address: '0xCF81a5B4D6b205b6ba805b418388e388513eF9C2',
  periodLabel: 'This month', dateRange: '2026-12-01 to 2026-12-31', statementId: 'NAN-TEST', printedDate: '19/12/2026',
  opening: 10, closing: 10 + n,
  rows: Array.from({ length: n }, (_, i) => ({ date: '19/12/2026', narration: `Payment (test) number ${i} \\ ok`, ref: '0xabcdef12…123456', deposit: 1, withdrawal: 0, balance: 11 + i })),
  balances: [{ label: 'Main Wallet', detail: '0xCF81a5… · Arc', value: '10.00 USDC' }],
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
    const pdf = new Pdf(); pdf.text(10, 10, 'Hello (world)')
    const s = await text(pdf.toBlob())
    const xrefAt = Number(/startxref\n(\d+)/.exec(s)?.[1])
    expect(s.slice(xrefAt, xrefAt + 4)).toBe('xref')
    const entries = [...s.slice(xrefAt).matchAll(/(\d{10}) 00000 n/g)].map(m => Number(m[1]))
    entries.forEach((off, i) => expect(s.slice(off, off + String(i + 1).length + 6)).toBe(`${i + 1} 0 obj`))
  })
})

describe('statement pdf', () => {
  test('is a PDF with every row', async () => {
    const s = await text(buildStatementPdf(sample(5)))
    expect(s.startsWith('%PDF-1.4')).toBe(true)
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true)
    expect((s.match(/Payment/g) ?? []).length).toBe(5)
  })
  test('long statements spill onto more pages', async () => {
    const s = await text(buildStatementPdf(sample(120)))
    const pages = Number(/\/Count (\d+)/.exec(s)?.[1])
    expect(pages).toBeGreaterThan(2)
    expect(s).toContain(`Page ${pages} of ${pages}`)
  })
  test('empty period still produces a document', async () => {
    const s = await text(buildStatementPdf(sample(0)))
    expect(s).toContain('No transactions in this period')
  })
})
