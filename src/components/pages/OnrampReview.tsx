import { useState } from 'react'
import { AlertCircle, Check, Copy, Pencil } from 'lucide-react'
import { AmountKeypad } from '../ui/AmountKeypad'
import { onrampFee } from '../../lib/fees'

const F = "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
const PRESETS = [20, 50, 100, 200]
const usd = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export interface OnrampReviewProps {
  amount: number
  onAmount: (n: number) => void
  destination?: string
  /** A purchase paid straight to a merchant: no Nαn fee and a different wording. */
  merchant?: boolean
  note?: string | null
  error?: string | null
  onPay: () => void
}

/**
 * Buying USDC with a card, in Nαn's own look: the amount, what it costs, where it lands and one button. Circle's secure checkout opens only after
 * "Pay", with the amount already filled in, so nobody types it twice.
 */
export function OnrampReview({ amount, onAmount, destination, merchant, note, error, onPay }: OnrampReviewProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(String(amount))
  const [pending, setPending] = useState(false)
  const [copied, setCopied] = useState(false)
  const fee = merchant ? 0 : onrampFee(amount)
  const draftNum = parseFloat(draft) || 0

  const copy = () => {
    if (!destination) return
    void navigator.clipboard.writeText(destination).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) }).catch(() => undefined)
  }

  const head = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      {/* The page header above already has the back arrow, so this row only has a Cancel while the amount is being edited. */}
      {editing && (
        <button onClick={() => setEditing(false)} className="nan-home-hit"
          style={{ height: 36, padding: '0 14px', borderRadius: 18, border: 'none', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontFamily: F, fontSize: 14, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>Cancel</button>
      )}
      <div style={{ flex: 1, textAlign: editing ? 'center' : 'left', paddingRight: editing ? 66 : 0 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--nan-text)' }}>Edit amount</div>
      </div>
    </div>
  )

  if (editing) {
    const ok = !pending && draftNum >= 1
    return (
      <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', minHeight: 'calc(100dvh - 150px)' }}>
        {head}
        <AmountKeypad plain calc compact value={draft} onChange={setDraft} symbol="USD" onPendingChange={setPending}
          between={(
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, margin: '0 0 6px' }}>
              {PRESETS.map(p => (
                <button key={p} onClick={() => setDraft(String(p))} aria-pressed={draftNum === p} className="nan-home-hit"
                  style={{ height: 42, borderRadius: 21, border: 'none', background: draftNum === p ? 'var(--nan-blue-dim)' : 'var(--nan-surface2)', color: draftNum === p ? 'var(--nan-blue)' : 'var(--nan-text)', fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
                  ${p}
                </button>
              ))}
            </div>
          )} />
        <button disabled={!ok} onClick={() => { onAmount(draftNum); setEditing(false) }} className="nan-home-hit"
          style={{ flexShrink: 0, width: '100%', height: 56, marginTop: 8, borderRadius: 28, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontFamily: F, fontSize: 16.5, fontWeight: 600, cursor: ok ? 'pointer' : 'default', opacity: ok ? 1 : 0.5, boxShadow: ok ? '0 10px 22px rgba(18,89,245,0.28)' : 'none' }}>
          {draftNum >= 1 ? `Use $${usd(draftNum)}` : 'Enter an amount'}
        </button>
      </div>
    )
  }

  const rows: Array<{ label: string; value: string }> = [
    { label: 'You pay', value: `$${usd(amount)}` },
    ...(merchant ? [] : [{ label: 'Nαn fee (1%)', value: `≈ $${usd(fee)}` }]),
  ]

  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', minHeight: 'calc(100dvh - 230px)' }}>
      <div style={{ flex: 1, minHeight: 130, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        <div style={{ fontSize: 13.5, color: 'var(--nan-text3)' }}>{merchant ? 'Merchant gets' : 'You get'}</div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8, marginTop: 2 }}>
          <span style={{ fontSize: 'min(clamp(44px, 14vw, 60px), 9dvh)', fontWeight: 500, letterSpacing: '-0.035em', lineHeight: 1.05, color: 'var(--nan-text)', fontVariantNumeric: 'tabular-nums' }}>{usd(amount)}</span>
          <span style={{ fontSize: 17, fontWeight: 600, color: 'var(--nan-text3)' }}>USDC</span>
        </div>
        <button onClick={() => { setDraft(String(amount)); setEditing(true) }} className="nan-home-hit"
          style={{ marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 6, height: 34, padding: '0 14px', borderRadius: 17, border: 'none', background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)', fontFamily: F, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
          <Pencil size={13} strokeWidth={2.4} /> Edit amount
        </button>
      </div>

      {note && <div style={{ margin: '0 0 10px', padding: '10px 14px', borderRadius: 16, background: 'var(--nan-blue-dim)', color: 'var(--nan-text)', fontSize: 13.5, lineHeight: 1.4 }}>{note}</div>}

      <div style={{ borderRadius: 22, border: '1px solid var(--nan-bdr)', padding: '2px 16px' }}>
        {rows.map(r => (
          <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 46, borderBottom: '1px solid var(--nan-bdr)' }}>
            <span style={{ fontSize: 14.5, color: 'var(--nan-text2)' }}>{r.label}</span>
            <span style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--nan-text)', fontVariantNumeric: 'tabular-nums' }}>{r.value}</span>
          </div>
        ))}
        {destination && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 46 }}>
            <span style={{ fontSize: 14.5, color: 'var(--nan-text2)' }}>{merchant ? 'Merchant' : 'Lands in'}</span>
            <button onClick={copy} className="nan-home-hit" aria-label="Copy address" style={{ display: 'flex', alignItems: 'center', gap: 6, border: 'none', background: 'none', color: 'var(--nan-text)', fontFamily: F, fontSize: 14.5, fontWeight: 600, cursor: 'pointer', padding: 0 }}>
              {destination.slice(0, 6)}…{destination.slice(-4)} {copied ? <Check size={14} color="var(--nan-blue)" /> : <Copy size={14} color="var(--nan-text3)" />}
            </button>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" style={{ display: 'flex', gap: 10, padding: '12px 14px', borderRadius: 16, background: 'rgba(239,68,68,0.08)', marginTop: 10 }}>
          <AlertCircle size={16} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
          <p style={{ color: '#EF4444', fontSize: 13.5, margin: 0, lineHeight: 1.45 }}>{error}</p>
        </div>
      )}

      <button onClick={onPay} disabled={amount < 1} className="nan-home-hit"
        style={{ flexShrink: 0, width: '100%', height: 56, borderRadius: 28, border: 'none', marginTop: 12, background: 'var(--nan-blue)', color: '#fff', fontFamily: F, fontSize: 16.5, fontWeight: 600, cursor: 'pointer', opacity: amount < 1 ? 0.5 : 1, boxShadow: '0 12px 24px rgba(18,89,245,0.28)' }}>
        {merchant ? `Pay $${usd(amount)} with card` : `Pay $${usd(amount)}`}
      </button>
    </div>
  )
}
