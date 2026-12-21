/** The network chips shown above a crypto address on the Send screen. Arc is the person's own wallet; the rest go through the payments account. */
import { BDR, BLUE, F, SURF2, T2, TEXT } from '../cards/ui'
import { NetworkLogo } from '../ui/NetworkLogo'

export const SEND_NETWORKS = ['Arc', 'Base', 'Arbitrum', 'Ethereum', 'Optimism', 'Polygon', 'Avalanche', 'Solana'] as const

export function SendNetworkPicker({ value, onChange }: { value: string; onChange: (n: string) => void }) {
  return (
    <div style={{ marginBottom: 12, fontFamily: F }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Network</div>
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none', margin: '0 -2px', padding: '2px' }}>
        {SEND_NETWORKS.map(n => (
          <button key={n} type="button" onClick={() => onChange(n)} aria-pressed={value === n}
            style={{ minHeight: 40, flexShrink: 0, padding: '0 14px 0 6px', display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 20, fontFamily: F, fontSize: 13, fontWeight: 600, cursor: 'pointer', border: `1px solid ${value === n ? BLUE : BDR}`, background: value === n ? 'rgba(22,119,255,0.10)' : SURF2, color: value === n ? BLUE : n === 'Arc' ? TEXT : T2 }}>
            <NetworkLogo name={n} size={26} />{n}
          </button>
        ))}
      </div>
    </div>
  )
}
