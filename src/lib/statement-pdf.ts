/**
 * Account statement as a real PDF. Takes plain data so it is easy to test and
 * never depends on the page that calls it.
 */
import { Pdf, PAGE_W, PAGE_H, fit, type Rgb } from './pdf-lite'

export interface StatementRow { date: string; narration: string; ref: string; deposit: number; withdrawal: number; balance: number }
export interface StatementBalance { label: string; detail: string; value: string }
export interface StatementInput {
  accountName: string
  accountLine2?: string
  address?: string
  periodLabel: string
  dateRange: string
  statementId: string
  printedDate: string
  opening: number
  closing: number
  rows: StatementRow[]
  balances: StatementBalance[]
  /** What the amounts are in. Defaults to USDC. */
  currency?: string
}

const BLUE: Rgb = [22, 119, 255]
const INK: Rgb = [17, 24, 39]
const GREY: Rgb = [107, 114, 128]
const RULE: Rgb = [229, 231, 235]
const TINT: Rgb = [243, 246, 255]
const GREEN: Rgb = [4, 120, 87]
const MX = 40
const RIGHT = PAGE_W - MX

const m2 = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Column layout for the transaction table (x = left edge, or right edge when right: true).
const COLS = {
  date: { x: MX, w: 62 },
  narr: { x: MX + 68, w: 170 },
  ref: { x: MX + 246, w: 98 },
  dep: { x: MX + 410, right: true },
  wd: { x: MX + 468, right: true },
  bal: { x: RIGHT, right: true },
} as const

function tableHeader(pdf: Pdf, y: number) {
  pdf.rect(MX, y - 11, RIGHT - MX, 20, TINT)
  const o = { size: 8, bold: true, color: GREY } as const
  pdf.text(COLS.date.x + 4, y + 2, 'DATE', o)
  pdf.text(COLS.narr.x, y + 2, 'NARRATION', o)
  pdf.text(COLS.ref.x, y + 2, 'REFERENCE', o)
  pdf.text(COLS.dep.x, y + 2, 'DEPOSIT', { ...o, align: 'right' })
  pdf.text(COLS.wd.x, y + 2, 'WITHDRAWAL', { ...o, align: 'right' })
  pdf.text(COLS.bal.x - 4, y + 2, 'BALANCE', { ...o, align: 'right' })
}

