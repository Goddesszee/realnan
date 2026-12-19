import { Repeat, Send, Sparkles, ArrowLeftRight } from 'lucide-react'
import { F, BLUE, type Theme } from './types'

interface Props {
  C: Theme
  onAsk: (text: string) => void
}

const CHIPS = [
  { label: 'Pay for a service', Icon: Sparkles, text: 'Pay for a service for me. Show me what is available.' },
  { label: 'Send USDC', Icon: Send, text: 'Send USDC to ' },
  { label: 'Swap', Icon: ArrowLeftRight, text: 'Swap ' },
  { label: 'Recurring payment', Icon: Repeat, text: 'Set up a recurring payment of ' },
]

/** One-tap starters. Each opens NAN AI with the request already typed. */
export function AskChips({ C, onAsk }: Props) {
  return (
    <section aria-label="Ask your agent">
      <div style={{ fontSize: 15, fontWeight: 600, color: C.text, margin: '2px 2px 10px' }}>Ask your agent</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {CHIPS.map(({ label, Icon, text }) => (
          <button key={label} onClick={() => onAsk(text)} style={{ minHeight: 52, padding: '0 12px', display: 'flex', alignItems: 'center', gap: 9, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, color: C.text, textAlign: 'left', minWidth: 0, WebkitTapHighlightColor: 'transparent' }}>
            <Icon size={17} color={BLUE} strokeWidth={2} style={{ flexShrink: 0 }} />
            <span style={{ minWidth: 0, lineHeight: 1.25 }}>{label}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
