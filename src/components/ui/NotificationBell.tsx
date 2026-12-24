import { useVisibleNotifications } from '../../hooks/useVisibleNotifications'
import { useEffect } from 'react'
import { Bell } from 'lucide-react'
import { useAppStore } from '../../store/appStore'

interface Props {
  color?: string
  size?: number
  /** No outline, for quiet headers. */
  plain?: boolean
  /** Badge fill, for headers where the brand blue would disappear. */
  badgeColor?: string
}

export function NotificationBell({ color, size = 18, plain, badgeColor }: Props) {
  const { fetchNotifications, setActiveView, auth } = useAppStore()
  // Only the open workspace's unread count: business and personal keep their own notifications.
  const { unread: unreadCount } = useVisibleNotifications()

  // Poll for new notifications every 30 seconds while logged in
  useEffect(() => {
    if (!auth?.sessionToken) return
    void fetchNotifications()
    const interval = setInterval(() => { void fetchNotifications() }, 30000)
    return () => clearInterval(interval)
  }, [auth?.sessionToken, fetchNotifications])

  return (
    <button
      onClick={() => setActiveView('notifications')}
      aria-label="Notifications"
      style={{ position: 'relative', width: plain ? 40 : 34, height: plain ? 40 : 34, borderRadius: plain ? 20 : 8, background: 'transparent', border: plain ? 'none' : '1px solid var(--nan-bdr)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'background 0.15s', WebkitTapHighlightColor: 'transparent' }}
    >
      <Bell size={size} color={color ?? 'var(--nan-text2)'} />
      {unreadCount > 0 && (
        <span style={{
          position: 'absolute', top: 3, right: 3,
          width: unreadCount > 9 ? 16 : 14, height: 14,
          borderRadius: 7,
          background: badgeColor ?? 'var(--nan-blue)',
          color: '#fff',
          fontSize: 9, fontWeight: 600,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          lineHeight: 1,
          pointerEvents: 'none',
        }}>
          {unreadCount > 9 ? '9+' : unreadCount}
        </span>
      )}
    </button>
  )
}
