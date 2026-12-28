/**
 * WorkspaceSwitcher: the desktop top bar's way to move between the personal account and the business account.
 * (On a phone this lives in the Home header and on the profile page.)
 */
import { useEffect, useRef, useState } from 'react'
import { Briefcase, Check, ChevronDown, Plus, User } from 'lucide-react'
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
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  if (!proxAddr) return null
  const biz = ws.kind === 'business'
  const Current = biz ? Briefcase : User
  const choose = (kind: 'personal' | 'business') => { setOpen(false); if (kind !== ws.kind) { ws.switchTo(kind); setActiveView('home') } }

  const row = (active: boolean, Icon: typeof User, title: string, sub: string, onClick: () => void) => (
    <button role="menuitemradio" aria-checked={active} onClick={onClick}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, border: 'none', background: active ? C.blueDim : 'transparent', color: C.text, cursor: 'pointer', textAlign: 'left', fontFamily: 'var(--nan-font)' }}>
      <span style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: active ? 'rgba(18,89,245,0.14)' : C.surf2, color: C.blue }}><Icon size={17} strokeWidth={2.1} aria-hidden /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: active ? C.blue : C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        <span style={{ display: 'block', fontSize: 12, color: C.t2, marginTop: 1 }}>{sub}</span>
      </span>
      {active && <Check size={16} color={C.blue} aria-hidden />}
    </button>
  )

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={`Account: ${ws.label}. Switch account`}
        style={{ display: 'flex', alignItems: 'center', gap: 8, height: 36, padding: '0 12px 0 10px', borderRadius: 10, border: `1px solid ${C.bdr}`, background: C.surf, color: C.text, cursor: 'pointer', fontFamily: 'var(--nan-font)', fontSize: 13, fontWeight: 600, maxWidth: 220 }}>
        <Current size={15} color={C.blue} strokeWidth={2.1} aria-hidden />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ws.label}</span>
        <ChevronDown size={14} color={C.t2} aria-hidden style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s ease' }} />
      </button>
      {open && (
        <div role="menu" aria-label="Switch account" style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', width: 280, padding: 6, borderRadius: 16, background: C.isDark ? C.surf3 : '#fff', border: `1px solid ${C.bdr2}`, boxShadow: '0 16px 40px rgba(10,20,50,0.18)', zIndex: 400 }}>
          {row(!biz, User, 'Personal', 'Your own money and cards', () => choose('personal'))}
          {ws.info.hasBusiness
            ? row(biz, Briefcase, ws.info.businessName || 'Business account', 'Company balance, cards and tools', () => choose('business'))
            : row(false, Plus, 'Open a business account', 'A separate account for your company', () => { setOpen(false); setActiveView('business-account') })}
        </div>
      )}
    </div>
  )
}
