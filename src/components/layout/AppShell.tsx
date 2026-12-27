import React, { useState, useRef, useEffect, useCallback, lazy, Suspense } from 'react'
import {
  Home, Activity, X, LayoutDashboard,
  ArrowLeftRight, Settings, ChevronRight,
  Layers, Bot, Wallet,
  MessageSquare, HelpCircle, Info, User, Users, Search, Bookmark,
  Star, Lightbulb, ArrowRight, Clock, ShoppingBag, FileDown,
  FileText, AtSign, Sparkles, AlertTriangle, CreditCard, ShieldCheck, ArrowLeft, ScanQrCode,
} from 'lucide-react'
import '../home/home.css'
import { FRAMED_VIEWS } from './FramedView'

import { useAppStore } from '../../store/appStore'
import { useEscrowAlerts } from '../../hooks/useEscrowAlerts'
import { useGoBack } from '../../hooks/useGoBack'
import { useAccount, useSwitchChain } from 'wagmi'
import { useNanTheme } from '../../hooks/useNanTheme'
import { NotificationBell } from '../ui/NotificationBell'
import { SupportButton } from '../ui/SupportButton'
import { NanLogo } from '../NanLogo'
import { usePaymentWatcher } from '../../hooks/usePaymentWatcher'
import { usePushNotifications } from '../../hooks/usePushNotifications'
import { useBackendSync, useChatSync } from '../../hooks/useBackendSync'
import { useNanName } from '../../hooks/useNanName'
import { RewardsSheet } from '../pages/RewardsSheet'
import { NAV_TAP_EVENT } from '../../hooks/useCloseOnNav'
import { useAgentSession } from '../../lib/agent-session'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { ScanReceiveCard } from '../home/ScanReceiveCard'
import { payerAddress } from '../../lib/ramp-fund'

// The camera scanner loads only when someone taps the Scan button.
const QRScanModal = lazy(() => import('../pages/WalletPage').then(m => ({ default: m.QRScanModal })))

const F = "'DM Sans',-apple-system,sans-serif"
const ADMIN_ADDRESS = (import.meta.env.VITE_ADMIN_ADDRESS as string ?? '').toLowerCase()

// ── Search result catalogue ────────────────────────────────────────────────────
interface SearchResult {
  id: string; title: string; subtitle: string; category: string
  Icon: React.ElementType; iconColor: string; action: string
}
const NAN_BLUE = '#1259F5'
const ALL_RESULTS: SearchResult[] = [
  { id:'send',        title:'Send USDC',           subtitle:'Transfer to any wallet',             category:'Payments',    Icon:ArrowRight,     iconColor:NAN_BLUE,      action:'send' },
  { id:'receive',     title:'Receive USDC',         subtitle:'Share your address',                 category:'Payments',    Icon:ArrowRight,     iconColor:'#10B981', action:'receive' },
  { id:'trade',       title:'Trade',                subtitle:'Swap or bridge USDC across chains',  category:'Finance',     Icon:ArrowLeftRight, iconColor:'#F59E0B', action:'trade' },
  { id:'buy',         title:'Buy USDC',             subtitle:'Purchase with card or bank',         category:'Finance',     Icon:ShoppingBag,    iconColor:NAN_BLUE,      action:'onramp' },
  { id:'gateway',     title:'Gateway',              subtitle:'Unified cross-chain balance',        category:'Finance',     Icon:Layers,         iconColor:NAN_BLUE,      action:'gateway' },

  { id:'invoices',    title:'Invoices & Requests',  subtitle:'Quick requests and full invoices',    category:'Business',    Icon:FileText,       iconColor:NAN_BLUE,      action:'invoices' },
  { id:'safe-sale',   title:'Sell safely',          subtitle:'Get paid with escrow protection',    category:'Business',    Icon:ShieldCheck,    iconColor:NAN_BLUE,      action:'safe-sale' },
  { id:'payroll',     title:'Batch Payroll',        subtitle:'Send USDC to multiple recipients',   category:'Business',    Icon:Users,          iconColor:NAN_BLUE,      action:'payroll' },

  { id:'agent',        title:'AI Agents',            subtitle:'Autonomous service & payment agent', category:'Agents',      Icon:Bot,            iconColor:NAN_BLUE,      action:'agent' },
  { id:'agent-wallet', title:'Agent Wallet',         subtitle:'Swap, bridge & recurring via agent', category:'Agents',      Icon:Wallet,         iconColor:NAN_BLUE,      action:'agent-wallet' },
  { id:'activity',    title:'Activity',             subtitle:'Transaction history',                category:'Account',     Icon:Clock,          iconColor:NAN_BLUE,      action:'activity' },
  { id:'exports',     title:'Exports & Accounting', subtitle:'Download CSV/JSON transaction records', category:'Account',     Icon:FileDown,       iconColor:NAN_BLUE,      action:'exports' },
  { id:'dashboard',   title:'Dashboard',            subtitle:'Portfolio & performance',            category:'Account',     Icon:LayoutDashboard,iconColor:NAN_BLUE,      action:'dashboard' },
  { id:'profile',     title:'Profile',              subtitle:'Name, avatar & preferences',         category:'Account',     Icon:User,           iconColor:NAN_BLUE,      action:'profile' },
  { id:'settings',    title:'Settings',             subtitle:'Wallet & app settings',              category:'Account',     Icon:Settings,       iconColor:NAN_BLUE,      action:'settings' },
  { id:'favorites',   title:'Saved Items',          subtitle:'Your bookmarked content',            category:'Account',     Icon:Bookmark,       iconColor:NAN_BLUE,      action:'favorites' },
  { id:'faq',         title:'FAQ',                  subtitle:'Common questions answered',          category:'Help',        Icon:HelpCircle,     iconColor:'#F59E0B', action:'faq' },
  { id:'support',     title:'Support',              subtitle:'Get help from our team',             category:'Help',        Icon:MessageSquare,  iconColor:NAN_BLUE,      action:'support' },
  { id:'feedback',    title:'Feedback',             subtitle:'Rate your experience',               category:'Help',        Icon:Star,           iconColor:'#F59E0B', action:'feedback' },
  { id:'suggestions', title:'Suggestions',          subtitle:'Share ideas to improve Nαn',         category:'Help',        Icon:Lightbulb,      iconColor:'#10B981', action:'suggestions' },
  { id:'about',       title:'About Nαn',            subtitle:'Platform info & contact',            category:'Info',        Icon:Info,           iconColor:NAN_BLUE,      action:'about' },
]

