/**
 * The Nαn receipt as a picture (PNG), drawn in the browser. One design for every receipt: a payment between wallets, a naira payout to a bank,
 * a conversion. Black in dark mode and white in light mode, with Nαn blue only for the mark, the status and the sign-off. The tear line has
 * notches like a paper ticket, and a strip of bars is made from the receipt's own reference, so no two receipts look exactly alike.
 */
import { BRAND_FONT } from './brand'
import { drawNanLogo } from './brand-logo'
import type { ReceiptData } from './receipt'

const SANS = "'DM Sans', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
const MONO = "Menlo, 'Courier New', monospace"
const BLUE = '#1259F5'

/** The receipt follows the app: black in dark mode, white in light mode. */
export const receiptMode = (): 'dark' | 'light' => (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark')
export const TAGLINE = 'Borderless payment'
/** The closing line at the bottom of every receipt. */
const TAG_END = 'Spend globally, spend with style'

const middle = (v: string, head = 10, tail = 6) => (v.length > head + tail + 1 ? `${v.slice(0, head)}…${v.slice(-tail)}` : v)

/** The same short reference everywhere: on the receipt, in the bars, and in the file name. */
export function receiptReference(r: Pick<ReceiptData, 'timestamp' | 'id'>): string {
  const ts = new Date(r.timestamp)
  const a = r.id ? r.id.slice(-4).toUpperCase() : ts.getTime().toString(36).slice(-4).toUpperCase()
  return `NAN-${a}-${ts.getTime().toString(36).toUpperCase().slice(-4)}`
}

/** A picture from a data URL, or null if it cannot be read (the receipt is then drawn without it). */
function loadPicture(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

/**
 * An amount as a person reads it: two decimals ("7.02", "1,250.00"), never a long tail like 7.016604137136862. A tiny amount under one cent keeps up to six
 * decimals so it does not show as zero. Anything that is not a plain number (a figure with a currency sign, say) is left exactly as it was.
 */
export function moneyText(value: string | number): string {
  const text = String(value).trim()
  if (!/^-?\d+(\.\d+)?$/.test(text)) return text
  const n = Number(text)
  if (!Number.isFinite(n)) return text
  if (n === 0 || Math.abs(n) >= 0.01) return n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 6 })
}

export interface ReceiptRowData { label: string; value: string; mono?: boolean }

/** A long name shortened to its first and last word ("Zara Patience Fatolu" becomes "Zara Fatolu"). Two words or fewer are left as they are. */
export function shortPersonName(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean)
  return w.length > 2 ? `${w[0]} ${w[w.length - 1]}` : w.join(' ')
}

/** A naira payout line with the recipient's name shortened; any other text is returned as it was. */
export function shortenPayoutText(text: string): string {
  const m = /^(Naira payout to )(.+)$/i.exec(text)
  return m ? `${m[1]}${shortPersonName(m[2])}` : text
}

/** The extra rows for a payout in another currency: what the other side received, and the rate. Empty for anything else. */
export function convertedRows(c?: { code: string; amount: number; rate?: number }): ReceiptRowData[] {
  if (!c || !(c.amount > 0)) return []
  const sym = c.code === 'NGN' ? '₦' : `${c.code} `
  const n = (v: number, d: number) => v.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
  return [
    { label: `${c.code === 'NGN' ? 'Naira' : c.code} received`, value: `${sym}${n(c.amount, 2)}` },
    ...(c.rate && c.rate > 0 ? [{ label: 'Rate', value: `$1 ≈ ${sym}${n(c.rate, c.rate >= 100 ? 0 : 2)}` }] : []),
  ]
}

