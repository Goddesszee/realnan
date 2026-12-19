import { Check, ChevronRight } from 'lucide-react'
import { BLUE, F, GREEN, type Theme } from './types'

interface Step {
  id: string
  label: string
  hint: string
  done: boolean
  onClick: () => void
}

/** Three first steps for a new wallet. Renders nothing once all are done. */
export function StartChecklist({ C, steps }: { C: Theme; steps: Step[] }) {
  const doneCount = steps.filter(s => s.done).length
  if (doneCount === steps.length) return null
  // Only the first unfinished step is highlighted as the next thing to do.
  const nextId = steps.find(s => !s.done)?.id

  return (
    <section aria-label="Get started" style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 20, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px 4px' }}>
        <span style={{ fontSize: 16, fontWeight: 600, color: C.text }}>Get started</span>
        <span style={{ fontSize: 13, color: C.t3, fontVariantNumeric: 'tabular-nums' }}>{doneCount} of {steps.length} done</span>
      </div>
      <div style={{ padding: '0 16px 4px' }}>
        {steps.map(s => {
          const isNext = s.id === nextId
          return (
            <button key={s.id} onClick={s.onClick} disabled={s.done} style={{ width: '100%', minHeight: 56, padding: 0, display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', borderTop: `1px solid ${C.bdr}`, borderRadius: 0, cursor: s.done ? 'default' : 'pointer', fontFamily: F, textAlign: 'left', WebkitTapHighlightColor: 'transparent' }}>
              <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: s.done ? GREEN : 'transparent', border: s.done ? 'none' : `1.5px solid ${isNext ? BLUE : C.t3}` }}>
                {s.done && <Check size={14} color="#fff" strokeWidth={3} />}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 600, color: s.done ? C.t3 : C.text, textDecoration: s.done ? 'line-through' : 'none' }}>{s.label}</span>
                {!s.done && <span style={{ display: 'block', fontSize: 13, color: C.t2, marginTop: 1 }}>{s.hint}</span>}
              </span>
              {!s.done && <ChevronRight size={18} color={C.t3} />}
              <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{s.done ? 'Done' : 'Not done'}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
