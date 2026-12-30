import { CircleAlert, Clock, Info } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { CreditReason } from '../../lib/credit-reasons'
import { F } from './shared'

/** "Why isn't my money here?": every reason Nαn knows for money that is not yet in the balance, in plain words. Shows nothing when there is nothing to explain. */
export function CreditStatus({ C, reasons }: { C: NanTheme; reasons: CreditReason[] }) {
  if (!reasons.length) return null
  return (
    <section aria-label="Why isn't my money here" style={{ marginTop: 12, borderRadius: 22, background: C.isDark ? C.surf2 : '#F5F6F8', fontFamily: F, overflow: 'hidden' }}>
      <div style={{ padding: '14px 16px 4px', fontSize: 14, fontWeight: 600, color: C.text }}>Why isn't my money here?</div>
      {reasons.map((r, i) => {
        const Icon = r.tone === 'lost' ? CircleAlert : r.tone === 'act' ? Info : Clock
        const color = r.tone === 'lost' ? '#EF4444' : r.tone === 'act' ? C.blue : '#D98200'
        return (
          <div key={r.id} style={{ display: 'flex', gap: 12, padding: '12px 16px', borderTop: i ? `1px solid ${C.bdr}` : 'none' }}>
            <span aria-hidden style={{ width: 34, height: 34, borderRadius: 17, background: C.isDark ? C.bg : '#fff', color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon size={17} /></span>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text }}>{r.title}</span>
              <span style={{ display: 'block', fontSize: 13, lineHeight: 1.45, color: C.t2, marginTop: 2 }}>{r.text}</span>
            </span>
          </div>
        )
      })}
      <div style={{ height: 6 }} />
    </section>
  )
}