/** What a receipt shows: the detail rows (the caller's own, or the usual wallet ones), the status pill and the narrative. */
export function receiptFields(r: ReceiptData) {
  const isIn = r.sign === '+'
  const ok = ['confirmed', 'completed'].includes(r.status)
  const pending = ['pending', 'payment_protected'].includes(r.status)
  const ts = new Date(r.timestamp)
  const token = r.token ?? 'USDC'
  const rows: ReceiptRowData[] = [
    { label: 'Date', value: ts.toLocaleString('en', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) },
    { label: 'Network', value: r.chain ? r.chain.charAt(0).toUpperCase() + r.chain.slice(1) : 'Arc' },
    { label: 'Nαn reference', value: receiptReference(r) },
  ]
  const sender = isIn ? r.counterparty : r.sender
  // On a payment received, the receiver is the person holding the receipt (never the sender shown twice).
  const receiver = !isIn ? r.counterparty : (r.receiver ?? (r.sender && r.sender !== r.counterparty ? r.sender : undefined))
  if (sender) rows.push({ label: 'Sender', value: middle(sender), mono: true })
  if (receiver) rows.push({ label: 'Receiver', value: middle(receiver), mono: true })
  rows.push(...convertedRows(r.converted))
  if (r.txHash) rows.push({ label: 'Transaction', value: middle(r.txHash, 8, 4), mono: true })
  return {
    rows: r.rows ?? rows, token,
    sign: r.sign === '+' ? '+' : r.sign === '-' ? '-' : '',
    amount: moneyText(r.amount),
    narrative: shortenPayoutText(r.description || (isIn ? `Received ${moneyText(r.amount)} ${token}` : `Sent ${moneyText(r.amount)} ${token}`)),
    status: ok ? { text: 'Completed', bg: '#E8F8EF', fg: '#1A7A42' }
      : pending ? { text: 'Pending', bg: '#FFF8E1', fg: '#B45309' }
      : { text: r.status ? r.status.charAt(0).toUpperCase() + r.status.slice(1) : 'Unknown', bg: '#FEE8E8', fg: '#EF4444' },
  }
}

let fontsReady: Promise<void> | null = null
/** The receipt's fonts, loaded once for the whole session. A slow connection waits a moment, then the receipt draws with whatever is ready. */
export function warmReceiptFonts(): Promise<void> {
  if (fontsReady) return fontsReady
  const wait = new Promise<void>(resolve => setTimeout(resolve, 700))
  fontsReady = Promise.race([
    Promise.all([
      document.fonts?.load(`800 32px ${BRAND_FONT}`, 'Nαn'),
      document.fonts?.load(`600 24px ${SANS}`, 'Aa'),
      document.fonts?.load(`600 72px ${SANS}`, '0123456789'),
    ]).then(() => undefined),
    wait,
  ]).catch(() => undefined) // the system font is used instead
  return fontsReady
}
const loadFonts = warmReceiptFonts

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 2): string[] {
  const lines: string[] = []
  let line = ''
  for (const w of text.split(/\s+/)) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width <= maxWidth || !line) line = test
    else { lines.push(line); line = w }
  }
  if (line) lines.push(line)
  if (lines.length > maxLines) { const rest = lines.slice(0, maxLines); rest[maxLines - 1] = `${rest[maxLines - 1].replace(/…$/, '')}…`; return rest }
  return lines
}

/** Small capitals with room between the letters. Drawn letter by letter, so it looks the same on every phone. */
function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number, align: 'left' | 'center' = 'left') {
  const chars = [...text]
  const widths = chars.map(c => ctx.measureText(c).width)
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1)
  let cx = align === 'center' ? x - total / 2 : x
  ctx.textAlign = 'left'
  chars.forEach((c, i) => { ctx.fillText(c, cx, y); cx += widths[i] + gap })
}

