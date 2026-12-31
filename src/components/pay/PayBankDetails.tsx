/**
 * PayBankDetails - "Pay by bank transfer": the naira account and the international accounts (USD, EUR, GBP and more) the person can be paid on.
 * It is part of the card, so it prints with the invoice, the payment request and the Nαn link. Shows nothing when they have not shared any.
 */
import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { isNaira, usePayDetails, type PayAccount } from '../../lib/pay-details'
import { PAY } from './PayParts'

const F = "'DM Sans', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"

function CopyValue({ value }: { value: string }) {
  const [done, setDone] = useState(false)
  const copy = () => {
    navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1800) }).catch(() => toast.error('Could not copy. Press and hold to copy.'))
  }
  return (
    <button className="pay-noprint" onClick={copy} aria-label="Copy" style={{ flexShrink: 0, width: 28, height: 28, borderRadius: 8, border: 'none', cursor: 'pointer', background: done ? 'rgba(16,185,129,0.12)' : PAY.tint, color: done ? '#047857' : PAY.blue, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
      {done ? <Check size={14} /> : <Copy size={14} />}
    </button>
  )
}

export function AccountCard({ a }: { a: PayAccount }) {
  return (
    <div style={{ background: 'rgba(18,89,245,0.05)', border: `1px solid ${PAY.tintStrong}`, borderRadius: 14, padding: '12px 14px', marginBottom: 10, breakInside: 'avoid' }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: PAY.blue, marginBottom: 6 }}>{a.title} ({a.code})</div>
      {a.rows.map(([k, v]) => (
        <div key={k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '5px 0' }}>
          <span style={{ fontSize: 12, color: PAY.muted, flexShrink: 0 }}>{k}</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: PAY.ink, fontFamily: /number|iban|code|swift|bic|routing/i.test(k) ? MONO : F, textAlign: 'right', overflowWrap: 'anywhere' }}>{v}</span>
            <CopyValue value={v} />
          </span>
        </div>
      ))}
    </div>
  )
}

export function PayBankDetails({ address }: { address?: string | null }) {
  const list = usePayDetails(address)
  if (!list || list.length === 0) return null
  const naira = list.filter(isNaira)
  const world = list.filter(a => !isNaira(a))
  const group = (label: string, items: PayAccount[]) => items.length > 0 && (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: PAY.muted, marginBottom: 8 }}>{label}</div>
      {items.map(a => <AccountCard key={a.code} a={a} />)}
    </div>
  )
  return (
    // On screen the "Bank transfer" choice shows these one currency at a time; the full list is kept for the printed copy.
    <div className="pay-printonly" style={{ padding: '4px 24px 22px', fontFamily: F }}>
      <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: PAY.blue }}>Other ways to pay: bank transfer</div>
      <div style={{ fontSize: 12.5, color: PAY.muted, lineHeight: 1.5, marginTop: 4 }}>
        Pay by bank transfer to any account below. The money arrives in their Nαn account.
      </div>
      {group('Naira', naira)}
      {group('International', world)}
    </div>
  )
}
