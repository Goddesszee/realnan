/**
 * NotificationsPage: three tabs (Transactions, Services, Activities) and a stack of soft cards. Each card has a round icon with a red dot while
 * it is unread, the title, the whole message, and under a thin line the time on the left and "View" on the right. The three dots at the top
 * mark everything as read or clear what was read. The page header with the back arrow comes from the shell around it.
 */
import { useEffect, useMemo, useState, type ElementType } from 'react'
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Bell, ChevronRight, FileText, MessageSquare, MoreVertical } from 'lucide-react'
import { BrandLockup } from '../BrandLockup'
import { useVisibleNotifications } from '../../hooks/useVisibleNotifications'
import { useAppStore } from '../../store/appStore'
import type { AppNotification } from '../../store/appStore'

const SANS = "var(--nan-font, 'DM Sans', sans-serif)"

type Tab = 'transactions' | 'services' | 'activities'
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'transactions', label: 'Transactions' },
  { id: 'services', label: 'Services' },
  { id: 'activities', label: 'Activities' },
]

/** Which tab a notification sits under: money and invoices, support, or everything else. */
export function tabOf(n: Pick<AppNotification, 'type'>): Tab {
  if (n.type === 'payment' || n.type === 'invoice_paid' || n.type === 'invoice_claimed') return 'transactions'
  if (n.type === 'support' || n.type === 'support_reply') return 'services'
  return 'activities'
}

const two = (n: number) => String(n).padStart(2, '0')
/** "Today 18:39:24", "Yesterday 09:05:10", or "Dec 29, 14:02:31" for anything older. Pure, so it can be tested. */
export function stamp(iso: string, now = new Date()): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''
  const time = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((day(now) - day(d)) / 86_400_000)
  if (diff === 0) return `Today ${time}`
  if (diff === 1) return `Yesterday ${time}`
  return `${d.toLocaleDateString('en', { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })}, ${time}`
}

/** The picture for a notification: money in, money out, a problem, an invoice, a support reply, or a general update. */
function kindOf(n: AppNotification): { Icon: ElementType; red: boolean } {
  if (/fail|declin|reject/i.test(n.title)) return { Icon: AlertTriangle, red: true }
  if (n.type === 'invoice_paid' || n.type === 'invoice_claimed') return { Icon: FileText, red: false }
  if (n.type === 'support' || n.type === 'support_reply') return { Icon: MessageSquare, red: false }
  if (n.type === 'payment') return { Icon: /received|deposit|credited/i.test(n.title) ? ArrowDownLeft : ArrowUpRight, red: false }
  return { Icon: Bell, red: false }
}