/** A small seeded random generator, so the same reference always draws the same bars. */
function seeded(text: string) {
  let h = 2166136261
  for (const c of text) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) }
  return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export async function buildReceiptImage(data: ReceiptData): Promise<Blob> {
  await loadFonts()
  const f = receiptFields(data)
  const t = data.transfer
  // A payout on its way is not "Completed" yet: the badge follows the transfer's own state.
  if (t) f.status = t.bad ? { text: 'Not completed', bg: '#FEE8E8', fg: '#EF4444' } : t.step === 3 ? { text: 'Paid', bg: '#E8F8EF', fg: '#1A7A42' } : { text: 'In progress', bg: '#FFF8E1', fg: '#B45309' }
  const ref = data.rows?.find(r => /reference/i.test(r.label))?.value ?? receiptReference(data)
  const logo = data.logoUrl ? await loadPicture(data.logoUrl) : null

  const W = 720, CX = 24, CW = W - 48, PAD = 48
  const left = CX + PAD, right = CX + CW - PAD, mid = W / 2
  const rowH = t ? 44 : 58
  const scale = 2

  // measure with a throw-away canvas so long narratives get the right height
  const probe = document.createElement('canvas').getContext('2d')
  if (!probe) throw new Error('Canvas not supported')
  probe.font = `500 26px ${SANS}`
  const narrative = t ? [] : wrap(probe, f.narrative, right - left)

  const headH = t ? 156 : 166
  const heroH = t ? (t.bad ? 280 : 366) : 126 + 62 + narrative.length * 38 + 4
  const tearH = t ? 40 : 52
  // the details sit in a soft panel under a small heading
  const panelPad = 14, labelH = t ? 58 : 64
  const rowsH = labelH + f.rows.length * rowH + panelPad * 2 + 14
  // A bank transfer receipt is already long (steps and rows), so its footer is short: bars, reference and one line.
  const footH = t ? 226 : 238
  const H = 24 + headH + heroH + tearH + rowsH + footH + 24
  const cardY = 24, cardH = H - 48

  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas not supported')
  ctx.scale(scale, scale)

  // colours: black in dark mode, white in light mode, Nαn blue for the accents
  const dark = receiptMode() === 'dark'
  const PAGE = dark ? '#000000' : '#EEF2F9'
  const CARD = dark ? '#0B0E14' : '#FFFFFF'
  const INK = dark ? '#FFFFFF' : '#0B1220'
  const MUTED = dark ? '#8C96AB' : '#7B8499'
  const LINE = dark ? '#1F2633' : '#E6EAF2'
  const PANEL = dark ? '#121722' : '#F6F8FD'
  const ACCENT = dark ? '#4F86FF' : BLUE
  const TINT = dark ? 'rgba(18,89,245,0.22)' : 'rgba(18,89,245,0.10)'

  // page and card
  ctx.fillStyle = PAGE
  ctx.fillRect(0, 0, W, H)
  ctx.save()
  if (!dark) { ctx.shadowColor = 'rgba(18,40,90,0.12)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10 }
  ctx.fillStyle = CARD
  roundRect(ctx, CX, cardY, CW, cardH, 34)
  ctx.fill()
  ctx.restore()
  if (dark) { ctx.strokeStyle = LINE; ctx.lineWidth = 2; roundRect(ctx, CX, cardY, CW, cardH, 34); ctx.stroke() }

  // header: the mark, the tagline under it, and the status
  let y = cardY + 44
  drawNanLogo(ctx, left, y, 58, BLUE, true)
  ctx.fillStyle = ACCENT
  ctx.font = `600 16px ${SANS}`
  ctx.textBaseline = 'alphabetic'
  spaced(ctx, TAGLINE.toUpperCase(), left + 2, y + 58 + 34, 3.4)
  ctx.font = `600 22px ${SANS}`
  const label = f.status.text
  const pillW = ctx.measureText(label).width + 44
  const good = /^(Completed|Paid)$/.test(label), wait = /^(Pending|In progress)$/.test(label)
  ctx.fillStyle = good ? TINT : wait ? 'rgba(245,158,11,0.16)' : 'rgba(239,68,68,0.16)'
  roundRect(ctx, right - pillW, y + 8, pillW, 42, 21); ctx.fill()
  ctx.fillStyle = good ? ACCENT : wait ? '#D97706' : '#EF4444'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(label, right - pillW / 2, y + 30)
  // the issuer's own logo, when they added one, sits beside the status
  if (logo) {
    const s = 58, lx = right - pillW - 16 - s, ly = y - 4
    ctx.save()
    ctx.fillStyle = '#FFFFFF'; roundRect(ctx, lx, ly, s, s, 15); ctx.fill()
    ctx.strokeStyle = LINE; ctx.lineWidth = 2; ctx.stroke()
    roundRect(ctx, lx + 2, ly + 2, s - 4, s - 4, 13); ctx.clip()
    const k = Math.min((s - 8) / logo.width, (s - 8) / logo.height)
    ctx.drawImage(logo, lx + (s - logo.width * k) / 2, ly + (s - logo.height * k) / 2, logo.width * k, logo.height * k)
    ctx.restore()
  }
  y = cardY + headH

  // hero
  ctx.textBaseline = 'alphabetic'
  if (!t) {
    ctx.fillStyle = MUTED
    ctx.font = `600 18px ${SANS}`
    spaced(ctx, f.sign === '+' ? 'PAYMENT RECEIVED' : f.sign === '-' ? 'PAYMENT SENT' : 'PAYMENT RECEIPT', left, y + 36, 3.2)
    const amountText = `${f.sign}${f.amount}`
    let size = 84
    ctx.font = `600 ${size}px ${SANS}`
    const maxW = right - left - 150
    while (ctx.measureText(amountText).width > maxW && size > 38) { size -= 4; ctx.font = `600 ${size}px ${SANS}` }
    ctx.textAlign = 'left'; ctx.fillStyle = INK
    ctx.fillText(amountText, left, y + 126)
    const aw = ctx.measureText(amountText).width
    ctx.fillStyle = ACCENT; ctx.font = `600 32px ${SANS}`
    ctx.fillText(f.token, left + aw + 14, y + 126)
    ctx.fillStyle = MUTED; ctx.font = `500 26px ${SANS}`
    let ny = y + 126 + 62
    for (const line of narrative) { ctx.fillText(line, left, ny); ny += 38 }
  } else {
    const bad = t.bad
    const tone = bad ? '#EF4444' : BLUE
    const soft = bad ? 'rgba(239,68,68,0.14)' : TINT
    ctx.fillStyle = soft; ctx.beginPath(); ctx.arc(mid, y + 46, 42, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = tone; ctx.beginPath(); ctx.arc(mid, y + 46, 29, 0, Math.PI * 2); ctx.fill()
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.beginPath()
    if (bad) { ctx.moveTo(mid, y + 33); ctx.lineTo(mid, y + 50); ctx.moveTo(mid, y + 60); ctx.lineTo(mid, y + 60.5) }
    else { ctx.moveTo(mid - 12, y + 46); ctx.lineTo(mid - 3, y + 55); ctx.lineTo(mid + 14, y + 37) }
    ctx.stroke()
    ctx.textAlign = 'center'; ctx.fillStyle = INK
    ctx.font = `600 26px ${SANS}`
    ctx.fillText(t.title, mid, y + 118)
    let size = 62
    ctx.font = `600 ${size}px ${SANS}`
    while (ctx.measureText(String(data.amount)).width > right - left && size > 38) { size -= 4; ctx.font = `600 ${size}px ${SANS}` }
    ctx.fillText(String(data.amount), mid, y + 118 + 12 + size * 0.86)
    ctx.fillStyle = MUTED; ctx.font = `500 24px ${SANS}`
    ctx.fillText(`${bad ? 'To' : 'Sent to'} ${t.recipient}`.slice(0, 46), mid, y + 118 + 12 + size + 26)
    // live status pill
    const pillY = y + 118 + 12 + size + 26 + 16
    ctx.font = `600 18px ${MONO}`
    const text = t.pill.toUpperCase()
    const pw = ctx.measureText(text).width + 52
    ctx.fillStyle = soft; roundRect(ctx, mid - pw / 2, pillY, pw, 36, 18); ctx.fill()
    ctx.fillStyle = bad ? '#EF4444' : ACCENT; ctx.beginPath(); ctx.arc(mid - pw / 2 + 22, pillY + 18, 5, 0, Math.PI * 2); ctx.fill()
    ctx.textBaseline = 'middle'; ctx.fillText(text, mid + 8, pillY + 19)
    ctx.textBaseline = 'alphabetic'
    // three steps
    if (!bad) {
      const sy = pillY + 36 + 18
      const names = ['Initiated', 'Verified', t.step === 3 ? 'Paid' : 'Settling…']
      const xs = [left + 60, mid, right - 60]
      for (let i = 0; i < 3; i++) {
        if (i > 0) { ctx.strokeStyle = t.step >= i ? BLUE : LINE; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(xs[i - 1] + 26, sy + 18); ctx.lineTo(xs[i] - 26, sy + 18); ctx.stroke() }
        const done = t.step > i, cur = t.step === i
        ctx.beginPath(); ctx.arc(xs[i], sy + 18, 17, 0, Math.PI * 2)
        if (done) { ctx.fillStyle = BLUE; ctx.fill() } else { ctx.strokeStyle = cur ? BLUE : (dark ? '#3A4254' : '#CBD2E0'); ctx.lineWidth = 4; ctx.stroke() }
        if (done) { ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(xs[i] - 7, sy + 18); ctx.lineTo(xs[i] - 2, sy + 23); ctx.lineTo(xs[i] + 8, sy + 12); ctx.stroke() }
        else if (cur) { ctx.fillStyle = BLUE; ctx.beginPath(); ctx.arc(xs[i], sy + 18, 6, 0, Math.PI * 2); ctx.fill() }
        ctx.fillStyle = done || cur ? INK : MUTED; ctx.font = `600 20px ${SANS}`; ctx.textAlign = 'center'
        ctx.fillText(names[i], xs[i], sy + 62)
      }
    }
  }

  // tear line: dashed, with a notch cut out of each side like a paper ticket
  const tearY = cardY + headH + heroH + tearH / 2
  ctx.strokeStyle = LINE; ctx.lineWidth = 2; ctx.setLineDash([10, 9])
  ctx.beginPath(); ctx.moveTo(CX + 34, tearY); ctx.lineTo(CX + CW - 34, tearY); ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = PAGE
  ctx.beginPath(); ctx.arc(CX, tearY, 22, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.arc(CX + CW, tearY, 22, 0, Math.PI * 2); ctx.fill()

  // details: a small heading, then the rows in a soft panel
  y = tearY + tearH / 2
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.fillStyle = MUTED; ctx.font = `600 17px ${SANS}`
  spaced(ctx, t ? 'TRANSFER DETAILS' : 'TRANSACTION DETAILS', left, y + 40, 3.2)
  const panelY = y + labelH - 6, panelH = f.rows.length * rowH + panelPad * 2
  ctx.fillStyle = PANEL; roundRect(ctx, left - 26, panelY, right - left + 52, panelH, 24); ctx.fill()
  ctx.strokeStyle = LINE; ctx.lineWidth = 2; ctx.stroke()
  const rowsTop = panelY + panelPad
  f.rows.forEach((row, i) => {
    const cy = rowsTop + rowH * i + rowH / 2
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = MUTED; ctx.font = `500 22px ${SANS}`
    ctx.fillText(row.label, left, cy)
    ctx.textAlign = 'right'; ctx.fillStyle = INK
    ctx.font = row.mono ? `600 20px ${MONO}` : `600 22px ${SANS}`
    ctx.fillText(row.value, right, cy)
    if (i < f.rows.length - 1) { ctx.strokeStyle = LINE; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(left, rowsTop + rowH * (i + 1)); ctx.lineTo(right, rowsTop + rowH * (i + 1)); ctx.stroke() }
  })
  y += rowsH

  // reference strip: bars made from this receipt's own reference
  const rand = seeded(ref + String(f.amount))
  let bx = left
  const barTop = y + 24, barH = t ? 40 : 52
  ctx.fillStyle = INK
  while (bx < right - 6) {
    const w = [2, 2, 3, 4, 6][Math.floor(rand() * 5)]
    if (bx + w > right) break
    if (rand() > 0.28) ctx.fillRect(bx, barTop, w, barH)
    bx += w + [2, 3, 4][Math.floor(rand() * 3)]
  }
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center'
  ctx.fillStyle = MUTED; ctx.font = `600 18px ${MONO}`
  const refY = barTop + barH + 30
  ctx.fillText(ref, mid, refY)

  // the sign-off: one line in Nαn blue, one small line under it
  let fs = 30
  ctx.font = `700 ${fs}px ${SANS}`
  while (ctx.measureText(TAG_END).width > right - left && fs > 20) { fs -= 2; ctx.font = `700 ${fs}px ${SANS}` }
  ctx.fillStyle = ACCENT
  ctx.fillText(TAG_END, mid, refY + 66)
  ctx.fillStyle = MUTED; ctx.font = `500 17px ${SANS}`
  ctx.fillText(`${TAGLINE}  ·  Powered by Nαn  ·  nanarc.xyz`, mid, refY + 98)

  return new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not create the image'))), 'image/png')
  })
}