// ── NAN Name badge (desktop topbar only) ──────────────────────────────────────
// Shows @handle if the user has one, or a "Claim @name" CTA if they don't.
function NanNameBadge({ onClaim, C }: { onClaim: () => void; C: ReturnType<typeof useNanTheme> }) {
  const auth = useAppStore(s => s.auth)
  const { address: wagmiAddress } = useAccount()
  const { resolveName } = useNanName()

  const address = wagmiAddress ?? auth?.circleWalletAddress ?? auth?.walletAddress ?? ''
  const [name, setName] = useState<string | null>(null)  // null = loading, '' = none
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let cancelled = false
    const addr = address
    if (!addr) {
      Promise.resolve().then(() => { if (!cancelled) { setName(''); setLoaded(true) } }).catch(() => { /* ignore */ })
    } else {
      resolveName(addr)
        .then(n => { if (!cancelled) { setName(n ?? ''); setLoaded(true) } })
        .catch(() => { if (!cancelled) { setName(''); setLoaded(true) } })
    }
    return () => { cancelled = true }
  }, [address, resolveName])

  if (!loaded) return null
  if (!address) return null

  if (name) {
    // User has a NAN name — display it as a pill
    return (
      <button
        onClick={onClaim}
        title="Manage your Nαn name"
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          padding: '6px 12px',
          borderRadius: 20,
          border: `1px solid rgba(18,89,245,0.28)`,
          background: 'rgba(18,89,245,0.08)',
          cursor: 'pointer',
          fontFamily: F,
          WebkitTapHighlightColor: 'transparent',
          transition: 'all 0.15s',
          flexShrink: 0,
        }}
      >
        <AtSign size={12} color={NAN_BLUE} strokeWidth={2.5} />
        <span style={{ fontSize: 13, fontWeight: 600, color: NAN_BLUE, letterSpacing: '-0.01em' }}>{name}</span>
      </button>
    )
  }

  // No name — show CTA
  return (
    <button
      onClick={onClaim}
      title="Claim your Nαn name"
      style={{
        display: 'flex', alignItems: 'center', gap: 6,
        padding: '6px 12px',
        borderRadius: 20,
        border: `1px solid ${C.bdr2}`,
        background: C.surf2,
        cursor: 'pointer',
        fontFamily: F,
        WebkitTapHighlightColor: 'transparent',
        transition: 'all 0.15s',
        flexShrink: 0,
      }}
    >
      <Sparkles size={12} color={C.t2} strokeWidth={2} />
      <span style={{ fontSize: 12, fontWeight: 600, color: C.t2 }}>Claim @name</span>
    </button>
  )
}

