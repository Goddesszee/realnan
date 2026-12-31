/**
 * PayParts - the one look for every public pay page (invoice, payment request, split, Nαn link):
 * a light page, the Nαn logo on top, and a document-style card with a soft Nαn watermark, the issuer's logo when they have one,
 * a dashed tear line. The Nαn logo and "Borderless payment" sit at the top of the card, so they print with it. No blue header block.
 */
import type { CSSProperties, ReactNode } from 'react'
import { Lock, ShieldCheck } from 'lucide-react'
import { NanMark } from '../NanMark'

export const PAY = { blue: '#1259F5', ink: '#0B1220', muted: '#6B7280', line: '#E6EAF2', page: '#F3F5F9', tint: 'rgba(18,89,245,0.08)', tintStrong: 'rgba(18,89,245,0.16)' } as const
const F = "'DM Sans', -apple-system, sans-serif"

/** The top of every pay page is now inside the card (see PayBrand), so this only keeps clear room for the floating language button. */
export function PayTopBar() {
  return <div className="pay-noprint" aria-hidden style={{ height: 52 }} />
}

/** The Nαn logo with "Borderless payment" in Nαn blue. It sits at the top of the card, so it is part of the receipt when it is printed. */
export function PayBrand() {
  return (
    <div style={{ padding: '22px 24px 0', fontFamily: F }}>
      <NanMark height={34} />
      <div style={{ fontSize: 9.5, fontWeight: 600, letterSpacing: '0.22em', color: PAY.blue, marginTop: 6, textTransform: 'uppercase' }}>Borderless payment</div>
    </div>
  )
}

/** Print rules for every pay page: only the card prints (no buttons, no language switch), on white paper, with the logo and watermark kept. */
export function PayPrintStyles() {
  return (
    <style>{`
      .pay-printonly { display: none; }
      @media print {
        .pay-printonly { display: block !important; }
        html, body, #root { background: #fff !important; height: auto !important; overflow: visible !important; }
        .pay-noprint, [aria-label="Language"] { display: none !important; }
        .pay-page { background: #fff !important; min-height: 0 !important; overflow: visible !important; }
        .pay-doc { box-shadow: none !important; border-radius: 0 !important; break-inside: avoid; }
        .pay-notch { display: none !important; }
        * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        @page { size: A4 portrait; margin: 12mm; }
      }
    `}</style>
  )
}

/** The page behind the cards. */
export function PayPage({ children, top = true }: { children: ReactNode; top?: boolean }) {
  return (
    <div className="pay-page" style={{ minHeight: '100dvh', background: PAY.page, fontFamily: F, overflowY: 'auto', overflowX: 'hidden', WebkitOverflowScrolling: 'touch' }}>
      <PayPrintStyles />
      {top && <PayTopBar />}
      {children}
    </div>
  )
}

/** The document card: white, soft shadow, with the Nαn watermark tilted behind everything. */
export function PayDocument({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="pay-doc" style={{ position: 'relative', background: '#fff', borderRadius: 24, boxShadow: '0 8px 40px rgba(18,40,90,0.10)', overflow: 'hidden', ...style }}>
      <div aria-hidden style={{ position: 'absolute', left: '50%', top: '52%', transform: 'translate(-50%, -50%) rotate(-15deg)', opacity: 0.05, pointerEvents: 'none' }}>
        <NanMark height={230} />
      </div>
      <div style={{ position: 'relative' }}>
        <PayBrand />
        {children}
      </div>
    </div>
  )
}

/** Who is asking for the money: their logo (or an initial), a label and their name. */
export function PayIssuer({ label, name, logoUrl: rawLogo, handle, initial }: { label: string; name: string; logoUrl?: string; handle?: string; initial?: string }) {
  // Only a small picture saved as data is shown, never an address from somewhere else.
  const logoUrl = rawLogo && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(rawLogo) ? rawLogo : undefined
  const letter = (initial ?? name.trim()[0] ?? 'N').toUpperCase()
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '24px 24px 0' }}>
      <div style={{ width: 56, height: 56, borderRadius: 16, flexShrink: 0, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', background: logoUrl ? '#fff' : PAY.tint, border: `1px solid ${logoUrl ? PAY.line : PAY.tintStrong}`, color: PAY.blue, fontSize: 22, fontWeight: 600 }}>
        {logoUrl ? <img src={logoUrl} alt={`${name} logo`} style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : letter}
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 10.5, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: PAY.muted, marginBottom: 3 }}>{label}</div>
        <div style={{ fontSize: 18, fontWeight: 600, color: PAY.ink, letterSpacing: '-0.02em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
        {handle && <div style={{ fontSize: 13, fontWeight: 600, color: PAY.blue, marginTop: 1 }}>@{handle.replace(/^@/, '')}</div>}
      </div>
    </div>
  )
}

