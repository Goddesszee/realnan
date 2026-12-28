import type { ElementType, ReactNode } from 'react'
import { ChevronRight, Globe, Landmark } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { NgFlag } from '../ramp/NgFlag'
import { FlagStack } from './SendIcons'
import { F } from './shared'

function Choice({ C, Icon, title, tag, text, flag, extra, onClick }: {
  C: NanTheme; Icon: ElementType; title: string; tag?: string; text: string; flag?: ReactNode; extra?: ReactNode; onClick: () => void
}) {
  return (
    <button onClick={onClick} className="nan-home-hit"
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, padding: '16px 14px', border: 'none', borderRadius: 22, background: C.isDark ? C.surf2 : '#F5F6F8', color: C.text, fontFamily: F, textAlign: 'left', cursor: 'pointer' }}>
      <span aria-hidden style={{ width: 46, height: 46, borderRadius: 23, flexShrink: 0, background: C.isDark ? 'rgba(18,89,245,0.22)' : '#E3ECFD', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
        <Icon size={22} strokeWidth={1.8} />
        {flag && <span style={{ position: 'absolute', right: -6, bottom: -6, width: 24, height: 24, borderRadius: 12, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 0 2px ' + (C.isDark ? '#1B1D22' : '#F3F4F7') }}>{flag}</span>}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 15.5, fontWeight: 600, letterSpacing: '-0.01em' }}>{title}</span>
          {tag && <span style={{ fontSize: 11.5, fontWeight: 600, color: '#00693F', background: C.isDark ? 'rgba(16,185,129,0.16)' : '#E4F6EC', borderRadius: 999, padding: '2px 9px' }}>{tag}</span>}
        </span>
        <span style={{ display: 'block', marginTop: 3, fontSize: 13, lineHeight: 1.4, color: C.t2 }}>{text}</span>
        {extra && <span style={{ display: 'block', marginTop: 8 }}>{extra}</span>}
      </span>
      <ChevronRight size={18} color={C.t3} style={{ flexShrink: 0 }} />
    </button>
  )
}

/** The first step of Bank transfer: a Nigerian naira account, or a virtual account in another currency. */
export function BankTransferChoice({ C, onNaira, onInternational }: { C: NanTheme; onNaira: () => void; onInternational: () => void }) {
  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <Choice C={C} Icon={Landmark} flag={<NgFlag size={20} />} title="Nigerian account" tag="Free" onClick={onNaira}
        text="Open your own Nigerian account number with the normal steps. It is free to open, and you can receive naira from any Nigerian bank." />
      <Choice C={C} Icon={Globe} title="Virtual international account" onClick={onInternational}
        text="Get bank details in US dollars, euros, pounds, Canadian dollars or dirhams, and get paid like a local."
        extra={<FlagStack />} />
    </div>
  )
}
