/**
 * Me - the last tab in the bottom bar. Who you are, your preferences, tools that are not on Home,
 * and help. Anything already on Home or in the bottom bar is left out on purpose.
 */
import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, ArrowRight, Briefcase, Gift, AtSign, BadgeCheck, Camera, Trash2, FileDown, Globe, Headphones, HelpCircle, Info, Lightbulb, LogOut, Moon, Settings, ShieldAlert, ShieldCheck, Shield, Star, Wallet } from 'lucide-react'
import { useAccount, useDisconnect } from 'wagmi'
import { useAppStore } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useNanName } from '../../hooks/useNanName'
import { useIdentityStatus } from '../../hooks/useIdentityStatus'
import { pushProfile } from '../../lib/profile-sync'
import { useDisplayCurrency, currencyFlag } from '../../lib/display-currency'
import { Sheet } from '../cards/Sheet'
import { ChangePinSheet } from '../cards/ChangePin'
import { pinStatus } from '../../lib/proxim-customer'
import { openCurrencyPicker } from '../../lib/currency-picker'
import { openLanguagePicker, currentLanguageLabel } from '../../lib/language-picker'
import { RewardsSheet } from './RewardsSheet'
import { useWorkspace } from '../../hooks/useWorkspace'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { LogoSetting } from '../LogoSetting'

const F = "'DM Sans', -apple-system, sans-serif"
const ADMIN_ADDRESS = (import.meta.env.VITE_ADMIN_ADDRESS as string ?? '').toLowerCase()

type RowOpts = { key: string; icon: React.ReactElement<{ size?: number; color?: string }>; label: string; sub?: string; onClick: () => void; right?: React.ReactNode; chevron?: boolean; danger?: boolean; accent?: boolean }

