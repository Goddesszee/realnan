/** BusinessSetupCard - the "get your business ready" checklist with a progress bar. Hides itself once every step is done. */
import { Check, ChevronRight } from 'lucide-react'
import { checklistProgress, type ChecklistItem } from '../../lib/business-checklist'
import { BDR, BLUE, Card, F, GREEN, SURF2, T2, TEXT } from '../cards/ui'

export function BusinessSetupCard({ items, onOpen }: { items: ChecklistItem[]; onOpen: (view: string) => void }) {
  const pct = checklistProgress(items)
  if (pct === 100) return null
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: TEXT, letterSpacing: '-0.01em' }}>Get your business ready</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: BLUE }}>{pct}%</div>
      </div>
      <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Setup progress" style={{ height: 6, borderRadius: 3, background: SURF2, overflow: 'hidden', marginBottom: 6 }}>
        <div style={{ width: `${pct}%`, height: '100%', background: BLUE, borderRadius: 3, transition: 'width .3s ease' }} />
      </div>
      {items.map((it, i) => {
        const Row = it.view && !it.done ? 'button' : 'div'
        return (
          <Row key={it.id} {...(Row === 'button' ? { onClick: () => onOpen(it.view as string), type: 'button' as const } : {})}
            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '11px 0', background: 'none', border: 'none', borderTop: i === 0 ? 'none' : `1px solid ${BDR}`, textAlign: 'left', fontFamily: F, cursor: Row === 'button' ? 'pointer' : 'default' }}>
            <span aria-hidden style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: it.done ? GREEN : 'transparent', border: it.done ? 'none' : `1.5px solid ${BDR}`, color: '#fff' }}>{it.done && <Check size={14} strokeWidth={3} />}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: it.done ? T2 : TEXT }}>{it.title}</span>
              <span style={{ display: 'block', fontSize: 12.5, lineHeight: 1.4, color: T2, marginTop: 1 }}>{it.sub}</span>
            </span>
            {Row === 'button' && <ChevronRight size={16} color={BLUE} aria-hidden />}
          </Row>
        )
      })}
    </Card>
  )
}