// ── Command Palette ────────────────────────────────────────────────────────────
function CommandPalette({ onClose, onGo }: { onClose: () => void; onGo: (action: string) => void }) {
  const C = useNanTheme()
  const { recentSearches, addSearch, clearSearches } = useAppStore()
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setTimeout(() => inputRef.current?.focus(), 40) }, [])

  const results: SearchResult[] = query.trim()
    ? ALL_RESULTS.filter(r =>
        r.title.toLowerCase().includes(query.toLowerCase()) ||
        r.subtitle.toLowerCase().includes(query.toLowerCase()) ||
        r.category.toLowerCase().includes(query.toLowerCase())
      )
    : ALL_RESULTS.slice(0, 10)

  // eslint-disable-next-line react/set-state-in-effect
  useEffect(() => { setCursor(0) }, [query])

  const commit = useCallback((r: SearchResult) => {
    addSearch(r.title)
    onGo(r.action)
    onClose()
  }, [addSearch, onGo, onClose])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(c + 1, results.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => Math.max(c - 1, 0)) }
    else if (e.key === 'Enter' && results[cursor]) { e.preventDefault(); commit(results[cursor]) }
    else if (e.key === 'Escape') { e.preventDefault(); onClose() }
  }

  // Group for display
  const grouped = results.reduce<Record<string, SearchResult[]>>((acc, r) => {
    if (!acc[r.category]) acc[r.category] = []
    acc[r.category].push(r)
    return acc
  }, {})

  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }}
      />
      {/* Palette */}
      <div style={{
        position: 'fixed', top: '12%', left: '50%', transform: 'translateX(-50%)',
        width: 'min(580px, calc(100vw - 32px))',
        zIndex: 510,
        background: C.surf,
        border: `1px solid ${C.bdr}`,
        borderRadius: 16,
        boxShadow: C.isDark ? '0 24px 64px rgba(0,0,0,0.7)' : '0 24px 64px rgba(0,0,0,0.18)',
        overflow: 'hidden',
        display: 'flex', flexDirection: 'column',
        maxHeight: 'min(520px, 70vh)',
      }}>
        {/* Search input row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderBottom: `1px solid ${C.bdr}`, flexShrink: 0 }}>
          <Search size={16} color={C.t3} style={{ flexShrink: 0 }} />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onKey}
            placeholder="Search Nαn…"
            style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', color: C.text, fontSize: 15, fontFamily: F }}
          />
          {query ? (
            <button onClick={() => setQuery('')} style={{ background: C.surf2, border: 'none', borderRadius: 6, width: 22, height: 22, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
              <X size={12} color={C.t2} />
            </button>
          ) : (
            <kbd style={{ flexShrink: 0, background: C.surf2, border: `1px solid ${C.bdr}`, borderRadius: 5, padding: '2px 6px', fontSize: 11, color: C.t3, fontFamily: 'var(--nan-mono)' }}>Esc</kbd>
          )}
        </div>

        {/* Results */}
        <div ref={listRef} style={{ overflowY: 'auto', flex: 1, padding: '8px 8px', scrollbarWidth: 'none' }}>
          {/* Recent searches strip */}
          {!query && recentSearches.length > 0 && (
            <div style={{ marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 8px 6px' }}>
                <span style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Recent</span>
                <button onClick={clearSearches} style={{ fontSize: 11, color: C.blue, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontWeight: 600 }}>Clear</button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 4px 8px' }}>
                {recentSearches.slice(0, 6).map(r => (
                  <button key={r} onClick={() => setQuery(r)}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 20, cursor: 'pointer', fontFamily: F }}>
                    <Clock size={11} color={C.t3} />
                    <span style={{ fontSize: 12, color: C.t2 }}>{r}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Grouped results */}
          {Object.entries(grouped).map(([category, items]) => (
            <div key={category} style={{ marginBottom: 4 }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.08em', padding: '6px 10px 4px' }}>{category}</div>
              {items.map(r => {
                const idx = results.indexOf(r)
                const active = idx === cursor
                return (
                  <button
                    key={r.id}
                    onClick={() => commit(r)}
                    onMouseEnter={() => setCursor(idx)}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', gap: 12,
                      padding: '9px 10px', borderRadius: 10,
                      border: `1px solid ${active ? 'rgba(18,89,245,0.28)' : 'transparent'}`,
                      background: active ? 'rgba(18,89,245,0.08)' : 'transparent',
                      cursor: 'pointer', fontFamily: F, textAlign: 'left', transition: 'all 0.08s',
                    }}
                  >
                    <div style={{ width: 34, height: 34, borderRadius: 9, background: `${r.iconColor}14`, border: `1px solid ${r.iconColor}22`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <r.Icon size={15} color={r.iconColor} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{r.title}</div>
                      <div style={{ fontSize: 11, color: C.t3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.subtitle}</div>
                    </div>
                    {active && <kbd style={{ flexShrink: 0, background: C.surf2, border: `1px solid ${C.bdr}`, borderRadius: 4, padding: '2px 6px', fontSize: 10, color: C.t3 }}>↵</kbd>}
                  </button>
                )
              })}
            </div>
          ))}

          {query && results.length === 0 && (
            <div style={{ padding: '32px 16px', textAlign: 'center' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 6 }}>No results</div>
              <div style={{ fontSize: 12, color: C.t3 }}>Try different keywords</div>
            </div>
          )}
        </div>

        {/* Footer hint */}
        <div style={{ flexShrink: 0, borderTop: `1px solid ${C.bdr}`, padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 14 }}>
          {[['↑↓', 'Navigate'], ['↵', 'Open'], ['Esc', 'Close']].map(([key, label]) => (
            <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <kbd style={{ background: C.surf2, border: `1px solid ${C.bdr}`, borderRadius: 4, padding: '1px 5px', fontSize: 10, color: C.t3, fontFamily: 'var(--nan-mono)' }}>{key}</kbd>
              <span style={{ fontSize: 11, color: C.t3 }}>{label}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

// ── Sidebar sections (desktop sidebar only — mobile drawer uses MOBILE_SECTIONS) ──
const SIDEBAR_SECTIONS = [
  { title: 'Main', items: [
    { id: 'home',      label: 'Home',      Icon: Home,             desc: 'Overview' },
    { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard,  desc: 'Portfolio & performance' },
    { id: 'activity',  label: 'Activity',  Icon: Activity,         desc: 'Transaction history' },
  ]},
  { title: 'Payments', items: [
    { id: 'send',              label: 'Send',             Icon: ArrowRight,  desc: 'Send USDC to any wallet' },
    { id: 'receive',           label: 'Receive',          Icon: ArrowRight,  desc: 'Share your wallet address' },
    { id: 'invoices',          label: 'Invoices & Requests', Icon: FileText, desc: 'Quick requests and full invoices' },
    { id: 'activity',          label: 'Transactions',     Icon: Activity,    desc: 'Transaction history' },
  ]},
  { title: 'Finance', items: [
    { id: 'trade',     label: 'Trade',     Icon: ArrowLeftRight, desc: 'Swap & bridge USDC' },
    { id: 'gateway',   label: 'Gateway',   Icon: Layers,         desc: 'Unified cross-chain balance' },
    { id: 'converter', label: 'Currency converter', Icon: ArrowLeftRight, desc: 'Live rates, every currency' },
  ]},
  { title: 'Automation', items: [
    { id: 'agent',        label: 'AI Agents',     Icon: Bot,    desc: 'Create and manage agents' },
    { id: 'agent-wallet', label: 'Agent Wallet',  Icon: Wallet, desc: 'Swap, bridge & recurring via agent' },
  ]},
  { title: 'Business', items: [
    { id: 'payroll',  label: 'Batch Payroll', Icon: Users,    desc: 'Send USDC to multiple recipients' },
    { id: 'safe-sale', label: 'Sell safely',  Icon: ShieldCheck, desc: 'Get paid with escrow protection' },
    { id: 'contacts', label: 'Contacts',      Icon: User,     desc: 'People you have paid' },
  ]},
  { title: 'Account', items: [
    { id: 'exports',   label: 'Statement',   Icon: FileDown, desc: 'Download your account statement' },
    { id: 'settings',  label: 'Settings',    Icon: Settings, desc: 'Wallet & app settings' },
    { id: 'favorites', label: 'Saved',       Icon: Bookmark, desc: 'Your bookmarked items' },
  ]},
  { title: 'Help & Info', items: [
    { id: 'support',     label: 'Support',     Icon: MessageSquare, desc: 'Get help' },
    { id: 'faq',         label: 'FAQ',         Icon: HelpCircle,    desc: 'Common questions' },
    { id: 'feedback',    label: 'Feedback',    Icon: Star,          desc: 'Rate your experience' },
    { id: 'suggestions', label: 'Suggestions', Icon: Lightbulb,     desc: 'Share an idea' },
    { id: 'about',       label: 'About Nαn',   Icon: Info,          desc: 'Platform info' },
  ]},
]

// Pages that don't draw their own back arrow get one from the shell.
const NEEDS_BACK = new Set([
  'dashboard', 'trade', 'bridge', 'swap', 'settings', 'help',
  'notifications', 'favorites', 'activity', 'search', 'exports',
])

function ShellBackBar({ view, C }: { view: string; C: ReturnType<typeof useNanTheme> }) {
  const goBack = useGoBack(view)
  // Pages in the blue header frame already have their own back arrow in the header.
  if (!NEEDS_BACK.has(view) || FRAMED_VIEWS[view]) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', minHeight: 52, marginBottom: 4 }}>
      <button
        onClick={goBack}
        aria-label="Back"
        style={{ width: 40, height: 40, borderRadius: 20, padding: 0, background: C.surf, border: `1px solid ${C.bdr}`, color: C.text, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
      >
        <ArrowLeft size={18} />
      </button>
    </div>
  )
}

export const MOBILE_DRAWER_SECTIONS = SIDEBAR_SECTIONS.filter(s => s.title !== 'Help & Info').map(s => ({
  ...s,
  items: s.items.filter(i =>
    i.id !== 'home' &&
    i.id !== 'dashboard' &&
    i.id !== 'agent-wallet' &&  // Agent Wallet is in the bottom nav
    i.id !== 'favorites' &&
    i.id !== 'contacts' &&
    !(s.title === 'Payments' && i.label === 'Transactions') &&
    !(s.title === 'Payments' && i.id === 'send') &&
    !(s.title === 'Payments' && i.id === 'receive')
  ),
})).filter(s => s.items.length > 0)

// ── Sidebar nav button ─────────────────────────────────────────────────────────
function SideNavBtn({
  _id: _id, label, Icon, desc, isActive, onClick, C, showDesc,
}: {
  _id: string; label: string; Icon: React.ElementType; desc: string
  isActive: boolean; onClick: () => void; C: ReturnType<typeof useNanTheme>; showDesc?: boolean
}) {
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 11,
        padding: '9px 12px', borderRadius: 10,
        border: `1px solid ${isActive ? 'rgba(18,89,245,0.28)' : 'transparent'}`,
        background: isActive ? 'rgba(18,89,245,0.1)' : 'transparent',
        cursor: 'pointer', transition: 'all 0.12s', fontFamily: F, marginBottom: 2,
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <div style={{
        width: 32, height: 32, borderRadius: 8, flexShrink: 0,
        background: isActive ? 'rgba(18,89,245,0.15)' : C.surf2,
        border: `1px solid ${isActive ? 'rgba(18,89,245,0.30)' : C.bdr}`,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <Icon size={15} color={isActive ? NAN_BLUE : C.t2} />
      </div>
      <div style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: isActive ? NAN_BLUE : C.text, lineHeight: 1.2 }}>{label}</div>
        {showDesc && <div style={{ fontSize: 11, color: C.t3, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{desc}</div>}
      </div>
      <ChevronRight size={12} color={isActive ? 'rgba(18,89,245,0.45)' : C.t3} />
    </button>
  )
}

// ── Network pill ──────────────────────────────────────────────────────────────
// Shows current chain when a wagmi wallet is connected.
// Turns into a tappable "Switch to Arc" warning when on the wrong chain.
// Hidden entirely for Circle/email/passkey users (no wagmi connection).
const ARC_CHAIN_ID = 5042

const CHAIN_NAMES: Record<number, string> = {
  5042:    'Arc',
  1:       'Ethereum',
  8453:    'Base',
  42161:   'Arbitrum',
  137:     'Polygon',
  43114:   'Avalanche',
  10:      'Optimism',
  56:      'BNB Chain',
  11155111: 'Sepolia',
  84532:   'Base Sepolia',
  421614:  'Arb Sepolia',
  80002:   'Amoy',
}

function NetworkPill({ compact = false }: { compact?: boolean }) {
  const { address, chainId, isConnected } = useAccount()
  const { switchChain, isPending } = useSwitchChain()

  // Only show for browser-wallet users (wagmi connected)
  if (!isConnected || !address || !chainId) return null

  const isArc    = chainId === ARC_CHAIN_ID
  const name     = CHAIN_NAMES[chainId] ?? `Chain ${chainId}`
  const switching = isPending

  if (isArc) {
    // Green pill — on Arc
    return (
      <div style={{
        display: 'flex', alignItems: 'center', gap: 5,
        padding: compact ? '4px 9px' : '5px 11px',
        borderRadius: 20,
        background: 'rgba(16,185,129,0.10)',
        border: '1px solid rgba(16,185,129,0.25)',
        flexShrink: 0,
        userSelect: 'none',
      }}>
        <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#10B981', flexShrink: 0 }} />
        <span style={{ fontSize: compact ? 11 : 12, fontWeight: 600, color: '#10B981', fontFamily: F }}>Arc</span>
      </div>
    )
  }

  // Wrong chain — amber pill, tappable to switch
  return (
    <button
      onClick={() => { if (!switching) switchChain({ chainId: ARC_CHAIN_ID }) }}
      disabled={switching}
      title={`You're on ${name}. Tap to switch to Arc.`}
      style={{
        display: 'flex', alignItems: 'center', gap: 5,
        padding: compact ? '4px 9px' : '5px 11px',
        borderRadius: 20,
        background: 'rgba(255,149,0,0.10)',
        border: '1px solid rgba(255,149,0,0.35)',
        cursor: switching ? 'not-allowed' : 'pointer',
        flexShrink: 0,
        fontFamily: F,
        WebkitTapHighlightColor: 'transparent',
        transition: 'opacity 0.15s',
        opacity: switching ? 0.6 : 1,
      }}
    >
      <AlertTriangle size={11} color="#F59E0B" strokeWidth={2.5} style={{ flexShrink: 0 }} />
      <span style={{ fontSize: compact ? 11 : 12, fontWeight: 600, color: '#F59E0B' }}>
        {switching ? 'Switching…' : `Switch to Arc`}
      </span>
    </button>
  )
}

// ── Wrong-chain banner (mobile) ───────────────────────────────────────────────
// A slim dismissible strip shown at the top of the mobile content area when a
// wagmi wallet is connected but not on Arc. Auto-hides once the user switches.
function WrongChainBanner() {
  const { address, chainId, isConnected } = useAccount()
  const { switchChain, isPending } = useSwitchChain()
  const [dismissed, setDismissed] = useState(false)

  const isArc = chainId === ARC_CHAIN_ID
  // Reset dismissed state whenever the chain changes
  // eslint-disable-next-line react/set-state-in-effect
  useEffect(() => { setDismissed(false) }, [chainId])

  if (!isConnected || !address || !chainId || isArc || dismissed) return null

  return (
    <div style={{
      flexShrink: 0, zIndex: 50,
      display: 'flex', alignItems: 'center', gap: 8,
      padding: '8px 14px',
      background: 'rgba(255,149,0,0.12)',
      borderBottom: '1px solid rgba(255,149,0,0.3)',
    }}>
      <AlertTriangle size={13} color="#F59E0B" strokeWidth={2.5} style={{ flexShrink: 0 }} />
      <span style={{ flex: 1, fontSize: 12, fontWeight: 600, color: '#F59E0B', fontFamily: F }}>
        Not on Arc. Nαn needs Arc to send USDC.
      </span>
      <button
        onClick={() => switchChain({ chainId: ARC_CHAIN_ID })}
        disabled={isPending}
        style={{ fontSize: 12, fontWeight: 600, color: '#F59E0B', background: 'rgba(255,149,0,0.18)', border: '1px solid rgba(255,149,0,0.4)', borderRadius: 8, padding: '4px 10px', cursor: isPending ? 'not-allowed' : 'pointer', fontFamily: F, flexShrink: 0 }}
      >
        {isPending ? 'Switching…' : 'Switch'}
      </button>
      <button
        onClick={() => setDismissed(true)}
        aria-label="Dismiss"
        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, flexShrink: 0, display: 'flex', alignItems: 'center' }}
      >
        <X size={13} color="#F59E0B" />
      </button>
    </div>
  )
}

// ── Main shell ─────────────────────────────────────────────────────────────────
export function AppShell({ children }: { children: React.ReactNode }) {
  const C = useNanTheme()
  const { activeView, setActiveView, nanHandle } = useAppStore()
  const { address } = useAccount()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [rewardsOpen, setRewardsOpen] = useState(false)
  // The big Scan button in the middle of the bottom bar. The business workspace pays through its own cards, so it has no scan button.
  const [scanOpen, setScanOpen] = useState(false)
  const { business } = useBusinessMode()
  // Full pages (Add money, History...) stop above the bottom bar so it stays reachable.
  const navRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const root = document.documentElement
    const el = navRef.current
    if (!el) { root.style.setProperty('--nan-nav-h', '0px'); return }
    const sync = () => root.style.setProperty('--nan-nav-h', `${el.offsetHeight}px`)
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => { ro.disconnect(); root.style.setProperty('--nan-nav-h', '0px') }
  })

  // Global payment watcher — polls every 30 s regardless of which screen is open.
  // Fires notifications + adds to the activity store on new incoming USDC transfers.
  usePaymentWatcher()
  // Keeps the Agent Wallet signed in (renewed in the background) until the person logs out of it.
  useAgentSession()
  useBackendSync()
  useChatSync()
  // Web Push subscription — registers this device with the server chain watcher
  // so notifications arrive even when the tab is closed.
  usePushNotifications()
  // Show admin access only when VITE_ADMIN_ADDRESS is set AND the connected wallet matches it
  const isAdmin = ADMIN_ADDRESS !== '' && !!address && address.toLowerCase() === ADMIN_ADDRESS
  const [adminToast, setAdminToast] = useState(false)
  const mq = typeof window !== 'undefined' ? window.matchMedia('(min-width: 769px)') : null
  const [isDesktop, setIsDesktop] = useState(mq ? mq.matches : false)

  useEffect(() => {
    if (!mq) return
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ⌘K / Ctrl+K global shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault(); setPaletteOpen(v => !v)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  useEffect(() => {
    if (isDesktop && activeView === 'home') setActiveView('dashboard')
  }, [isDesktop, activeView, setActiveView])

  const tapCount = useRef(0)
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const handleLogoTap = () => {
    if (!isAdmin) return
    tapCount.current += 1
    if (tapTimer.current) clearTimeout(tapTimer.current)
    if (tapCount.current >= 5) {
      tapCount.current = 0; setActiveView('admin')
      setAdminToast(true); setTimeout(() => setAdminToast(false), 2000); return
    }
    tapTimer.current = setTimeout(() => { tapCount.current = 0 }, 1500)
  }

  const navActive = (id: string) => activeView === id
  // The Agent Wallet page is a blue card down to the bottom edge: the bar floats over it instead of sitting on a white strip.
  const onBluePage = activeView === 'agent-wallet'

  // Colour the phone's status bar to match the page: blue behind the Home header only, plain elsewhere
  useEffect(() => {
    const color = activeView === 'home' ? '#1259F5' : C.bg
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach(m => { m.content = color })
  }, [activeView, C.bg])

  const go = (id: string) => {
    setActiveView(id)
  }

  // Alert a seller from any page when a buyer pays them into escrow.
  useEscrowAlerts(useCallback(() => setActiveView('safe-sale'), [setActiveView]))

  // ── Desktop layout ─────────────────────────────────────────────────────────
  if (isDesktop) {
    const SIDEBAR_W = 240
    const TOPBAR_H = 56

    return (
      <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: C.bg, fontFamily: F, overflow: 'hidden' }}>
        {adminToast && (
          <div style={{ position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)', background: C.blue, color: '#fff', padding: '7px 18px', borderRadius: 20, fontSize: 12, fontWeight: 600, zIndex: 300, pointerEvents: 'none' }}>Admin unlocked</div>
        )}

        {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} onGo={go} />}

        {/* Desktop topbar */}
        <header style={{
          height: TOPBAR_H, flexShrink: 0, display: 'flex', alignItems: 'center',
          background: C.isDark ? '#08090B' : '#FFFFFF',
          borderBottom: `1px solid ${C.bdr}`,
          zIndex: 200,
        }}>
          {/* Logo zone — same width as sidebar so content area starts flush */}
          <div
            onClick={handleLogoTap}
            style={{
              width: SIDEBAR_W, flexShrink: 0,
              display: 'flex', alignItems: 'center',
              paddingLeft: 20, paddingRight: 12,
              cursor: 'pointer',
              borderRight: `1px solid ${C.bdr}`,
              height: '100%',
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            <NanLogo height={26} />
          </div>

          {/* Right side: page title + controls */}
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 28, paddingRight: 28, gap: 16, minWidth: 0 }}>
            {/* Page title */}
            <div style={{
              fontSize: 14, fontWeight: 600, color: C.text,
              letterSpacing: '-0.01em',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {activeView === 'agent-wallet' ? 'Agent Wallet'
                : activeView === 'nan-name' ? 'Nαn Name'
                : activeView === 'payment-requests' ? 'Invoices & Requests'
                : activeView === 'trade' ? 'Trade'
                : activeView.charAt(0).toUpperCase() + activeView.slice(1)}
            </div>

            {/* Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
              <NetworkPill />
              <NanNameBadge onClaim={() => go('nan-name')} C={C} />
              <button
                onClick={() => setPaletteOpen(true)}
                aria-label="Search (⌘K)"
                style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  padding: '7px 13px', borderRadius: 8,
                  border: `1px solid ${C.bdr}`,
                  background: C.surf,
                  cursor: 'pointer', fontFamily: F,
                  color: C.t3, fontSize: 12,
                  transition: 'border-color 0.15s, background 0.15s',
                  minWidth: 160,
                }}
              >
                <Search size={13} color={C.t3} />
                <span style={{ flex: 1 }}>Search…</span>
                <kbd style={{ background: C.surf2, border: `1px solid ${C.bdr}`, borderRadius: 4, padding: '1px 5px', fontSize: 10, fontFamily: 'var(--nan-mono)', color: C.t3, flexShrink: 0 }}>⌘K</kbd>
              </button>
              <SupportButton color={C.t2} />
              <NotificationBell color={C.t2} />
            </div>
          </div>
        </header>

        {/* Body row */}
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          {/* Desktop sidebar */}
          <nav style={{
            width: SIDEBAR_W, flexShrink: 0,
            background: C.isDark ? '#08090B' : '#FFFFFF',
            borderRight: `1px solid ${C.bdr}`,
            display: 'flex', flexDirection: 'column',
            overflow: 'hidden',
            position: 'fixed', top: TOPBAR_H, left: 0, bottom: 0,
          }}>
            <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '8px 8px', scrollbarWidth: 'none', paddingTop: 12 }}>
              {SIDEBAR_SECTIONS.map(section => (
                <div key={section.title} style={{ marginBottom: 4 }}>
                  <div style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.09em', padding: '10px 10px 4px' }}>{section.title}</div>
                  {section.items.map(({ id, label, Icon, desc }) => (
                    <SideNavBtn
                      key={`${id}-${label}`}
                      _id={id} label={label} Icon={Icon} desc={desc}
                      isActive={navActive(id)}
                      onClick={() => go(id)}
                      C={C}
                      showDesc={false}
                    />
                  ))}
                </div>
              ))}
            </div>
          </nav>

          <main style={{
            flex: 1, marginLeft: SIDEBAR_W,
            overflowY: 'auto', overflowX: 'hidden',
            scrollbarWidth: 'thin',
            scrollbarColor: `${C.bdr} transparent`,
            /* Pages that need full-bleed (agent) manage their own layout */
            display: 'block',
          }}>
            {/* Content wrapper: consistent horizontal padding + max-width constraint.
                Full-bleed views (dashboard) get no max-width cap. */}
            <div style={{
              padding: activeView === 'dashboard'
                ? '28px 32px 48px'
                : activeView === 'agent'
                  ? '0'
                  : '24px 28px 48px',
              maxWidth: activeView === 'dashboard' ? 'none' : 900,
              width: '100%',
              margin: '0 auto',
              boxSizing: 'border-box',
              height: activeView === 'agent' ? '100%' : undefined,
              display: activeView === 'agent' ? 'flex' : 'block',
              flexDirection: activeView === 'agent' ? 'column' : undefined,
            }}>
              <ShellBackBar view={activeView} C={C} />
              {children}
            </div>
          </main>
        </div>
      </div>
    )
  }

  // ── Mobile layout ───────────────────────────────────────────────────────────
  return (
    <div style={{ position: 'fixed', inset: 0, height: '100dvh', display: 'flex', flexDirection: 'column', background: C.bg, fontFamily: F, overflow: 'hidden', transition: 'background 0.25s' }}>

      {adminToast && (
        <div style={{ position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)', background: C.blue, color: '#fff', padding: '7px 18px', borderRadius: 20, fontSize: 12, fontWeight: 600, zIndex: 300, pointerEvents: 'none' }}>Admin unlocked</div>
      )}

      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} onGo={go} />}

      {/* Wrong-chain banner — only shown on mobile when wagmi wallet is on wrong network */}
      <WrongChainBanner />

      {/* Mobile main content — agent view gets overflow:hidden so it self-manages scroll */}
      <main style={{
        flex: 1,
        minHeight: 0,           /* critical: lets flex item shrink below content height */
        overflowY: activeView === 'agent' ? 'hidden' : 'auto',
        overflowX: 'hidden',
        paddingTop: activeView === 'agent' ? 0 : activeView === 'home' ? 6 : 12,
        paddingLeft: activeView === 'agent' ? 0 : 'max(16px, env(safe-area-inset-left), calc((100% - 720px) / 2))',
        paddingRight: activeView === 'agent' ? 0 : 'max(16px, env(safe-area-inset-right), calc((100% - 720px) / 2))',
        paddingBottom: activeView === 'agent' ? 0 : 'max(20px,env(safe-area-inset-bottom))',
        scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch',
        msOverflowStyle: 'none',
        display: activeView === 'agent' || activeView === 'home' ? 'flex' : 'block',
        flexDirection: activeView === 'agent' || activeView === 'home' ? 'column' : undefined,
        width: '100%',
        boxSizing: 'border-box',
      }}>
        <ShellBackBar view={activeView} C={C} />
        {activeView === 'agent' ? children : <div key={activeView} className="nan-view-in" style={{ display: 'contents' }}>{children}</div>}
      </main>

      {/* Mobile bottom nav: a floating blue pill, each tab an icon with its name under it. The tab you are on is lit white, and the round Scan button rises from the middle. */}
      <nav ref={navRef} aria-label="Primary" className="nan-bottom-nav" style={{ flexShrink: 0, zIndex: 1001, padding: '4px 14px 0', ...(onBluePage ? { position: 'absolute', left: 0, right: 0, bottom: 0, background: 'transparent' } : { background: C.bg }) }}>
        <div style={{ display: 'flex', alignItems: 'center', maxWidth: 440, margin: '0 auto', height: 54, padding: '0 6px', borderRadius: 27, background: onBluePage ? '#0A2C85' : '#1259F5', boxShadow: onBluePage ? '0 8px 22px rgba(4,16,64,0.35)' : '0 8px 22px rgba(18,89,245,0.30)' }}>
          {[
            { id: 'home',         label: 'Home',         Icon: Home,       active: navActive('home'),         onClick: () => go('home') },
            { id: 'cards',        label: 'Cards',        Icon: CreditCard, active: navActive('cards'),        onClick: () => go('cards') },
            { id: 'agent-wallet', label: 'Agent Wallet', Icon: Wallet,     active: navActive('agent-wallet'), onClick: () => go('agent-wallet') },
            { id: 'profile',      label: 'Profile',      Icon: User,       active: navActive('profile'),      onClick: () => go('profile') },
          ].map(({ id, label, Icon, active: pageActive, onClick }) => {
            // While the Rewards screen is open it sits on top of the page, so only its tab is lit.
            const active = rewardsOpen ? id === 'rewards' : pageActive
            return (
            <React.Fragment key={id}>
            {id === 'agent-wallet' && !business && (
              <div style={{ flex: 1, minWidth: 0, position: 'relative', height: 54 }}>
                <button
                  onClick={() => { setRewardsOpen(false); window.dispatchEvent(new Event(NAV_TAP_EVENT)); setScanOpen(true) }}
                  aria-label="Scan to pay or receive"
                  className="nan-home-hit"
                  style={{ position: 'absolute', left: '50%', top: -26, transform: 'translateX(-50%)', width: 54, height: 54, minHeight: 0, padding: 0, borderRadius: 27, border: '4px solid #FFFFFF', background: '#1259F5', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 6px 16px rgba(18,89,245,0.35)' }}
                >
                  <ScanQrCode size={24} strokeWidth={1.8} aria-hidden="true" />
                </button>
                <span aria-hidden style={{ position: 'absolute', left: 0, right: 0, bottom: 7, textAlign: 'center', fontSize: 11, fontWeight: 500, lineHeight: 1, color: 'rgba(255,255,255,0.68)', fontFamily: F }}>Scan</span>
              </div>
            )}
            <button
              onClick={() => { setRewardsOpen(false); window.dispatchEvent(new Event(NAV_TAP_EVENT)); onClick() }}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              className="nan-home-hit"
              style={{ flex: 1, minWidth: 0, height: 54, minHeight: 0, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 'none', background: 'transparent', fontFamily: F }}
            >
              <span style={{ minWidth: 0, maxWidth: '100%', boxSizing: 'border-box', padding: '6px 4px 5px', borderRadius: 18, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, background: active ? 'rgba(255,255,255,0.20)' : 'transparent', color: active ? '#FFFFFF' : 'rgba(255,255,255,0.68)', transition: 'background .15s, color .15s' }}>
                <Icon size={20} strokeWidth={active ? 2 : 1.8} aria-hidden="true" />
                <span style={{ fontSize: 11, fontWeight: active ? 600 : 500, lineHeight: 1, whiteSpace: 'nowrap' }}>{label}</span>
              </span>
            </button>
            </React.Fragment>
          )})}
        </div>
      </nav>

      {rewardsOpen && <RewardsSheet onClose={() => setRewardsOpen(false)} />}

      {scanOpen && !business && (() => {
        let mine = ''
        try { mine = payerAddress({ address }) } catch { /* not signed in */ }
        return (
          <ScanReceiveCard C={C} address={mine} handle={nanHandle ?? ''} onClose={() => setScanOpen(false)}
            scan={(
              <Suspense fallback={<div style={{ height: 260 }} />}>
                <QRScanModal
                  embedded
                  onClose={() => setScanOpen(false)}
                  onScan={to => {
                    setScanOpen(false)
                    try { localStorage.setItem('nan_send_prefill', JSON.stringify({ to, amount: '', note: '', currency: 'USDC' })) } catch { /* ignore */ }
                    // The Send page reads the recipient when it opens, so from the Send page itself it is opened afresh.
                    if (activeView === 'send') { setActiveView('home'); setTimeout(() => setActiveView('send'), 0) } else setActiveView('send')
                  }}
                />
              </Suspense>
            )} />
        )
      })()}
    </div>
  )
}
