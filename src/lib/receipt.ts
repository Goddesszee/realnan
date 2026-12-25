import { toast } from 'sonner'
import { BRAND_FONT } from './brand'
import { saveFile, shareFile } from './files'

/**
 * Shared NAN receipt builder (HTML for chat, PNG for download and share).
 * Used by ActivityPage (existing transactions) and WalletPage (send success).
 */

const EXPLORER: Record<string, string> = {
  'arc':          'https://explorer.arc.io',

  'eth':          'https://etherscan.io',
  'base':         'https://basescan.org',

  'arbitrum':     'https://arbiscan.io',
  'polygon':      'https://polygonscan.com',
  'avalanche':    'https://snowtrace.io',
  'op':           'https://optimistic.etherscan.io',
  'unichain':     'https://uniscan.xyz',
}

export interface ReceiptData {
  amount: string | number
  sign: '+' | '-' | ''
  token?: string          // e.g. 'USDC', 'EURC'
  description?: string
  status: string
  timestamp: string | number | Date
  chain?: string
  counterparty?: string   // the other party's address
  sender?: string         // explicit sender address (own wallet on send)
  txHash?: string
  id?: string
  /** Replaces the default detail rows (for example a bank payout, which has no wallet addresses). */
  rows?: { label: string; value: string; mono?: boolean }[]
  /** A bank transfer drawn the same way as on screen: title, status line, progress steps. */
  transfer?: { title: string; pill: string; step: 0 | 1 | 2 | 3; bad: boolean; recipient: string }
}

