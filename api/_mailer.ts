/**
 * api/_mailer.ts - sends an email that arrives from "Nαn".
 *
 * Uses Resend when RESEND_API_KEY and RESEND_FROM are set, otherwise SMTP (SMTP_HOST, SMTP_USER, SMTP_PASS). With neither, nothing is sent and
 * false is returned, so a missing mail setup never breaks the action that wanted to tell someone something. Never throws.
 */
const NAME = 'Nαn'

/** "Nαn <hello@nanarc.xyz>": a sender that already has a name is kept as it is. */
export function fromAddress(raw: string | undefined): string {
  const v = (raw ?? '').trim()
  if (!v) return ''
  return v.includes('<') ? v : `${NAME} <${v}>`
}

export async function sendNanMail(o: { to: string; subject: string; html: string; text?: string }): Promise<boolean> {
  if (!/^\S+@\S+\.\S+$/.test(o.to)) return false
  try {
    if (process.env.RESEND_API_KEY && process.env.RESEND_FROM) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: fromAddress(process.env.RESEND_FROM), to: o.to, subject: o.subject, html: o.html, ...(o.text ? { text: o.text } : {}) }),
      })
      return r.ok
    }
    if (process.env.SMTP_HOST && process.env.SMTP_USER) {
      const nm = await import('nodemailer')
      const port = parseInt(process.env.SMTP_PORT ?? '465')
      const t = nm.default.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
      await t.sendMail({ from: fromAddress(process.env.SMTP_USER), to: o.to, subject: o.subject, html: o.html, ...(o.text ? { text: o.text } : {}) })
      return true
    }
  } catch (e) { console.warn('[mail] could not send:', e instanceof Error ? e.message : e) }
  return false
}
