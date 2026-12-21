/** A drop-down that opens a bottom list. It works in every browser, including in-app ones where the native drop-down will not open. */
import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { BDR, BLUE, F, SURF2, T3, TEXT } from './ui'
import { Sheet } from './Sheet'

export interface PickerOption { value: string; label: string }

interface Props {
  value: string
  options: PickerOption[]
  onChange: (v: string) => void
  placeholder: string
  /** The title of the list that opens. */
  title: string
  /** Where to scroll to when nothing is chosen yet. */
  startAt?: string
}

export function PickerField({ value, options, onChange, placeholder, title, startAt }: Props) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const chosen = options.find(o => o.value === value)
  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => box.current?.querySelector('[data-pick="on"]')?.scrollIntoView({ block: 'center' }), 30)
    return () => clearTimeout(t)
  }, [open])
  return (
    <>
      <button type="button" className="nan-fld" aria-label={title} aria-haspopup="dialog" onClick={() => setOpen(true)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, height: 46, padding: '0 12px', borderRadius: 14, border: `1px solid ${BDR}`, background: SURF2, color: chosen ? TEXT : T3, fontFamily: F, fontSize: 15, cursor: 'pointer', textAlign: 'left' }}>
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{chosen?.label ?? placeholder}</span>
        <ChevronDown size={16} color={T3} style={{ flexShrink: 0 }} />
      </button>
      {open && (
        <Sheet title={title} onClose={() => setOpen(false)}>
          <div ref={box}>
            {options.map((o, i) => {
              const on = o.value === value || (!value && o.value === startAt)
              return (
                <button key={o.value} type="button" data-pick={on ? 'on' : undefined} onClick={() => { onChange(o.value); setOpen(false) }}
                  style={{ width: '100%', minHeight: 48, display: 'flex', alignItems: 'center', padding: '6px 2px', border: 'none', borderTop: i ? `1px solid ${BDR}` : 'none', background: 'none', fontFamily: F, fontSize: 15.5, fontWeight: o.value === value ? 700 : 500, color: o.value === value ? BLUE : TEXT, textAlign: 'left', cursor: 'pointer' }}>
                  {o.label}
                </button>
              )
            })}
          </div>
        </Sheet>
      )}
    </>
  )
}
