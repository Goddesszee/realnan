import React, { useState, useRef, useEffect, useCallback } from 'react'
import { useIsBusiness } from '../../hooks/useIsBusiness'
import { BUSINESS_TOOL_VIEWS } from '../home/BusinessTools'
import {
  Home, Activity, X, LayoutDashboard,
  ArrowLeftRight, ArrowDownLeft, ArrowUpRight, Settings, ChevronRight,
  Layers, Bot, Wallet,
  MessageSquare, HelpCircle, Info, User, Users, Search, Bookmark,
  Star, Lightbulb, ArrowRight, Clock, ShoppingBag, FileDown,
  FileText, AtSign, Sparkles, AlertTriangle, CreditCard, ShieldCheck, ArrowLeft, Gift, LayoutGrid, ChartColumn, CalendarSync, UserRound,
  Globe, BadgeCheck, TrendingUp, Plus, Banknote, Landmark, LogOut, Briefcase,
} from 'lucide-react'
import '../home/home.css'
import { FRAMED_VIEWS } from './FramedView'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'

import { useAppStore } from '../../store/appStore'
import { useEscrowAlerts } from '../../hooks/useEscrowAlerts'
import { useEscrowIdentity } from '../../hooks/useEscrowIdentity'
import { useGoBack } from '../../hooks/useGoBack'
import { useAccount, useDisconnect, useSwitchChain } from 'wagmi'
import { useNanTheme } from '../../hooks/useNanTheme'
import { DesktopToggles, ThemeToggle } from './DesktopToggles'
import { useWorkspace } from '../../hooks/useWorkspace'
import { payerAddress } from '../../lib/ramp-fund'
import { NotificationBell } from '../ui/NotificationBell'
import { SupportButton } from '../ui/SupportButton'
import { usePaymentWatcher } from '../../hooks/usePaymentWatcher'
import { usePushNotifications } from '../../hooks/usePushNotifications'
import { useBackendSync, useChatSync } from '../../hooks/useBackendSync'
import { useNanName } from '../../hooks/useNanName'
import { RewardsSheet } from '../pages/RewardsSheet'
import { NetworkLogo } from '../ui/NetworkLogo'
import { requestAddMoney, requestHistory, requestSendCard } from '../../lib/open-send-card'
import { NAV_TAP_EVENT } from '../../hooks/useCloseOnNav'
import { useAgentSession } from '../../lib/agent-session'


const F = "'DM Sans',-apple-system,sans-serif"
const ADMIN_ADDRESS = (import.meta.env.VITE_ADMIN_ADDRESS as string ?? '').toLowerCase()