export function buildStatementPdf(d: StatementInput): Blob {
  const pdf = new Pdf()

  // Header band
  pdf.rect(0, 0, PAGE_W, 74, BLUE)
  pdf.text(MX, 40, 'Nαn', { size: 22, bold: true, color: [255, 255, 255] })
  pdf.text(MX, 58, 'Powered by Circle and Arc', { size: 9, color: [219, 234, 254] })
  pdf.text(RIGHT, 40, 'Account statement', { size: 14, bold: true, color: [255, 255, 255], align: 'right' })
  pdf.text(RIGHT, 58, d.periodLabel, { size: 9, color: [219, 234, 254], align: 'right' })

  // Account holder and statement details
  let y = 106
  pdf.text(MX, y, fit(d.accountName.toUpperCase(), 13, 300, true), { size: 13, bold: true })
  y += 16
  if (d.accountLine2) { pdf.text(MX, y, fit(d.accountLine2, 9, 300), { size: 9, color: GREY }); y += 13 }
  if (d.address) { pdf.text(MX, y, fit(d.address, 8.5, 330), { size: 8.5, color: GREY }); y += 13 }
  pdf.text(RIGHT, 106, `Statement ID: ${d.statementId}`, { size: 9, color: GREY, align: 'right' })
  pdf.text(RIGHT, 119, `Period: ${d.dateRange}`, { size: 9, color: GREY, align: 'right' })
  pdf.text(RIGHT, 132, `Generated: ${d.printedDate}`, { size: 9, color: GREY, align: 'right' })

  // Summary cards
  y = Math.max(y, 140) + 14
  const deposits = d.rows.reduce((s, r) => s + r.deposit, 0)
  const withdrawals = d.rows.reduce((s, r) => s + r.withdrawal, 0)
  const cards: [string, string][] = [
    ['Opening balance', m2(d.opening)], ['Total deposits', m2(deposits)],
    ['Total withdrawals', m2(withdrawals)], ['Closing balance', m2(d.closing)],
  ]
  const cw = (RIGHT - MX - 18) / 4
  cards.forEach(([label, value], i) => {
    const x = MX + i * (cw + 6)
    pdf.rect(x, y, cw, 52, TINT)
    pdf.text(x + 10, y + 18, label.toUpperCase(), { size: 7, bold: true, color: GREY })
    pdf.text(x + 10, y + 38, value, { size: 13, bold: true, color: i === 1 ? GREEN : INK })
  })
  pdf.text(MX, y + 68, `All amounts in ${d.currency ?? 'USDC'}`, { size: 8, color: GREY })
  y += 92

  // Transactions
  pdf.text(MX, y, 'Transactions', { size: 11, bold: true })
  y += 20
  tableHeader(pdf, y)
  y += 20
  pdf.text(COLS.date.x + 4, y + 3, fit('Opening balance', 8.5, 200, true), { size: 8.5, bold: true })
  pdf.text(COLS.bal.x - 4, y + 3, m2(d.opening), { size: 8.5, bold: true, align: 'right' })
  y += 18
  pdf.line(MX, y - 7, RIGHT, y - 7, RULE)

  if (d.rows.length === 0) {
    pdf.text(PAGE_W / 2, y + 14, 'No transactions in this period', { size: 10, color: GREY, align: 'center' })
    y += 40
  }
  for (const r of d.rows) {
    if (y > PAGE_H - 70) { pdf.addPage(); y = 56; tableHeader(pdf, y); y += 24 }
    pdf.text(COLS.date.x + 4, y, r.date, { size: 8.5 })
    pdf.text(COLS.narr.x, y, fit(r.narration, 8.5, COLS.narr.w), { size: 8.5 })
    pdf.text(COLS.ref.x, y, fit(r.ref, 8, COLS.ref.w), { size: 8, color: GREY })
    if (r.deposit > 0) pdf.text(COLS.dep.x, y, m2(r.deposit), { size: 8.5, color: GREEN, align: 'right' })
    if (r.withdrawal > 0) pdf.text(COLS.wd.x, y, m2(r.withdrawal), { size: 8.5, align: 'right' })
    pdf.text(COLS.bal.x - 4, y, m2(r.balance), { size: 8.5, bold: true, align: 'right' })
    pdf.line(MX, y + 7, RIGHT, y + 7, [243, 244, 246], 0.4)
    y += 19
  }
  if (y > PAGE_H - 70) { pdf.addPage(); y = 56 }
  pdf.rect(MX, y - 8, RIGHT - MX, 22, TINT)
  pdf.text(COLS.date.x + 4, y + 6, 'Closing balance', { size: 9, bold: true })
  pdf.text(COLS.bal.x - 4, y + 6, m2(d.closing), { size: 9, bold: true, align: 'right' })
  y += 40

  // Account balances
  if (d.balances.length) {
    if (y > PAGE_H - 40 - d.balances.length * 20 - 40) { pdf.addPage(); y = 56 }
    pdf.text(MX, y, 'Account balances', { size: 11, bold: true })
    y += 16
    for (const b of d.balances) {
      pdf.text(MX + 4, y, fit(b.label, 9, 170), { size: 9 })
      pdf.text(MX + 190, y, fit(b.detail, 8.5, 220), { size: 8.5, color: GREY })
      pdf.text(RIGHT - 4, y, b.value, { size: 9, bold: true, align: 'right' })
      pdf.line(MX, y + 7, RIGHT, y + 7, [243, 244, 246], 0.4)
      y += 19
    }
  }

  // Footers
  const total = pdf.pageCount
  for (let p = 0; p < total; p++) {
    pdf.text(MX, PAGE_H - 28, 'This statement is for information only. nanarc.xyz', { size: 7.5, color: GREY, page: p })
    pdf.text(RIGHT, PAGE_H - 28, `Page ${p + 1} of ${total}`, { size: 7.5, color: GREY, align: 'right', page: p })
  }
  return pdf.toBlob()
}
