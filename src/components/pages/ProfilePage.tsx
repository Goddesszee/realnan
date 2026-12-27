/**
 * Me - the last tab in the bottom bar. Who you are, your preferences, tools that are not on Home,
 * and help. Anything already on Home or in the bottom bar is left out on purpose.
 */
import React, { useEffect, useRef, useState } from 'react'
import { CONTACT_EMAIL, CONTACT_MAILTO, X_HANDLE, X_URL } from '../../lib/contact'
import { ArrowLeftRight, ExternalLink, Mail, RotateCcw, ChevronDown, ChevronRight, Briefcase, Gift, AtSign, BadgeCheck, Camera, Trash2, FileDown, Globe, Headphones, HelpCircle, Info, Lightbulb, LogOut, Moon, Settings, ShieldAlert, ShieldCheck, Shield, Star, Wallet } from 'lucide-react'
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
  const { auth, profile, setProfile, setActiveView, setOnboarding, theme, setTheme, nanHandle, setNanHandle, logout } = useAppStore()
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

  const tile = C.isDark ? 'rgba(18,89,245,0.22)' : '#DCE6FB'
  const arrow = C.isDark ? C.t3 : '#9DB8F2'
  const page = C.isDark ? C.bg : '#E9EFFC'
  const card = { background: C.isDark ? C.surf : '#FFFFFF', border: `1px solid ${C.isDark ? C.bdr : 'transparent'}` } as const

  /** One row: a soft blue tile with the icon, the name, and a light arrow. Each row is its own card. */
  const row = (o: RowOpts) => (
    <div key={o.key} role="button" tabIndex={0} onClick={o.onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onClick() } }}
      style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, padding: '7px 14px 7px 8px', flex: '1 1 58px', minHeight: 58, maxHeight: 92, boxSizing: 'border-box', cursor: 'pointer', borderRadius: 18, WebkitTapHighlightColor: 'transparent' }}>
      <span aria-hidden style={{ width: 42, height: 42, borderRadius: 14, flexShrink: 0, background: tile, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {React.cloneElement(o.icon, { size: 20, color: C.blue })}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 500, lineHeight: '19px', color: C.text }}>{o.label}</span>
        {o.sub && <span style={{ display: 'block', fontSize: 12, lineHeight: '16px', color: C.t3, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.sub}</span>}
      </span>
      {o.right ?? (o.chevron === false ? null : <ChevronRight size={20} strokeWidth={1.8} color={arrow} style={{ flexShrink: 0 }} />)}
    </div>
  )

  // One tap to the other workspace, so the profile you see is always the one you mean.
  const workspaceRow: RowOpts = biz
    ? { key: 'workspace', icon: <Wallet />, label: 'Switch to Personal', sub: personalName || 'Your own money and cards', onClick: () => ws.switchTo('personal') }
    : ws.info.hasBusiness
      ? { key: 'workspace', icon: <Briefcase />, label: `Switch to ${ws.info.businessName || 'Business'}`, sub: 'Company balance, cards and tools', onClick: () => ws.switchTo('business') }
      : { key: 'workspace', icon: <Briefcase />, label: 'Open a business account', sub: 'Get a separate account for your company', onClick: () => setActiveView('business-account') }
  const identityLine = identity === 'verified' ? 'Verified' : identity === 'pending' ? 'Verification pending' : identity === 'unknown' ? 'Could not check. Tap to retry' : identity === 'loading' ? 'Checking…' : 'Not verified'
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
    { key: 'email', icon: <Mail />, label: 'Email Nαn', sub: CONTACT_EMAIL, onClick: () => { window.location.href = CONTACT_MAILTO } },
    { key: 'x', icon: <ExternalLink />, label: 'Follow Nαn on X', sub: X_HANDLE, onClick: () => window.open(X_URL, '_blank', 'noopener') },
    ...(biz ? [] : [{ key: 'reset', icon: <RotateCcw />, label: 'Reset onboarding', onClick: () => { if (window.confirm('Reset onboarding? This will take you back to the welcome screen.')) { setOnboarding({ completed: false, step: 0 }); setActiveView('landing') } } } as RowOpts]),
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

  type Tab = 'account' | 'preferences' | 'support'
  const tabs: { id: Tab; label: string; keys: string[] }[] = [
    { id: 'account', label: 'Account', keys: ['workspace', 'businessacct', 'name', 'verify', 'pin', 'statements', 'email', 'x', 'reset'] },
    { id: 'preferences', label: 'Preferences', keys: ['dark', 'currency', 'language', 'converter', 'rewards', 'tools'] },
    { id: 'support', label: 'Support', keys: ['help', 'faq', 'feedback', 'suggestions', 'about', 'legal', 'admin'] },
  ]
  const [tab, setTab] = useState<Tab>('account')
  const [details, setDetails] = useState(false)
  const items = (tabs.find(t => t.id === tab)?.keys ?? []).map(k => rows.find(r => r.key === k)).filter((r): r is RowOpts => !!r)
  const logoutRow = rows.find(r => r.key === 'logout')

  const detailLines: [string, string][] = biz
    ? [['Company', ws.info.businessName || 'Not added yet'], ['Business @name', bizHandle ? `@${bizHandle.replace(/^@/, '')}` : 'Not set'], ...(bizAddr ? [['Wallet', `${bizAddr.slice(0, 6)}…${bizAddr.slice(-4)}`] as [string, string]] : [])]
    : [...(auth?.email ? [['Email', auth.email] as [string, string]] : []), ['Nαn name', nanHandle ? `@${nanHandle.replace(/^@/, '')}` : 'Not set'], ['Verification', identityLine], ...(payAddr ? [['Wallet', `${payAddr.slice(0, 6)}…${payAddr.slice(-4)}`] as [string, string]] : [])]

  const avatarBox = { width: 72, height: 72, borderRadius: 23 } as const

  return (
    <div style={{ width: '100%', fontFamily: F, background: page, borderRadius: 28, padding: 10, boxSizing: 'border-box', marginBottom: 12, display: 'flex', flexDirection: 'column', minHeight: 'calc(100dvh - var(--nan-nav-h, 0px) - 40px)' }}>
      {/* Who you are: "Profile", the photo in the middle, the name, and the details behind a tap */}
      <div style={{ ...card, position: 'relative', textAlign: 'center', padding: '8px 14px 2px', borderRadius: 24 }}>
        <button onClick={() => setActiveView('settings')} aria-label="Settings"
          style={{ position: 'absolute', top: 8, right: 10, width: 36, height: 36, minHeight: 0, minWidth: 0, borderRadius: 12, padding: 0, background: C.isDark ? C.surf2 : '#F1F5FD', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}>
          <Settings size={18} color={C.blue} />
        </button>
        <div style={{ fontSize: 16, fontWeight: 600, color: C.text, letterSpacing: '-0.01em', lineHeight: '32px', marginBottom: 4 }}>Profile</div>

        <div style={{ position: 'relative', width: 72, margin: '0 auto' }}>
          {biz ? (
            <div aria-hidden style={{ ...avatarBox, background: tile, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.blue }}><Briefcase size={28} /></div>
          ) : profile.avatarUrl ? (
            <img src={profile.avatarUrl} alt="Your photo" onError={() => setProfile({ avatarUrl: '' })}
              style={{ ...avatarBox, objectFit: 'cover', display: 'block' }} />
          ) : (
            <div style={{ ...avatarBox, background: tile, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, fontWeight: 600, color: C.blue }}>
              {avatarLetter}
            </div>
          )}
          <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarChange} />
          {!biz && (
            <>
              <button onClick={() => setPhotoMenu(m => !m)} disabled={avatarUploading} aria-label="Edit photo" aria-expanded={photoMenu}
                style={{ position: 'absolute', bottom: -5, right: -5, width: 28, height: 28, minWidth: 0, minHeight: 0, lineHeight: 0, borderRadius: 10, background: avatarUploading ? '#555' : C.blue, border: `3px solid ${C.isDark ? C.surf : '#fff'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
                <Camera size={12} color="#fff" />
              </button>
              {photoMenu && (
                <>
                  <div onClick={() => setPhotoMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
                  <div role="menu" style={{ position: 'absolute', top: 86, left: '50%', transform: 'translateX(-50%)', zIndex: 41, minWidth: 190, padding: 6, borderRadius: 16, background: C.surf, border: `1px solid ${C.bdr}`, boxShadow: '0 10px 30px rgba(0,0,0,0.18)', fontFamily: F, textAlign: 'left' }}>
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

        <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 0 }}>
          {biz ? (
            <button onClick={() => setActiveView('business-account')} aria-label="Open business account"
              style={{ maxWidth: '100%', padding: 0, border: 'none', background: 'none', cursor: 'pointer', fontFamily: F, fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', WebkitTapHighlightColor: 'transparent' }}>
              {ws.info.businessName || 'Add your company name'}
            </button>
          ) : (
            <>
              <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{shownName || 'Your name'}</div>
              {identity === 'verified' && <BadgeCheck size={20} color={C.blue} aria-label="Verified" style={{ flexShrink: 0 }} />}
            </>
          )}
        </div>
        {!biz && (identity === 'none' || identity === 'pending') && (
          <button onClick={() => setActiveView('verify')} aria-label={identityLine}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4, padding: '2px 10px', minHeight: 0, minWidth: 0, borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 12, fontWeight: 600, background: identity === 'pending' ? 'rgba(245,158,11,0.14)' : 'rgba(239,68,68,0.10)', color: identity === 'pending' ? '#B45309' : '#EF4444', WebkitTapHighlightColor: 'transparent' }}>
            <ShieldAlert size={12} aria-hidden /> {identityLine}
          </button>
        )}
        {photoError && <div style={{ fontSize: 12, color: '#EF4444', marginTop: 4 }}>{photoError}</div>}

        <button onClick={() => setDetails(d => !d)} aria-expanded={details}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 3, margin: '0 auto', padding: '6px 10px', minHeight: 0, minWidth: 0, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 500, color: C.t2, WebkitTapHighlightColor: 'transparent' }}>
          {details ? 'Hide details' : 'Show details'}
          <ChevronDown size={14} style={{ transform: details ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
        </button>
        {details && (
          <div style={{ margin: '2px 0 6px', textAlign: 'left', borderTop: `1px solid ${C.bdr}`, paddingTop: 6 }}>
            {detailLines.map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 14, padding: '5px 2px', fontSize: 13 }}>
                <span style={{ color: C.t3, flexShrink: 0 }}>{k}</span>
                <span style={{ color: C.text, fontWeight: 600, textAlign: 'right', overflowWrap: 'anywhere', minWidth: 0 }}>{v}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Three sections, one at a time */}
      <div role="tablist" aria-label="Profile sections" style={{ ...card, display: 'flex', gap: 4, padding: 3, borderRadius: 18, margin: '8px 0' }}>
        {tabs.map(t => {
          const on = t.id === tab
          return (
            <button key={t.id} role="tab" aria-selected={on} onClick={() => setTab(t.id)}
              style={{ flex: 1, minHeight: 40, minWidth: 0, borderRadius: 14, border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 14.5, fontWeight: on ? 600 : 500, background: on ? C.blue : 'transparent', color: on ? '#fff' : C.t3, boxShadow: on ? '0 6px 16px rgba(18,89,245,0.28)' : 'none', transition: 'background .15s, color .15s', WebkitTapHighlightColor: 'transparent' }}>
              {t.label}
            </button>
          )
        })}
      </div>

      {/* The logo is the business's: only the business workspace offers it. */}
      {biz && tab === 'account' && <LogoSetting />}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>{items.map(row)}</div>

      {logoutRow && (
        <button onClick={logoutRow.onClick}
          style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 'auto 4px 0', padding: '4px 6px', minHeight: 36, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 500, color: '#EF4444', WebkitTapHighlightColor: 'transparent' }}>
          <LogOut size={18} /> Log out
        </button>
      )}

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
