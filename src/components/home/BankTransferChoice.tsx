import type { NanTheme } from '../../hooks/useNanTheme'
import { ChevronRight } from 'lucide-react'
import { F } from './shared'
import { FlagBadge } from '../ui/FlagBadge'

/** One round flag, or a few overlapping ones when the choice covers many currencies. */
function Flags({ C, codes }: { C: NanTheme; codes: string[] }) {
  const ring = C.isDark ? '#1B1D22' : '#F5F6F8'
  if (codes.length === 1) return <FlagBadge code={codes[0]} size={46} />
  return (
    <span aria-hidden style={{ display: 'flex', flexShrink: 0 }}>
      {codes.slice(0, 3).map((c, i) => (
        <span key={c} style={{ marginLeft: i ? -14 : 0, display: 'flex' }}><FlagBadge code={c} size={36} ring={ring} /></span>
      ))}
    </span>
  )
}

function Choice({ C, codes, title, sub, tag, onClick }: { C: NanTheme; codes: string[]; title: string; sub: string; tag?: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit"
      style={{ width: '100%', minHeight: 80, display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px', border: 'none', borderRadius: 22, background: C.isDark ? C.surf2 : '#F5F6F8', color: C.text, fontFamily: F, textAlign: 'left', cursor: 'pointer' }}>
      <span style={{ minWidth: 46, display: 'flex' }}><Flags C={C} codes={codes} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 16.5, fontWeight: 600, letterSpacing: '-0.01em' }}>{title}</span>
          {tag && <span style={{ fontSize: 11.5, fontWeight: 600, color: '#00693F', background: C.isDark ? 'rgba(16,185,129,0.16)' : '#E4F6EC', borderRadius: 999, padding: '2px 9px' }}>{tag}</span>}
        </span>
        <span style={{ display: 'block', fontSize: 13.5, color: C.t2, marginTop: 2 }}>{sub}</span>
      </span>
      <ChevronRight size={20} color={C.t3} style={{ flexShrink: 0 }} />
    </button>
  )
}

/** The first step of Bank transfer: a Nigerian naira account, or a virtual account in another currency. The rows start at the top, like every list. */
export function BankTransferChoice({ C, onNaira, onInternational }: { C: NanTheme; onNaira: () => void; onInternational: () => void }) {
  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 6 }}>
      <Choice C={C} codes={['NGN']} title="Nigerian account" sub="Naira, NGN" tag="Free" onClick={onNaira} />
      <Choice C={C} codes={['NGN', 'KES', 'GHS', 'USD', 'EUR', 'GBP']} title="Virtual international account" sub="NGN, KES, GHS, USD, EUR and GBP" onClick={onInternational} />
    </div>
  )
}