export function ProfilePage() {
  const C = useNanTheme()
  const { address } = useAccount()
  const { disconnect } = useDisconnect()
  const { auth, profile, setProfile, setActiveView, theme, setTheme, nanHandle, setNanHandle, logout } = useAppStore()
  const { resolveName, registrySet } = useNanName()
  const ccy = useDisplayCurrency()
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [photoMenu, setPhotoMenu] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const walletAddr = (address ?? auth?.walletAddress ?? auth?.circleWalletAddress ?? '').toLowerCase()
  const payAddr = address ?? auth?.circleWalletAddress
  // The open workspace decides whose profile this is: the person's own, or the business account's.
  const ws = useWorkspace(payAddr ?? '')
  const biz = ws.kind === 'business'
  const identity = useIdentityStatus()
  // The business has its own @name, held by its own wallet.
  const { wallet: bizWallet } = useBusinessMode()
  const [bizHandle, setBizHandle] = useState('')
  const bizAddr = bizWallet?.address ?? ''
  useEffect(() => {
    if (!bizAddr || !registrySet) return
    let on = true
    resolveName(bizAddr).then(h => { if (on) setBizHandle(h) }).catch(() => {})
    return () => { on = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bizAddr, registrySet])
  const isAdmin = ADMIN_ADDRESS !== '' && !!walletAddr && walletAddr === ADMIN_ADDRESS

  // The name shown at the top: the name they gave, else their @name, else the part of their email before the @
  const personalName = profile.displayName?.trim() || (nanHandle ? `@${nanHandle.replace(/^@/, '')}` : '') || (auth?.email ? auth.email.split('@')[0] : '')
  // In business the name at the top is the company's.
  const shownName = biz ? ws.label : personalName
  const avatarLetter = (shownName.replace(/^@/, '').charAt(0) || 'N').toUpperCase()

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 4 * 1024 * 1024) { setPhotoError('Image too large (max 4 MB)'); return }
    setPhotoError(''); setAvatarUploading(true)
    const reader = new FileReader()
    reader.onload = () => {
      // Shrink to a small square so it is cheap to store and to load on every refresh.
      const img = new Image()
      img.onload = () => {
        const size = 256
        const canvas = document.createElement('canvas')
        canvas.width = size; canvas.height = size
        const ctx = canvas.getContext('2d')
        const side = Math.min(img.width, img.height)
        ctx?.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size)
        const dataUrl = ctx ? canvas.toDataURL('image/jpeg', 0.85) : (reader.result as string)
        setProfile({ avatarUrl: dataUrl })
        void pushProfile({ avatarUrl: dataUrl }, address)
        setAvatarUploading(false)
      }
      img.onerror = () => { setPhotoError('Could not read that image'); setAvatarUploading(false) }
      img.src = reader.result as string
    }
    reader.readAsDataURL(file)
    e.target.value = '' // so picking the same file again still fires
  }

  const removePhoto = () => {
    setPhotoMenu(false); setPhotoError('')
    setProfile({ avatarUrl: '' })
    void pushProfile({ avatarUrl: '' }, address).then(ok => { if (!ok) setPhotoError('Removed here. We will remove it everywhere once you are back online.') })
  }

  // Load the onchain NAN handle and sync it to the global store
  useEffect(() => {
    const addr = address ?? auth?.circleWalletAddress
    if (!addr || !registrySet) return
    resolveName(addr).then(h => { if (h) setNanHandle(h) }).catch(() => {})
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, auth?.circleWalletAddress, registrySet])

  const isDark = theme === 'dark' || (theme !== 'light' && typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches)

  const handleLogout = () => {
    if (!window.confirm('Log out and clear your session data?')) return
    disconnect()
    logout()
    setActiveView('landing')
  }

  const [rewardsOpen, setRewardsOpen] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [pinInfo, setPinInfo] = useState<{ hasPin: boolean; owner: boolean } | null>(null)
  const [pinErr, setPinErr] = useState('')
  const openPin = () => {
    setPinOpen(true); setPinErr('')
    if (payAddr) pinStatus(payAddr).then(setPinInfo).catch(() => setPinErr('Open the Cards page once to finish setting up your account, then try again.'))
    else setPinErr('Sign in first.')
  }

  const circle = C.isDark ? 'rgba(18,89,245,0.2)' : '#E3ECFD'
  const arrow = C.isDark ? C.t3 : '#9DB8F2'

  /** One line of the list: a soft blue circle with the icon, the name, and a light arrow. */
  const row = (o: RowOpts, i: number, all: RowOpts[]) => (
    <div key={o.key} role="button" tabIndex={0} onClick={o.onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onClick() } }}
      style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '8px 14px', minHeight: 58, boxSizing: 'border-box', cursor: 'pointer', borderBottom: i < all.length - 1 ? `1px solid ${C.bdr}` : 'none' }}>
      <span aria-hidden style={{ width: 42, height: 42, borderRadius: 21, flexShrink: 0, background: o.danger ? (C.isDark ? 'rgba(239,68,68,0.18)' : '#FDE3E3') : circle, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {React.cloneElement(o.icon, { size: 19, color: o.danger ? '#EF4444' : C.blue })}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 500, color: o.danger ? '#EF4444' : C.text }}>{o.label}</span>
        {o.sub && <span style={{ display: 'block', fontSize: 12.5, color: C.t3, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.sub}</span>}
      </span>
      {o.right ?? (o.chevron === false ? null : <ArrowRight size={19} strokeWidth={1.8} color={arrow} style={{ flexShrink: 0 }} />)}
    </div>
  )

  // One tap to the other workspace, so the profile you see is always the one you mean.
  const workspaceRow: RowOpts = biz
    ? { key: 'workspace', icon: <Wallet />, label: 'Switch to Personal', sub: personalName || 'Your own money and cards', onClick: () => ws.switchTo('personal') }
    : ws.info.hasBusiness
      ? { key: 'workspace', icon: <Briefcase />, label: `Switch to ${ws.info.businessName || 'Business'}`, sub: 'Company balance, cards and tools', onClick: () => ws.switchTo('business') }
      : { key: 'workspace', icon: <Briefcase />, label: 'Open a business account', sub: 'Get a separate account for your company', onClick: () => setActiveView('business-account') }
  const identityLine = identity === 'verified' ? 'Verified' : identity === 'pending' ? 'Verification pending' : 'Not verified'
  const rows: RowOpts[] = [
    workspaceRow,
    {
      key: 'dark', icon: <Moon />, label: 'Dark mode', onClick: () => setTheme(isDark ? 'light' : 'dark'),
      right: (
        <div aria-label="Dark mode" style={{ width: 44, height: 26, borderRadius: 13, background: isDark ? C.blue : C.surf2, border: `1px solid ${isDark ? C.blue : C.bdr}`, position: 'relative', flexShrink: 0, transition: 'background 0.2s' }}>
          <div style={{ position: 'absolute', top: 3, left: isDark ? 21 : 3, width: 18, height: 18, borderRadius: 9, background: '#fff', transition: 'left 0.2s' }} />
        </div>
      ),
    },
    { key: 'currency', icon: <Wallet />, label: 'Show balance in', sub: ccy.code === 'USD' ? 'US dollars only' : `${currencyFlag(ccy.code)} ${ccy.code}`, onClick: () => openCurrencyPicker(ccy.list, ccy.code, ccy.setCode) },
    { key: 'language', icon: <Globe />, label: 'Language', sub: currentLanguageLabel(), onClick: openLanguagePicker },
    { key: 'name', icon: <AtSign />, label: biz ? 'Business Nαn name' : 'Nαn name', sub: biz ? (bizHandle ? bizHandle.replace(/^@/, '') : 'Get a pay link for your business') : nanHandle ? nanHandle.replace(/^@/, '') : 'Get your own pay link', onClick: () => setActiveView('nan-name') },
    ...(biz ? [{ key: 'businessacct', icon: <Briefcase />, label: 'Business account', sub: 'Company details and bank accounts', onClick: () => setActiveView('business-account') } as RowOpts] : []),
    ...(identity !== 'loading' && !biz ? [{ key: 'verify', icon: identity === 'verified' ? <BadgeCheck /> : <ShieldAlert />, label: 'Identity verification', sub: identityLine, onClick: () => setActiveView('verify') } as RowOpts] : []),
    { key: 'statements', icon: <FileDown />, label: 'Statements', onClick: () => setActiveView('exports') },
    { key: 'pin', icon: <Shield />, label: biz ? 'Business PIN' : pinInfo?.hasPin === false ? 'Set PIN' : 'Change PIN', onClick: openPin },
    { key: 'converter', icon: <ArrowLeftRight />, label: 'Currency converter', onClick: () => setActiveView('converter') },
    ...(biz ? [] : [{ key: 'rewards', icon: <Gift />, label: 'Rewards', sub: 'Earn USDC for inviting friends', onClick: () => setRewardsOpen(true) } as RowOpts]),
    ...(biz ? [{ key: 'tools', icon: <Briefcase />, label: 'Business tools', sub: 'Invoices, payroll, recurring and more', onClick: () => setActiveView('more') } as RowOpts] : []),
    { key: 'help', icon: <Headphones />, label: 'Help', onClick: () => setActiveView('support') },
    { key: 'faq', icon: <HelpCircle />, label: 'FAQ', onClick: () => setActiveView('faq') },
    { key: 'feedback', icon: <Star />, label: 'Feedback', onClick: () => setActiveView('feedback') },
    { key: 'suggestions', icon: <Lightbulb />, label: 'Suggestions', onClick: () => setActiveView('suggestions') },
    { key: 'about', icon: <Info />, label: 'About Nαn', onClick: () => setActiveView('about') },
    { key: 'legal', icon: <ShieldCheck />, label: 'Legal', onClick: () => setActiveView('terms') },
    ...(isAdmin ? [{ key: 'admin', icon: <Shield />, label: 'Admin dashboard', onClick: () => setActiveView('admin') } as RowOpts] : []),
    { key: 'logout', icon: <LogOut />, label: 'Logout', onClick: handleLogout, chevron: false, danger: true },
  ]

  const groups: { title: string; keys: string[] }[] = [
    { title: 'Workspace', keys: ['workspace'] },
    { title: 'Preferences', keys: ['dark', 'currency', 'language'] },
    { title: biz ? 'Business' : 'Account', keys: ['businessacct', 'name', 'verify', 'statements', 'pin'] },
    { title: 'Tools', keys: ['converter', 'rewards', 'tools'] },
    { title: 'Support', keys: ['help', 'faq', 'feedback', 'suggestions'] },
    { title: 'About', keys: ['about', 'legal', 'admin'] },
    { title: '', keys: ['logout'] },
  ]

  return (
    <div style={{ width: '100%', fontFamily: F, paddingBottom: 24 }}>
      {/* Who you are: photo, name and your Nαn name */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14, marginBottom: 18, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 20, fontFamily: F }}>
        <div style={{ position: 'relative', flexShrink: 0 }}>
          {biz ? (
            <div aria-hidden style={{ width: 56, height: 56, borderRadius: '50%', background: circle, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.blue }}><Briefcase size={24} /></div>
          ) : profile.avatarUrl ? (
            <img src={profile.avatarUrl} alt="Your photo" onError={() => setProfile({ avatarUrl: '' })}
              style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', border: `1px solid ${C.bdr}` }} />
          ) : (
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: circle, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 600, color: C.blue }}>
              {avatarLetter}
            </div>
          )}
          <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarChange} />
          {!biz && (
            <>
              <button onClick={() => setPhotoMenu(m => !m)} disabled={avatarUploading} aria-label="Edit photo" aria-expanded={photoMenu}
                style={{ position: 'absolute', bottom: -4, right: -4, width: 24, height: 24, minWidth: 0, minHeight: 0, lineHeight: 0, borderRadius: '50%', background: avatarUploading ? '#555' : C.blue, border: `2px solid ${C.surf}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
                <Camera size={12} color="#fff" />
              </button>
              {photoMenu && (
                <>
                  <div onClick={() => setPhotoMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
                  <div role="menu" style={{ position: 'absolute', top: 64, left: 0, zIndex: 41, minWidth: 190, padding: 6, borderRadius: 16, background: C.surf, border: `1px solid ${C.bdr}`, boxShadow: '0 10px 30px rgba(0,0,0,0.18)', fontFamily: F }}>
                    <button role="menuitem" onClick={() => { setPhotoMenu(false); fileInputRef.current?.click() }}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 44, padding: '0 12px', border: 'none', background: 'transparent', borderRadius: 12, color: C.text, fontFamily: F, fontSize: 14.5, fontWeight: 500, cursor: 'pointer', textAlign: 'left' }}>
                      <Camera size={16} color={C.blue} />{profile.avatarUrl ? 'Change photo' : 'Add a photo'}
                    </button>
                    {profile.avatarUrl && (
                      <button role="menuitem" onClick={removePhoto}
                        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 44, padding: '0 12px', border: 'none', background: 'transparent', borderRadius: 12, color: '#EF4444', fontFamily: F, fontSize: 14.5, fontWeight: 500, cursor: 'pointer', textAlign: 'left' }}>
                        <Trash2 size={16} />Remove photo
                      </button>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          {biz ? (
            // The company name opens the business account, where the company's details (and its name) are kept.
            <button onClick={() => setActiveView('business-account')} aria-label="Open business account"
              style={{ display: 'block', maxWidth: '100%', padding: 0, border: 'none', background: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: F, fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', WebkitTapHighlightColor: 'transparent' }}>
              {ws.info.businessName || 'Add your company name'}
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{shownName || 'Your name'}</div>
              {identity === 'verified' && <BadgeCheck size={18} color={C.blue} aria-label="Verified" style={{ flexShrink: 0 }} />}
            </div>
          )}
          {!biz && (identity === 'none' || identity === 'pending') && (
            // A small mark beside the name: tapping it opens the identity check.
            <button onClick={() => setActiveView('verify')} aria-label={identityLine}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4, padding: '2px 8px', minHeight: 0, minWidth: 0, borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 11.5, fontWeight: 600, background: identity === 'pending' ? 'rgba(245,158,11,0.14)' : 'rgba(239,68,68,0.10)', color: identity === 'pending' ? '#B45309' : '#EF4444', WebkitTapHighlightColor: 'transparent' }}>
              <ShieldAlert size={12} aria-hidden /> {identityLine}
            </button>
          )}
          {biz && (
            // The business @name, or the way to get one.
            <button onClick={() => setActiveView('nan-name')} aria-label={bizHandle ? 'Business Nαn name' : 'Get your business Nαn name'}
              style={{ display: 'block', marginTop: 2, padding: 0, border: 'none', background: 'none', textAlign: 'left', cursor: 'pointer', fontFamily: F, fontSize: 13, color: C.blue, fontWeight: 500, WebkitTapHighlightColor: 'transparent' }}>
              {bizHandle ? `@${bizHandle.replace(/^@/, '')}` : 'Get your business @name'}
            </button>
          )}
          {auth?.email && !biz && <div style={{ fontSize: 13, color: C.t3, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{auth.email}</div>}
          {photoError && <div style={{ fontSize: 12, color: '#EF4444', marginTop: 4 }}>{photoError}</div>}
        </div>
        <button onClick={() => setActiveView('settings')} aria-label="Settings"
          style={{ width: 40, height: 40, minHeight: 0, minWidth: 0, borderRadius: 20, flexShrink: 0, padding: 0, background: circle, border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}>
          <Settings size={20} color={C.blue} />
        </button>
      </div>

      {/* The logo is the business's: only the business workspace offers it. */}
      {biz && <LogoSetting />}

      {groups.map(g => {
        const items = g.keys.map(k => rows.find(r => r.key === k)).filter((r): r is RowOpts => !!r)
        if (!items.length) return null
        return (
          <section key={g.title} style={{ marginBottom: 18 }}>
            {g.title && <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: C.t3, padding: '0 6px 8px' }}>{g.title}</div>}
            <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 20, overflow: 'hidden', fontFamily: F }}>{items.map(row)}</div>
          </section>
        )
      })}

      {rewardsOpen && <RewardsSheet onClose={() => setRewardsOpen(false)} />}

      {pinOpen && (
        <Sheet title={pinInfo?.hasPin === false ? 'Set PIN' : 'Change PIN'} onClose={() => setPinOpen(false)} zIndex={1100}>
          {pinErr ? <div style={{ fontSize: 14, color: C.t2 }}>{pinErr}</div>
            : !pinInfo ? <div style={{ fontSize: 14, color: C.t2 }}>Loading…</div>
            : pinInfo.owner ? <div style={{ fontSize: 14, color: C.t2 }}>This PIN is set in your business account app.</div>
            : payAddr ? <ChangePinSheet address={payAddr} hasPin={pinInfo.hasPin} onDone={() => { setPinInfo({ hasPin: true, owner: false }); setPinOpen(false) }} /> : null}
        </Sheet>
      )}
    </div>
  )
}
