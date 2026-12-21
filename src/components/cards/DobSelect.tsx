/** Date of birth as day, month and year drop-downs. They open reliably on every phone, unlike the browser's date picker. */
import { BDR, F, SURF2, TEXT } from './ui'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const sel = { width: '100%', height: 46, padding: '0 10px', borderRadius: 14, border: `1px solid ${BDR}`, background: SURF2, color: TEXT, fontFamily: F, fontSize: 15, appearance: 'auto' as const }

export function DobSelect({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const [y = '', m = '', d = ''] = value.split('-')
  const thisYear = new Date().getFullYear()
  const years = Array.from({ length: 83 }, (_, i) => thisYear - 18 - i)
  const daysIn = y && m ? new Date(Number(y), Number(m), 0).getDate() : 31
  const set = (ny: string, nm: string, nd: string) => {
    const max = ny && nm ? new Date(Number(ny), Number(nm), 0).getDate() : 31
    const day = nd && Number(nd) > max ? String(max).padStart(2, '0') : nd
    onChange(`${ny}-${nm}-${day}`)
  }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.5fr 1fr', gap: 8 }}>
      <select className="nan-fld" aria-label="Day" value={d} onChange={e => set(y, m, e.target.value)} style={sel}>
        <option value="">Day</option>
        {Array.from({ length: daysIn }, (_, i) => String(i + 1).padStart(2, '0')).map(v => <option key={v} value={v}>{Number(v)}</option>)}
      </select>
      <select className="nan-fld" aria-label="Month" value={m} onChange={e => set(y, e.target.value, d)} style={sel}>
        <option value="">Month</option>
        {MONTHS.map((n, i) => <option key={n} value={String(i + 1).padStart(2, '0')}>{n}</option>)}
      </select>
      <select className="nan-fld" aria-label="Year" value={y} onChange={e => set(e.target.value, m, d)} style={sel}>
        <option value="">Year</option>
        {years.map(v => <option key={v} value={String(v)}>{v}</option>)}
      </select>
    </div>
  )
}