export function buildReceiptHtml(r: ReceiptData): string {
  const isIn      = r.sign === '+'
  const statusOk  = ['confirmed', 'completed'].includes(r.status)
  const statusPnd = ['pending', 'payment_protected'].includes(r.status)
  const statusLabel = statusOk ? 'Completed' : statusPnd ? 'Pending' : r.status.charAt(0).toUpperCase() + r.status.slice(1)
  const statusBg    = statusOk ? '#e8f8ef' : statusPnd ? '#fff8e1' : '#fee8e8'
  const statusClr   = statusOk ? '#1a7a42' : statusPnd ? '#b45309' : '#EF4444'

  const ts      = new Date(r.timestamp)
  const dateStr = ts.toLocaleString('en', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const network = r.chain ?? 'Arc'
  const token   = r.token ?? 'USDC'
  const shortTx = r.txHash ? `${r.txHash.slice(0, 8)}…${r.txHash.slice(-4)}` : null
  const idSuffix = r.id ? r.id.slice(-4).toUpperCase() : ts.getTime().toString(36).slice(-4).toUpperCase()
  const refCode = `NAN-${idSuffix}-${ts.getTime().toString(36).toUpperCase().slice(-4)}`
  const narrative = r.description || (isIn ? `Received ${r.amount} ${token}` : `Sent ${r.amount} ${token}`)

  const txUrl = r.txHash
    ? `${EXPLORER[(network).toLowerCase()] ?? EXPLORER['arc']}/tx/${r.txHash}`
    : null

  // Determine sender / receiver based on direction
  const senderAddr   = isIn  ? (r.counterparty ?? null) : (r.sender ?? null)
  const receiverAddr = !isIn ? (r.counterparty ?? null) : (r.sender ?? null)

  const detailRows: [string, string, boolean?][] = [
    ['Date', dateStr],
    ['Network', network],
    ['Nαn reference', refCode],
    ...(senderAddr   ? [['Sender',   senderAddr,   true] as [string, string, boolean]] : []),
    ...(receiverAddr ? [['Receiver', receiverAddr, true] as [string, string, boolean]] : []),
    ...(shortTx ? [['Transaction', shortTx, true] as [string, string, boolean]] : []),
    ...(txUrl ? [['Explorer', txUrl, false] as [string, string, boolean]] : []),
  ]

  const rowsHtml = detailRows.map(([label, value, mono], i, arr) => {
    const isLink = label === 'Explorer'
    const cellContent = isLink
      ? `<a href="${value}" style="font-size:12px;font-weight:600;color:#1259F5;text-decoration:none;word-break:break-all;">View transaction ↗</a>`
      : `<span style="font-size:13px;font-weight:600;color:#111;text-align:right;word-break:break-all;${mono ? 'font-family:Menlo,Courier New,monospace;font-size:12px;' : ''}">${value}</span>`
    return `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;padding:13px 0;border-bottom:${i < arr.length - 1 ? '1px solid #ebebeb' : 'none'};gap:16px;">
      <span style="font-size:13px;color:#888;white-space:nowrap;">${label}</span>
      ${cellContent}
    </div>`
  }).join('')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <title>Nαn Receipt · ${dateStr}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');
    *{box-sizing:border-box;margin:0;padding:0}
    html{-webkit-text-size-adjust:100%}
    body{background:#F3F5F9;font-family:'DM Sans',-apple-system,BlinkMacSystemFont,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px 16px;}
    @media print{body{background:#fff;padding:0}@page{margin:15mm}}
  </style>
</head>
<body>
  <div style="background:#fff;border-radius:20px;box-shadow:0 2px 24px rgba(0,0,0,0.09);width:100%;max-width:460px;padding:28px 28px 20px;border:1px solid #e4e4e4;">

    <!-- ① Top bar: logo + name left, status badge right -->
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:24px;">
      <div style="display:flex;align-items:center;gap:10px;">
        <div style="width:36px;height:36px;border-radius:9px;background:#1259F5;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 324 480" width="15" height="21">
            <path d="M255,0 L84,167 L71,163 L0,97 L0,378 L246,132 L255,110 Z" fill="#fff"/>
            <path d="M69,480 L240,313 L253,317 L324,383 L324,102 L78,348 L69,370 Z" fill="#fff"/>
          </svg>
        </div>
        <span style="font-size:17px;font-weight:700;color:#111;letter-spacing:-0.01em;">Nαn</span>
      </div>
      <span style="font-size:12px;font-weight:600;color:${statusClr};background:${statusBg};border-radius:20px;padding:5px 13px;">${statusLabel}</span>
    </div>

    <!-- ② Receipt label + amount -->
    <div style="margin-bottom:6px;">
      <div style="font-size:13px;color:#888;margin-bottom:8px;">Nαn receipt</div>
      <div style="font-size:clamp(34px,12vw,52px);font-weight:800;color:#111;letter-spacing:-0.04em;line-height:1;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;word-break:break-all;">
        <span>${r.amount}</span>
        <span style="font-size:22px;font-weight:600;color:#888;">${token}</span>
      </div>
    </div>

    <!-- ③ Narrative sentence -->
    <div style="font-size:14px;color:#333;font-weight:500;margin-bottom:22px;line-height:1.4;">${narrative}</div>

    <!-- ④ Divider -->
    <div style="height:1px;background:#ebebeb;margin-bottom:4px;"></div>

    <!-- ⑤ Detail rows -->
    <div>${rowsHtml}</div>

    <!-- ⑥ Footer -->
    <div style="text-align:center;font-size:11px;color:#ccc;margin-top:20px;padding-top:14px;border-top:1px solid #f0f0f0;">
      Powered by Nαn &nbsp;·&nbsp; nanarc.xyz
    </div>

  </div>
</body>
</html>`
}

// ── Receipt as a picture ─────────────────────────────────────────────────────
// The receipt is drawn on a canvas in the browser. No server, no popup, no pop-up blocker:
// a PNG can be saved with one tap and shared to WhatsApp or any app as a real image.

/** Canvas only uses a web font once it is loaded, so ask for it (and its Greek letter) before drawing the name. */
async function loadBrandFont() {
  try { await document.fonts?.load(`800 32px ${BRAND_FONT}`, 'Nαn') } catch { /* the system font is used instead */ }
}

const SANS = "'DM Sans', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"
const MONO_FONT = "Menlo, 'Courier New', monospace"

function middle(v: string, head = 10, tail = 6): string {
  return v.length > head + tail + 1 ? `${v.slice(0, head)}…${v.slice(-tail)}` : v
}

function receiptFields(r: ReceiptData) {
  const isIn = r.sign === '+'
  const statusOk = ['confirmed', 'completed'].includes(r.status)
  const statusPnd = ['pending', 'payment_protected'].includes(r.status)
  const ts = new Date(r.timestamp)
  const token = r.token ?? 'USDC'
  const idSuffix = r.id ? r.id.slice(-4).toUpperCase() : ts.getTime().toString(36).slice(-4).toUpperCase()
  const rows: { label: string; value: string; mono?: boolean }[] = [
    { label: 'Date', value: ts.toLocaleString('en', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) },
    { label: 'Network', value: r.chain ? r.chain.charAt(0).toUpperCase() + r.chain.slice(1) : 'Arc' },
    { label: 'Nαn reference', value: `NAN-${idSuffix}-${ts.getTime().toString(36).toUpperCase().slice(-4)}` },
  ]
  const sender = isIn ? r.counterparty : r.sender
  const receiver = !isIn ? r.counterparty : r.sender
  if (sender) rows.push({ label: 'Sender', value: middle(sender), mono: true })
  if (receiver) rows.push({ label: 'Receiver', value: middle(receiver), mono: true })
  if (r.txHash) rows.push({ label: 'Transaction', value: middle(r.txHash, 8, 4), mono: true })
  return {
    rows: r.rows ?? rows,
    token,
    sign: r.sign === '+' ? '+' : r.sign === '-' ? '-' : '',
    amount: String(r.amount),
    narrative: r.description || (isIn ? `Received ${r.amount} ${token}` : `Sent ${r.amount} ${token}`),
    status: statusOk ? { text: 'Completed', bg: '#E8F8EF', fg: '#1A7A42' }
      : statusPnd ? { text: 'Pending', bg: '#FFF8E1', fg: '#B45309' }
      : { text: r.status ? r.status.charAt(0).toUpperCase() + r.status.slice(1) : 'Unknown', bg: '#FEE8E8', fg: '#EF4444' },
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width <= maxWidth || !line) line = test
    else { lines.push(line); line = w }
  }
  if (line) lines.push(line)
  return lines.slice(0, 3)
}

/** Draws the receipt and returns it as a PNG. */
export async function buildReceiptImage(data: ReceiptData): Promise<Blob> {
  await loadBrandFont()
  if (data.transfer) return buildTransferImage(data)
  const f = receiptFields(data)
  const W = 720
  const PAD = 56
  const rowH = 76
  const narrativeLines = 2
  const BAND = 150
  // band, amount block, up to two narrative lines, the detail rows, then the footer
  const H = 24 + BAND + 60 + 76 + 56 + narrativeLines * 38 + 14 + f.rows.length * rowH + 100
  const scale = 2
  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas not supported')
  ctx.scale(scale, scale)

  // page + card
  ctx.fillStyle = '#EEF0F3'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#FFFFFF'
  roundRect(ctx, 24, 24, W - 48, H - 48, 36)
  ctx.fill()
  ctx.strokeStyle = '#E4E4E4'
  ctx.lineWidth = 2
  ctx.stroke()

  // blue header band with the NAN logo
  ctx.save()
  roundRect(ctx, 24, 24, W - 48, H - 48, 36)
  ctx.clip()
  const grad = ctx.createLinearGradient(24, 24, W - 24, 24 + BAND)
  grad.addColorStop(0, '#1259F5')
  grad.addColorStop(1, '#1259F5')
  ctx.fillStyle = grad
  ctx.fillRect(24, 24, W - 48, BAND)
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  ctx.beginPath(); ctx.arc(W - 80, 40, 130, 0, Math.PI * 2); ctx.fill()
  ctx.restore()

  let y = 24 + (BAND - 64) / 2
  ctx.fillStyle = '#FFFFFF'
  roundRect(ctx, PAD + 24, y, 64, 64, 18)
  ctx.fill()
  ctx.save()
  ctx.translate(PAD + 24 + 32 - 12, y + 32 - 16.5)
  ctx.scale(24 / 324, 33 / 480)
  ctx.fillStyle = '#1259F5'
  ctx.fill(new Path2D('M255,0 L84,167 L71,163 L0,97 L0,378 L246,132 L255,110 Z'))
  ctx.fill(new Path2D('M69,480 L240,313 L253,317 L324,383 L324,102 L78,348 L69,370 Z'))
  ctx.restore()
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 36px ${BRAND_FONT}`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText('Nαn', PAD + 24 + 64 + 16, y + 32)

  // status pill
  ctx.font = `600 22px ${SANS}`
  const pillW = ctx.measureText(f.status.text).width + 40
  ctx.fillStyle = f.status.bg
  roundRect(ctx, W - 24 - PAD - pillW, y + 12, pillW, 40, 20)
  ctx.fill()
  ctx.fillStyle = f.status.fg
  ctx.textAlign = 'center'
  ctx.fillText(f.status.text, W - 24 - PAD - pillW / 2, y + 33)

  // amount
  y = 24 + BAND + 60
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#888888'
  ctx.font = `500 24px ${SANS}`
  ctx.fillText('Nαn receipt', PAD + 24, y)
  y += 76
  const amountText = `${f.sign}${f.amount}`
  let size = 76
  ctx.font = `800 ${size}px ${SANS}`
  const maxW = W - 48 - 2 * PAD - 140
  while (ctx.measureText(amountText).width > maxW && size > 36) { size -= 4; ctx.font = `800 ${size}px ${SANS}` }
  ctx.fillStyle = '#111111'
  ctx.fillText(amountText, PAD + 24, y)
  const aw = ctx.measureText(amountText).width
  ctx.fillStyle = '#888888'
  ctx.font = `600 32px ${SANS}`
  ctx.fillText(f.token, PAD + 24 + aw + 14, y)

  // narrative
  y += 56
  ctx.fillStyle = '#333333'
  ctx.font = `500 26px ${SANS}`
  const lines = wrapLines(ctx, f.narrative, W - 48 - 2 * PAD)
  for (const line of lines) { ctx.fillText(line, PAD + 24, y); y += 38 }
  y += 14 + (narrativeLines - lines.length) * 0

  // rows
  const left = PAD + 24
  const right = W - 24 - PAD
  ctx.strokeStyle = '#EBEBEB'
  ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke()
  f.rows.forEach((row, i) => {
    const cy = y + rowH * i + rowH / 2
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillStyle = '#888888'
    ctx.font = `500 24px ${SANS}`
    ctx.fillText(row.label, left, cy)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#111111'
    ctx.font = row.mono ? `600 22px ${MONO_FONT}` : `600 24px ${SANS}`
    ctx.fillText(row.value, right, cy)
    if (i < f.rows.length - 1) {
      ctx.strokeStyle = '#EBEBEB'
      ctx.beginPath(); ctx.moveTo(left, y + rowH * (i + 1)); ctx.lineTo(right, y + rowH * (i + 1)); ctx.stroke()
    }
  })

  // footer
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#B5B5B5'
  ctx.font = `500 20px ${SANS}`
  ctx.fillText('Powered by Nαn  ·  nanarc.xyz', W / 2, H - 24 - 36)

  return new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not create the image'))), 'image/png')
  })
}

/** The picture of a bank transfer: the same layout as the screen (logo band, tick, amount, status, progress steps, details). */
async function buildTransferImage(data: ReceiptData): Promise<Blob> {
  await loadBrandFont()
  const t = data.transfer!
  const rows = data.rows ?? []
  const BLUE = t.bad ? '#EF4444' : '#1259F5', SOFT = t.bad ? 'rgba(239,68,68,0.12)' : 'rgba(18,89,245,0.10)'
  const W = 720, PAD = 48, BAND = 110, rowH = 66
  const stepsH = t.bad ? 0 : 150
  const H = 24 + BAND + 40 + 130 + 52 + 84 + 44 + 70 + stepsH + 30 + rows.length * rowH + 40 + 80
  const scale = 2
  const canvas = document.createElement('canvas')
  canvas.width = W * scale; canvas.height = H * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas not supported')
  ctx.scale(scale, scale)
  ctx.fillStyle = '#F3F5F9'; ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#FFFFFF'; roundRect(ctx, 24, 24, W - 48, H - 48, 36); ctx.fill()
  ctx.strokeStyle = '#E4E4E4'; ctx.lineWidth = 2; ctx.stroke()

  // blue band with the NAN logo
  ctx.save()
  roundRect(ctx, 24, 24, W - 48, H - 48, 36); ctx.clip()
  const grad = ctx.createLinearGradient(24, 24, W - 24, 24 + BAND)
  grad.addColorStop(0, '#1259F5'); grad.addColorStop(1, '#1259F5')
  ctx.fillStyle = grad; ctx.fillRect(24, 24, W - 48, BAND)
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.beginPath(); ctx.arc(W - 80, 40, 120, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
  const by = 24 + (BAND - 56) / 2
  ctx.fillStyle = '#FFFFFF'; roundRect(ctx, PAD + 16, by, 56, 56, 16); ctx.fill()
  ctx.save()
  ctx.translate(PAD + 16 + 28 - 10.5, by + 28 - 14.5); ctx.scale(21 / 324, 29 / 480)
  ctx.fillStyle = '#1259F5'
  ctx.fill(new Path2D('M255,0 L84,167 L71,163 L0,97 L0,378 L246,132 L255,110 Z'))
  ctx.fill(new Path2D('M69,480 L240,313 L253,317 L324,383 L324,102 L78,348 L69,370 Z'))
  ctx.restore()
  ctx.fillStyle = '#FFFFFF'; ctx.font = `800 32px ${BRAND_FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'
  ctx.fillText('Nαn', PAD + 16 + 56 + 14, by + 28)

  const cx = W / 2
  let y = 24 + BAND + 40
  // tick (or alert) inside a soft ring
  ctx.fillStyle = SOFT; ctx.beginPath(); ctx.arc(cx, y + 55, 55, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = BLUE; ctx.beginPath(); ctx.arc(cx, y + 55, 38, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  ctx.beginPath()
  if (t.bad) { ctx.moveTo(cx, y + 38); ctx.lineTo(cx, y + 58); ctx.moveTo(cx, y + 71); ctx.lineTo(cx, y + 71.5) } else { ctx.moveTo(cx - 16, y + 56); ctx.lineTo(cx - 4, y + 68); ctx.lineTo(cx + 18, y + 44) }
  ctx.stroke()
  y += 130

  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#111111'; ctx.font = `700 30px ${SANS}`; ctx.fillText(t.title, cx, y + 20)
  y += 52
  let size = 68
  ctx.font = `800 ${size}px ${SANS}`
  while (ctx.measureText(String(data.amount)).width > W - 48 - 2 * PAD && size > 36) { size -= 4; ctx.font = `800 ${size}px ${SANS}` }
  ctx.fillText(String(data.amount), cx, y + 56)
  y += 84
  ctx.fillStyle = '#6B7280'; ctx.font = `500 26px ${SANS}`; ctx.fillText(t.recipient.slice(0, 44), cx, y + 20)
  y += 44
  // status pill
  ctx.font = `700 20px ${MONO_FONT}`
  const label = t.pill.toUpperCase()
  const pw = ctx.measureText(label).width + 56
  ctx.fillStyle = SOFT; roundRect(ctx, cx - pw / 2, y, pw, 42, 21); ctx.fill()
  ctx.fillStyle = BLUE; ctx.beginPath(); ctx.arc(cx - pw / 2 + 24, y + 21, 5, 0, Math.PI * 2); ctx.fill()
  ctx.textBaseline = 'middle'; ctx.fillText(label, cx + 8, y + 22)
  y += 70

  const left = 24 + PAD, right = W - 24 - PAD
  // progress steps
  if (!t.bad) {
    ctx.strokeStyle = '#E5E7EB'; ctx.lineWidth = 2; roundRect(ctx, left - 8, y, right - left + 16, 120, 24); ctx.stroke()
    const names = ['Initiated', 'Verified', t.step === 3 ? 'Paid' : 'Settling…']
    const xs = [left + 56, cx, right - 56]
    for (let i = 0; i < 3; i++) {
      if (i > 0) { ctx.strokeStyle = t.step >= i ? '#1259F5' : '#E5E7EB'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(xs[i - 1] + 34, y + 38); ctx.lineTo(xs[i] - 34, y + 38); ctx.stroke() }
      const done = t.step > i, cur = t.step === i
      ctx.beginPath(); ctx.arc(xs[i], y + 38, 20, 0, Math.PI * 2)
      if (done) { ctx.fillStyle = '#1259F5'; ctx.fill() } else { ctx.strokeStyle = cur ? '#1259F5' : '#D1D5DB'; ctx.lineWidth = 4; ctx.stroke() }
      if (done) { ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(xs[i] - 8, y + 38); ctx.lineTo(xs[i] - 2, y + 44); ctx.lineTo(xs[i] + 9, y + 31); ctx.stroke() }
      else if (cur) { ctx.fillStyle = '#1259F5'; ctx.beginPath(); ctx.arc(xs[i], y + 38, 7, 0, Math.PI * 2); ctx.fill() }
      ctx.fillStyle = done || cur ? '#111111' : '#9CA3AF'; ctx.font = `600 22px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
      ctx.fillText(names[i], xs[i], y + 94)
    }
    y += 150
  }
  y += 0
  // details
  ctx.strokeStyle = '#E5E7EB'; ctx.lineWidth = 2; roundRect(ctx, left - 8, y, right - left + 16, rows.length * rowH + 16, 24); ctx.stroke()
  y += 8
  rows.forEach((row, i) => {
    const cy = y + rowH * i + rowH / 2
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = '#6B7280'; ctx.font = `500 23px ${SANS}`
    ctx.fillText(row.label, left + 14, cy)
    ctx.textAlign = 'right'; ctx.fillStyle = '#111111'; ctx.font = row.mono ? `600 20px ${MONO_FONT}` : `600 23px ${SANS}`
    ctx.fillText(row.value, right - 14, cy)
    if (i < rows.length - 1) { ctx.strokeStyle = '#EEF0F3'; ctx.beginPath(); ctx.moveTo(left + 14, y + rowH * (i + 1)); ctx.lineTo(right - 14, y + rowH * (i + 1)); ctx.stroke() }
  })
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#B5B5B5'; ctx.font = `500 20px ${SANS}`
  ctx.fillText('Powered by Nαn  ·  nanarc.xyz', W / 2, H - 24 - 30)
  return new Promise((resolve, reject) => { canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not create the image'))), 'image/png') })
}

function fileName(data: ReceiptData): string {
  const ts = new Date(data.timestamp).toISOString().slice(0, 10)
  const id = data.id ? data.id.slice(-6) : ts
  return `nan-receipt-${ts}-${id}.png`
}

/** Saves the receipt to the phone as a PNG. */
export async function downloadReceipt(data: ReceiptData) {
  try {
    const blob = await buildReceiptImage(data)
    saveFile(blob, fileName(data), 'Your receipt')
    if (!/Android/i.test(navigator.userAgent)) toast.success('Receipt saved')
  } catch {
    toast.error('Could not create the receipt. Please try again.')
  }
}

/** Opens the phone share sheet with the receipt picture. Saves it instead if sharing is not available. */
export async function shareReceipt(data: ReceiptData) {
  let blob: Blob
  try {
    blob = await buildReceiptImage(data)
  } catch {
    toast.error('Could not create the receipt. Please try again.')
    return
  }
  await shareFile(blob, fileName(data), 'Nαn receipt')
}
