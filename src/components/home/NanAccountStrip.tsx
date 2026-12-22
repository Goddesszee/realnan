import { ArrowDownToLine, Send } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, NUM } from './shared'

const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })

/**
 * The NAN account on Home: the money you can spend on a bank payout right now, with the two things you do with it. It appears once the account
 * exists and its balance has been read, so nobody sees a made-up figure.
 */
export function NanAccountStrip({ C, hidden, usd, perUsd, eurc, onAdd, onSend }: {
  C: NanTheme; hidden: boolean; usd: number | null; perUsd?: number; eurc: number; onAdd: () => void; onSend: () => void
}) {
  if (usd === null) return null
  const mask = (v: string) => (hidden ? '••••' : v)
  const btn = { flex: 1, minHeight: 44, borderRadius: 14, border: `1px solid ${C.bdr}`, background: C.surf2, color: C.text, fontFamily: F, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' } as const
  return (
    <section aria-label="NAN account" style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 20, padding: '14px 16px', marginBottom: 12, fontFamily: F }}>
      <div style={{ fontSize: 12.5, color: C.t2 }}>NAN account balance</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', margin: '2px 0 12px' }}>
        <span style={{ fontSize: 24, fontWeight: 700, color: C.text, ...NUM }}>{mask(perUsd ? `₦${fmt(usd * perUsd, 0)}` : `$${fmt(usd)}`)}</span>
        {perUsd ? <span style={{ fontSize: 13, color: C.t2, ...NUM }}>{mask(`$${fmt(usd)}`)}</span> : null}
        {eurc > 0 && <span style={{ fontSize: 13, color: C.t2, ...NUM }}>{mask(`€${fmt(eurc)}`)}</span>}
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <button onClick={onAdd} className="nan-home-hit" style={btn}><ArrowDownToLine size={16} /> Add money</button>
        <button onClick={onSend} className="nan-home-hit" style={btn}><Send size={16} /> Send to bank</button>
      </div>
    </section>
  )
}
