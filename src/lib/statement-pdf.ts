/**
 * Nαn account statement as a real PDF, in two layouts: one for a person ("Personal statement") and one for a business ("Business statement").
 * Takes plain data so it is easy to test and never depends on the page that calls it.
 * Clean white pages in Nαn blue, the Nαn logo as a faint watermark on every page, an account summary per currency, then the transactions.
 */
import { Pdf, PAGE_W, PAGE_H, fit, textWidth, type Rgb } from './pdf-lite'

export type StatementKind = 'personal' | 'business'

export interface StatementAccountSummary { currency: string; opening: number; moneyIn: number; moneyOut: number; closing: number }
export interface StatementRow {
  at: Date
  narration: string
  /** The other side of the payment: a name or an address. Shown under the description on a business statement. */
  counterparty: string
  ref: string
  currency: string
  deposit: number
  withdrawal: number
  /** The account's balance after this row, in its own currency. */
  balance: number
}
export interface StatementBalance { label: string; detail: string; value: string }
export interface StatementDetail { label: string; value: string }

export interface StatementInput {
  kind: StatementKind
  /** The person's name, or the company's registered name. */
  accountName: string
  /** Extra facts shown under the name: email, wallet address, account type. Two to a line. */
  details: StatementDetail[]
  /** "25 Nov 2026 to 25 Dec 2026" */
  dateRange: string
  statementId: string
  generatedAt: Date
  accounts: StatementAccountSummary[]
  rows: StatementRow[]
  /** Other balances held outside the statement's accounts (personal only), such as the agent wallet. */
  balances?: StatementBalance[]
  /** Currencies that had activity but no known balance yet, so they are not on the statement. */
  omitted?: string[]
}

// Nαn colours: the electric blue of the logo, a deep navy for values, soft blue tints for bands.
const BLUE: Rgb = [18, 89, 245]
const NAVY: Rgb = [10, 28, 86]
const INK: Rgb = [17, 24, 39]
const GREY: Rgb = [107, 114, 128]
const RULE: Rgb = [214, 222, 240]
const TINT: Rgb = [232, 240, 255]
const PILL: Rgb = [240, 242, 247]
const GREEN: Rgb = [4, 120, 87]
const MX = 36
const RIGHT = PAGE_W - MX
const BAND = 0.045

const m2 = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money = (code: string, n: number) => `${code} ${m2(n)}`
const day = (d: Date) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
const stamp = (d: Date) => `${day(d)}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`

const LABEL = { personal: 'Personal statement', business: 'Business statement' } as const

/** The Nαn logo, the statement's name box and the blue edge at the top of a page. `full` is the first page's larger header. */
function pageHeader(pdf: Pdf, kind: StatementKind, full: boolean) {
  pdf.rect(0, 0, PAGE_W, 5, BLUE)
  if (full) {
    pdf.logo(MX, 30, 36, BLUE)
    pdf.rect(RIGHT - 176, 32, 176, 34, TINT)
    pdf.text(RIGHT - 88, 53, LABEL[kind], { size: 11.5, bold: true, color: BLUE, align: 'center' })
  } else {
    pdf.logo(MX, 22, 24, BLUE)
    pdf.rect(RIGHT - 132, 24, 132, 24, TINT)
    pdf.text(RIGHT - 66, 40, LABEL[kind], { size: 9.5, bold: true, color: BLUE, align: 'center' })
  }
}

// Transaction table columns (x is the left edge, or the right edge when `right`).
const C = {
  date: { x: MX + 4 },
  desc: { x: MX + 62, w: 150 },
  ref: { x: MX + 218, w: 70 },
  ccy: { x: MX + 294 },
  inn: { right: MX + 372 },
  out: { right: MX + 446 },
  bal: { right: RIGHT - 4 },
} as const

function txHeader(pdf: Pdf, y: number) {
  const o = { size: 8, bold: true, color: BLUE } as const
  pdf.text(C.date.x, y, 'Date', o)
  pdf.text(C.desc.x, y, 'Description', o)
  pdf.text(C.ref.x, y, 'Reference', o)
  pdf.text(C.ccy.x, y, 'Currency', o)
  pdf.text(C.inn.right, y, 'Money in', { ...o, align: 'right' })
  pdf.text(C.out.right, y, 'Money out', { ...o, align: 'right' })
  pdf.text(C.bal.right, y, 'Balance', { ...o, align: 'right' })
  pdf.line(MX, y + 6, RIGHT, y + 6, INK, 0.7)
}

