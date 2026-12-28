/**
 * WorkspaceSwitcher: the desktop sidebar's Personal | Business switch. One tap moves the whole app between the person's own account and the
 * business account. When no business account is open yet, Business takes the person to open one. (On a phone this lives in the Home header and on the profile page.)
 */
import { Briefcase, User } from 'lucide-react'
import { useAccount } from 'wagmi'
import { payerAddress } from '../../lib/ramp-fund'
import { useWorkspace } from '../../hooks/useWorkspace'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useAppStore } from '../../store/appStore'

export function WorkspaceSwitcher() {
  const C = useNanTheme()
  const setActiveView = useAppStore(s => s.setActiveView)
  const { address: wagmiAddress } = useAccount()
  let proxAddr = ''
  try { proxAddr = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const ws = useWorkspace(proxAddr)

  if (!proxAddr) return null
  const biz = ws.kind === 'business'
  const choose = (kind: 'personal' | 'business') => {
    if (kind === ws.kind) return
    if (kind === 'business' && !ws.info.hasBusiness) { setActiveView('business-account'); return }
    ws.switchTo(kind); setActiveView('home')
  }

  const seg = (active: boolean, Icon: typeof User, label: string, kind: 'personal' | 'business') => (
    <button role="radio" aria-checked={active} onClick={() => choose(kind)}
      style={{ flex: 1, minWidth: 0, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'var(--nan-font)', fontSize: 13.5, fontWeight: active ? 600 : 500, color: active ? C.text : C.t2, background: active ? (C.isDark ? C.surf3 : '#FFFFFF') : 'transparent', boxShadow: active && !C.isDark ? '0 1px 3px rgba(16,24,40,0.12)' : 'none', transition: 'background .15s, color .15s', WebkitTapHighlightColor: 'transparent' }}>
      <Icon size={14} strokeWidth={2} aria-hidden style={{ flexShrink: 0 }} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  )

  return (
    <div role="radiogroup" aria-label="Switch account" style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 13, background: C.surf2 }}>
      {seg(!biz, User, 'Personal', 'personal')}
      {seg(biz, Briefcase, 'Business', 'business')}
    </div>
  )
}
