import { Repeat, Send, Sparkles, ArrowLeftRight } from 'lucide-react'
import { F, BLUE, type Theme } from './types'

interface Props {
  C: Theme
  onAsk: (text: string) => void
  /** Opens the Services page directly, no chat needed. */
  onServices?: () => void
}

const CHIPS = [
  { label: 'Pay a service', Icon: Sparkles, text: 'Pay for a service for me. Show me what is available.' },
  { label: 'Send USDC', Icon: Send, text: 'Send USDC to ' },
  { label: 'Swap', Icon: ArrowLeftRight, text: 'Swap ' },
  { label: 'Recurring', Icon: Repeat, text: 'Set up a recurring payment of ' },
]

/** One-tap starters. Each opens NAN AI with the request already typed. */
export function AskChips({ C, onAsk, onServices }: Props) {
  return (
    <section aria-label="Ask your agent">
      <div style={{ fontSize: 15, fontWeight: 600, color: C.text, margin: '0 2px 8px' }}>Ask your agent</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {CHIPS.map(({ label, Icon, text }) => (
          <button key={label} onClick={() => (label === 'Pay a service' && onServices ? onServices() : onAsk(text))} style={{ minHeight: 52, padding: '0 12px', display: 'flex', alignItems: 'center', gap: 10, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, cursor: 'pointer', fontFamily: F, fontSize: 13.5, fontWeight: 600, color: C.text, textAlign: 'left', minWidth: 0, WebkitTapHighlightColor: 'transparent' }}>
            <span aria-hidden="true" style={{ width: 30, height: 30, borderRadius: 15, flexShrink: 0, background: 'var(--nan-blue-dim)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={15} color={BLUE} strokeWidth={2} />
            </span>
            <span style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