export function buildStatementPdf(d: StatementInput): Blob {
  const pdf = new Pdf()
  const business = d.kind === 'business'
  const bottom = PAGE_H - 64
  pageHeader(pdf, d.kind, true)

  // "Generated on ..." pill
  const gen = `Generated on ${stamp(d.generatedAt)}`
  pdf.rect(MX, 86, textWidth(gen, 8.5) + 20, 20, PILL)
  pdf.text(MX + 10, 99.5, gen, { size: 8.5, color: GREY })

  // Who it is for, the period, and the other facts, two to a line
  let y = 136
  const cell = (x: number, yy: number, label: string, value: string, w: number, size = 11) => {
    pdf.text(x, yy, label, { size: 8.5, color: GREY })
    pdf.text(x, yy + 15, fit(value, size, w, true), { size, bold: true, color: NAVY })
  }
  const COL2 = MX + 292
  cell(MX, y, business ? 'Business name' : 'Account name', d.accountName, 270, 12)
  cell(COL2, y, 'Period', d.dateRange, 230, 12)
  y += 42
  // Short facts go two to a line; a long one (a wallet address) gets a line to itself.
  const facts: StatementDetail[] = [...d.details, { label: 'Statement ID', value: d.statementId }]
  const short = facts.filter(f => f.value.length <= 32)
  const long = facts.filter(f => f.value.length > 32)
  for (let i = 0; i < short.length; i += 2) {
    cell(MX, y, short[i].label, short[i].value, 270, 10)
    if (short[i + 1]) cell(COL2, y, short[i + 1].label, short[i + 1].value, 230, 10)
    y += 38
  }
  for (const f of long) { cell(MX, y, f.label, f.value, RIGHT - MX, 10); y += 38 }

  // Account summary: one line per currency
  y += 8
  pdf.text(MX, y, 'Account summary', { size: 12, bold: true, color: BLUE })
  y += 18
  const SUM = { cur: MX + 4, open: MX + 176, inn: MX + 296, out: MX + 416, close: RIGHT - 4 }
  const sh = { size: 8.5, bold: true, color: BLUE } as const
  pdf.text(SUM.cur, y, 'Currency', sh)
  pdf.text(SUM.open, y, 'Opening balance', { ...sh, align: 'right' })
  pdf.text(SUM.inn, y, 'Money in', { ...sh, align: 'right' })
  pdf.text(SUM.out, y, 'Money out', { ...sh, align: 'right' })
  pdf.text(SUM.close, y, 'Closing balance', { ...sh, align: 'right' })
  pdf.line(MX, y + 6, RIGHT, y + 6, INK, 0.7)
  y += 8
  if (d.accounts.length === 0) {
    pdf.text(MX + 4, y + 20, 'There are no accounts to show yet.', { size: 9, color: GREY })
    y += 34
  }
  d.accounts.forEach((a, i) => {
    if (y + 26 > bottom) { pdf.addPage(); pageHeader(pdf, d.kind, false); y = 70 }
    if (i % 2 === 0) pdf.rect(MX, y, RIGHT - MX, 26, BLUE, { alpha: BAND })
    const ty = y + 17
    pdf.text(SUM.cur, ty, a.currency, { size: 9, color: GREY })
    pdf.text(SUM.open, ty, money(a.currency, a.opening), { size: 9, align: 'right' })
    pdf.text(SUM.inn, ty, money(a.currency, a.moneyIn), { size: 9, align: 'right', color: a.moneyIn > 0 ? GREEN : INK })
    pdf.text(SUM.out, ty, money(a.currency, a.moneyOut), { size: 9, align: 'right' })
    pdf.text(SUM.close, ty, money(a.currency, a.closing), { size: 9, bold: true, align: 'right', color: NAVY })
    y += 26
  })
  pdf.line(MX, y, RIGHT, y, RULE, 0.6)
  y += 14
  pdf.text(MX, y, 'Pending and failed transactions are not shown. Every amount is in the currency of its own account.', { size: 7.5, color: GREY })
  if (d.omitted?.length) { y += 11; pdf.text(MX, y, `Not shown, balance not available yet: ${d.omitted.join(', ')}.`, { size: 7.5, color: GREY }) }
  y += 22

  // Business: a short activity strip
  if (business) {
    const received = d.rows.filter(r => r.deposit > 0).length
    const sent = d.rows.filter(r => r.withdrawal > 0).length
    const tiles: [string, string][] = [['Payments received', String(received)], ['Payments sent', String(sent)], ['Transactions', String(d.rows.length)]]
    const tw = (RIGHT - MX - 16) / 3
    tiles.forEach(([label, value], i) => {
      const x = MX + i * (tw + 8)
      pdf.rect(x, y, tw, 48, BLUE, { alpha: BAND })
      pdf.text(x + 12, y + 17, label.toUpperCase(), { size: 7, bold: true, color: GREY })
      pdf.text(x + 12, y + 38, value, { size: 15, bold: true, color: NAVY })
    })
    y += 70
  }

  // Personal: other balances held elsewhere in the app
  if (!business && d.balances?.length) {
    if (y + 40 + d.balances.length * 22 > bottom) { pdf.addPage(); pageHeader(pdf, d.kind, false); y = 70 }
    pdf.text(MX, y, 'Other balances', { size: 12, bold: true, color: BLUE })
    y += 12
    d.balances.forEach((b, i) => {
      if (i % 2 === 0) pdf.rect(MX, y, RIGHT - MX, 22, BLUE, { alpha: BAND })
      pdf.text(MX + 4, y + 15, fit(b.label, 9, 160), { size: 9 })
      pdf.text(MX + 176, y + 15, fit(b.detail, 8.5, 220), { size: 8.5, color: GREY })
      pdf.text(RIGHT - 4, y + 15, b.value, { size: 9, bold: true, align: 'right', color: NAVY })
      y += 22
    })
    y += 22
  }

  // Transactions
  const rowH = business ? 30 : 22
  if (y + 60 + rowH > bottom) { pdf.addPage(); pageHeader(pdf, d.kind, false); y = 70 }
  pdf.text(MX, y, 'Transactions', { size: 12, bold: true, color: BLUE })
  y += 20
  txHeader(pdf, y)
  y += 8
  if (d.rows.length === 0) {
    pdf.text(PAGE_W / 2, y + 28, 'No transactions in this period', { size: 10, color: GREY, align: 'center' })
    y += 56
  }
  d.rows.forEach((r, i) => {
    if (y + rowH > bottom) { pdf.addPage(); pageHeader(pdf, d.kind, false); y = 74; txHeader(pdf, y); y += 8 }
    if (i % 2 === 0) pdf.rect(MX, y, RIGHT - MX, rowH, BLUE, { alpha: BAND })
    const ty = business ? y + 13 : y + 14.5
    pdf.text(C.date.x, ty, day(r.at), { size: 8, color: GREY })
    pdf.text(C.desc.x, ty, fit(r.narration, 8.5, C.desc.w), { size: 8.5 })
    if (business && r.counterparty) pdf.text(C.desc.x, ty + 11, fit(r.counterparty, 7.5, C.desc.w), { size: 7.5, color: GREY })
    pdf.text(C.ref.x, ty, fit(r.ref || '-', 7.5, C.ref.w), { size: 7.5, color: GREY })
    pdf.text(C.ccy.x, ty, r.currency, { size: 8, color: GREY })
    if (r.deposit > 0) pdf.text(C.inn.right, ty, m2(r.deposit), { size: 8.5, color: GREEN, align: 'right' })
    if (r.withdrawal > 0) pdf.text(C.out.right, ty, m2(r.withdrawal), { size: 8.5, align: 'right' })
    pdf.text(C.bal.right, ty, m2(r.balance), { size: 8.5, bold: true, align: 'right', color: NAVY })
    y += rowH
  })
  pdf.line(MX, y, RIGHT, y, RULE, 0.6)
  y += 20
  pdf.text(PAGE_W / 2, y, 'End of statement', { size: 8, color: GREY, align: 'center' })
  y += 26

  // Business: signature lines for the books
  if (business) {
    if (y + 80 > bottom) { pdf.addPage(); pageHeader(pdf, d.kind, false); y = 74 }
    y += 30
    pdf.line(MX, y, MX + 220, y, INK, 0.6)
    pdf.line(COL2, y, COL2 + 150, y, INK, 0.6)
    pdf.text(MX, y + 12, 'Authorised signatory', { size: 8, color: GREY })
    pdf.text(COL2, y + 12, 'Date', { size: 8, color: GREY })
    pdf.text(MX, y + 32, 'Prepared from your Nαn business account records for bookkeeping and tax use.', { size: 7.5, color: GREY })
  }

  // On every page: the faint logo behind the content, the footer and the page number
  const total = pdf.pageCount
  const year = d.generatedAt.getFullYear()
  const wmH = 250
  const wmW = (wmH * 1112) / 645
  for (let p = 0; p < total; p++) {
    pdf.logo((PAGE_W - wmW) / 2, (PAGE_H - wmH) / 2 + 10, wmH, BLUE, { alpha: 0.05, behind: true, page: p })
    pdf.line(MX, PAGE_H - 46, RIGHT, PAGE_H - 46, RULE, 0.6, p)
    pdf.text(MX, PAGE_H - 32, `\u00A9 ${year} N\u03B1n. All rights reserved.`, { size: 7.5, color: GREY, page: p })
    pdf.text(MX, PAGE_H - 21, 'This statement is for information only. nanarc.xyz', { size: 7.5, color: BLUE, page: p })
    pdf.text(RIGHT, PAGE_H - 32, `Page ${p + 1} of ${total}`, { size: 7.5, color: GREY, align: 'right', page: p })
  }
  return pdf.toBlob()
}
