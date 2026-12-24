/** The 1% Nαn fee on a USDC purchase: what is due and one button to pay it. Shows nothing when nothing is due. */
import { Loader2 } from 'lucide-react'
import type { OnrampFeeStatus } from '../../lib/onramp-fee'

const F = "'DM Sans', -apple-system, sans-serif"

interface Props { status: OnrampFeeStatus | null; busy: boolean; note: string; error: string; onPay: () => void }

export function OnrampFeeCard({ status, busy, note, error, onPay }: Props) {
  if (!status || !(status.dueUsd > 0)) return null
  return (
    <div role="status" style={{ marginBottom: 14, padding: '14px 16px', borderRadius: 18, background: 'rgba(11,79,224,0.08)', fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--nan-text)' }}>Nαn fee: ${status.dueUsd.toFixed(2)}</div>
          <div style={{ fontSize: 12.5, lineHeight: 1.45, color: 'var(--nan-text2)', marginTop: 2 }}>{status.bps / 100}% of the USDC you bought, paid from your wallet. Pay it before your next purchase.</div>
        </div>
        <button onClick={onPay} disabled={busy} className="nan-home-hit"
          style={{ height: 40, padding: '0 18px', borderRadius: 20, border: 'none', background: 'var(--nan-solid-bg, #0B4FE0)', color: 'var(--nan-solid-fg, #fff)', fontFamily: F, fontSize: 13.5, fontWeight: 500, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.7 : 1, flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {busy ? <><Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> Paying</> : 'Pay fee'}
        </button>
      </div>
      {busy && note && <div style={{ fontSize: 12, color: 'var(--nan-text2)', marginTop: 8 }}>{note}</div>}
      {error && <div role="alert" style={{ fontSize: 12.5, color: '#EF4444', marginTop: 8 }}>{error}</div>}
    </div>
  )
}
