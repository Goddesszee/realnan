import { BrandLockup } from '../BrandLockup'
import { useVisibleNotifications } from '../../hooks/useVisibleNotifications'
import { useEffect, useState } from 'react'
import { Bell, CheckCheck, ChevronRight } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import type { AppNotification } from '../../store/appStore'

const SANS = "var(--nan-font, 'DM Sans', sans-serif)"

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24)
  return `${d}d ago`
}

/** NAN app icon — rounded square with the N mark optically centred, like an OS notification. */
function NanAppIcon({ size = 44 }: { size?: number }) {
  const h = size * 0.5
  const w = h * (324 / 480)
  return (
    <div style={{ width: size, height: size, borderRadius: size * 0.26, background: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 1px 2px rgba(0,0,0,0.18)' }}>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 324 480" width={w} height={h} style={{ display: 'block' }} aria-hidden>
        <path d="M255,0 L84,167 L71,163 L0,97 L0,378 L246,132 L255,110 Z" fill="#fff" />
        <path d="M69,480 L240,313 L253,317 L324,383 L324,102 L78,348 L69,370 Z" fill="#fff" />
      </svg>
    </div>
  )
}

export function NotificationsPage() {
  const { fetchNotifications, markNotificationRead, markAllNotificationsRead, setActiveView } = useAppStore()
  // The open workspace's notifications only.
  const { kind, items: accountItems, unread: accountUnread, agentItems, agentUnread } = useVisibleNotifications()
  // Personal also has the agent's own notifications on a second tab. Business has no agent.
  const [tab, setTab] = useState<'account' | 'agent'>('account')
  const showTabs = kind !== 'business'
  const onAgent = showTabs && tab === 'agent'
  const notifications = onAgent ? agentItems : accountItems
  const unreadCount = onAgent ? agentUnread : accountUnread
  const space: 'personal' | 'business' | 'agent' = onAgent ? 'agent' : kind

  useEffect(() => {
    void fetchNotifications()
  }, [fetchNotifications])

  /** Which notification is open. A tap opens one to show everything it says; the link inside it goes to the invoice or conversation. */
  const [openId, setOpenId] = useState<string | null>(null)
  const toggle = (n: AppNotification) => {
    if (!n.read) markNotificationRead(n.id)
    setOpenId(cur => (cur === n.id ? null : n.id))
  }
  const go = (n: AppNotification) => {
    if (n.type === 'invoice_paid' || n.type === 'invoice_claimed') {
      // Store the invoiceId so InvoicePage can highlight it, then navigate
      if (n.invoiceId) {
        try { localStorage.setItem('nan_highlight_invoice', n.invoiceId) } catch { /* ignore */ }
      }
      setActiveView('invoices')
    } else if (n.ticketId) {
      setActiveView('support')
    }
  }

  return (
    <div style={{ width: '100%', minHeight: '100%', fontFamily: SANS }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
            <Bell size={18} color="var(--nan-blue)" />
            <span className="nan-page-title" style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.03em', color: 'var(--nan-text)' }}>Notifications</span>
            {unreadCount > 0 && (
              <span style={{ background: 'var(--nan-blue)', color: '#fff', fontSize: 11, fontWeight: 600, padding: '1px 7px', borderRadius: 20, marginLeft: 4 }}>
                {unreadCount}
              </span>
            )}
          </div>
          <div style={{ fontSize: 12, color: 'var(--nan-text2)' }}>Payments, deposits, account and support updates</div>
        </div>
        {unreadCount > 0 && (
          <button
            onClick={() => markAllNotificationsRead(space)}
            style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '7px 13px', borderRadius: 9, background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', color: 'var(--nan-text2)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: SANS }}
          >
            <CheckCheck size={13} />
            Mark all read
          </button>
        )}
      </div>

      {showTabs && (
        <div role="tablist" aria-label="Notifications" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 14, background: 'var(--nan-surface2)', border: '1px solid var(--nan-bdr)', marginBottom: 14 }}>
          {([['account', 'My account', accountUnread], ['agent', 'Agent', agentUnread]] as const).map(([key, label, count]) => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => { setTab(key); setOpenId(null) }}
              style={{ flex: 1, height: 38, borderRadius: 10, border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontFamily: SANS, fontSize: 13.5, fontWeight: 600, cursor: 'pointer', background: tab === key ? 'var(--nan-blue)' : 'transparent', color: tab === key ? '#fff' : 'var(--nan-text2)' }}>
              {label}
              {count > 0 && <span style={{ minWidth: 18, height: 18, padding: '0 5px', boxSizing: 'border-box', borderRadius: 9, fontSize: 11, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: tab === key ? 'rgba(255,255,255,0.25)' : 'var(--nan-blue)', color: '#fff' }}>{count}</span>}
            </button>
          ))}
        </div>
      )}

      {/* List */}
      {notifications.length === 0 ? (
        <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 16, padding: '52px 24px', textAlign: 'center' }}>
          <div style={{ marginBottom: 18 }}><BrandLockup color="var(--nan-blue, #1259F5)" size={32} /></div>
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)', marginBottom: 6 }}>No notifications yet</div>
          <div style={{ fontSize: 13, color: 'var(--nan-text2)', lineHeight: 1.6, maxWidth: 280, margin: '0 auto' }}>
            {onAgent ? 'What your agent does shows here.' : 'Account updates show here.'}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {notifications.map(n => {
            const open = openId === n.id
            const link = n.type === 'invoice_paid' || n.type === 'invoice_claimed' ? 'View invoice' : n.ticketId ? 'View conversation' : ''
            return (
              <div
                key={n.id}
                role="button" tabIndex={0} aria-expanded={open}
                onClick={() => toggle(n)}
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(n) } }}
                style={{
                  display: 'flex', alignItems: open ? 'flex-start' : 'center', gap: 10, padding: '9px 12px', minHeight: 52,
                  borderRadius: 14, background: 'var(--nan-surface)', cursor: 'pointer',
                  border: `1px solid ${n.read ? 'var(--nan-bdr)' : 'rgba(18,89,245,0.30)'}`,
                }}
              >
                <NanAppIcon size={32} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: '-0.01em', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.title}</span>
                      {!n.read && <span aria-label="Unread" style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--nan-blue)', flexShrink: 0 }} />}
                    </div>
                    <span style={{ fontSize: 11.5, color: 'var(--nan-text3)', whiteSpace: 'nowrap', flexShrink: 0 }}>{timeAgo(n.createdAt)}</span>
                  </div>
                  {open ? (
                    <div style={{ fontSize: 13.5, color: 'var(--nan-text2)', lineHeight: 1.5, marginTop: 4, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{n.body}</div>
                  ) : (
                    <div style={{ fontSize: 13, color: 'var(--nan-text2)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.body.replace(/\s*\n\s*/g, ' · ')}</div>
                  )}
                  {open && link && (
                    <button onClick={e => { e.stopPropagation(); go(n) }} style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 8, padding: 0, background: 'none', border: 'none', color: 'var(--nan-blue)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}>
                      {link} <ChevronRight size={12} />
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