// ── Search result catalogue ────────────────────────────────────────────────────
interface SearchResult {
  id: string; title: string; subtitle: string; category: string
  Icon: React.ElementType; iconColor: string; action: string
}
const NAN_BLUE = '#1259F5'
const ALL_RESULTS: SearchResult[] = [
  { id:'send',        title:'Send USDC',           subtitle:'Transfer to any wallet',             category:'Payments',    Icon:ArrowUpRight,    iconColor:NAN_BLUE,      action:'send' },
  { id:'receive',     title:'Receive USDC',         subtitle:'Share your address',                 category:'Payments',    Icon:ArrowDownLeft,    iconColor:'#10B981', action:'receive' },
  { id:'trade',       title:'Trade',                subtitle:'Swap or bridge USDC across chains',  category:'Finance',     Icon:ArrowLeftRight, iconColor:'#F59E0B', action:'trade' },
  { id:'add-money',   title:'Add money',            subtitle:'Bank transfer, card or crypto',      category:'Finance',     Icon:Plus,           iconColor:NAN_BLUE,      action:'add-money' },
  { id:'buy',         title:'Buy USDC',             subtitle:'Purchase with card or bank',         category:'Finance',     Icon:ShoppingBag,    iconColor:NAN_BLUE,      action:'add-money' },
  { id:'accounts',    title:'Bank accounts',        subtitle:'Your accounts in every currency',    category:'Finance',     Icon:Landmark,       iconColor:NAN_BLUE,      action:'accounts' },
  { id:'cashout',     title:'Send naira to a bank', subtitle:'Pay a Nigerian bank account',        category:'Payments',    Icon:Banknote,       iconColor:NAN_BLUE,      action:'cashout' },
  { id:'nan-name',    title:'Nαn name',             subtitle:'Your pay link',                      category:'Account',     Icon:AtSign,         iconColor:NAN_BLUE,      action:'nan-name' },
  { id:'contacts',    title:'Contacts',             subtitle:'People you have paid',               category:'Account',     Icon:User,           iconColor:NAN_BLUE,      action:'contacts' },
  { id:'gateway',     title:'Gateway',              subtitle:'Unified cross-chain balance',        category:'Finance',     Icon:Layers,         iconColor:NAN_BLUE,      action:'gateway' },
  { id:'cards',       title:'Cards',                subtitle:'Virtual cards',                      category:'Finance',     Icon:CreditCard,     iconColor:NAN_BLUE,      action:'cards' },
  { id:'split-bill',  title:'Split bill',           subtitle:'Share the cost with friends',        category:'Payments',    Icon:Users,          iconColor:NAN_BLUE,      action:'split-bill' },
  { id:'send-abroad', title:'Send abroad',          subtitle:'Pay people in other countries',      category:'Payments',    Icon:Globe,          iconColor:NAN_BLUE,      action:'send-abroad' },
  { id:'recurring',   title:'Recurring payments',   subtitle:'Scheduled payments',                 category:'Business',    Icon:CalendarSync,   iconColor:NAN_BLUE,      action:'recurring' },
  { id:'verify',      title:'Verify identity',      subtitle:'Unlock bank accounts and cards',     category:'Account',     Icon:BadgeCheck,     iconColor:NAN_BLUE,      action:'verify' },
  { id:'referral',    title:'Refer and earn',       subtitle:'Invite friends',                     category:'Account',     Icon:Users,          iconColor:NAN_BLUE,      action:'referral' },

  { id:'invoices',    title:'Invoices & Requests',  subtitle:'Quick requests and full invoices',    category:'Business',    Icon:FileText,       iconColor:NAN_BLUE,      action:'invoices' },
  { id:'safe-sale',   title:'Sell safely',          subtitle:'Get paid with escrow protection',    category:'Business',    Icon:ShieldCheck,    iconColor:NAN_BLUE,      action:'safe-sale' },
  { id:'payroll',     title:'Batch Payroll',        subtitle:'Send USDC to multiple recipients',   category:'Business',    Icon:Users,          iconColor:NAN_BLUE,      action:'payroll' },

  { id:'agent',        title:'AI Agents',            subtitle:'Autonomous service & payment agent', category:'Agents',      Icon:Bot,            iconColor:NAN_BLUE,      action:'agent' },
  { id:'agent-wallet', title:'Agent Wallet',         subtitle:'Swap, bridge & recurring via agent', category:'Agents',      Icon:Wallet,         iconColor:NAN_BLUE,      action:'agent-wallet' },
  { id:'activity',    title:'Activity',             subtitle:'Transaction history',                category:'Account',     Icon:Clock,          iconColor:NAN_BLUE,      action:'activity' },
  { id:'exports',     title:'Exports & Accounting', subtitle:'Download CSV/JSON transaction records', category:'Account',     Icon:FileDown,       iconColor:NAN_BLUE,      action:'exports' },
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
  // The agent space is not part of the business account, so the business never offers it.
  const business = useIsBusiness()
  const BUSINESS_HIDDEN = new Set(['split-bill', 'agent', 'agent-wallet', 'buy', 'verify', 'referral', 'nan-name', 'contacts'])
  const pool = business ? ALL_RESULTS.filter(r => !BUSINESS_HIDDEN.has(r.id)) : ALL_RESULTS.filter(r => !BUSINESS_ONLY_VIEWS.has(r.id))
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => { setTimeout(() => inputRef.current?.focus(), 40) }, [])

  const results: SearchResult[] = query.trim()
    ? pool.filter(r =>
        r.title.toLowerCase().includes(query.toLowerCase()) ||
        r.subtitle.toLowerCase().includes(query.toLowerCase()) ||
        r.category.toLowerCase().includes(query.toLowerCase())
      )
    : pool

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
        style={{ position: 'fixed', inset: 0, zIndex: 3200, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }}
      />
      {/* Palette */}
      <div style={{
        position: 'fixed', top: '8%', left: '50%', transform: 'translateX(-50%)',
        width: 'min(580px, calc(100vw - 32px))',
        zIndex: 3210,
        background: C.surf,
        border: `1px solid ${C.bdr}`,
        borderRadius: 16,
        boxShadow: C.isDark ? '0 24px 64px rgba(0,0,0,0.7)' : '0 24px 64px rgba(0,0,0,0.18)',
        overflow: 'hidden',
        display: 'flex', flexDirection: 'column',
        maxHeight: 'min(680px, 84vh)',
      }}>
        {/* Search input row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderBottom: `1px solid ${C.bdr}`, flexShrink: 0 }}>
          <Search size={16} color={C.t3} style={{ flexShrink: 0 }} />
          <input className="nan-bare-input"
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
        <div ref={listRef} style={{ overflowY: 'auto', flex: 1, minHeight: 0, padding: '8px 8px', scrollbarWidth: 'thin', scrollbarColor: `${C.bdr2} transparent` }}>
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

// ── The business workspace's own sidebar: company tools only, no personal wallet, agent or gateway pages ──
const BUSINESS_SIDEBAR = [
  { title: 'Main', items: [
    { id: 'home',            label: 'Home',      Icon: Home,        desc: 'Overview' },
    { id: 'activity',        label: 'Activity',  Icon: Activity,    desc: 'Transaction history' },
    { id: 'business-report', label: 'Reports',   Icon: ChartColumn, desc: 'Cashflow and insights' },
  ]},
  { title: 'Manage business', items: [
    { id: 'invoices',           label: 'Invoices & Requests', Icon: FileText,     desc: 'Quick requests and full invoices' },
    { id: 'payroll',            label: 'Batch Payroll',       Icon: Users,        desc: 'Pay several people at once' },
    { id: 'recurring',          label: 'Recurring payments',  Icon: CalendarSync, desc: 'Scheduled payments' },
    { id: 'business-customers', label: 'Customers',           Icon: UserRound,    desc: 'Customers and saved payees' },
    { id: 'safe-sale',          label: 'Sell safely',         Icon: ShieldCheck,  desc: 'Get paid with escrow protection' },
  ]},
  { title: 'Money', items: [
    { id: 'send',     label: 'Transfer',       Icon: ArrowRight,  desc: 'Send money from the company' },
    { id: 'add-money', label: 'Add money',     Icon: Plus,        desc: 'Top up the company balance' },
    { id: 'accounts', label: 'Bank accounts',  Icon: Landmark,    desc: 'Accounts in every currency' },
    { id: 'cards', label: 'Cards', Icon: CreditCard,     desc: 'Company cards' },
    { id: 'trade', label: 'Trade', Icon: ArrowLeftRight, desc: 'Swap and convert' },
  ]},
  { title: 'Account', items: [
    { id: 'exports',          label: 'Statement',        Icon: FileDown, desc: 'Download your account statement' },
    { id: 'business-account', label: 'Business account', Icon: Wallet,   desc: 'Company details and bank accounts' },
    { id: 'settings',         label: 'Settings',         Icon: Settings, desc: 'Wallet & app settings' },
  ]},
  { title: 'Help & Info', items: [
    { id: 'support', label: 'Support', Icon: MessageSquare, desc: 'Get help' },
    { id: 'faq',     label: 'FAQ',     Icon: HelpCircle,    desc: 'Common questions' },
  ]},
]

// Names for the top bar, for views whose id is not a good title.
const VIEW_TITLES: Record<string, string> = {
  'agent-wallet': 'Agent Wallet', 'nan-name': 'Nαn Name', 'payment-requests': 'Invoices & Requests', invoices: 'Invoices & Requests',
  trade: 'Trade', swap: 'Trade', bridge: 'Trade', 'business-report': 'Reports', 'business-customers': 'Customers', 'business-account': 'Business account',
  'safe-sale': 'Sell safely', payroll: 'Batch Payroll', recurring: 'Recurring payments', exports: 'Statement', more: 'More',
  accounts: 'Bank accounts', onramp: 'Buy USDC', 'naira-in': 'Naira in', cashout: 'Naira out', verify: 'Verify identity', referral: 'Refer and earn', 'send-abroad': 'Send abroad', rates: 'Exchange rates', converter: 'Currency converter',
}

// ── Sidebar sections (desktop sidebar only — mobile drawer uses MOBILE_SECTIONS) ──
const SIDEBAR_SECTIONS = [
  { title: 'Main', items: [
    { id: 'home',      label: 'Home',      Icon: Home,             desc: 'Overview' },
    { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard,  desc: 'Portfolio & performance' },
    { id: 'activity',  label: 'Activity',  Icon: Activity,         desc: 'Transaction history' },
  ]},
  { title: 'Payments', items: [
    { id: 'split-bill',         label: 'Split bill',       Icon: Users,       desc: 'Share the cost with friends' },
    { id: 'send',              label: 'Send',             Icon: ArrowRight,  desc: 'Send USDC to any wallet' },
    { id: 'send-abroad',       label: 'Send abroad',      Icon: Globe,       desc: 'Pay people in other countries' },
    { id: 'receive',           label: 'Receive',          Icon: ArrowRight,  desc: 'Share your wallet address' },
    { id: 'invoices',          label: 'Invoices & Requests', Icon: FileText, desc: 'Quick requests and full invoices' },
    { id: 'activity',          label: 'Transactions',     Icon: Activity,    desc: 'Transaction history' },
  ]},
  { title: 'Finance', items: [
    { id: 'cards',     label: 'Cards',     Icon: CreditCard,     desc: 'Virtual cards' },
    { id: 'accounts',  label: 'Bank accounts', Icon: Landmark,   desc: 'Your accounts in every currency' },
    { id: 'add-money', label: 'Add money', Icon: Plus,           desc: 'Top up with a bank, card or crypto' },
    { id: 'onramp',    label: 'Buy USDC',  Icon: ShoppingBag,    desc: 'Buy USDC with a card' },
    { id: 'naira-in',  label: 'Naira in',  Icon: Banknote,       desc: 'Add money from a Nigerian bank' },
    { id: 'cashout',   label: 'Naira out', Icon: Banknote,       desc: 'Send naira to a Nigerian bank' },
    { id: 'trade',     label: 'Trade',     Icon: ArrowLeftRight, desc: 'Swap & bridge USDC' },
    { id: 'gateway',   label: 'Gateway',   Icon: Layers,         desc: 'Unified cross-chain balance' },
    { id: 'converter', label: 'Currency converter', Icon: ArrowLeftRight, desc: 'Live rates, every currency' },
    { id: 'rates',     label: 'Exchange rates', Icon: TrendingUp, desc: 'Rates for every currency' },
  ]},
  { title: 'Automation', items: [
    { id: 'agent',        label: 'AI Agents',     Icon: Bot,    desc: 'Create and manage agents' },
    { id: 'agent-wallet', label: 'Agent Wallet',  Icon: Wallet, desc: 'Swap, bridge & recurring via agent' },
    { id: 'recurring',    label: 'Recurring payments', Icon: CalendarSync, desc: 'Scheduled payments' },
  ]},
  { title: 'Business', items: [
    { id: 'payroll',  label: 'Batch Payroll', Icon: Users,    desc: 'Send USDC to multiple recipients' },
    { id: 'safe-sale', label: 'Sell safely',  Icon: ShieldCheck, desc: 'Get paid with escrow protection' },
    { id: 'contacts', label: 'Contacts',      Icon: User,     desc: 'People you have paid' },
  ]},
  { title: 'Account', items: [
    { id: 'profile',   label: 'Profile',     Icon: User,       desc: 'Name, avatar & preferences' },
    { id: 'verify',    label: 'Verify identity', Icon: BadgeCheck, desc: 'Unlock bank accounts and cards' },
    { id: 'nan-name',  label: 'Nαn name',    Icon: AtSign,     desc: 'Your pay link' },
    { id: 'rewards',   label: 'Rewards',     Icon: Gift,       desc: 'Claim your rewards' },
    { id: 'referral',  label: 'Refer and earn', Icon: Users,   desc: 'Invite friends' },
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
  'dashboard', 'settings', 'help',
  'notifications', 'favorites', 'activity', 'search', 'exports',
])

/** Main pages and full-screen ones that draw their own header: no Back button from the desktop shell. */
const DESKTOP_NO_BACK = new Set(['home', 'dashboard', 'agent', 'agent-wallet', 'landing', 'login', 'onboarding'])

function ShellBackBar({ view, C }: { view: string; C: ReturnType<typeof useNanTheme> }) {
  const goBack = useGoBack(view)
  const desktop = useIsDesktop()
  // Pages in the blue header frame already have their own back arrow in the header. Desktop also gets a back button, except on its main page.
  // Desktop: every page except the main ones gets a Back button (its page header has none). Phone: only the pages with no header of their own.
  if (desktop ? DESKTOP_NO_BACK.has(view) : (!NEEDS_BACK.has(view) || FRAMED_VIEWS[view])) return null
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

/** Entries added to the desktop sidebar so it has everything a phone has. The phone drawer leaves them out: it reaches them from the bottom bar, Home and Profile. */
const DESKTOP_ONLY_ITEMS = new Set(['add-money', 'accounts', 'send-abroad', 'cards', 'onramp', 'naira-in', 'cashout', 'rates', 'recurring', 'profile', 'verify', 'nan-name', 'rewards', 'referral'])

/** What Home already offers on desktop (Transfer, Top up, Exchange, Pay link, Nαn AI, My activity, currencies): not repeated in the desktop sidebar. The phone drawer is not affected. */
// Profile covers: verify identity, rewards and referral, statements, settings, currency converter, business account, help, FAQ, feedback, suggestions, about.
// Home covers: Send (abroad, to a bank), Add money (receive), Card, recent transactions with View all. The top bar has Support.
// Trade stays in the desktop sidebar, with a Swap and Bridge dropdown.
const DESKTOP_SIDEBAR_HIDDEN = new Set(['profile', 'dashboard', 'send', 'add-money', 'onramp', 'naira-in', 'cashout', 'nan-name', 'agent', 'accounts', 'rates',
  'send-abroad', 'receive', 'cards', 'verify', 'rewards', 'referral', 'exports', 'settings', 'converter', 'business-account', 'support', 'faq', 'feedback', 'suggestions', 'about'])
/** Invoices and requests, payroll, contacts and escrow sales are business features: a personal sidebar and search do not offer them. */
const BUSINESS_ONLY_VIEWS = new Set(['invoices', 'payroll', 'contacts', 'safe-sale'])
const hiddenOnDesktop = (i: { id: string; label: string }) => DESKTOP_SIDEBAR_HIDDEN.has(i.id) || i.id === 'activity'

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
    !(s.title === 'Payments' && i.id === 'receive') &&
    // These already have their own place on a phone (bottom bar, Home, Profile): the drawer stays as it was.
    !DESKTOP_ONLY_ITEMS.has(i.id)
  ),
})).filter(s => s.items.length > 0)

