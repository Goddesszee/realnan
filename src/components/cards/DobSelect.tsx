/** Date of birth as day, month and year pickers. Each opens a list, so it works on every phone and in-app browser. */
import { PickerField } from './PickerField'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function DobSelect({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const [y = '', m = '', d = ''] = value.split('-')
  const thisYear = new Date().getFullYear()
  const years = Array.from({ length: 83 }, (_, i) => String(thisYear - 18 - i))
  const daysIn = y && m ? new Date(Number(y), Number(m), 0).getDate() : 31
  const set = (ny: string, nm: string, nd: string) => {
    const max = ny && nm ? new Date(Number(ny), Number(nm), 0).getDate() : 31
    onChange(`${ny}-${nm}-${nd && Number(nd) > max ? String(max).padStart(2, '0') : nd}`)
  }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.5fr 1fr', gap: 8 }}>
      <PickerField title="Day" placeholder="Day" value={d} onChange={v => set(y, m, v)}
        options={Array.from({ length: daysIn }, (_, i) => ({ value: String(i + 1).padStart(2, '0'), label: String(i + 1) }))} />
      <PickerField title="Month" placeholder="Month" value={m} onChange={v => set(y, v, d)}
        options={MONTHS.map((n, i) => ({ value: String(i + 1).padStart(2, '0'), label: n }))} />
      <PickerField title="Year" placeholder="Year" value={y} startAt={String(thisYear - 30)} onChange={v => set(v, m, d)}
        options={years.map(v => ({ value: v, label: v }))} />
    </div>
  )
}
