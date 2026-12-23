import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { Sheet } from '../cards/Sheet'
import { saveFile } from '../../lib/files'
import { activityCsv, inRange } from '../../lib/activity-export'
import { F } from './shared'

const RANGES = [{ key: '7', label: 'Last 7 days', days: 7 }, { key: '30', label: 'Last 30 days', days: 30 }, { key: '90', label: 'Last 90 days', days: 90 }, { key: 'custom', label: 'Choose dates', days: 0 }] as const
const ymd = (d: Date) => d.toLocaleDateString('en-CA')

/** Pick how many days of activity to take, then save them as a spreadsheet. */
export function ActivityDownload({ C, items, onClose }: { C: NanTheme; items: ActivityItem[]; onClose: () => void }) {
  const [range, setRange] = useState<(typeof RANGES)[number]['key']>('30')
  const today = new Date()
  const [from, setFrom] = useState(() => ymd(new Date(Date.now() - 29 * 86_400_000)))
  const [to, setTo] = useState(() => ymd(today))

  const picked = useMemo(() => {
    const end = new Date()
    if (range === 'custom') return inRange(items, new Date(`${from}T00:00:00`), new Date(`${to}T00:00:00`))
    const days = RANGES.find(r => r.key === range)?.days ?? 30
    return inRange(items, new Date(end.getTime() - (days - 1) * 86_400_000), end)
  }, [items, range, from, to])

  const bad = range === 'custom' && (!from || !to || from > to)
  const soft = C.isDark ? C.surf2 : '#F5F6F8'
  const download = () => saveFile(activityCsv(picked), `nan-activity-${ymd(new Date())}.csv`, 'Your activity is ready')

  return (
    <Sheet title="Download activity" onClose={onClose} zIndex={1100}>
      <div style={{ fontFamily: F }}>
        <div style={{ fontSize: 13, color: C.t3, marginBottom: 12 }}>Choose how many days to include.</div>
        <div role="radiogroup" aria-label="Days to download" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {RANGES.map(r => {
            const on = range === r.key
            return (
              <button key={r.key} role="radio" aria-checked={on} onClick={() => setRange(r.key)} className="nan-home-hit"
                style={{ height: 36, padding: '0 14px', borderRadius: 18, border: 'none', fontFamily: F, fontSize: 13, fontWeight: 500, background: on ? (C.isDark ? '#F2F4F8' : '#0B0D12') : soft, color: on ? (C.isDark ? '#0B0D12' : '#fff') : C.text }}>
                {r.label}
              </button>
            )
          })}
        </div>

        {range === 'custom' && (
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            {([['From', from, setFrom], ['To', to, setTo]] as const).map(([name, val, set]) => (
              <label key={name} style={{ flex: 1, minWidth: 0, fontSize: 12, color: C.t3 }}>
                {name}
                <input type="date" value={val} max={ymd(today)} onChange={e => set(e.target.value)}
                  style={{ display: 'block', width: '100%', marginTop: 4, height: 42, boxSizing: 'border-box', padding: '0 12px', borderRadius: 14, border: 'none', background: soft, color: C.text, fontFamily: F, fontSize: 14 }} />
              </label>
            ))}
          </div>
        )}

        <div style={{ margin: '16px 0 12px', fontSize: 13, color: bad ? C.red : C.t2 }}>
          {bad ? 'Pick a start date that is before the end date.' : `${picked.length} transaction${picked.length === 1 ? '' : 's'} in this period`}
        </div>
        <button onClick={download} disabled={bad || picked.length === 0} className="nan-home-hit"
          style={{ width: '100%', height: 44, borderRadius: 22, border: 'none', background: C.isDark ? '#F2F4F8' : '#0B0D12', color: C.isDark ? '#0B0D12' : '#fff', fontFamily: F, fontSize: 13.5, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: bad || picked.length === 0 ? 0.4 : 1 }}>
          <Download size={17} strokeWidth={1.8} /> Download spreadsheet
        </button>
      </div>
    </Sheet>
  )
}
