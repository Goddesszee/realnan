import React, { useState, useEffect } from 'react'
import { onlyActivity } from '../../lib/scope'
import {
  ArrowUpRight, ArrowDownLeft, Bot, Search,
  ExternalLink, ArrowLeftRight, ShoppingBag, RefreshCw,
  Download, Share2, Printer, X as XIcon, FileText, Copy,
} from 'lucide-react'
import { useAppStore, ActivityItem } from '../../store/appStore'
import { useBusinessActivity } from '../../hooks/useBusinessActivity'
import { useNanTheme } from '../../hooks/useNanTheme'
import { forceActivityRefresh } from '../../hooks/usePaymentWatcher'
import { useAccount } from 'wagmi'
import { downloadReceipt, printReceipt, shareReceipt, warmReceipt } from '../../lib/receipt'
import { copyText, shortHash } from '../../lib/tx-confirmation'

const F    = "'DM Sans', -apple-system, sans-serif"
const BLUE  = 'var(--nan-blue)'
const GREEN = 'var(--nan-green)'
const RED   = 'var(--nan-red)'
const GOLD  = 'var(--nan-gold)'

// ── Receipt modal ──────────────────────────────────────────────────────────────
const EXPLORER: Record<string, string> = {
  'arc':          'https://explorer.arc.io',

  'eth':          'https://etherscan.io',
  'base':         'https://basescan.org',
  'arbitrum':     'https://arbiscan.io',
  'polygon':      'https://polygonscan.com',
  'avalanche':    'https://snowtrace.io',
  'op':           'https://optimistic.etherscan.io',
  'unichain':     'https://uniscan.xyz',
}

