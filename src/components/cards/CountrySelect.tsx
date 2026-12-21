/** A country field that opens a searchable list. */
import { useMemo, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { COUNTRY_DIAL, countryName, dialCode, flagOf } from '../../lib/countries'
import { BDR, BLUE, F, SURF2, T2, T3, TEXT } from './ui'
import { Sheet } from './Sheet'

export function CountrySelect({ value, onChange, label }: { value: string; onChange: (code: string) => void; label: string }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const all = COUNTRY_DIAL.map(([c]) => ({ code: c, name: countryName(c) })).sort((a, b) => a.name.localeCompare(b.name))
    const t = q.trim().toLowerCase().replace(/^\+/, '')
    return t ? all.filter(c => c.name.toLowerCase().includes(t) || c.code.toLowerCase() === t || dialCode(c.code).startsWith(t)) : all
  }, [q])
  return (
    <>
      <button type="button" className="nan-fld" onClick={() => { setQ(''); setOpen(true) }} aria-label={label} aria-haspopup="dialog"
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, height: 46, padding: '0 12px', borderRadius: 14, border: `1px solid ${BDR}`, background: SURF2, color: TEXT, fontFamily: F, fontSize: 15, cursor: 'pointer', textAlign: 'left' }}>
        <span style={{ fontSize: 20, lineHeight: 1 }}>{flagOf(value)}</span>
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{countryName(value)}</span>
        <span style={{ fontSize: 13, color: T3 }}>+{dialCode(value)}</span>
        <ChevronDown size={16} color={T3} />
      </button>
      {open && (
        <Sheet title="Choose your country" onClose={() => setOpen(false)}>
          <div style={{ position: 'relative', marginBottom: 10 }}>
            <Search size={16} color={T3} style={{ position: 'absolute', left: 14, top: 15 }} />
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search country or code" aria-label="Search country" className="nan-fld"
              style={{ width: '100%', boxSizing: 'border-box', height: 46, padding: '0 14px 0 38px', borderRadius: 14, border: `1px solid ${BDR}`, background: SURF2, color: TEXT, fontFamily: F, fontSize: 15 }} />
          </div>
          {list.length === 0 && <div style={{ padding: 16, fontSize: 14, color: T2, textAlign: 'center' }}>No country found.</div>}
          {list.map((c, i) => (
            <button key={c.code} type="button" onClick={() => { onChange(c.code); setOpen(false) }}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 50, padding: '6px 2px', border: 'none', borderTop: i ? `1px solid ${BDR}` : 'none', background: 'none', fontFamily: F, color: TEXT, textAlign: 'left', cursor: 'pointer' }}>
              <span style={{ fontSize: 24 }}>{flagOf(c.code)}</span>
              <span style={{ flex: 1, fontSize: 15, fontWeight: c.code === value ? 700 : 500, color: c.code === value ? BLUE : TEXT }}>{c.name}</span>
              <span style={{ fontSize: 13, color: T3 }}>+{dialCode(c.code)}</span>
            </button>
          ))}
        </Sheet>
      )}
    </>
  )
}
