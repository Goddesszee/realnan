/**
 * NotificationsPage: a clean, flat list. A round icon for what happened, the title, a two-line message, and when. What you have not read yet sits on a
 * soft blue band with a dot. The three dots on each row open Mark as read and Delete; tapping a row opens it to show everything it says.
 */
import { useEffect, useState, type ElementType } from 'react'
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Bell, ChevronRight, FileText, MessageSquare, MoreVertical } from 'lucide-react'
import { BrandLockup } from '../BrandLockup'
import { useVisibleNotifications } from '../../hooks/useVisibleNotifications'
import { useAppStore } from '../../store/appStore'
import type { AppNotification } from '../../store/appStore'

const SANS = "var(--nan-font, 'DM Sans', sans-serif)"

function timeAgo(iso: string): string {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return 'Just now'
  if (m < 60) return `${m} ${m === 1 ? 'minute' : 'minutes'} ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} ${h === 1 ? 'hour' : 'hours'} ago`
  const d = Math.floor(h / 24)
  return `${d} ${d === 1 ? 'day' : 'days'} ago`
}

/** The picture for a notification: money in, money out, a problem, an invoice, a support reply, or a general update. */
function kindOf(n: AppNotification): { Icon: ElementType; tone: 'blue' | 'red' } {
  if (/fail|declin|reject/i.test(n.title)) return { Icon: AlertTriangle, tone: 'red' }
  if (n.type === 'invoice_paid' || n.type === 'invoice_claimed') return { Icon: FileText, tone: 'blue' }
  if (n.type === 'support' || n.type === 'support_reply') return { Icon: MessageSquare, tone: 'blue' }
  if (n.type === 'payment') return { Icon: /received|deposit|credited/i.test(n.title) ? ArrowDownLeft : ArrowUpRight, tone: 'blue' }
  return { Icon: Bell, tone: 'blue' }
}

