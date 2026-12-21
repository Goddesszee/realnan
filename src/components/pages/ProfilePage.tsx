/**
 * Me - the last tab in the bottom bar. Who you are, your preferences, tools that are not on Home,
 * and help. Anything already on Home or in the bottom bar is left out on purpose.
 */
import React, { useEffect, useRef, useState } from 'react'
import { Activity, ArrowLeftRight, AtSign, Briefcase, Camera, ChevronRight, Eye, EyeOff, FileDown, Gift, Globe, Headphones, HelpCircle, Info, Landmark, Lightbulb, LogOut, Moon, Settings, ShieldCheck, Shield, Star, Wallet } from 'lucide-react'
import { useAccount, useDisconnect } from 'wagmi'
import { useAppStore } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useNanName } from '../../hooks/useNanName'
import { pushProfile } from '../../lib/profile-sync'
import { useDisplayCurrency, currencyFlag } from '../../lib/display-currency'
import { usePortfolioBalances } from '../../hooks/usePortfolioBalances'
import { currencySymbol } from '../home/shared'
import { BotAvatar } from '../agent/BotAvatar'
import { RewardsSheet } from './RewardsSheet'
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
  const [hideBalance, setHideBalance] = useState(true)
  const [rewardsOpen, setRewardsOpen] = useState(false)

  const walletAddr = (address ?? auth?.walletAddress ?? auth?.circleWalletAddress ?? '').toLowerCase()
  const portfolio = usePortfolioBalances(address ?? auth?.circleWalletAddress)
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
        void pushProfile({ avatarUrl: dataUrl }, address)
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
    <div style={{ width: 36, height: 36, borderRadius: 18, border: `1px solid ${danger ? 'rgba(239,68,68,0.25)' : C.bdr}`, boxSizing: 'border-box', background: danger ? 'rgba(239,68,68,0.10)' : accent ? 'rgba(22,119,255,0.10)' : C.surf2, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      {React.cloneElement(icon, { size: 17, color: danger ? '#EF4444' : C.blue })}
    </div>
  )

  const totalUsdNum = Number(String(portfolio.totalUsd).replace(/[^0-9.-]/g, ''))
  const local = ccy.code !== 'USD' ? ccy.localNumber(totalUsdNum) : null
  const totalText = portfolio.isLoading ? '…' : local ? `${currencySymbol(ccy.code)}${local}` : `$${portfolio.totalUsd}`

  const sectionLabel = (text: string) => (
    <div style={{ fontSize: 11, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.07em', padding: '14px 0 6px' }}>{text}</div>
  )

  const listRow = (opts: RowOpts, last = false) => (
    <div key={opts.key} role="button" tabIndex={0} onClick={opts.onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.onClick() } }}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 14px', minHeight: 50, boxSizing: 'border-box', cursor: 'pointer', borderBottom: last ? 'none' : `1px solid ${C.bdr}` }}>
      {iconCircle(opts.icon, opts.danger, opts.accent)}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 15, fontWeight: 500, color: opts.danger ? '#EF4444' : opts.accent ? C.blue : C.text }}>{opts.label}</div>
        {opts.sub && <div style={{ fontSize: 12.5, color: C.t2, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{opts.sub}</div>}
      </div>
      {opts.right ?? (opts.chevron === false ? null : <ChevronRight size={14} color={C.t3} />)}
    </div>
  )

  const cardBlock = (rows: RowOpts[]) => (
    <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, overflow: 'hidden' }}>
      {rows.map((r, i) => listRow(r, i === rows.length - 1))}
    </div>
  )

  const panel = { background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 22, boxSizing: 'border-box' as const }
  const topIcon = (Icon: React.ElementType, label: string, onClick: () => void) => (
    <button onClick={onClick} aria-label={label} className="nan-home-hit" style={{ width: 38, height: 38, borderRadius: 19, border: `1px solid ${C.bdr}`, background: C.surf, color: C.t2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={18} strokeWidth={1.8} /></button>
  )
  const tile = (Icon: React.ElementType, label: string, onClick: () => void) => (
    <button key={label} onClick={onClick} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: 0, border: 'none', background: 'none', fontFamily: F, color: C.text }}>
      <span style={{ width: 44, height: 44, borderRadius: 22, border: `1px solid ${C.bdr}`, boxSizing: 'border-box', background: C.surf2, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={20} strokeWidth={1.8} /></span>
      <span style={{ fontSize: 13.5, fontWeight: 500, lineHeight: 1.2, textAlign: 'center', color: C.t2 }}>{label}</span>
    </button>
  )

  return (
    <div style={{ width: '100%', fontFamily: F, paddingBottom: 80 }}>
      <div className="nan-page-title" style={{ fontSize: 18, fontWeight: 800, color: C.text, letterSpacing: '-0.03em', marginBottom: 14 }}>Me</div>

      {/* Who you are */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <div style={{ position: 'relative', flexShrink: 0 }}>
          {profile.avatarUrl ? (
            <img src={profile.avatarUrl} alt="Your photo" onError={() => setProfile({ avatarUrl: '' })}
              style={{ width: 56, height: 56, borderRadius: '50%', objectFit: 'cover', border: `1px solid ${C.bdr}` }} />
          ) : (
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'rgba(22,119,255,0.10)', border: '1px solid rgba(22,119,255,0.22)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, fontWeight: 700, color: C.blue }}>
              {avatarLetter}
            </div>
          )}
          <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleAvatarChange} />
          <button onClick={() => fileInputRef.current?.click()} disabled={avatarUploading} aria-label="Change photo"
            style={{ position: 'absolute', bottom: -4, right: -4, width: 22, height: 22, borderRadius: '50%', background: avatarUploading ? '#555' : C.blue, border: `2px solid ${C.bg}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
            <Camera size={11} color="#fff" />
          </button>
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <button onClick={() => setActiveView('nan-name')} style={{ display: 'flex', alignItems: 'center', gap: 4, maxWidth: '100%', padding: 0, border: 'none', background: 'none', fontFamily: F, color: C.text, cursor: 'pointer' }}>
            <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shownName || 'Your name'}</span>
            <ChevronRight size={18} color={C.t3} style={{ flexShrink: 0 }} />
          </button>
          {!(nanHandle && shownName === `@${nanHandle.replace(/^@/, '')}`) && <button onClick={() => setActiveView('nan-name')} style={{ marginTop: 4, display: 'inline-flex', alignItems: 'center', gap: 4, height: 24, padding: '0 10px', borderRadius: 8, border: 'none', fontFamily: F, fontSize: 12.5, fontWeight: 700, cursor: 'pointer', background: nanHandle ? C.blueDim : 'rgba(245,158,11,0.14)', color: nanHandle ? C.blue : '#F59E0B' }}>
            {nanHandle ? <><AtSign size={12} strokeWidth={2.6} />{nanHandle.replace(/^@/, '')}</> : 'Get your Nan name'}
          </button>}
          {photoError && <div style={{ fontSize: 12, color: '#EF4444', marginTop: 4 }}>{photoError}</div>}
        </div>
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          {topIcon(Headphones, 'Support', () => setActiveView('support'))}
          {topIcon(Settings, 'Settings', () => setActiveView('settings'))}
        </div>
      </div>

      {/* Total balance */}
      <div style={{ ...panel, display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', marginBottom: 10 }}>
        <button onClick={() => setActiveView('home')} className="nan-home-hit" style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: 0, border: 'none', background: 'none', fontFamily: F, color: C.text, textAlign: 'left' }}>
          <span style={{ fontSize: 15, fontWeight: 500 }}>Total balance</span>
        </button>
        <button onClick={() => setHideBalance(h => !h)} aria-label={hideBalance ? 'Show balance' : 'Hide balance'} aria-pressed={!hideBalance} style={{ width: 30, height: 30, borderRadius: 15, border: 'none', background: C.surf2, color: C.t2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
          {hideBalance ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
        <span style={{ fontSize: 16, fontWeight: 600, color: C.text, fontVariantNumeric: 'tabular-nums' }}>{hideBalance ? '****' : totalText}</span>
        <ChevronRight size={16} color={C.t3} />
      </div>

      {/* Quick tiles */}
      <div style={{ ...panel, display: 'flex', gap: 6, padding: '12px 8px', marginBottom: 10 }}>
        {tile(Activity, 'Transactions', () => setActiveView('activity'))}
        {tile(FileDown, 'Statement', () => setActiveView('exports'))}
        {tile(ShieldCheck, 'Security', () => setActiveView('settings'))}
      </div>

      {/* Accounts, business and preferences */}
      <div style={{ ...panel, overflow: 'hidden', marginBottom: 10 }}>
        {[
          { key: 'accounts', icon: <Landmark />, label: 'Bank accounts', onClick: () => setActiveView('accounts') },
          { key: 'business', icon: <Briefcase />, label: 'My business', onClick: () => setActiveView('more') },
          { key: 'rewards', icon: <Gift />, label: 'Rewards', sub: 'Earn and claim rewards', onClick: () => setRewardsOpen(true) },
          { key: 'converter', icon: <ArrowLeftRight />, label: 'Currency converter', onClick: () => setActiveView('converter') },
          { key: 'currency', icon: <Wallet />, label: 'Show balance in', sub: ccy.code === 'USD' ? 'US dollars only' : `${currencyFlag(ccy.code)} ${ccy.code}`, onClick: () => openCurrencyPicker(ccy.list, ccy.code, ccy.setCode) },
          { key: 'language', icon: <Globe />, label: 'Language', sub: currentLanguageLabel(), onClick: openLanguagePicker },
          {
            key: 'dark', icon: <Moon />, label: 'Dark mode', onClick: () => setTheme(isDark ? 'light' : 'dark'),
            right: (
              <div aria-label="Dark mode" style={{ width: 44, height: 26, borderRadius: 13, background: isDark ? C.blue : C.surf2, border: `1px solid ${isDark ? C.blue : C.bdr}`, position: 'relative', flexShrink: 0, transition: 'background 0.2s' }}>
                <div style={{ position: 'absolute', top: 3, left: isDark ? 21 : 3, width: 18, height: 18, borderRadius: 9, background: '#fff', transition: 'left 0.2s' }} />
              </div>
            ),
          },
        ].map((r, i, all) => listRow(r, i === all.length - 1))}
      </div>

      {/* Assistant */}
      <div style={{ ...panel, padding: 12, marginBottom: 10, background: C.isDark ? 'rgba(22,119,255,0.10)' : '#EEF4FF', border: `1px solid ${C.blueBd}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <BotAvatar size={30} glow />
          <span style={{ flex: 1, fontSize: 15, fontWeight: 600, color: C.text }}>Nan Smart Assistant</span>
          <button onClick={() => setActiveView('agent')} aria-label="Open Nan AI" className="nan-home-hit" style={{ width: 32, height: 32, borderRadius: 16, border: 'none', background: C.surf, color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}><ChevronRight size={16} /></button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {['Sent but not received', 'Wrong transfer', 'Suspected fraud', 'Account problem'].map(t => (
            <button key={t} onClick={() => setActiveView('support')} className="nan-home-hit" style={{ minHeight: 0, height: 32, padding: '0 12px', borderRadius: 16, border: 'none', background: C.surf, color: C.t2, fontFamily: F, fontSize: 13, fontWeight: 500 }}>{t}</button>
          ))}
        </div>
      </div>

      {/* Invitation */}
      <div style={{ ...panel, overflow: 'hidden', marginBottom: 4 }}>
        {listRow({ key: 'referral', icon: <Gift />, label: 'Invitation', onClick: () => setActiveView('referral'),
          right: <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: C.t2 }}>{refEarned && Number(refEarned) > 0 ? <>Earned <b style={{ color: C.green }}>${refEarned}</b></> : <>Earn <b style={{ color: C.green }}>$1 USDC</b></>}<ChevronRight size={14} color={C.t3} /></span> }, true)}
      </div>

      {sectionLabel('Help & Info')}
      {cardBlock([
        { key: 'faq', icon: <HelpCircle />, label: 'FAQ', sub: 'Common questions', onClick: () => setActiveView('faq') },
        { key: 'feedback', icon: <Star />, label: 'Feedback', sub: 'Rate your experience', onClick: () => setActiveView('feedback') },
        { key: 'suggestions', icon: <Lightbulb />, label: 'Suggestions', sub: 'Share an idea', onClick: () => setActiveView('suggestions') },
        { key: 'about', icon: <Info />, label: 'About Nan', sub: 'Platform info', onClick: () => setActiveView('about') },
      ])}

      {isAdmin && (
        <>
          {sectionLabel('Admin')}
          {cardBlock([{ key: 'admin', icon: <Shield />, label: 'Admin Dashboard', sub: 'Users, treasury, support & audit', onClick: () => setActiveView('admin'), accent: true }])}
        </>
      )}

      {rewardsOpen && <RewardsSheet onClose={() => setRewardsOpen(false)} />}

      <div style={{ height: 16 }} />
      {cardBlock([{ key: 'logout', icon: <LogOut />, label: 'Logout', onClick: handleLogout, chevron: false, danger: true }])}
    </div>
  )
}
