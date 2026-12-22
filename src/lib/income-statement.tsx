/**
 * Income statement: a clean, printable summary of payments recorded in NAN.
 * Useful as proof of income. It lists what NAN has on record, nothing more.
 */
import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { toast } from 'sonner'
import type { Invoice } from '../store/appStore'
import { Pdf, PAGE_W, PAGE_H, fit, type Rgb } from './pdf-lite'
import { saveFile, shareFile } from './files'

export type StatementPeriod = 'month' | 'last-month' | 'year' | 'all'

const F = "'DM Sans', -apple-system, sans-serif"
const money = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const day = (d: Date) => d.toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' })

interface Row { date: Date; number: string; customer: string; amount: number; currency: string; tx?: string }

export function periodRange(p: StatementPeriod, now = new Date()): { from: Date; to: Date; label: string } {
  const y = now.getFullYear(), m = now.getMonth()
  if (p === 'month') return { from: new Date(y, m, 1), to: new Date(y, m + 1, 1), label: now.toLocaleDateString('en', { month: 'long', year: 'numeric' }) }
  if (p === 'last-month') { const f = new Date(y, m - 1, 1); return { from: f, to: new Date(y, m, 1), label: f.toLocaleDateString('en', { month: 'long', year: 'numeric' }) } }
  if (p === 'year') return { from: new Date(y, 0, 1), to: new Date(y + 1, 0, 1), label: String(y) }
  return { from: new Date(1970, 0, 1), to: new Date(9999, 0, 1), label: 'All time' }
}

/** Every payment received on the given invoices within the period. */
export function collectPayments(invoices: Invoice[], from: Date, to: Date): Row[] {
  const rows: Row[] = []
  for (const inv of invoices) {
    if (inv.status === 'cancelled' || inv.status === 'draft') continue
    const entries = inv.payments ?? []
    if (entries.length) {
      for (const p of entries) {
        const d = new Date(p.date)
        if (Number.isFinite(d.getTime()) && d >= from && d < to && p.amount > 0)
          rows.push({ date: d, number: inv.number, customer: inv.customerName, amount: p.amount, currency: inv.currency, tx: p.txHash })
      }
    } else if (inv.amountPaid > 0) {
      const d = new Date(inv.updatedAt || inv.createdAt)
      if (Number.isFinite(d.getTime()) && d >= from && d < to)
        rows.push({ date: d, number: inv.number, customer: inv.customerName, amount: inv.amountPaid, currency: inv.currency })
    }
  }
  return rows.sort((a, b) => a.date.getTime() - b.date.getTime())
}

export function buildIncomeStatementPdf(invoices: Invoice[], period: StatementPeriod): { blob: Blob; count: number } {
  const { from, to, label } = periodRange(period)
  const rows = collectPayments(invoices, from, to)
  const latest = [...invoices].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0]
  const business = latest?.businessName || 'NAN user'
  const totals = new Map<string, number>()
  rows.forEach(r => totals.set(r.currency, (totals.get(r.currency) ?? 0) + r.amount))

  const BLUE: Rgb = [22, 119, 255], GREY: Rgb = [107, 114, 128], TINT: Rgb = [243, 246, 255]
  const MX = 40, RIGHT = PAGE_W - MX
  const pdf = new Pdf()
  pdf.rect(0, 0, PAGE_W, 74, BLUE)
  pdf.text(MX, 40, 'NAN', { size: 22, bold: true, color: [255, 255, 255] })
  pdf.text(RIGHT, 40, 'Income statement', { size: 14, bold: true, color: [255, 255, 255], align: 'right' })
  pdf.text(RIGHT, 58, label, { size: 9, color: [219, 234, 254], align: 'right' })
  pdf.text(MX, 106, fit(business, 14, 330, true), { size: 14, bold: true })
  pdf.text(MX, 122, `Period: ${label}   Generated ${day(new Date())}`, { size: 9, color: GREY })

  let y = 146
  pdf.rect(MX, y, RIGHT - MX, 24 + Math.max(1, totals.size) * 22, TINT)
  pdf.text(MX + 12, y + 18, 'TOTAL RECEIVED', { size: 7.5, bold: true, color: GREY })
  let ty = y + 40
  if (totals.size === 0) { pdf.text(MX + 12, ty, '0.00', { size: 15, bold: true }); ty += 22 }
  totals.forEach((v, c) => { pdf.text(MX + 12, ty, `${money(v)} ${c}`, { size: 15, bold: true }); ty += 22 })
  y = ty + 4
  pdf.text(MX + 12, y - 2, `${rows.length} payment${rows.length === 1 ? '' : 's'}`, { size: 8.5, color: GREY })
  y += 28

  const head = () => {
    pdf.rect(MX, y - 11, RIGHT - MX, 20, TINT)
    const o = { size: 8, bold: true, color: GREY } as const
    pdf.text(MX + 4, y + 2, 'DATE', o); pdf.text(MX + 76, y + 2, 'INVOICE', o)
    pdf.text(MX + 160, y + 2, 'FROM', o); pdf.text(RIGHT - 120, y + 2, 'AMOUNT', { ...o, align: 'right' })
    pdf.text(RIGHT - 4, y + 2, 'TRANSACTION', { ...o, align: 'right' })
    y += 24
  }
  head()
  if (rows.length === 0) { pdf.text(PAGE_W / 2, y + 10, 'No payments recorded in this period', { size: 10, color: GREY, align: 'center' }) }
  for (const r of rows) {
    if (y > PAGE_H - 70) { pdf.addPage(); y = 56; head() }
    pdf.text(MX + 4, y, day(r.date), { size: 8.5 })
    pdf.text(MX + 76, y, fit(r.number, 8.5, 78), { size: 8.5 })
    pdf.text(MX + 160, y, fit(r.customer || '-', 8.5, 140), { size: 8.5 })
    pdf.text(RIGHT - 120, y, `${money(r.amount)} ${r.currency}`, { size: 8.5, bold: true, align: 'right' })
    const tx = r.tx && /^0x[0-9a-fA-F]{8,}$/.test(r.tx) ? `${r.tx.slice(0, 8)}...${r.tx.slice(-6)}` : '-'
    pdf.text(RIGHT - 4, y, tx, { size: 8, color: GREY, align: 'right' })
    pdf.line(MX, y + 7, RIGHT, y + 7, [243, 244, 246], 0.4)
    y += 19
  }
  const total = pdf.pageCount
  for (let p = 0; p < total; p++) {
    pdf.text(MX, PAGE_H - 40, 'Lists payments recorded in NAN for this account. Payments with a transaction reference can be checked on the Arc explorer.', { size: 7.5, color: GREY, page: p })
    pdf.text(RIGHT, PAGE_H - 26, `Page ${p + 1} of ${total}`, { size: 7.5, color: GREY, align: 'right', page: p })
  }
  return { blob: pdf.toBlob(), count: rows.length }
}

