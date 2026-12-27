import { Repeat, ArrowLeftRight, Network } from 'lucide-react'
import { F, BLUE, type Theme } from './types'

interface Props {
  C: Theme
  onAsk: (text: string) => void
}

const CHIPS = [
  { label: 'Swap', Icon: ArrowLeftRight, text: 'Swap ' },
  { label: 'Recurring', Icon: Repeat, text: 'Set up a recurring payment of ' },
  { label: 'Bridge', Icon: Network, text: 'Bridge ' },
]

/** One-tap starters. Each opens NAN AI with the request already typed. */
export function AskChips({ C, onAsk }: Props) {
  return (
    <section aria-label="Ask your agent">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        {CHIPS.map(({ label, Icon, text }) => (
          <button key={label} onClick={() => onAsk(text)} style={{ minHeight: 44, padding: '0 8px', display: 'flex', alignItems: 'center', gap: 6, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 600, color: C.text, textAlign: 'left', minWidth: 0, WebkitTapHighlightColor: 'transparent' }}>
            <span aria-hidden="true" style={{ width: 26, height: 26, borderRadius: 13, flexShrink: 0, background: 'var(--nan-blue-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={15} color={BLUE} strokeWidth={2} />
            </span>
            <span style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
