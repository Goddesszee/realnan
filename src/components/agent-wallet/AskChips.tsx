import { Repeat, ArrowLeftRight, Waypoints } from 'lucide-react'
import { F, BLUE, type Theme } from './types'

interface Props {
  C: Theme
  onAsk: (text: string) => void
}

const CHIPS = [
  { label: 'Swap', Icon: ArrowLeftRight, text: 'Swap ' },
  { label: 'Recurring', Icon: Repeat, text: 'Set up a recurring payment of ' },
  { label: 'Bridge', Icon: Waypoints, text: 'Bridge ' },
]

/** One-tap starters. Each opens NAN AI with the request already typed. */
export function AskChips({ C, onAsk }: Props) {
  return (
    <section aria-label="Ask your agent">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        {CHIPS.map(({ label, Icon, text }) => (
          <button key={label} onClick={() => onAsk(text)} style={{ minHeight: 68, padding: '8px 6px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, cursor: 'pointer', fontFamily: F, fontSize: 13.5, fontWeight: 600, color: C.text, minWidth: 0, WebkitTapHighlightColor: 'transparent' }}>
            <span aria-hidden="true" style={{ width: 30, height: 30, borderRadius: 15, flexShrink: 0, background: 'var(--nan-blue-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={16} color={BLUE} strokeWidth={2} />
            </span>
            <span style={{ maxWidth: '100%', whiteSpace: 'nowrap' }}>{label}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