export function NotificationsPage() {
  const { fetchNotifications, markNotificationRead, markAllNotificationsRead, deleteNotification, setActiveView } = useAppStore()
  // The open workspace's notifications only.
  const { kind, items: notifications, unread: unreadCount } = useVisibleNotifications()
  const [openId, setOpenId] = useState<string | null>(null)
  const [menuId, setMenuId] = useState<string | null>(null)

  useEffect(() => { void fetchNotifications() }, [fetchNotifications])

  const toggle = (n: AppNotification) => {
    if (!n.read) markNotificationRead(n.id)
    setOpenId(cur => (cur === n.id ? null : n.id))
  }
  const go = (n: AppNotification) => {
    if (n.type === 'invoice_paid' || n.type === 'invoice_claimed') {
      // Store the invoiceId so InvoicePage can highlight it, then navigate
      if (n.invoiceId) { try { localStorage.setItem('nan_highlight_invoice', n.invoiceId) } catch { /* ignore */ } }
      // A quick request opens on the Payment requests page, a full invoice on the Invoices page.
      const made = n.invoiceId ? useAppStore.getState().invoices.find(i => i.id === n.invoiceId) : undefined
      setActiveView((made as { mode?: string } | undefined)?.mode === 'quick' ? 'payment-requests' : 'invoices')
    } else if (n.ticketId) {
      setActiveView('support')
    }
  }

  return (
    <div style={{ width: '100%', minHeight: '100%', fontFamily: SANS }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: '2px 2px 8px' }}>
        <h1 className="nan-page-title" style={{ margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', color: 'var(--nan-text)' }}>Notifications</h1>
        {unreadCount > 0 && (
          <button onClick={() => markAllNotificationsRead(kind)} className="nan-home-hit"
            style={{ minHeight: 0, height: 32, padding: '0 4px', border: 'none', background: 'none', color: 'var(--nan-blue)', fontFamily: SANS, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
            Mark all as read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div style={{ padding: '72px 24px', textAlign: 'center' }}>
          <div style={{ marginBottom: 18 }}><BrandLockup color="var(--nan-blue, #1259F5)" size={32} /></div>
          <div style={{ fontSize: 15.5, fontWeight: 600, color: 'var(--nan-text)', marginBottom: 6 }}>You are all caught up</div>
          <div style={{ fontSize: 13.5, color: 'var(--nan-text2)', lineHeight: 1.55, maxWidth: 280, margin: '0 auto' }}>Payments, deposits and account updates will show up here.</div>
        </div>
      ) : (
        <div role="list">
          {notifications.map((n, i) => {
            const open = openId === n.id
            const { Icon, tone } = kindOf(n)
            const link = n.type === 'invoice_paid' || n.type === 'invoice_claimed' ? 'View invoice' : n.ticketId ? 'View conversation' : ''
            const menu = menuId === n.id
            return (
              <div key={n.id} role="listitem"
                style={{ position: 'relative', margin: '0 -16px', padding: '0 16px', background: n.read ? 'transparent' : 'var(--nan-blue-dim)' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '14px 0', borderTop: i && n.read ? '1px solid var(--nan-bdr)' : 'none' }}>
                  <button onClick={() => toggle(n)} aria-expanded={open} aria-label={`${n.title}. ${n.read ? '' : 'Unread. '}${open ? 'Close' : 'Open'}`}
                    style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'flex-start', gap: 12, padding: 0, minHeight: 0, border: 'none', background: 'none', textAlign: 'left', fontFamily: SANS, cursor: 'pointer', color: 'var(--nan-text)' }}>
                    <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: tone === 'red' ? 'rgba(239,68,68,0.12)' : 'var(--nan-blue-dim)', color: tone === 'red' ? '#EF4444' : 'var(--nan-blue)' }}>
                      <Icon size={19} strokeWidth={1.9} />
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.title}</span>
                        {!n.read && <span aria-hidden style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--nan-blue)', flexShrink: 0 }} />}
                      </span>
                      <span style={{ display: 'block', marginTop: 3, fontSize: 13.5, lineHeight: 1.45, color: 'var(--nan-text2)', whiteSpace: open ? 'pre-line' : 'normal', overflowWrap: 'anywhere',
                        ...(open ? {} : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>
                        {open ? n.body : n.body.replace(/\s*\n\s*/g, ' · ')}
                      </span>
                      <span style={{ display: 'block', marginTop: 5, fontSize: 12, color: 'var(--nan-text3)' }}>{timeAgo(n.createdAt)}</span>
                      {open && link && (
                        <span role="link" tabIndex={0} onClick={e => { e.stopPropagation(); go(n) }} onKeyDown={e => { if (e.key === 'Enter') { e.stopPropagation(); go(n) } }}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginTop: 8, color: 'var(--nan-blue)', fontSize: 13, fontWeight: 600 }}>
                          {link} <ChevronRight size={13} aria-hidden />
                        </span>
                      )}
                    </span>
                  </button>
                  <button onClick={() => setMenuId(menu ? null : n.id)} aria-label="More options" aria-haspopup="menu" aria-expanded={menu}
                    style={{ width: 32, height: 32, minHeight: 0, flexShrink: 0, padding: 0, marginRight: -6, border: 'none', borderRadius: 16, background: 'none', color: 'var(--nan-text2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                    <MoreVertical size={18} aria-hidden />
                  </button>
                </div>
                {menu && (
                  <>
                    <button aria-label="Close menu" onClick={() => setMenuId(null)} style={{ position: 'fixed', inset: 0, zIndex: 40, border: 'none', background: 'transparent', padding: 0, minHeight: 0, cursor: 'default' }} />
                    <div role="menu" style={{ position: 'absolute', right: 16, top: 44, zIndex: 41, minWidth: 160, borderRadius: 14, background: 'var(--nan-bg, #fff)', border: '1px solid var(--nan-bdr)', boxShadow: '0 10px 28px rgba(16,24,40,0.16)', overflow: 'hidden', fontFamily: SANS }}>
                      {!n.read && (
                        <button role="menuitem" onClick={() => { markNotificationRead(n.id); setMenuId(null) }}
                          style={{ width: '100%', minHeight: 0, height: 44, padding: '0 16px', border: 'none', borderBottom: '1px solid var(--nan-bdr)', background: 'none', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 14, textAlign: 'left', cursor: 'pointer' }}>Mark as read</button>
                      )}
                      <button role="menuitem" onClick={() => { deleteNotification(n.id); setMenuId(null) }}
                        style={{ width: '100%', minHeight: 0, height: 44, padding: '0 16px', border: 'none', background: 'none', color: '#EF4444', fontFamily: SANS, fontSize: 14, textAlign: 'left', cursor: 'pointer' }}>Delete</button>
                    </div>
                  </>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
