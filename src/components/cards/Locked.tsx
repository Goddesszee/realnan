/** What each tab looks like before the wallet is set up: the real layout with a single button to begin. */
import { Landmark, Globe } from 'lucide-react'
import { CardVisual } from './CardVisual'
import { Btn, Card, F, T2, T3, TEXT } from './ui'

export function LockedCards({ onStart, label, disabled }: { onStart: () => void; label: string; disabled?: boolean }) {
  return (
    <div>
      <div style={{ marginBottom: 14 }}><CardVisual name="Your NAN card" muted={disabled} /></div>
      <Card>
        <div style={{ fontSize: 15, fontWeight: 700, color: TEXT, marginBottom: 4, fontFamily: F }}>Spend USDC anywhere online</div>
        <div style={{ fontSize: 13, color: T2, marginBottom: 14 }}>Make a virtual USD card in seconds, add money, freeze it any time.</div>
        <Btn onClick={onStart} disabled={disabled}>{label}</Btn>
      </Card>
    </div>
  )
}

const TILES = [
  { code: 'NGN', name: 'Naira account', Icon: Landmark },
  { code: 'USD', name: 'US dollar account', Icon: Globe },
  { code: 'GBP', name: 'Pound account', Icon: Globe },
  { code: 'EUR', name: 'Euro account', Icon: Globe },
  { code: 'CAD', name: 'Canadian dollar account', Icon: Globe },
  { code: 'AED', name: 'Dirham account', Icon: Globe },
]

export function LockedAccounts({ onStart, label, disabled }: { onStart: () => void; label: string; disabled?: boolean }) {
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
        {TILES.map(({ code, name, Icon }) => (
          <div key={code} style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 14, padding: 14, fontFamily: F }}>
            <span style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(22,119,255,0.10)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}><Icon size={17} /></span>
            <div style={{ fontSize: 15, fontWeight: 700, color: TEXT }}>{code}</div>
            <div style={{ fontSize: 12, color: T3 }}>{name}</div>
          </div>
        ))}
      </div>
      <Btn onClick={onStart} disabled={disabled}>{label}</Btn>
    </div>
  )
}
