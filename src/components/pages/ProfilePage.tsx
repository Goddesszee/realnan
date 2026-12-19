/**
 * Me - the last tab in the bottom bar. Who you are, your preferences, tools that are not on Home,
 * and help. Anything already on Home or in the bottom bar is left out on purpose.
 */
import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, AtSign, Camera, ChevronRight, FileDown, Gift, Globe, Headphones, HelpCircle, Info, Lightbulb, LogOut, Moon, Settings, Shield, Star, Wallet } from 'lucide-react'
import { useAccount, useDisconnect } from 'wagmi'
import { useAppStore } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useNanName } from '../../hooks/useNanName'
import { useDisplayCurrency, currencyFlag } from '../../lib/display-currency'
import { openCurrencyPicker } from '../../lib/currency-picker'
import { openLanguagePicker, currentLanguageLabel } from '../../lib/language-picker'

const F = "'Inter', -apple-system, sans-serif"
const ADMIN_ADDRESS = (import.meta.env.VITE_ADMIN_ADDRESS as string ?? '').toLowerCase()

type RowOpts = { key: string; icon: React.ReactElement<{ size?: number; color?: string }>; label: string; sub?: string; onClick: () => void; right?: React.ReactNode; chevron?: boolean; danger?: boolean; accent?: boolean }

