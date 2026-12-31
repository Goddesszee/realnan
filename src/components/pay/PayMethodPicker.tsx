/**
 * PayMethodPicker - how a payer chooses how to pay, kept short: three big choices, and every other way tucked under "More ways to pay".
 * The page keeps its own panels; this only draws the choices and says which one is picked.
 */
import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { PAY } from './PayParts'

const F = "'DM Sans', -apple-system, sans-serif"

export interface PayChoice { id: string; title: string; hint: string; icon: ReactNode }
export interface PayMore { id: string; label: string; icon?: ReactNode }

export function PayMethodPicker({ primary, more, active, onChange }: { primary: PayChoice[]; more: PayMore[]; active: string; onChange: (id: string) => void }) {
  const inMore = more.some(m => m.id === active)
  const [open, setOpen] = useState(inMore)
  return (
    <div style={{ fontFamily: F }}>
      <div role="radiogroup" aria-label="How do you want to pay?" style={{ display: 'grid', gap: 8 }}>
        {primary.map(c => {
          const on = c.id === active
          return (
            <button key={c.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(c.id)}
              style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '12px 14px', minHeight: 60, borderRadius: 16, cursor: 'pointer', fontFamily: F, border: `1.5px solid ${on ? PAY.blue : PAY.line}`, background: on ? PAY.tint : '#fff' }}>
              <span aria-hidden style={{ width: 38, height: 38, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: on ? PAY.blue : PAY.page, color: on ? '#fff' : PAY.muted }}>{c.icon}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: PAY.ink }}>{c.title}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: PAY.muted, marginTop: 1 }}>{c.hint}</span>
              </span>
              <span aria-hidden style={{ width: 20, height: 20, borderRadius: 10, flexShrink: 0, border: `2px solid ${on ? PAY.blue : PAY.line}`, background: on ? PAY.blue : 'transparent', boxShadow: on ? 'inset 0 0 0 3px #fff' : 'none' }} />
            </button>
          )
        })}
      </div>
      {more.length > 0 && (
        <>
          <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
            style={{ marginTop: 10, width: '100%', height: 40, borderRadius: 12, border: 'none', background: 'transparent', color: PAY.muted, fontFamily: F, fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            More ways to pay <ChevronDown size={15} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
          </button>
          {open && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
              {more.map(m => {
                const on = m.id === active
                return (
                  <button key={m.id} type="button" onClick={() => onChange(m.id)} aria-pressed={on}
                    style={{ minHeight: 40, padding: '0 14px', borderRadius: 20, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6, border: `1.5px solid ${on ? PAY.blue : PAY.line}`, background: on ? PAY.tint : '#fff', color: on ? PAY.blue : PAY.ink }}>
                    {m.icon}{m.label}
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
