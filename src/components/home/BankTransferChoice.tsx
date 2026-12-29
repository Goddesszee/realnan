import type { NanTheme } from '../../hooks/useNanTheme'
import { currencyFlag } from '../../lib/display-currency'
import { ChevronRight } from 'lucide-react'
import { F, MONO } from './shared'
import { Flag } from '../ui/Flag'

function Flags({ C, codes }: { C: NanTheme; codes: string[] }) {
  const ring = C.isDark ? '#1B1D22' : '#F5F6F8'
  return (
    <span aria-hidden style={{ display: 'flex', flexShrink: 0 }}>
      {codes.map((c, i) => (
        <span key={c} style={{ width: 34, height: 34, borderRadius: 17, marginLeft: i ? -10 : 0, overflow: 'hidden', boxSizing: 'border-box', border: `2px solid ${ring}`, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, lineHeight: 1, fontFamily: MONO }}><Flag>{currencyFlag(c)}</Flag></span>
      ))}
    </span>
  )
}

function Choice({ C, codes, title, tag, onClick }: { C: NanTheme; codes: string[]; title: string; tag?: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="nan-home-hit"
      style={{ width: '100%', minHeight: 76, display: 'flex', alignItems: 'center', gap: 14, padding: '14px', border: 'none', borderRadius: 22, background: C.isDark ? C.surf2 : '#F5F6F8', color: C.text, fontFamily: F, textAlign: 'left', cursor: 'pointer' }}>
      <Flags C={C} codes={codes} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 15.5, fontWeight: 600, letterSpacing: '-0.01em' }}>{title}</span>
        {tag && <span style={{ fontSize: 11.5, fontWeight: 600, color: '#00693F', background: C.isDark ? 'rgba(16,185,129,0.16)' : '#E4F6EC', borderRadius: 999, padding: '2px 9px' }}>{tag}</span>}
      </span>
      <ChevronRight size={18} color={C.t3} style={{ flexShrink: 0 }} />
    </button>
  )
}

/** The first step of Bank transfer: a Nigerian naira account, or a virtual account in another currency. */
export function BankTransferChoice({ C, onNaira, onInternational }: { C: NanTheme; onNaira: () => void; onInternational: () => void }) {
  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', gap: 10, justifyContent: 'center', minHeight: 'calc(100dvh - 240px)' }}>
      <Choice C={C} codes={['NGN']} title="Nigerian account" tag="Free" onClick={onNaira} />
      <Choice C={C} codes={['NGN', 'KES', 'GHS', 'USD', 'EUR', 'GBP']} title="Virtual international account" onClick={onInternational} />
    </div>
  )
}