/** The big number: label in Nαn blue, the amount in ink, the currency muted, and an optional chip (for example the due date). */
export function PayAmount({ label = 'Amount due', amount, currency, chip, sub }: { label?: string; amount: string; currency: string; chip?: ReactNode; sub?: ReactNode }) {
  return (
    <div style={{ padding: '22px 24px 22px' }}>
      <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: PAY.blue, marginBottom: 8 }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 'clamp(38px, 12vw, 52px)', fontWeight: 600, color: PAY.ink, letterSpacing: '-0.04em', lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{amount}</span>
        <span style={{ fontSize: 17, fontWeight: 600, color: PAY.muted }}>{currency}</span>
      </div>
      {sub && <div style={{ marginTop: 8 }}>{sub}</div>}
      {chip && <div style={{ marginTop: 14 }}>{chip}</div>}
    </div>
  )
}

/** A soft blue chip such as "Due Feb 23, 2027". */
export function PayChip({ children, tone = 'blue' }: { children: ReactNode; tone?: 'blue' | 'amber' | 'green' | 'red' }) {
  const t = { blue: [PAY.tint, PAY.blue], amber: ['rgba(245,158,11,0.12)', '#B45309'], green: ['rgba(16,185,129,0.12)', '#047857'], red: ['rgba(239,68,68,0.10)', '#B91C1C'] }[tone]
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, background: t[0], color: t[1], fontSize: 12.5, fontWeight: 600 }}>{children}</span>
}

/** A dashed tear line with a notch cut into each side, like a ticket. */
export function TearLine() {
  const notch: CSSProperties = { position: 'absolute', top: -13, width: 26, height: 26, borderRadius: '50%', background: PAY.page }
  return (
    <div aria-hidden style={{ position: 'relative', height: 0, margin: '0 0' }}>
      <div style={{ position: 'absolute', left: 22, right: 22, top: 0, borderTop: `2px dashed ${PAY.line}` }} />
      <div className="pay-notch" style={{ ...notch, left: -13 }} />
      <div className="pay-notch" style={{ ...notch, right: -13 }} />
    </div>
  )
}

/** The line under every pay card. */
export function PayFooter() {
  return (
    <div className="pay-noprint" style={{ marginTop: 22, textAlign: 'center', fontFamily: F }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 999, background: 'rgba(16,185,129,0.10)', color: '#047857', fontSize: 11.5, fontWeight: 600 }}>
        <Lock size={12} aria-hidden /> Secure payment
      </div>
      <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: PAY.muted, fontSize: 11.5 }}>
        <NanMark height={13} color={PAY.muted} />
        <span>Borderless payment · Powered by Nαn</span>
      </div>
    </div>
  )
}

/** Who is being paid, and the plain safety facts, right under the amount: the name, that the amount is fixed, and that Nαn never asks for a PIN by message. */
export function PaySafety({ name, handle, fixedAmount = true }: { name: string; handle?: string; fixedAmount?: boolean }) {
  const clean = handle?.replace(/^@/, '')
  return (
    <div className="pay-noprint" role="note" style={{ margin: '0 24px 18px', padding: '10px 12px', borderRadius: 14, background: 'rgba(16,185,129,0.08)', display: 'flex', gap: 10, alignItems: 'flex-start', fontFamily: F }}>
      <ShieldCheck size={18} color="#047857" aria-hidden style={{ flexShrink: 0, marginTop: 1 }} />
      <div style={{ fontSize: 12.5, lineHeight: 1.5, color: '#065F46' }}>
        <b style={{ fontWeight: 600 }}>You are paying {name}{clean ? ` (@${clean})` : ''}.</b>{' '}
        {fixedAmount ? 'The amount is set by them and cannot be changed here. ' : ''}Only pay someone you know. Nαn never asks for your PIN by message or call.
      </div>
    </div>
  )
}
