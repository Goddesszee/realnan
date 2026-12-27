/** Profit and loss PDF for the business: money in and out, where it went, invoices and who paid. Text is passed in already formatted. */
import { Pdf, PAGE_W, PAGE_H, fit, type Rgb } from './pdf-lite'

export interface ReportPdfData {
  business: string
  period: string
  moneyIn: string
  moneyOut: string
  net: string
  netNegative: boolean
  /** Spending by category, biggest first. */
  categories: { name: string; amount: string }[]
  invoices: [string, string][]
  payers: [string, string][]
  payees: [string, string][]
  /** Optional planning lines (tax set-aside, runway). */
  planning: [string, string][]
}

const BLUE: Rgb = [18, 89, 245], GREY: Rgb = [107, 114, 128], TINT: Rgb = [243, 246, 255], RED: Rgb = [220, 38, 38], GREEN: Rgb = [21, 155, 89]
const MX = 40, RIGHT = PAGE_W - MX

export function buildBusinessReportPdf(d: ReportPdfData): Blob {
  const pdf = new Pdf()
  pdf.rect(0, 0, PAGE_W, 74, BLUE)
  pdf.text(MX, 40, 'N\u03B1n', { size: 22, bold: true, color: [255, 255, 255] })
  pdf.text(RIGHT, 40, 'Profit and loss', { size: 14, bold: true, color: [255, 255, 255], align: 'right' })
  pdf.text(RIGHT, 58, d.period, { size: 9, color: [219, 234, 254], align: 'right' })
  pdf.text(MX, 106, fit(d.business, 14, 330, true), { size: 14, bold: true })
  pdf.text(MX, 122, `Generated ${new Date().toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' })}`, { size: 9, color: GREY })

  let y = 146
  pdf.rect(MX, y, RIGHT - MX, 70, TINT)
  pdf.text(MX + 12, y + 18, 'NET RESULT', { size: 7.5, bold: true, color: GREY })
  pdf.text(MX + 12, y + 44, `${d.netNegative ? '-' : ''}${d.net}`, { size: 20, bold: true, color: d.netNegative ? RED : GREEN })
  pdf.text(RIGHT - 12, y + 18, 'MONEY IN', { size: 7.5, bold: true, color: GREY, align: 'right' })
  pdf.text(RIGHT - 12, y + 32, d.moneyIn, { size: 11, bold: true, align: 'right' })
  pdf.text(RIGHT - 12, y + 48, 'MONEY OUT', { size: 7.5, bold: true, color: GREY, align: 'right' })
  pdf.text(RIGHT - 12, y + 62, d.moneyOut, { size: 11, bold: true, align: 'right' })
  y += 96

  const room = (h: number) => { if (y + h > PAGE_H - 70) { pdf.addPage(); y = 56 } }
  const section = (title: string, rows: [string, string][], empty: string) => {
    room(40 + Math.max(1, rows.length) * 19)
    pdf.text(MX, y, title.toUpperCase(), { size: 8.5, bold: true, color: BLUE })
    y += 8
    pdf.line(MX, y, RIGHT, y, [229, 231, 235], 0.6)
    y += 16
    if (rows.length === 0) { pdf.text(MX, y, empty, { size: 9, color: GREY }); y += 22; return }
    for (const [k, v] of rows) {
      room(22)
      pdf.text(MX, y, fit(k, 9.5, 340), { size: 9.5 })
      pdf.text(RIGHT, y, v, { size: 9.5, bold: true, align: 'right' })
      y += 19
    }
    y += 10
  }
  section('Where the money went', d.categories.map(c => [c.name, c.amount]), 'No categorised spending in this period.')
  section('Invoices', d.invoices, 'No invoices.')
  section('Biggest payers', d.payers, 'No payments received in this period.')
  section('Biggest payees', d.payees, 'No payments sent in this period.')
  if (d.planning.length) section('Planning', d.planning, '')

  const total = pdf.pageCount
  for (let p = 0; p < total; p++) {
    pdf.text(MX, PAGE_H - 40, 'Confirmed payments recorded in N\u03B1n for this business account. Categories are set by the owner.', { size: 7.5, color: GREY, page: p })
    pdf.text(RIGHT, PAGE_H - 26, `Page ${p + 1} of ${total}`, { size: 7.5, color: GREY, align: 'right', page: p })
  }
  return pdf.toBlob()
}
