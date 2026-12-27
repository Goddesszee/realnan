/**
 * NAN email templates. Every email looks like the app's Home: the same blue, the same text greys, DM Sans, soft grey cards with round
 * corners, pill buttons, and medium (500/600) weights, never heavy bold. Change a colour here once and every email follows.
 */

import { CONTACT_EMAIL } from '../src/lib/contact.js'

// The light colours of the app (src/nan-theme.css, [data-theme="light"]).
const NAN_BLUE  = '#1259F5'
const BG        = '#FFFFFF'
const TEXT      = '#090B10'
const TEXT2     = '#5B6472'
const TEXT3     = '#929BAA'
const BORDER    = '#E6E9F0'
const SOFT      = '#F5F6F8'
const GOOD      = '#159B59'
const GOOD_BG   = '#E5F7ED'
/** The app's font stack (--nan-font). Mail apps that cannot load DM Sans fall back to the phone's own system font, as the app does. */
const FONT      = "'DM Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif"

/** The small Nαn wordmark and the full-width Nαn banner (the watermark on the Nαn blue). Both files are in /public. Email apps do not show SVG, so they are PNGs. */
const LOGO_URL = 'https://nanarc.xyz/email-logo.png'
const BANNER_URL = 'https://nanarc.xyz/email-banner.png'

const escHtml = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** A first name for "Hi, Ada": the name when it is known, else the start of the email when that is plainly a name, else nothing. */
export function firstNameFor(name: string | undefined, email?: string): string {
  const clean = (v: string) => v.trim().split(/\s+/)[0]
  if (name && clean(name)) return clean(name).slice(0, 30)
  const local = (email ?? '').split('@')[0]
  return /^[A-Za-z]{2,20}$/.test(local) ? local.charAt(0).toUpperCase() + local.slice(1).toLowerCase() : ''
}

/** "Hi Ada," or "Hi there," */
const greeting = (name: string) => `Hi ${name ? escHtml(name) : 'there'},`

