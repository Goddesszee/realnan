import { toast } from 'sonner'
import { nanLogoSvg } from './brand-logo'
import { buildReceiptImage as drawReceiptImage, convertedRows, receiptReference, shortenPayoutText, TAGLINE } from './receipt-image'
import { withMyLogo } from './receipt-logo'
import { saveFile, shareFile } from './files'
import { fetchPayDetails, type PayAccount } from './pay-details'
import { printReceiptImage } from './receipt-print'
import { receiptPdf } from './receipt-pdf'
import { fetchRampOrders, type RampOrder } from './naira-ramp'
import { useAppStore } from '../store/appStore'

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
  receiver?: string       // explicit receiver address (own wallet on a payment received)
  /** Bank details the receiver can also be paid on (naira and international). Looked up for the receiver when not given. */
  payDetails?: PayAccount[]
  txHash?: string
  id?: string
  /** The issuer's logo (a small image as a data URL), shown beside the status. */
  logoUrl?: string
  /** Replaces the default detail rows (for example a bank payout, which has no wallet addresses). */
  rows?: { label: string; value: string; mono?: boolean }[]
  /** A payout in another currency from the wallet: what was received and the rate. Shown as extra rows on the usual receipt. */
  converted?: { code: string; amount: number; rate?: number }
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
  const refCode = receiptReference(r)
  const narrative = shortenPayoutText(r.description || (isIn ? `Received ${r.amount} ${token}` : `Sent ${r.amount} ${token}`))

  const txUrl = r.txHash
    ? `${EXPLORER[(network).toLowerCase()] ?? EXPLORER['arc']}/tx/${r.txHash}`
    : null

  // Determine sender / receiver based on direction
  const senderAddr   = isIn  ? (r.counterparty ?? null) : (r.sender ?? null)
  const receiverAddr = !isIn ? (r.counterparty ?? null) : (r.receiver ?? (r.sender && r.sender !== r.counterparty ? r.sender : null))

  const detailRows: [string, string, boolean?][] = [
    ['Date', dateStr],
    ['Network', network],
    ['Nαn reference', refCode],
    ...(senderAddr   ? [['Sender',   senderAddr,   true] as [string, string, boolean]] : []),
    ...(receiverAddr ? [['Receiver', receiverAddr, true] as [string, string, boolean]] : []),
    ...convertedRows(r.converted).map(x => [x.label, x.value, false] as [string, string, boolean]),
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

  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const payHtml = (r.payDetails ?? []).length
    ? `<div style="margin-top:18px;"><div style="font-size:11px;font-weight:600;letter-spacing:0.18em;color:#1259F5;text-transform:uppercase;margin-bottom:8px;">Other ways to pay</div>${(r.payDetails ?? []).map(a => `<div style="background:rgba(18,89,245,0.06);border-radius:14px;padding:10px 14px;margin-bottom:8px;"><div style="font-size:13px;font-weight:600;color:#1259F5;margin-bottom:4px;">${esc(a.title)} (${esc(a.code)})</div>${a.rows.map(([k, v]) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:3px 0;font-size:12px;"><span style="color:#888;">${esc(k)}</span><span style="font-weight:600;color:#111;text-align:right;word-break:break-all;font-family:Menlo,Courier New,monospace;">${esc(v)}</span></div>`).join('')}</div>`).join('')}</div>`
    : ''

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
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    @media print{body{background:#fff;padding:0}@page{margin:15mm}}
  </style>
</head>
<body>
  <div style="position:relative;overflow:hidden;background:#fff;border-radius:24px;box-shadow:0 8px 40px rgba(18,40,90,0.14);width:100%;max-width:460px;padding:28px 28px 20px;">
    <div aria-hidden="true" style="position:absolute;left:50%;top:58%;transform:translate(-50%,-50%) rotate(-15deg);opacity:0.05;pointer-events:none;">${nanLogoSvg('#1259F5', 260)}</div>
    <div style="position:relative;">

    <!-- ① Top bar: logo and tagline left, status badge right -->
    <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:24px;">
      <div>
        ${nanLogoSvg('#1259F5', 44)}
        <div style="font-size:10px;font-weight:600;letter-spacing:0.22em;color:#1259F5;margin-top:8px;text-transform:uppercase;">${TAGLINE}</div>
      </div>
      <div style="display:flex;align-items:center;gap:10px;">
        ${/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(r.logoUrl ?? '') ? `<img src="${r.logoUrl}" alt="" style="width:40px;height:40px;object-fit:contain;border-radius:10px;border:1px solid #E6EAF2;background:#fff;"/>` : ''}
        <span style="font-size:12px;font-weight:600;color:${statusClr};background:${statusBg};border-radius:20px;padding:5px 13px;">${statusLabel}</span>
      </div>
    </div>

    <!-- ② Receipt label + amount -->
    <div style="margin-bottom:6px;">
      <div style="font-size:13px;color:#888;margin-bottom:8px;">Nαn receipt</div>
      <div style="font-size:clamp(34px,12vw,52px);font-weight:600;color:#111;letter-spacing:-0.04em;line-height:1;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;word-break:break-all;">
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

    ${payHtml}
    <!-- ⑥ Footer -->
    <div style="text-align:center;font-size:11px;color:#ccc;margin-top:20px;padding-top:14px;border-top:1px solid #f0f0f0;">
      ${TAGLINE} &nbsp;·&nbsp; Powered by Nαn &nbsp;·&nbsp; nanarc.xyz
    </div>
    </div>

  </div>
</body>
</html>`
}

// ── Receipt as a picture ─────────────────────────────────────────────────────
// Drawn in the browser (see receipt-image.ts): no server, no popup. A PNG saves with one tap and shares to WhatsApp or any app as a real image.
/** The receipt picture. A payment the person sent carries their own logo when they have one. */
export async function buildReceiptImage(data: ReceiptData): Promise<Blob> {
  return drawReceiptImage(withMyLogo(await withPayDetails(data)))
}

/** The receiver's address on a receipt: where the money went. */
function receiverOf(r: ReceiptData): string | undefined {
  return r.sign === '+' ? (r.receiver ?? (r.sender && r.sender !== r.counterparty ? r.sender : undefined)) : r.counterparty
}

/** Adds the receiver's bank details (naira and international) to a receipt, when they have shared any. A slow lookup never holds the receipt back. */
export async function withPayDetails(data: ReceiptData): Promise<ReceiptData> {
  if (data.payDetails !== undefined || data.rows || data.transfer) return data
  // The receipt is not held back for this: a lookup that has not answered within a moment is left out.
  const list = await Promise.race([fetchPayDetails(receiverOf(data)), new Promise<PayAccount[]>(r => setTimeout(() => r([]), 700))])
  return list.length ? { ...data, payDetails: list } : data
}

/**
 * A naira payout made before the receipt kept its naira amount: the amount and rate are found on the payout order (same person, same
 * name, same dollar amount, within a day of the receipt). Any other receipt, and any failed lookup, is returned as it was.
 */
export async function withConversion(data: ReceiptData): Promise<ReceiptData> {
  const who = /^Naira payout to (.+)$/i.exec(data.description ?? '')?.[1]?.trim().toLowerCase()
  if (data.converted || data.rows || data.transfer || data.sign !== '-' || !who) return data
  try {
    const auth = useAppStore.getState().auth
    const mine = [...new Set([data.sender, auth?.circleWalletAddress, auth?.walletAddress].filter((a): a is string => !!a && /^0x[0-9a-fA-F]{40}$/.test(a)))]
    const at = new Date(data.timestamp).getTime()
    const usd = Number(data.amount)
    for (const address of mine) {
      const orders = await fetchRampOrders(address).catch(() => [] as RampOrder[])
      const hit = orders.find(o => o.accountName.trim().toLowerCase() === who && Math.abs(parseFloat(o.amountUsdc) - usd) < 0.02 && Math.min(Math.abs(o.createdAt - at), Math.abs((o.updatedAt || o.createdAt) - at)) < 86_400_000 && parseFloat(o.naira) > 0)
      if (hit) {
        const naira = parseFloat(hit.naira), paid = parseFloat(hit.amountUsdc)
        return { ...data, converted: { code: 'NGN', amount: naira, rate: parseFloat(hit.rate) || (paid > 0 ? naira / paid : undefined) } }
      }
    }
  } catch { /* the receipt is made without it */ }
  return data
}

export function fileName(data: ReceiptData): string {
  const ts = new Date(data.timestamp).toISOString().slice(0, 10)
  const id = data.id ? data.id.slice(-6) : ts
  return `nan-receipt-${ts}-${id}.png`
}

export const pdfFileName = (data: ReceiptData) => fileName(data).replace(/\.png$/, '.pdf')

/** Saves the receipt as an A4 PDF (the picture is also on the phone's save sheet, so it can be kept as a picture too). */
export async function downloadReceipt(data: ReceiptData) {
  try {
    data = await withConversion(data)
    const picture = await buildReceiptImage(data)
    const pdf = await receiptPdf(picture).catch(() => null)
    if (pdf) saveFile(pdf, pdfFileName(data), 'Your receipt', picture)
    else saveFile(picture, fileName(data), 'Your receipt')
    if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) toast.success('Receipt saved')
  } catch {
    toast.error('Could not create the receipt. Please try again.')
  }
}

/** Prints the receipt (the same picture that is saved and shared). */
export async function printReceipt(data: ReceiptData) {
  try {
    printReceiptImage(await buildReceiptImage(await withConversion(data)))
  } catch {
    toast.error('Could not print the receipt. Please try again.')
  }
}

// ── Ready-made receipts ──────────────────────────────────────────────────────
// A phone only opens its share sheet while the tap that asked for it is still fresh. Drawing the receipt first (bank lookups, picture, PDF)
// takes longer than that, so the browser refused and the person got a save sheet instead of a share. The screens that show a receipt
// call `warmReceipt` as they open, so by the time Share is tapped the picture exists and the share starts at once.
type Warm = { data: ReceiptData; picture?: Blob; pdf?: Blob | null }
const warm = new Map<string, Warm>()
const warmKey = (d: ReceiptData) => JSON.stringify(d)

export function warmReceipt(data: ReceiptData): void {
  const key = warmKey(data)
  if (warm.has(key)) return
  const entry: Warm = { data }
  warm.set(key, entry)
  while (warm.size > 6) warm.delete(warm.keys().next().value as string)
  void (async () => {
    try {
      entry.data = await withConversion(data)
      entry.picture = await buildReceiptImage(entry.data)
      entry.pdf = await receiptPdf(entry.picture).catch(() => null)
    } catch { warm.delete(key) }
  })()
}

/** Opens the phone share sheet with the receipt picture (or the A4 PDF where pictures cannot be shared). Saves it instead if sharing is not available. */
export async function shareReceipt(data: ReceiptData) {
  const ready = warm.get(warmKey(data))
  if (ready?.picture) {
    // Nothing is awaited before the share starts, so it still counts as coming from the tap.
    await shareFile(ready.picture, fileName(ready.data), 'Nαn receipt', ready.pdf ? { blob: ready.pdf, filename: pdfFileName(ready.data) } : undefined)
    return
  }
  let picture: Blob
  try {
    data = await withConversion(data)
    picture = await buildReceiptImage(data)
  } catch {
    toast.error('Could not create the receipt. Please try again.')
    return
  }
  const pdf = await receiptPdf(picture).catch(() => null)
  await shareFile(picture, fileName(data), 'Nαn receipt', pdf ? { blob: pdf, filename: pdfFileName(data) } : undefined)
}
