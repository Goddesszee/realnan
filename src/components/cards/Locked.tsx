/** What each tab looks like before the wallet is set up: the real layout with a single button to begin. */
import { CardVisual } from './CardVisual'
import { Btn } from './ui'

export function LockedCards({ onStart, label, disabled }: { onStart: () => void; label: string; disabled?: boolean }) {
  return (
    <div>
      <div style={{ marginBottom: 14 }}><CardVisual muted={disabled} /></div>
      <Btn onClick={onStart} disabled={disabled}>{label}</Btn>
    </div>
  )
}