function wrapper(content: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1"/>
  <meta name="color-scheme" content="light dark"/>
  <title>Nαn</title>
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&amp;display=swap" rel="stylesheet"/>
</head>
<body style="margin:0;padding:0;background:${BG};font-family:${FONT};color:${TEXT};-webkit-font-smoothing:antialiased;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:${BG};">
    <tr><td align="center" style="padding:28px 20px 36px;">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
        <tr><td style="padding:0 0 18px;">
          <img src="${LOGO_URL}" width="84" alt="Nαn" style="display:block;border:0;height:auto;width:84px;"/>
        </td></tr>
        <tr><td style="padding:0 0 26px;">
          <img src="${BANNER_URL}" width="600" alt="Nαn, Borderless payment" style="display:block;border:0;width:100%;max-width:600px;height:auto;"/>
        </td></tr>
        <tr><td style="font-family:${FONT};font-size:15px;line-height:1.6;color:${TEXT};">
          ${content}
        </td></tr>
        <tr><td style="padding:28px 0 0;border-top:1px solid ${BORDER};font-family:${FONT};font-size:13px;line-height:1.6;color:${TEXT2};">
          Questions? Write to us at <a href="mailto:${CONTACT_EMAIL}" style="color:${NAN_BLUE};text-decoration:none;">${CONTACT_EMAIL}</a>.<br/>
          Nαn · <a href="https://nanarc.xyz" style="color:${TEXT2};text-decoration:none;">nanarc.xyz</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

function otpBox(code: string): string {
  return `
    <div style="margin:22px 0;">
      <span style="display:inline-block;background:${SOFT};border-radius:20px;padding:14px 26px;font-size:30px;font-weight:600;letter-spacing:0.14em;color:${NAN_BLUE};font-variant-numeric:tabular-nums;">${escHtml(code)}</span>
    </div>`
}

/** The app's pill button: full width, round, blue, medium weight. */
function button(href: string, label: string): string {
  return `<a href="${href}" style="display:block;margin-top:24px;padding:15px 24px;background:${NAN_BLUE};color:#FFFFFF;text-align:center;border-radius:28px;font-size:15px;font-weight:600;text-decoration:none;letter-spacing:-0.01em;">${label}</a>`
}

/** A soft grey card like the rows on Home. */
function card(inner: string): string {
  return `<div style="margin:0 0 20px;padding:18px 20px;background:${SOFT};border-radius:20px;">${inner}</div>`
}

/** ── Code email: sign-in and email checks ──────────────────────────────── */
export function codeEmail(opts: { email: string; code: string; name?: string; minutes?: number }): { subject: string; html: string; text: string } {
  const minutes = opts.minutes ?? 10
  const name = firstNameFor(opts.name, opts.email)
  const subject = `${opts.code} is your Nαn code`
  const html = wrapper(`
    <p style="margin:0 0 16px;">${greeting(name)}</p>
    <p style="margin:0;">Use this code to continue in Nαn. It works for ${minutes} minutes.</p>
    ${otpBox(opts.code)}
    <p style="margin:0;color:${TEXT2};">Never share this code. Nαn will never ask you for it. If you did not ask for it, you can ignore this email.</p>
  `)
  const text = `${name ? `Hi ${name}` : 'Hi there'},\n\nUse this code to continue in Nαn. It works for ${minutes} minutes.\n\n${opts.code}\n\nNever share this code. Nαn will never ask you for it. If you did not ask for it, you can ignore this email.\n\nQuestions? Write to us at ${CONTACT_EMAIL}.`
  return { subject, html, text }
}

/** ── New user welcome email ────────────────────────────────────────────── */
export function newUserEmail(email: string, code: string): { subject: string; html: string } {
  const subject = `${code} — Welcome to Nαn, your intelligent payment wallet`

  const features = [
    ['💸', 'Send & Receive USDC', 'Instant payments to anyone, anywhere on Arc'],
    ['🌉', 'Bridge', 'Move USDC across chains with CCTP V2 in seconds'],
    ['🔄', 'Swap', 'Exchange tokens directly from your wallet'],
    ['🏦', 'Gateway', 'Unified cross-chain USDC balance — one pool, all chains'],
    ['🤖', 'AI Agent', 'Your personal finance assistant powered by Groq'],
    ['🛍️', 'Shop', 'Buy and sell goods using USDC escrow — trustless commerce'],
  ]

  const featureRows = features.map(([icon, title, desc]) => `
    <tr>
      <td style="padding:10px 0;vertical-align:top;">
        <table cellpadding="0" cellspacing="0"><tr>
          <td style="width:36px;font-size:20px;vertical-align:top;padding-top:2px;">${icon}</td>
          <td>
            <p style="margin:0;font-size:14px;font-weight:600;color:${TEXT};">${title}</p>
            <p style="margin:2px 0 0;font-size:13px;color:${TEXT2};line-height:1.45;">${desc}</p>
          </td>
        </tr></table>
      </td>
    </tr>`).join('')

  const html = wrapper(`
    <h1 style="margin:0 0 6px;font-size:24px;font-weight:600;color:${TEXT};letter-spacing:-0.02em;">
      Welcome to Nαn 👋
    </h1>
    <p style="margin:0 0 4px;font-size:14px;color:${TEXT2};">
      Your account is being created for <strong style="color:${TEXT};">${email}</strong>.
    </p>
    <p style="margin:0 0 20px;font-size:14px;color:${TEXT2};line-height:1.55;">
      Use the code below to verify your email and set up your Circle wallet — it only takes a few seconds.
    </p>

    ${otpBox(code)}

    <div style="margin:28px 0 8px;padding:18px 20px;background:${SOFT};border-radius:20px;">
      <p style="margin:0 0 14px;font-size:13px;font-weight:600;color:${TEXT};letter-spacing:0.02em;text-transform:uppercase;">
        What you can do with Nαn
      </p>
      <table width="100%" cellpadding="0" cellspacing="0">
        ${featureRows}
      </table>
    </div>

    <a href="https://nanarc.xyz" style="display:block;margin-top:24px;padding:15px 24px;background:${NAN_BLUE};
      color:#fff;text-align:center;border-radius:28px;font-size:15px;font-weight:600;
      text-decoration:none;letter-spacing:-0.01em;">
      Open Nαn →
    </a>
  `)

  return { subject, html }
}

/** ── Invoice payment claim notification (to merchant) ─────────────────────── */
export function invoiceClaimEmail(opts: {
  invoiceNumber: string
  customerName: string
  amount: number
  currency: string
  matched: boolean
  txHash?: string
  aiSummary: string
  invoiceId: string
}): { subject: string; html: string } {
  // Everything here can come from a stranger who knows the invoice link, so none of it goes into the email as markup.
  const escHtml = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
  const invoiceNumber = escHtml(opts.invoiceNumber)
  const customerName = escHtml(opts.customerName)
  const currency = escHtml(opts.currency)
  const aiSummary = escHtml(opts.aiSummary)
  const txHash = opts.txHash ? escHtml(opts.txHash) : undefined
  const { amount, matched } = opts
  const invoiceId = opts.invoiceId
  const fmtAmt = `${amount.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`
  const statusColor = matched ? GOOD : '#B45309'
  const statusBg = matched ? GOOD_BG : '#FEF3C7'
  const statusText = matched ? 'Payment confirmed onchain' : 'Awaiting onchain confirmation'

  const subject = matched
    ? `Invoice ${invoiceNumber} paid — ${fmtAmt} confirmed`
    : `Payment claimed for Invoice ${invoiceNumber} — ${fmtAmt}`

  const html = wrapper(`
    <h1 style="margin:0 0 6px;font-size:22px;font-weight:600;color:${TEXT};letter-spacing:-0.02em;">
      Invoice Payment ${matched ? 'Confirmed' : 'Claimed'}
    </h1>
    <p style="margin:0 0 20px;font-size:14px;color:${TEXT2};line-height:1.55;">
      <strong style="color:${TEXT};">${customerName}</strong> has ${matched ? 'paid' : 'claimed to have paid'} invoice <strong style="color:${TEXT};">${invoiceNumber}</strong>.
    </p>

    <div style="margin:0 0 20px;padding:18px 20px;background:${SOFT};border-radius:20px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="padding:6px 0;font-size:13px;color:${TEXT2};">Invoice</td>
            <td style="padding:6px 0;font-size:13px;font-weight:600;color:${TEXT};text-align:right;">${invoiceNumber}</td></tr>
        <tr><td style="padding:6px 0;font-size:13px;color:${TEXT2};">Amount</td>
            <td style="padding:6px 0;font-size:15px;font-weight:600;color:${NAN_BLUE};text-align:right;">${fmtAmt}</td></tr>
        <tr><td style="padding:6px 0;font-size:13px;color:${TEXT2};">From</td>
            <td style="padding:6px 0;font-size:13px;font-weight:600;color:${TEXT};text-align:right;">${customerName}</td></tr>
        <tr><td style="padding:8px 0 0;font-size:13px;color:${TEXT2};">Status</td>
            <td style="padding:8px 0 0;text-align:right;">
              <span style="background:${statusBg};color:${statusColor};padding:4px 12px;border-radius:20px;font-size:12px;font-weight:500;">${statusText}</span>
            </td></tr>
      </table>
    </div>

    <div style="margin:0 0 20px;padding:16px 20px;background:rgba(18,89,245,0.08);border-radius:20px;">
      <p style="margin:0 0 6px;font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${NAN_BLUE};">Nαn AI Reconciliation</p>
      <p style="margin:0;font-size:13px;color:${TEXT};line-height:1.6;">${aiSummary}</p>
      ${txHash ? `<p style="margin:10px 0 0;font-size:11px;color:${TEXT2};">Tx: ${txHash.slice(0, 14)}...${txHash.slice(-8)}</p>` : ''}
    </div>

    <a href="https://nanarc.xyz/?invoiceCheck=${encodeURIComponent(invoiceId)}"
      style="display:block;margin-top:20px;padding:15px 24px;background:${NAN_BLUE};color:#fff;text-align:center;border-radius:28px;font-size:15px;font-weight:600;text-decoration:none;">
      View Invoice in Nαn
    </a>
  `)

  return { subject, html }
}

/** ── Payment receipt (to the payer, once the payment is confirmed onchain) ── */
export function invoiceReceiptEmail(opts: {
  invoiceNumber: string
  businessName: string
  amount: number
  currency: string
  txHash?: string
}): { subject: string; html: string } {
  const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const business = esc(opts.businessName || 'the sender')
  const number   = esc(opts.invoiceNumber)
  const fmtAmt   = `${opts.amount.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${esc(opts.currency)}`
  const subject  = `Receipt: ${fmtAmt} paid to ${opts.businessName || 'Nαn'} (${opts.invoiceNumber})`
  const tx = opts.txHash && /^0x[0-9a-fA-F]{64}$/.test(opts.txHash) ? opts.txHash : ''
  const html = wrapper(`
    <h1 style="margin:0 0 6px;font-size:22px;font-weight:600;color:${TEXT};letter-spacing:-0.02em;">Payment received</h1>
    <p style="margin:0 0 20px;font-size:14px;color:${TEXT2};line-height:1.55;">
      Your payment to <strong style="color:${TEXT};">${business}</strong> for ${number} was confirmed. Keep this email as your receipt.
    </p>
    <div style="margin:0 0 20px;padding:18px 20px;background:${SOFT};border-radius:20px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="padding:6px 0;font-size:13px;color:${TEXT2};">Invoice</td>
            <td style="padding:6px 0;font-size:13px;font-weight:600;color:${TEXT};text-align:right;">${number}</td></tr>
        <tr><td style="padding:6px 0;font-size:13px;color:${TEXT2};">Paid to</td>
            <td style="padding:6px 0;font-size:13px;font-weight:600;color:${TEXT};text-align:right;">${business}</td></tr>
        <tr><td style="padding:6px 0;font-size:13px;color:${TEXT2};">Amount</td>
            <td style="padding:6px 0;font-size:15px;font-weight:600;color:${NAN_BLUE};text-align:right;">${fmtAmt}</td></tr>
        ${tx ? `<tr><td style="padding:6px 0;font-size:13px;color:${TEXT2};">Transaction</td>
            <td style="padding:6px 0;font-size:12px;text-align:right;"><a href="https://explorer.arc.io/tx/${tx}" style="color:${NAN_BLUE};text-decoration:none;">${tx.slice(0, 10)}…${tx.slice(-6)}</a></td></tr>` : ''}
      </table>
    </div>
    <p style="margin:0;font-size:12px;color:${TEXT2};line-height:1.55;">Sent by Nαn, payments on Arc with Circle USDC.</p>
  `)
  return { subject, html }
}

/** ── Returning user sign-in email ──────────────────────────────────────── */
export function returningUserEmail(email: string, code: string): { subject: string; html: string } {
  const subject = `${code} — Your Nαn sign-in code`

  const html = wrapper(`
    <h1 style="margin:0 0 6px;font-size:24px;font-weight:600;color:${TEXT};letter-spacing:-0.02em;">
      Welcome back 👋
    </h1>
    <p style="margin:0 0 20px;font-size:14px;color:${TEXT2};line-height:1.55;">
      Here's your sign-in code for <strong style="color:${TEXT};">${email}</strong>.
      Your wallet and balances are exactly where you left them.
    </p>

    ${otpBox(code)}

    <p style="margin:20px 0 0;font-size:13px;color:${TEXT2};line-height:1.55;text-align:center;">
      Good to have you back. Your Circle wallet on Arc is ready.
    </p>

    <a href="https://nanarc.xyz" style="display:block;margin-top:20px;padding:15px 24px;background:${NAN_BLUE};
      color:#fff;text-align:center;border-radius:28px;font-size:15px;font-weight:600;
      text-decoration:none;letter-spacing:-0.01em;">
      Sign in to Nαn →
    </a>
  `)

  return { subject, html }
}

/** ── Identity check passed ("you are verified"): sent once, when the person's account becomes verified ─────────────── */
export function verifiedEmail(opts: { email?: string; name?: string }): { subject: string; html: string; text: string } {
  const name = firstNameFor(opts.name, opts.email)
  const subject = 'You are verified on Nαn'
  const things = [
    ['Send naira to any bank', 'Pay any Nigerian bank account from your Nαn wallet.'],
    ['Get your naira account number', 'Receive naira straight into your Nαn account.'],
  ]
  const rows = things.map(([t, d], i) => `
      <tr><td style="padding:${i ? '12px' : '0'} 0 0;">
        <p style="margin:0;font-size:14px;font-weight:600;color:${TEXT};">${t}</p>
        <p style="margin:2px 0 0;font-size:13px;color:${TEXT2};line-height:1.5;">${d}</p>
      </td></tr>`).join('')
  const html = wrapper(`
    <p style="margin:0 0 14px;"><span style="display:inline-block;background:${GOOD_BG};color:${GOOD};padding:4px 12px;border-radius:20px;font-size:12px;font-weight:500;">Verified</span></p>
    <h1 style="margin:0 0 8px;font-size:24px;font-weight:600;color:${TEXT};letter-spacing:-0.02em;">${greeting(name)} you are verified</h1>
    <p style="margin:0 0 20px;font-size:15px;color:${TEXT2};line-height:1.6;">Your identity check is complete, so there is nothing more to do. Bank payments and your naira account are now open to you.</p>
    ${card(`<p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${TEXT3};">What you can do now</p><table width="100%" cellpadding="0" cellspacing="0">${rows}</table>`)}
    ${button('https://nanarc.xyz', 'Open Nαn')}
    <p style="margin:20px 0 0;font-size:13px;color:${TEXT2};line-height:1.55;">If you did not ask for this check, write to us at <a href="mailto:${CONTACT_EMAIL}" style="color:${NAN_BLUE};text-decoration:none;">${CONTACT_EMAIL}</a>.</p>
  `)
  const text = `${name ? `Hi ${name}` : 'Hi there'}, you are verified.\n\nYour identity check is complete, so there is nothing more to do. Bank payments and your naira account are now open to you.\n\nWhat you can do now:\n- Send naira to any bank\n- Get your naira account number\n\nOpen Nαn: https://nanarc.xyz\n\nIf you did not ask for this check, write to us at ${CONTACT_EMAIL}.`
  return { subject, html, text }
}
