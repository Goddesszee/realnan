import type { ActivityItem } from '../store/appStore'
import { label } from '../components/home/RecentActivity'
import { tokenOf } from '../components/home/TransactionRow'

/** Only the activity that happened from the start of `from` to the end of `to`. */
export function inRange(items: ActivityItem[], from: Date, to: Date): ActivityItem[] {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate() + 1).getTime()
  return items
    .filter(i => { const t = new Date(i.timestamp).getTime(); return t >= start && t < end })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
}

const STATUS: Record<ActivityItem['status'], string> = { confirmed: 'Successful', pending: 'Pending', failed: 'Failed' }

/** A spreadsheet cell. Text that starts like a formula is neutralised so opening the file can never run it. */
function cell(v: string | number): string {
  const t = String(v)
  const safe = /^[=+\-@\t\r]/.test(t) && typeof v === 'string' ? `'${t}` : t
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** The activity as a CSV file that opens in Excel, Numbers and Google Sheets. */
export function activityCsv(items: ActivityItem[]): Blob {
  const head = ['Date', 'Time', 'Type', 'Description', 'Counterparty', 'Direction', 'Amount', 'Currency', 'Status', 'Reference']
  const rows = items.map(i => {
    const d = new Date(i.timestamp)
    const amount = i.fiat ? i.fiat.amount : Number(i.amount)
    return [
      d.toLocaleDateString('en-CA'), d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false }),
      label(i), i.description ?? '', i.counterparty ?? '', i.sign === '+' ? 'Received' : 'Sent',
      Number.isFinite(amount) ? amount.toFixed(2) : String(i.amount), i.fiat ? i.fiat.code : tokenOf(i), STATUS[i.status], i.txHash ?? i.id,
    ].map(cell).join(',')
  })
  return new Blob(['\uFEFF' + [head.join(','), ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' })
}