// ── Sidebar nav button ─────────────────────────────────────────────────────────
function SideNavBtn({
  _id: _id, label, Icon, desc, isActive, onClick, C, showDesc, expanded, indent,
}: {
  _id: string; label: string; Icon: React.ElementType; desc: string
  isActive: boolean; onClick: () => void; C: ReturnType<typeof useNanTheme>; showDesc?: boolean
  /** Set on a row that opens a dropdown: the arrow turns down while it is open. */
  expanded?: boolean
  /** A row inside a dropdown: smaller and moved in. */
  indent?: boolean
}) {
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%', display: 'flex', alignItems: 'center', gap: 11,
        padding: indent ? '7px 12px 7px 34px' : '9px 12px', borderRadius: 10,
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
      <ChevronRight size={12} color={isActive ? 'rgba(18,89,245,0.45)' : C.t3} style={expanded === undefined ? undefined : { transform: expanded ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />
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
    // On Arc: just the Arc logo.
    return (
      <span title="Connected to Arc" role="img" aria-label="Connected to Arc" style={{ display: 'flex', flexShrink: 0, userSelect: 'none' }}>
        <NetworkLogo name="arc" size={compact ? 26 : 30} />
      </span>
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
  const { activeView, setActiveView, profile } = useAppStore()
  const { address } = useAccount()
  const [paletteOpen, setPaletteOpen] = useState(false)
  // Rewards is a full page over the current screen. It remembers which screen it opened over and closes as soon as the person goes anywhere else
  // (Support, Notifications, search...), so the page they asked for is not hidden behind it.
  const [rewardsFrom, setRewardsFrom] = useState<string | null>(null)
  const rewardsOpen = rewardsFrom !== null && rewardsFrom === activeView
  const setRewardsOpen = (open: boolean) => setRewardsFrom(open ? activeView : null)
  useEffect(() => { if (rewardsFrom !== null && rewardsFrom !== activeView) setRewardsFrom(null) }, [rewardsFrom, activeView])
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

  const { disconnect } = useDisconnect()
  const logout = useAppStore(s => s.logout)
  // Desktop Log out: ends the session on this device and goes back to the landing page.
  const handleLogout = () => {
    if (!window.confirm('Log out and clear your session data?')) return
    disconnect()
    logout()
    setActiveView('landing')
  }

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
  /** Trade, Swap and Bridge are one place: the sidebar keeps its Trade dropdown open and lit while any of them is showing. */
  const inTrade = activeView === 'trade' || activeView === 'swap' || activeView === 'bridge'
  const [tradeOpen, setTradeOpen] = useState(false)
  const [tradeShut, setTradeShut] = useState(false)
  const tradeShown = (tradeOpen || inTrade) && !tradeShut
  // The business workspace has no Agent Wallet: Sell safely takes its place.
  const { business } = useEscrowIdentity()
  // In the business workspace the top-left shows the company, never the person's own photo and name.
  let ownAddress = ''
  try { ownAddress = payerAddress({ address }) } catch { /* not signed in */ }
  const companyName = useWorkspace(ownAddress).info.businessName.trim() || 'Business'
  // The three spaces are separate: the business never opens the agent screens, even from an old link or a switch made while on one.
  useEffect(() => { if (business && (activeView === 'agent' || activeView === 'agent-wallet')) setActiveView('home') }, [business, activeView, setActiveView])

  // The phone paints both its status bar and its bottom system bar with this one colour, so it always matches the page.
  // Blue here left a blue band under the bottom nav.
  useEffect(() => {
    const color = C.bg
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach(m => { m.content = color })
  }, [C.bg])

  const go = (id: string) => {
    setActiveView(id)
  }
  // The business has no Split bill (it is a personal feature).
  useEffect(() => { if (business && activeView === 'split-bill') setActiveView('home') }, [business, activeView, setActiveView])
  // On a computer, History is the same screen a phone shows (Home's History), never the older Activity page.
  useEffect(() => { if (isDesktop && activeView === 'activity') { requestHistory(false); setActiveView('home') } }, [isDesktop, activeView, setActiveView])
  // Search opens the same screens the buttons do: Home's own Add money and Send cards, not the older pages behind them.
  const goFromSearch = (action: string) => {
    const onHome = activeView === 'home'
    if (action === 'add-money') { requestAddMoney(onHome); if (!onHome) go('home'); return }
    if (action === 'send') { requestSendCard(onHome); if (!onHome) go('home'); return }
    go(action)
  }

  // Alert a seller from any page when a buyer pays them into escrow.
  useEscrowAlerts(useCallback(() => setActiveView('safe-sale'), [setActiveView]))

  // ── Desktop layout ─────────────────────────────────────────────────────────
  if (isDesktop) {
    // The sidebar and top bar stay visible: full-page overlays (Agent Wallet, Add money, Accounts) start where the page area starts.
    const SIDEBAR_W = 240
    const TOPBAR_H = 56

    return (
      <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: C.bg, fontFamily: F, overflow: 'hidden', ['--nan-desk-top' as string]: `${TOPBAR_H}px`, ['--nan-desk-left' as string]: `${SIDEBAR_W}px` }}>
        {adminToast && (
          <div style={{ position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)', background: C.blue, color: '#fff', padding: '7px 18px', borderRadius: 20, fontSize: 12, fontWeight: 600, zIndex: 300, pointerEvents: 'none' }}>Admin unlocked</div>
        )}

        {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} onGo={goFromSearch} />}

        {/* Desktop topbar */}
        <header style={{
          height: TOPBAR_H, flexShrink: 0, display: 'flex', alignItems: 'center',
          background: C.isDark ? '#08090B' : '#FFFFFF',
          borderBottom: `1px solid ${C.bdr}`,
          // Above the full-page screens (Agent Wallet sits at 3000), so the top bar and what it opens stay clickable.
          position: 'relative', zIndex: 3100,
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
            <button
              onClick={() => { go('profile') }}
              aria-label="Profile"
              aria-current={activeView === 'profile' ? 'page' : undefined}
              style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, maxWidth: '100%', padding: '5px 12px 5px 5px', borderRadius: 24, border: `1px solid ${activeView === 'profile' ? 'rgba(18,89,245,0.4)' : C.bdr}`, background: activeView === 'profile' ? 'rgba(18,89,245,0.1)' : C.surf, color: activeView === 'profile' ? NAN_BLUE : C.text, cursor: 'pointer', fontFamily: F, WebkitTapHighlightColor: 'transparent' }}
            >
              <span aria-hidden style={{ width: 32, height: 32, borderRadius: 16, flexShrink: 0, overflow: 'hidden', background: 'rgba(18,89,245,0.12)', color: NAN_BLUE, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {business ? <Briefcase size={16} strokeWidth={2} /> : profile.avatarUrl ? <img src={profile.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <User size={16} strokeWidth={2} />}
              </span>
              <span style={{ fontSize: 14, fontWeight: 600, letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{business ? companyName : profile.displayName.trim() || 'Profile'}</span>
            </button>
          </div>

          {/* Right side: page title + controls */}
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 28, paddingRight: 28, gap: 16, minWidth: 0 }}>
            {/* Page title */}
            <div style={{
              fontSize: 14, fontWeight: 600, color: C.text,
              letterSpacing: '-0.01em',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {VIEW_TITLES[activeView] ?? activeView.charAt(0).toUpperCase() + activeView.slice(1).replace(/-/g, ' ')}
            </div>

            {/* Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
              {/* Every page except Home (its own header has it) and Cards itself: one tap to your cards, including from Agent Wallet. */}
              {activeView !== 'home' && activeView !== 'cards' && (
                <button onClick={() => go('cards')} aria-label="Card. Open your cards" title="Your cards"
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 20, border: `1px solid ${C.bdr}`, background: C.surf, color: C.text, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 600, flexShrink: 0 }}>
                  <CreditCard size={14} aria-hidden />Card
                </button>
              )}
              {/* Rewards is a personal feature, one tap from the top bar. */}
              {!business && (
                <button onClick={() => setRewardsOpen(true)} aria-label="Rewards" title="Rewards"
                  style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 20, border: `1px solid ${rewardsOpen ? 'rgba(18,89,245,0.4)' : C.bdr}`, background: rewardsOpen ? 'rgba(18,89,245,0.1)' : C.surf, color: rewardsOpen ? NAN_BLUE : C.text, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 600, flexShrink: 0 }}>
                  <Gift size={14} aria-hidden />Rewards
                </button>
              )}
              <NetworkPill />
              {/* The pay link is the person's own: the business has its own under Profile, so it is not shown in the business workspace. */}
              {!business && <NanNameBadge onClaim={() => go('nan-name')} C={C} />}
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
            <div style={{ padding: '12px 12px 0', flexShrink: 0 }}><WorkspaceSwitcher /></div>
            <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '8px 8px', scrollbarWidth: 'none', paddingTop: 4 }}>
              {(business ? BUSINESS_SIDEBAR : SIDEBAR_SECTIONS).map(section => ({ ...section, items: section.items.filter(i => !hiddenOnDesktop(i) && (business || !BUSINESS_ONLY_VIEWS.has(i.id))) })).filter(section => section.items.length > 0).map(section => (
                <div key={section.title} style={{ marginBottom: 4 }}>
                  <div style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.09em', padding: '10px 10px 4px' }}>{section.title}</div>
                  {section.items.map(({ id, label, Icon, desc }) => id === 'trade' && !business ? (
                    <div key={`${id}-${label}`}>
                      <SideNavBtn
                        _id={id} label="Trade" Icon={Icon} desc={desc}
                        isActive={inTrade}
                        expanded={tradeShown}
                        onClick={() => { setRewardsOpen(false); if (!inTrade) { setTradeShut(false); setTradeOpen(true); go('trade') } else setTradeShut(v => !v) }}
                        C={C} showDesc={false}
                      />
                      {tradeShown && ([['trade', 'Swap'], ['bridge', 'Bridge']] as const).map(([view, text]) => (
                        <SideNavBtn key={view} indent _id={view} label={text} Icon={view === 'bridge' ? ArrowRight : ArrowLeftRight} desc="" isActive={activeView === view || (view === 'trade' && activeView === 'swap')} onClick={() => { setRewardsOpen(false); go(view) }} C={C} showDesc={false} />
                      ))}
                    </div>
                  ) : (
                    <SideNavBtn
                      key={`${id}-${label}`}
                      _id={id} label={label} Icon={Icon} desc={desc}
                      isActive={id === 'rewards' ? rewardsOpen : navActive(id)}
                      onClick={() => {
                        if (id === 'rewards') { setRewardsOpen(true); return }
                        setRewardsOpen(false)
                        if (id === 'add-money') { requestAddMoney(activeView === 'home'); if (activeView !== 'home') go('home'); return }
                        go(id)
                      }}
                      C={C}
                      showDesc={false}
                    />
                  ))}
                </div>
              ))}
            </div>
            <div style={{ padding: '10px 8px 12px', borderTop: `1px solid ${C.bdr}`, flexShrink: 0 }}>
              <ThemeToggle />
              <SideNavBtn _id="logout" label="Log out" Icon={LogOut} desc="End your session" isActive={false} onClick={handleLogout} C={C} showDesc={false} />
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
            {(() => {
              // The dashboard and the agent chat fill the page. Every other feature sits in one card, so each page looks the same.
              const dashLike = activeView === 'dashboard' || activeView === 'home'
              const bare = dashLike || activeView === 'agent' || activeView === 'home'
              return (
                <div style={{
                  padding: dashLike ? '24px 32px 32px' : activeView === 'agent' ? '0' : '20px 28px 28px',
                  maxWidth: dashLike ? 'none' : activeView === 'agent' ? 900 : activeView === 'home' ? 1140 : activeView === 'business-report' ? 1100 : 860,
                  width: '100%',
                  margin: '0 auto',
                  boxSizing: 'border-box',
                  height: activeView === 'agent' ? '100%' : undefined,
                  display: activeView === 'agent' ? 'flex' : 'block',
                  flexDirection: activeView === 'agent' ? 'column' : undefined,
                }}>
                  <ShellBackBar view={activeView} C={C} />
                  {bare ? children : (
                    <section key={activeView} style={{ background: C.isDark ? C.surf : '#FFFFFF', border: `1px solid ${C.bdr}`, borderRadius: 22, padding: '28px 32px', boxSizing: 'border-box', boxShadow: C.isDark ? 'none' : '0 1px 2px rgba(16,24,40,0.04), 0 8px 24px rgba(16,24,40,0.04)' }}>
                      {children}
                    </section>
                  )}
                </div>
              )
            })()}
          </main>
        </div>
        <DesktopToggles showAi={!business} />
        {rewardsOpen && <RewardsSheet onClose={() => setRewardsOpen(false)} />}
      </div>
    )
  }

  // ── Mobile layout ───────────────────────────────────────────────────────────
  return (
    <div style={{ position: 'fixed', inset: 0, height: '100dvh', display: 'flex', flexDirection: 'column', background: C.bg, fontFamily: F, overflow: 'hidden', transition: 'background 0.25s' }}>

      {adminToast && (
        <div style={{ position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)', background: C.blue, color: '#fff', padding: '7px 18px', borderRadius: 20, fontSize: 12, fontWeight: 600, zIndex: 300, pointerEvents: 'none' }}>Admin unlocked</div>
      )}

      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} onGo={goFromSearch} />}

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
        paddingBottom: 'calc(var(--nan-nav-h, 0px) + 10px)',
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

      {/* Mobile bottom nav: it floats over the page with nothing under it, so the page runs to the bottom edge. A white floating pill with Home, Cards and Agent Wallet (icon and name; the one you are on has a soft blue bubble), and a round button beside it for Profile. */}
      {/* Mobile bottom nav, as in the reference: a white floating pill (icon over name, the page you are on has a soft blue bubble)
          and a round Profile button beside it. Nothing is drawn behind them, so the page shows through the gaps. */}
      <nav ref={navRef} aria-label="Primary" className="nan-bottom-nav" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 1001, padding: '0 22px', background: 'none', border: 'none', boxShadow: 'none', backdropFilter: 'none', pointerEvents: 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, maxWidth: 440, margin: '0 auto' }}>
          <div style={{ flex: 1, minWidth: 0, pointerEvents: 'auto', display: 'flex', alignItems: 'center', height: 58, padding: 4, boxSizing: 'border-box', borderRadius: 29, background: C.isDark ? 'rgba(9,11,16,0.82)' : '#FFFFFF', border: C.isDark ? `1px solid ${C.bdr}` : 'none', backdropFilter: C.isDark ? 'blur(14px)' : undefined, WebkitBackdropFilter: C.isDark ? 'blur(14px)' : undefined, boxShadow: C.isDark ? 'none' : '0 6px 22px rgba(16,24,40,0.12), 0 1px 3px rgba(16,24,40,0.06)' }}>
            {[
              { id: 'home',         label: 'Home',         Icon: Home,       active: navActive('home'),         onClick: () => go('home') },
              { id: 'cards',        label: 'Cards',        Icon: CreditCard, active: navActive('cards'),        onClick: () => go('cards') },
              business
                ? { id: 'business-report', label: 'Reports',   Icon: ChartColumn, active: navActive('business-report'), onClick: () => go('business-report') }
                : { id: 'agent-wallet', label: 'Agent Wallet', Icon: Wallet,     active: navActive('agent-wallet'), onClick: () => go('agent-wallet') },
              business
                ? { id: 'more',      label: 'More',         Icon: LayoutGrid, active: BUSINESS_TOOL_VIEWS.includes(activeView), onClick: () => go('more') }
                : { id: 'more',      label: 'More',         Icon: LayoutGrid, active: activeView === 'more',     onClick: () => go('more') },
            ].map(({ id, label, Icon, active: pageActive, onClick }) => {
              const active = pageActive
              return (
                <button
                  key={id}
                  onClick={() => { setRewardsOpen(false); window.dispatchEvent(new Event(NAV_TAP_EVENT)); onClick() }}
                  aria-label={label}
                  aria-current={active ? 'page' : undefined}
                  className="nan-home-hit"
                  style={{ flex: id === 'agent-wallet' ? 1.5 : 1, minWidth: 0, height: 50, minHeight: 0, padding: 0, display: 'flex', alignItems: 'stretch', justifyContent: 'center', border: 'none', background: 'transparent', fontFamily: F }}
                >
                  <span style={{ flex: 1, minWidth: 0, padding: '0 6px', borderRadius: 25, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, background: active ? (C.isDark ? C.surf : C.blueDim) : 'transparent', color: active ? (C.isDark ? C.text : C.blue) : C.t2, transition: 'background-color .18s ease, color .18s ease' }}>
                    <Icon size={20} strokeWidth={active ? 2 : 1.7} fill={active ? 'currentColor' : 'none'} fillOpacity={active ? 0.2 : 0} aria-hidden="true" />
                    <span style={{ fontSize: 10.5, fontWeight: active ? 600 : 500, lineHeight: 1, whiteSpace: 'nowrap' }}>{label}</span>
                  </span>
                </button>
              )
            })}
          </div>
          <button
            onClick={() => { setRewardsOpen(false); window.dispatchEvent(new Event(NAV_TAP_EVENT)); go('profile') }}
            aria-label="Profile"
            aria-current={navActive('profile') ? 'page' : undefined}
            className="nan-home-hit"
            style={{ pointerEvents: 'auto', width: 48, height: 48, minHeight: 0, minWidth: 0, flexShrink: 0, padding: 0, borderRadius: 24, background: navActive('profile') ? (C.isDark ? C.surf : C.blueDim) : (C.isDark ? 'rgba(9,11,16,0.82)' : '#FFFFFF'), color: navActive('profile') ? (C.isDark ? C.text : C.blue) : (C.isDark ? C.t2 : '#2B2F38'), display: 'flex', alignItems: 'center', justifyContent: 'center', border: C.isDark ? `1px solid ${C.bdr}` : 'none', backdropFilter: C.isDark ? 'blur(14px)' : undefined, WebkitBackdropFilter: C.isDark ? 'blur(14px)' : undefined, boxShadow: C.isDark ? 'none' : '0 6px 22px rgba(16,24,40,0.12), 0 1px 3px rgba(16,24,40,0.06)' }}
          >
            <User size={20} strokeWidth={1.8} fill="currentColor" aria-hidden="true" />
          </button>
        </div>
      </nav>

      {rewardsOpen && <RewardsSheet onClose={() => setRewardsOpen(false)} />}
    </div>
  )
}