function Sheet({ invoices, onClose }: { invoices: Invoice[]; onClose: () => void }) {
  const opts: { id: StatementPeriod; label: string }[] = [
    { id: 'month', label: 'This month' }, { id: 'last-month', label: 'Last month' },
    { id: 'year', label: 'This year' }, { id: 'all', label: 'All time' },
  ]
  const [period, setPeriod] = useState<StatementPeriod>('month')
  const filename = `nan-income-statement-${period}.pdf`
  const make = () => buildIncomeStatementPdf(invoices, period)
  const save = () => {
    try { saveFile(make().blob, filename); toast.success('Statement saved'); onClose() } catch { toast.error('Could not create the statement') }
  }
  const share = async () => {
    try { await shareFile(make().blob, filename, 'NAN income statement'); onClose() } catch { toast.error('Could not share the statement') }
  }
  const btn = (primary: boolean): React.CSSProperties => ({
    flex: 1, minHeight: 50, borderRadius: 25, border: primary ? 'none' : '1px solid var(--nan-bdr, rgba(0,0,0,0.12))',
    background: primary ? '#1677FF' : 'transparent', color: primary ? '#fff' : 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: F,
  })
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', fontFamily: F }}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-label="Income statement"
        style={{ width: '100%', maxWidth: 480, background: 'var(--nan-surface, #fff)', color: 'var(--nan-text, #111827)', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: '20px 20px calc(20px + env(safe-area-inset-bottom))' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 17, fontWeight: 700 }}>Income statement</div>
          <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', color: 'var(--nan-text3, #9CA3AF)', fontSize: 24, cursor: 'pointer', lineHeight: 1, minWidth: 40, minHeight: 40 }}>×</button>
        </div>
        <div style={{ fontSize: 14, color: 'var(--nan-text2, #6B7280)', margin: '4px 0 16px', lineHeight: 1.5 }}>
          A PDF summary of the payments you received, handy as proof of income. Choose a period.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 18 }}>
          {opts.map(o => {
            const on = o.id === period
            return (
              <button key={o.id} onClick={() => setPeriod(o.id)} aria-pressed={on}
                style={{ minHeight: 48, borderRadius: 14, border: on ? '1.5px solid #1677FF' : '1.5px solid transparent', background: on ? 'rgba(22,119,255,0.08)' : 'var(--nan-surface2, #F1F4F9)', color: on ? '#1677FF' : 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
                {o.label}
              </button>
            )
          })}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={() => { void share() }} style={btn(false)}>Share</button>
          <button onClick={save} style={btn(true)}>Save PDF</button>
        </div>
      </div>
    </div>
  )
}

export function showIncomeStatement(invoices: Invoice[]) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  root.render(<Sheet invoices={invoices} onClose={() => { root.unmount(); host.remove() }} />)
}