export function NotificationsPage() {
  const { fetchNotifications, markNotificationRead, markAllNotificationsRead, deleteNotification, setActiveView } = useAppStore()
  // The open workspace's notifications only.
  const { kind, items: notifications, unread: unreadCount } = useVisibleNotifications()
  const [tab, setTab] = useState<Tab>('transactions')
  const [menu, setMenu] = useState(false)

  useEffect(() => { void fetchNotifications() }, [fetchNotifications])

  const unreadIn = useMemo(() => {
    const out: Record<Tab, number> = { transactions: 0, services: 0, activities: 0 }
    for (const n of notifications) if (!n.read) out[tabOf(n)]++
    return out
  }, [notifications])
  const shown = useMemo(() => notifications.filter(n => tabOf(n) === tab), [notifications, tab])
  const readCount = notifications.filter(n => n.read).length

  /** Where "View" goes: the invoice, the support conversation, or the activity list for a payment. Nothing for a plain update. */
  const destination = (n: AppNotification): (() => void) | null => {
    if (n.type === 'invoice_paid' || n.type === 'invoice_claimed') {
      return () => {
        if (n.invoiceId) { try { localStorage.setItem('nan_highlight_invoice', n.invoiceId) } catch { /* ignore */ } }
        // A quick request opens on the Payment requests page, a full invoice on the Invoices page.
        const made = n.invoiceId ? useAppStore.getState().invoices.find(i => i.id === n.invoiceId) : undefined
        setActiveView((made as { mode?: string } | undefined)?.mode === 'quick' ? 'payment-requests' : 'invoices')
      }
    }
    if (n.ticketId) return () => setActiveView('support')
    if (n.type === 'payment') return () => setActiveView('activity')
    return null
  }
  const view = (n: AppNotification, go: () => void) => { if (!n.read) markNotificationRead(n.id); go() }

  return (
    <div style={{ width: '100%', minHeight: '100%', fontFamily: SANS }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 12px' }}>
        <div role="tablist" aria-label="Notification type" style={{ display: 'flex', gap: 8, flex: 1, minWidth: 0, overflowX: 'auto', scrollbarWidth: 'none' }}>
          {TABS.map(t => {
            const on = tab === t.id
            return (
              <button key={t.id} role="tab" aria-selected={on} onClick={() => setTab(t.id)}
                style={{ position: 'relative', flexShrink: 0, height: 44, minHeight: 44, padding: '0 16px', borderRadius: 22, border: `1px solid ${on ? 'var(--nan-blue)' : 'transparent'}`, background: on ? 'var(--nan-blue-dim)' : 'var(--nan-surface)', color: on ? 'var(--nan-blue)' : 'var(--nan-text2)', fontFamily: SANS, fontSize: 14.5, fontWeight: on ? 600 : 500, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                {t.label}
                {unreadIn[t.id] > 0 && <span aria-label={`${unreadIn[t.id]} unread`} style={{ position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: '50%', background: '#EF4444' }} />}
              </button>
            )
          })}
        </div>
        <button onClick={() => setMenu(m => !m)} aria-label="More options" aria-haspopup="menu" aria-expanded={menu}
          style={{ width: 44, height: 44, minHeight: 44, flexShrink: 0, padding: 0, border: 'none', borderRadius: 22, background: 'none', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <MoreVertical size={20} aria-hidden />
        </button>
        {menu && (
          <>
            <button aria-label="Close menu" onClick={() => setMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 40, border: 'none', background: 'transparent', padding: 0, minHeight: 0, cursor: 'default' }} />
            <div role="menu" style={{ position: 'absolute', right: 0, top: 48, zIndex: 41, minWidth: 220, borderRadius: 14, background: 'var(--nan-bg, #fff)', border: '1px solid var(--nan-bdr)', boxShadow: '0 10px 28px rgba(16,24,40,0.16)', overflow: 'hidden' }}>
              <button role="menuitem" disabled={unreadCount === 0} onClick={() => { markAllNotificationsRead(kind); setMenu(false) }}
                style={{ width: '100%', minHeight: 48, padding: '0 16px', border: 'none', borderBottom: '1px solid var(--nan-bdr)', background: 'none', color: unreadCount ? 'var(--nan-text)' : 'var(--nan-text3)', fontFamily: SANS, fontSize: 14.5, textAlign: 'left', cursor: unreadCount ? 'pointer' : 'default' }}>Mark all as read</button>
              <button role="menuitem" disabled={readCount === 0} onClick={() => { for (const n of notifications) if (n.read) deleteNotification(n.id); setMenu(false) }}
                style={{ width: '100%', minHeight: 48, padding: '0 16px', border: 'none', background: 'none', color: readCount ? '#EF4444' : 'var(--nan-text3)', fontFamily: SANS, fontSize: 14.5, textAlign: 'left', cursor: readCount ? 'pointer' : 'default' }}>Delete read notifications</button>
            </div>
          </>
        )}
      </div>

      {notifications.length === 0 ? (
        <div style={{ padding: '72px 24px', textAlign: 'center' }}>
          <div style={{ marginBottom: 18 }}><BrandLockup color="var(--nan-blue, #1259F5)" size={32} /></div>
          <div style={{ fontSize: 15.5, fontWeight: 600, color: 'var(--nan-text)', marginBottom: 6 }}>You are all caught up</div>
          <div style={{ fontSize: 13.5, color: 'var(--nan-text2)', lineHeight: 1.55, maxWidth: 280, margin: '0 auto' }}>Payments, deposits and account updates will show up here.</div>
        </div>
      ) : shown.length === 0 ? (
        <div style={{ padding: '56px 24px', textAlign: 'center', fontSize: 14.5, color: 'var(--nan-text2)' }}>Nothing under {TABS.find(t => t.id === tab)?.label} yet.</div>
      ) : (
        <div role="list" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {shown.map(n => {
            const { Icon, red } = kindOf(n)
            const go = destination(n)
            return (
              <div key={n.id} role="listitem" onClick={() => { if (!n.read) markNotificationRead(n.id) }}
                style={{ borderRadius: 22, background: 'var(--nan-surface)', padding: '18px 18px 6px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span aria-hidden style={{ position: 'relative', width: 44, height: 44, borderRadius: 22, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: red ? 'rgba(239,68,68,0.12)' : 'var(--nan-blue-dim)', color: red ? '#EF4444' : 'var(--nan-blue)' }}>
                    <Icon size={21} strokeWidth={1.9} />
                    {!n.read && <span style={{ position: 'absolute', top: -1, right: -1, width: 11, height: 11, borderRadius: '50%', background: '#EF4444', border: '2px solid var(--nan-surface)' }} />}
                  </span>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 17, fontWeight: 600, letterSpacing: '-0.015em', color: 'var(--nan-text)', overflowWrap: 'anywhere' }}>{n.title}</span>
                </div>
                <div style={{ marginTop: 12, fontSize: 15, lineHeight: 1.5, color: 'var(--nan-text2)', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{n.body}</div>
                <div style={{ marginTop: 14, borderTop: '1px solid var(--nan-bdr)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
                  <span style={{ fontSize: 13.5, color: 'var(--nan-text3)' }}>{stamp(n.createdAt)}</span>
                  {go && (
                    <button onClick={e => { e.stopPropagation(); view(n, go) }} aria-label={`View ${n.title}`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 2, height: 44, minHeight: 44, padding: '0 0 0 12px', border: 'none', background: 'none', color: 'var(--nan-blue)', fontFamily: SANS, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
                      View <ChevronRight size={17} aria-hidden />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