function ReceiptModal({ item, onClose, ownAddress }: { item: ActivityItem; onClose: () => void; ownAddress?: string }) {
  const C   = useNanTheme()
  const isIn = item.sign === '+'
  const txUrl = item.txHash
    ? `${EXPLORER[(item.chain ?? 'arc').toLowerCase()] ?? EXPLORER['arc']}/tx/${item.txHash}`
    : null

  const receiptData = {
    amount: item.amount, sign: item.sign as '+' | '-' | '',
    description: item.description, status: item.status,
    timestamp: item.timestamp, chain: item.chain,
    counterparty: item.counterparty,
    // If we sent: ownAddress is the sender, counterparty is the receiver.
    // If we received: counterparty is the sender, ownAddress is the receiver.
    sender: item.sign === '-' ? ownAddress : item.counterparty,
    receiver: item.sign === '-' ? undefined : ownAddress,
    txHash: item.txHash, id: item.id, converted: item.converted,
  }
  const receiptKey = JSON.stringify(receiptData)
  useEffect(() => { warmReceipt(JSON.parse(receiptKey) as typeof receiptData) }, [receiptKey])
  function handleDownload() { void downloadReceipt(receiptData) }
  async function handleShare() { await shareReceipt(receiptData) }


  const rows: { label: string; value: string; mono?: boolean }[] = [
    { label: 'Date',        value: new Date(item.timestamp).toLocaleString('en') },
    { label: 'Type',        value: item.type },
    { label: 'Description', value: item.description },
    { label: 'Amount',      value: `${item.sign}${item.amount} USDC`, mono: true },
    { label: 'Status',      value: item.status },
    ...(item.counterparty ? [{ label: 'Counterparty', value: item.counterparty, mono: true }] : []),
    ...(item.chain ? [{ label: 'Network', value: item.chain }] : []),
    ...(item.txHash ? [{ label: 'Tx Hash', value: item.txHash, mono: true }] : []),
  ]

  return (
    <>
      {/* Backdrop */}
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(6px)', WebkitBackdropFilter: 'blur(6px)' }} />
      {/* Sheet */}
      <div style={{
        position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 210,
        background: C.surf,
        borderRadius: '20px 20px 0 0',
        border: `1px solid ${C.bdr}`,
        boxShadow: '0 -16px 64px rgba(0,0,0,0.4)',
        maxHeight: '90dvh', overflow: 'hidden', display: 'flex', flexDirection: 'column',
        fontFamily: "'DM Sans', -apple-system, sans-serif",
      }}>
        {/* Handle */}
        <div style={{ width: 36, height: 4, borderRadius: 2, background: C.bdr, margin: '12px auto 0', flexShrink: 0 }} />

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px 12px', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: isIn ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <FileText size={16} color={isIn ? '#10B981' : '#EF4444'} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: C.text }}>Payment Receipt</div>
              <div style={{ fontSize: 11, color: C.t3 }}>Nαn · {new Date(item.timestamp).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
            </div>
          </div>
          <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: 8, background: C.surf2, border: `1px solid ${C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <XIcon size={14} color={C.t2} />
          </button>
        </div>

        {/* Amount hero */}
        <div style={{ textAlign: 'center', padding: '8px 20px 16px', borderBottom: `1px solid ${C.bdr}`, flexShrink: 0 }}>
          <div style={{ fontSize: 36, fontWeight: 600, color: isIn ? '#10B981' : '#EF4444', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.03em' }}>
            {item.sign}{item.amount} USDC
          </div>
          <div style={{ fontSize: 13, color: C.t3, marginTop: 4 }}>{item.description}</div>
        </div>

        {/* Details */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', scrollbarWidth: 'none' }}>
          {rows.map(({ label, value, mono }, i) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '8px 0', borderBottom: i < rows.length - 1 ? `1px solid ${C.bdr}` : 'none', gap: 12 }}>
              <span style={{ fontSize: 12, color: C.t3, flexShrink: 0, paddingTop: 1 }}>{label}</span>
              {label === 'Tx Hash' ? (
                <button onClick={() => { void copyText(value, 'Transaction hash copied') }} aria-label="Copy transaction hash"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 36, padding: '0 10px', borderRadius: 18, border: 'none', cursor: 'pointer', background: 'rgba(18,89,245,0.08)', color: 'var(--nan-blue)', fontSize: 12, fontWeight: 600, fontFamily: 'var(--nan-mono)' }}>
                  {shortHash(value)} <Copy size={14} />
                </button>
              ) : (
                <span style={{ fontSize: 12, fontWeight: 600, color: C.text, textAlign: 'right', wordBreak: 'break-all', fontFamily: mono ? "'JetBrains Mono', 'SF Mono', Menlo, monospace" : 'inherit' }}>{value}</span>
              )}
            </div>
          ))}

          {/* Explorer link */}
          {txUrl && (
            <a href={txUrl} target="_blank" rel="noreferrer" style={{
              display: 'flex', alignItems: 'center', gap: 6, marginTop: 12,
              padding: '10px 14px', borderRadius: 10,
              background: 'rgba(18,89,245,0.07)', border: '1px solid rgba(18,89,245,0.15)',
              color: 'var(--nan-blue)', fontSize: 12, fontWeight: 600, textDecoration: 'none',
            }}>
              <ExternalLink size={13} /> View on Explorer
            </a>
          )}
        </div>

        {/* Actions */}
        <div style={{ padding: '12px 20px 20px', display: 'flex', gap: 10, flexShrink: 0, borderTop: `1px solid ${C.bdr}` }}>
          <button onClick={handleDownload} style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
            padding: '13px', borderRadius: 12,
            background: 'var(--nan-blue)', border: 'none', color: '#fff',
            fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: "'DM Sans', sans-serif",
            boxShadow: '0 4px 16px rgba(18,89,245,0.28)',
          }}>
            <Download size={15} /> Download
          </button>
          <button onClick={() => { void handleShare() }} style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
            padding: '13px', borderRadius: 12,
            background: C.surf2, border: `1px solid ${C.bdr}`, color: C.text,
            fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: "'DM Sans', sans-serif",
          }}>
            <Share2 size={15} /> Share
          </button>
          <button onClick={() => { void printReceipt(receiptData) }} style={{
            flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7,
            padding: '13px', borderRadius: 12,
            background: C.surf2, border: `1px solid ${C.bdr}`, color: C.text,
            fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: "'DM Sans', sans-serif",
          }}>
            <Printer size={15} /> Print
          </button>
        </div>
      </div>
    </>
  )
}

type FilterId = 'all' | 'sent' | 'received' | 'purchase' | 'bridge'

const FILTERS: { id: FilterId; label: string }[] = [
  { id: 'all',      label: 'All' },
  { id: 'sent',     label: 'Sent' },
  { id: 'received', label: 'Received' },
  { id: 'bridge',   label: 'Bridge' },
  { id: 'purchase', label: 'Purchases' },
]

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
/** "Dec 22nd, 20:41" */
const stamp = (d: Date) => `${d.toLocaleDateString('en', { month: 'short' })} ${ordinal(d.getDate())}, ${d.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false })}`
const money = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

type Kind = 'ok' | 'wait' | 'fail'
const kindOf = (status: string): Kind => (['confirmed', 'completed'].includes(status) ? 'ok' : ['pending', 'payment_protected'].includes(status) ? 'wait' : 'fail')

/** One simple line: a round icon, what it was and when, the amount, and its state. */
function Row({ item, onOpen, last }: { item: ActivityItem; onOpen: () => void; last: boolean }) {
  const C = useNanTheme()
  const inc = item.sign === '+'
  const k = kindOf(item.status)
  const swapLike = item.type === 'bridge' || item.type === 'swap'
  const Icon = item.agentInitiated ? Bot : swapLike ? ArrowLeftRight : item.type === 'purchase' || item.type === 'agent_purchase' ? ShoppingBag : inc ? ArrowDownLeft : ArrowUpRight
  const tone = swapLike || item.agentInitiated ? BLUE : inc ? GREEN : RED
  const chip = k === 'ok' ? { t: 'Successful', c: GREEN } : k === 'wait' ? { t: 'Pending', c: GOLD } : { t: 'Failed', c: RED }
  const title = item.description || (inc ? 'Received' : 'Sent')
  return (
    <button onClick={onOpen} aria-label={`${title}, ${item.sign}${item.amount} USDC, ${chip.t}. Open receipt`}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', background: 'none', border: 'none', borderBottom: last ? 'none' : `1px solid ${C.bdr}`, cursor: 'pointer', textAlign: 'left', fontFamily: F }}>
      <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, flexShrink: 0, background: C.surf2, color: tone, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={17} strokeWidth={2.2} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14.5, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        <span style={{ display: 'block', fontSize: 12.5, color: C.t2, marginTop: 1, fontVariantNumeric: 'tabular-nums' }}>{stamp(new Date(item.timestamp))}</span>
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3, flexShrink: 0 }}>
        <span style={{ fontSize: 14.5, fontWeight: 600, color: inc ? GREEN : C.text, fontVariantNumeric: 'tabular-nums', textDecoration: k === 'fail' ? 'line-through' : 'none' }}>{item.sign}{item.amount} USDC</span>
        <span style={{ fontSize: 11, fontWeight: 600, color: chip.c, background: C.surf2, borderRadius: 6, padding: '1px 7px' }}>{chip.t}</span>
      </span>
    </button>
  )
}

export function ActivityPage() {
  const C = useNanTheme()
  const { activity: walletActivity, auth } = useAppStore()
  // In the business workspace this page lists the business account's own activity, never the personal wallet's.
  const businessItems = useBusinessActivity()
  // Only the person's own entries: what the Agent Wallet did and what the business did live in their own spaces.
  const activity = businessItems ?? onlyActivity(walletActivity, 'personal')
  const { address: wagmiAddress } = useAccount()
  const address = wagmiAddress ?? (auth?.circleWalletAddress as `0x${string}` | undefined)
  const [activeFilter, setActiveFilter] = useState<FilterId>('all')
  const [search, setSearch] = useState('')
  const [searching, setSearching] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [receiptItem, setReceiptItem] = useState<ActivityItem | null>(null)

  // Trigger an immediate re-poll from the global watcher (no local async state)
  function handleRefresh() {
    setRefreshing(true)
    forceActivityRefresh()
    setTimeout(() => setRefreshing(false), 2000)
  }

  // Each account keeps its own history. The personal wallet's list never holds what the Agent Wallet did, and the business list is its own.
  const mainActivity = [...activity]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())

  const filtered = mainActivity.filter(item => {
    if (activeFilter === 'sent')     return item.type === 'sent'
    if (activeFilter === 'received') return item.type === 'received'
    if (activeFilter === 'bridge')   return item.type === 'bridge'
    if (activeFilter === 'purchase') return item.type === 'purchase'
    return true
  }).filter(item => {
    if (!search) return true
    const q = search.toLowerCase()
    return item.description?.toLowerCase().includes(q) || item.counterparty?.toLowerCase().includes(q) || item.txHash?.toLowerCase().includes(q)
  })

  // One block per month with what came in and went out.
  const months: { key: string; label: string; rows: ActivityItem[]; inn: number; out: number }[] = []
  for (const item of filtered) {
    const d = new Date(item.timestamp)
    const key = `${d.getFullYear()}-${d.getMonth()}`
    let m = months.find(x => x.key === key)
    if (!m) { m = { key, label: d.toLocaleDateString('en', { month: 'short', year: 'numeric' }), rows: [], inn: 0, out: 0 }; months.push(m) }
    m.rows.push(item)
    const amt = Math.abs(Number(item.amount)) || 0
    if (kindOf(item.status) === 'ok' && item.type !== 'bridge' && item.type !== 'swap') { if (item.sign === '+') m.inn += amt; else m.out += amt }
  }

  return (
    <div style={{ width: '100%', minHeight: '100%', fontFamily: F, paddingBottom: 16 }}>
      {receiptItem && <ReceiptModal item={receiptItem} onClose={() => setReceiptItem(null)} ownAddress={address} />}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: C.text, margin: 0 }}>Transactions</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => { setSearching(v => !v); if (searching) setSearch('') }} aria-label="Search" style={{ width: 38, height: 38, borderRadius: 19, border: 'none', background: C.surf2, color: C.t2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><Search size={16} /></button>
          <button onClick={handleRefresh} disabled={refreshing} aria-label="Refresh" style={{ width: 38, height: 38, borderRadius: 19, border: 'none', background: C.surf2, color: C.t2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: refreshing ? 'default' : 'pointer', opacity: refreshing ? 0.6 : 1 }}>
            <RefreshCw size={15} style={{ animation: refreshing ? 'nan-spin 0.8s linear infinite' : 'none' }} />
          </button>
        </div>
      </div>

      {searching && (
        <input autoFocus value={search} onChange={e => setSearch(e.target.value)} placeholder="Search" aria-label="Search transactions"
          style={{ width: '100%', boxSizing: 'border-box', height: 42, padding: '0 14px', marginBottom: 10, background: C.surf2, border: 'none', borderRadius: 12, fontSize: 14.5, fontFamily: F, color: C.text, outline: 'none' }} />
      )}

      <div style={{ display: 'flex', gap: 6, marginBottom: 12, overflowX: 'auto', scrollbarWidth: 'none' }}>
        {FILTERS.map(f => (
          <button key={f.id} onClick={() => setActiveFilter(f.id)} style={{
            height: 32, padding: '0 14px', borderRadius: 16, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0, border: 'none',
            background: activeFilter === f.id ? BLUE : C.surf2, color: activeFilter === f.id ? '#fff' : C.t2,
          }}>{f.label}</button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 20px', fontSize: 14, color: C.t2 }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 4 }}>{refreshing ? 'Syncing…' : 'No transactions'}</div>
          {!address ? 'Connect a wallet to see your history' : search ? `No results for "${search}"` : ''}
        </div>
      ) : months.map(m => (
        <section key={m.key} style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: '12px 16px 4px', marginBottom: 12 }}>
          <div style={{ fontSize: 16, fontWeight: 600, color: C.text, letterSpacing: '-0.01em' }}>{m.label}</div>
          <div style={{ display: 'flex', gap: 14, fontSize: 12.5, color: C.t2, margin: '2px 0 4px', fontVariantNumeric: 'tabular-nums' }}>
            <span>In: <b style={{ color: C.text, fontWeight: 600 }}>${money(m.inn)}</b></span>
            <span>Out: <b style={{ color: C.text, fontWeight: 600 }}>${money(m.out)}</b></span>
          </div>
          {m.rows.map((item, i) => <Row key={item.id} item={item} last={i === m.rows.length - 1} onOpen={() => setReceiptItem(item)} />)}
        </section>
      ))}
    </div>
  )
}