export function ProfilePage() {
  const C = useNanTheme()
  const { address } = useAccount()
  const { disconnect } = useDisconnect()
  const { auth, profile, setProfile, setActiveView, theme, setTheme, nanHandle, setNanHandle, logout } = useAppStore()
  const { resolveName, registrySet } = useNanName()
  const ccy = useDisplayCurrency()
  const [refEarned, setRefEarned] = useState<string | null>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const token = auth?.sessionToken ?? ''
  const walletAddr = (address ?? auth?.walletAddress ?? auth?.circleWalletAddress ?? '').toLowerCase()
  const isAdmin = ADMIN_ADDRESS !== '' && !!walletAddr && walletAddr === ADMIN_ADDRESS

  // The name shown at the top: the name they gave, else their @name, else the part of their email before the @
  const shownName = profile.displayName?.trim() || (nanHandle ? `@${nanHandle.replace(/^@/, '')}` : '') || (auth?.email ? auth.email.split('@')[0] : '')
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
        if (token) {
          fetch('/api/account/profile', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
            body: JSON.stringify({ avatarUrl: dataUrl }),
          }).catch(() => {})
        }
        setAvatarUploading(false)
      }
      img.onerror = () => { setPhotoError('Could not read that image'); setAvatarUploading(false) }
      img.src = reader.result as string
    }
    reader.readAsDataURL(file)
    e.target.value = '' // so picking the same file again still fires
  }

  // Load the onchain NAN handle and sync it to the global store
  useEffect(() => {
    const addr = address ?? auth?.circleWalletAddress
    if (!addr || !registrySet) return
    resolveName(addr).then(h => { if (h) setNanHandle(h) }).catch(() => {})
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, auth?.circleWalletAddress, registrySet])

  // Referral earnings shown on the "Refer a Friend" row
  const rewardsWallet = address ?? auth?.circleWalletAddress ?? auth?.walletAddress ?? ''
  useEffect(() => {
    if (!rewardsWallet) return
    let cancelled = false
    fetch(`/api/rewards/balance?wallet=${encodeURIComponent(rewardsWallet)}&handle=${encodeURIComponent((nanHandle ?? '').replace(/^@/, ''))}`)
      .then(r => r.json())
      .then((d: { success?: boolean; totalEarned?: string }) => { if (!cancelled && d?.success && d.totalEarned) setRefEarned(d.totalEarned) })
      .catch(() => { /* leave the default subtitle */ })
    return () => { cancelled = true }
  }, [rewardsWallet, nanHandle])

  const isDark = theme === 'dark' || (theme !== 'light' && typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches)

  const handleLogout = () => {
    if (!window.confirm('Log out and clear your session data?')) return
    disconnect()
    logout()
    setActiveView('landing')
  }

  const iconCircle = (icon: React.ReactElement<{ size?: number; color?: string }>, danger = false, accent = false) => (
    <div style={{ width: 32, height: 32, borderRadius: 8, background: danger ? 'rgba(239,68,68,0.10)' : accent ? 'rgba(22,119,255,0.10)' : C.surf2, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      {React.cloneElement(icon, { size: 16, color: danger ? '#EF4444' : accent ? C.blue : C.t2 })}
    </div>
  )

  const sectionLabel = (text: string) => (
    <div style={{ fontSize: 11, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.07em', padding: '20px 0 8px' }}>{text}</div>
  )

  const listRow = (opts: RowOpts, last = false) => (
    <div key={opts.key} role="button" tabIndex={0} onClick={opts.onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onClick() } }}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '13px 16px', cursor: 'pointer', borderBottom: last ? 'none' : `1px solid ${C.bdr}` }}>
      {iconCircle(opts.icon, opts.danger, opts.accent)}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: opts.danger ? '#EF4444' : opts.accent ? C.blue : C.text }}>{opts.label}</div>
        {opts.sub && <div style={{ fontSize: 12, color: C.t3, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{opts.sub}</div>}
      </div>
      {opts.right ?? (opts.chevron === false ? null : <ChevronRight size={14} color={C.t3} />)}
    </div>
  )

  const cardBlock = (rows: RowOpts[]) => (
    <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, overflow: 'hidden' }}>
      {rows.map((r, i) => listRow(r, i === rows.length - 1))}
    </div>
  )

  return (
    <div style={{ width: '100%', fontFamily: F, paddingBottom: 80 }}>
      <div style={{ fontSize: 18, fontWeight: 800, color: C.text, letterSpacing: '-0.03em', marginBottom: 14 }}>Me</div>

      {/* Who you are */}
      <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, padding: 16, display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ position: 'relative', flexShrink: 0 }}>
          {profile.avatarUrl ? (
            <img src={profile.avatarUrl} alt="Your photo" onError={() => setProfile({ avatarUrl: '' })}
              style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', border: `1px solid ${C.bdr}` }} />
          ) : (
            <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'rgba(22,119,255,0.10)', border: '1px solid rgba(22,119,255,0.22)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, fontWeight: 700, color: C.blue }}>
              {avatarLetter}
            </div>
          )}
          <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarChange} />
          <button onClick={() => fileInputRef.current?.click()} disabled={avatarUploading} aria-label="Change photo"
            style={{ position: 'absolute', bottom: -2, right: -2, width: 24, height: 24, borderRadius: '50%', background: avatarUploading ? '#555' : C.blue, border: `2px solid ${C.surf}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
            <Camera size={11} color="#fff" />
          </button>
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {shownName ? `Hi ${shownName}` : 'Hi'}
          </div>
          {nanHandle ? (
            <button onClick={() => setActiveView('nan-name')} style={{ background: 'none', border: 'none', padding: 0, marginTop: 2, cursor: 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', gap: 4, color: C.blue, fontSize: 13, fontWeight: 600 }}>
              <AtSign size={13} strokeWidth={2.5} />{nanHandle.replace(/^@/, '')}
            </button>
          ) : (
            <button onClick={() => setActiveView('nan-name')} style={{ background: 'none', border: 'none', padding: 0, marginTop: 2, cursor: 'pointer', fontFamily: F, color: '#F59E0B', fontSize: 13, fontWeight: 600 }}>
              Get your NAN name
            </button>
          )}
          {photoError && <div style={{ fontSize: 12, color: '#EF4444', marginTop: 4 }}>{photoError}</div>}
        </div>
      </div>

      {sectionLabel('Preferences')}
      {cardBlock([
        {
          key: 'dark', icon: <Moon />, label: 'Dark Mode', onClick: () => setTheme(isDark ? 'light' : 'dark'),
          right: (
            <div aria-label="Dark mode" style={{ width: 44, height: 26, borderRadius: 13, background: isDark ? C.blue : C.surf2, border: `1px solid ${isDark ? C.blue : C.bdr}`, position: 'relative', flexShrink: 0, transition: 'background 0.2s' }}>
              <div style={{ position: 'absolute', top: 3, left: isDark ? 21 : 3, width: 18, height: 18, borderRadius: 9, background: '#fff', transition: 'left 0.2s' }} />
            </div>
          ),
        },
        { key: 'currency', icon: <Wallet />, label: 'Show balance in', sub: ccy.code === 'USD' ? 'US dollars only' : `${currencyFlag(ccy.code)} ${ccy.code}`, onClick: () => openCurrencyPicker(ccy.list, ccy.code, ccy.setCode) },
        { key: 'language', icon: <Globe />, label: 'Language', sub: currentLanguageLabel(), onClick: openLanguagePicker },
      ])}

      {sectionLabel('Tools')}
      {cardBlock([
        { key: 'converter', icon: <ArrowLeftRight />, label: 'Currency converter', sub: 'Live rates, every currency', onClick: () => setActiveView('converter') },
        { key: 'statement', icon: <FileDown />, label: 'Statement', sub: 'Download your account statement', onClick: () => setActiveView('exports') },
        { key: 'settings', icon: <Settings />, label: 'Settings', sub: 'Wallet & app settings', onClick: () => setActiveView('settings') },
        { key: 'referral', icon: <Gift />, label: 'Refer a Friend', sub: refEarned && Number(refEarned) > 0 ? `$${refEarned} earned` : 'Earn $1 USDC when a friend joins & sends $100', onClick: () => setActiveView('referral') },
      ])}

      {sectionLabel('Help & Info')}
      {cardBlock([
        { key: 'support', icon: <Headphones />, label: 'Support service', onClick: () => setActiveView('support') },
        { key: 'faq', icon: <HelpCircle />, label: 'FAQ', sub: 'Common questions', onClick: () => setActiveView('faq') },
        { key: 'feedback', icon: <Star />, label: 'Feedback', sub: 'Rate your experience', onClick: () => setActiveView('feedback') },
        { key: 'suggestions', icon: <Lightbulb />, label: 'Suggestions', sub: 'Share an idea', onClick: () => setActiveView('suggestions') },
        { key: 'about', icon: <Info />, label: 'About NAN', sub: 'Platform info', onClick: () => setActiveView('about') },
      ])}

      {isAdmin && (
        <>
          {sectionLabel('Admin')}
          {cardBlock([{ key: 'admin', icon: <Shield />, label: 'Admin Dashboard', sub: 'Users, treasury, support & audit', onClick: () => setActiveView('admin'), accent: true }])}
        </>
      )}

      <div style={{ height: 16 }} />
      {cardBlock([{ key: 'logout', icon: <LogOut />, label: 'Logout', onClick: handleLogout, chevron: false, danger: true }])}
    </div>
  )
}
