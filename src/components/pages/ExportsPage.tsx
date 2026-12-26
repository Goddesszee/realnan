import React, { useState, useMemo } from 'react'
import {
  Download, FileText, FileJson, Calendar, ChevronDown,
  ArrowUpRight, ArrowDownLeft, Bot, ArrowLeftRight,
  ShoppingBag, Repeat, Wallet, CheckCircle2, X, LayoutTemplate,
} from 'lucide-react'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useAppStore } from '../../store/appStore'
import { useStatementAccounts } from '../../hooks/useStatementAccounts'
import { useWorkspace } from '../../hooks/useWorkspace'
import { BANK_TITLES } from '../../hooks/useProximAccounts'
import { toast } from 'sonner'
import { saveFile, shareFile } from '../../lib/files'
import { buildStatementPdf } from '../../lib/statement-pdf'
import { buildStatementData, type StatementRecord } from '../../lib/statement-data'

const F    = "'DM Sans', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"

// ── helpers ────────────────────────────────────────────────────────────────────

type Period = 'today' | 'week' | 'month' | '3months' | 'year' | 'all' | 'custom'
type Source = 'all' | 'wallet' | 'agent' | 'bridge' | 'swap' | 'recurring' | 'gateway'

function periodLabel(p: Period) {
  return {
    today:    'Today',
    week:     'This week',
    month:    'This month',
    '3months':'Last 3 months',
    year:     'This year',
    all:      'All time',
    custom:   'Custom range',
  }[p]
}

function startOf(p: Period, customFrom?: string): Date {
  const now = new Date()
  if (p === 'today')   { const d = new Date(now); d.setHours(0,0,0,0); return d }
  if (p === 'week')    { const d = new Date(now); d.setDate(d.getDate() - 7); return d }
  if (p === 'month')   { return new Date(now.getFullYear(), now.getMonth(), 1) }
  if (p === '3months') { return new Date(now.getFullYear(), now.getMonth() - 3, 1) }
  if (p === 'year')    { return new Date(now.getFullYear(), 0, 1) }
  if (p === 'custom' && customFrom) return new Date(customFrom)
  return new Date(0) // all
}

function endOf(p: Period, customTo?: string): Date {
  if (p === 'custom' && customTo) {
    const d = new Date(customTo); d.setHours(23,59,59,999); return d
  }
  return new Date()
}

function fmtDate(d: Date | string) {
  return new Date(d).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function escCsv(v: unknown): string {
  const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? v.toString() : ''
  if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`
  return s
}

// ── Unified record type for export ────────────────────────────────────────────

interface ExportRecord {
  date: string
  source: string
  type: string
  description: string
  amount: string
  sign: '+' | '-' | ''
  status: string
  counterparty: string
  txHash: string
  chain: string
  agentInitiated: string
  serviceName: string
  currency: string
  /** The amount in the account's own currency (USDC for the wallet), for the PDF statement. Not part of the CSV. */
  native?: { code: string; amount: number }
}

const CSV_HEADERS: (keyof ExportRecord)[] = [
  'date', 'source', 'type', 'description', 'amount', 'sign',
  'status', 'counterparty', 'txHash', 'chain', 'agentInitiated', 'serviceName', 'currency',
]

// ── Summary card ───────────────────────────────────────────────────────────────
function SummaryCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  const C = useNanTheme()
  return (
    <div style={{
      background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14,
      padding: '12px 10px', minWidth: 0,
    }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 600, color: color ?? C.text, fontFamily: MONO, letterSpacing: '-0.03em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: C.t3, marginTop: 3 }}>{sub}</div>}
    </div>
  )
}

// ── Row ────────────────────────────────────────────────────────────────────────
function RecordRow({ rec, last }: { rec: ExportRecord; last: boolean }) {
  const C = useNanTheme()
  const isIn = rec.sign === '+'
  const color = isIn ? '#10B981' : rec.sign === '-' ? '#EF4444' : C.t2

  let RowIcon = ArrowUpRight
  if (rec.type === 'received') RowIcon = ArrowDownLeft
  else if (rec.type === 'bridge') RowIcon = ArrowLeftRight
  else if (rec.type === 'purchase' || rec.type === 'agent_purchase') RowIcon = ShoppingBag
  else if (rec.agentInitiated === 'yes') RowIcon = Bot
  else if (rec.source === 'Agent Wallet') RowIcon = Wallet
  else if (rec.source === 'Recurring') RowIcon = Repeat

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '11px 16px',
      borderBottom: last ? 'none' : `1px solid ${C.bdr}`,
    }}>
      <div style={{
        width: 34, height: 34, borderRadius: 9, flexShrink: 0,
        background: isIn ? 'rgba(16,185,129,0.08)' : rec.sign === '-' ? 'rgba(239,68,68,0.08)' : 'rgba(18,89,245,0.08)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <RowIcon size={15} color={color} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {rec.description || rec.type}
        </div>
        <div style={{ fontSize: 11, color: C.t3, marginTop: 2, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span>{rec.source}</span>
          {rec.counterparty && <span>· {rec.counterparty.length > 16 && rec.counterparty.startsWith('0x') ? `${rec.counterparty.slice(0,6)}…${rec.counterparty.slice(-4)}` : rec.counterparty}</span>}
          <span>· {new Date(rec.date).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</span>
        </div>
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color, fontFamily: MONO }}>
          {rec.sign}{rec.amount} {rec.currency}
        </div>
        <div style={{ fontSize: 10, color: rec.status === 'confirmed' || rec.status === 'complete' ? '#10B981' : C.t3, marginTop: 2 }}>
          {rec.status}
        </div>
      </div>
    </div>
  )
}

// ── Dropdown ──────────────────────────────────────────────────────────────────
function Dropdown<T extends string>({
  value, options, onChange, label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
}) {
  const C = useNanTheme()
  const [open, setOpen] = useState(false)
  const selected = options.find(o => o.value === value)
  return (
    <div style={{ position: 'relative' }}>
      <div style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 5 }}>{label}</div>
      <button
        onClick={() => setOpen(v => !v)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '10px 12px', borderRadius: 10,
          background: C.surf, border: `1px solid ${C.bdr}`,
          color: C.text, fontSize: 13, fontWeight: 600,
          cursor: 'pointer', fontFamily: F,
        }}
      >
        {selected?.label ?? value}
        <ChevronDown size={14} color={C.t3} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
      </button>
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 50 }} />
          <div style={{
            position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 60,
            background: C.surf,
            border: `1px solid ${C.bdr}`, borderRadius: 10,
            boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
            overflow: 'hidden',
          }}>
            {options.map((o, i) => (
              <button
                key={o.value}
                onClick={() => { onChange(o.value); setOpen(false) }}
                style={{
                  width: '100%', textAlign: 'left', padding: '10px 14px',
                  background: o.value === value ? 'rgba(18,89,245,0.08)' : 'transparent',
                  border: 'none',
                  borderBottom: i < options.length - 1 ? `1px solid ${C.bdr}` : 'none',
                  color: o.value === value ? 'var(--nan-blue)' : C.text,
                  fontSize: 13, fontWeight: o.value === value ? 700 : 500,
                  cursor: 'pointer', fontFamily: F,
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                }}
              >
                {o.label}
                {o.value === value && <CheckCircle2 size={13} color="var(--nan-blue)" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export function ExportsPage() {
  const C = useNanTheme()
  const {
    activity, agentSpendLog, recurringTasks, agentWallet,
    auth, profile, mainWalletBalance, mainWalletAddress, crossChainBalances,
  } = useAppStore()

  // Each account has its own statement. Business shows only its own bank accounts; personal shows the wallet and its bank accounts.
  const { proxAddr, business, bankItems, codes, balanceOf, bizWallet, walletItems, walletBalances } = useStatementAccounts()
  const ws = useWorkspace(proxAddr)
  const [chosen, setChosen] = useState<string | null>(null)
  const accountOptions = useMemo(() => [
    { value: 'all', label: 'All accounts' },
    ...(business ? (bizWallet ? [{ value: 'wallet', label: 'Business wallet (USDC and EURC)' }] : []) : [{ value: 'wallet', label: 'Wallet (USDC)' }]),
    ...codes.map(c => ({ value: c, label: `${BANK_TITLES[c] ?? c} account (${c})` })),
  ], [business, codes, bizWallet])
  const defaultAccount = business ? (codes[0] ?? (bizWallet ? 'wallet' : 'all')) : 'wallet'
  // A choice that is not in this workspace's list (after switching account) falls back to the default.
  const account = chosen && accountOptions.some(o => o.value === chosen) ? chosen : defaultAccount
  const accountLabel = accountOptions.find(o => o.value === account)?.label ?? account
  const isBank = account !== 'all' && account !== 'wallet'
  const currency = account === 'all' ? 'USD' : account === 'wallet' ? 'USDC' : account
  const [period,    setPeriod]    = useState<Period>('month')
  const [source,    setSource]    = useState<Source>('all')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo,   setCustomTo]   = useState('')
  const [downloaded, setDownloaded] = useState<'csv' | 'json' | 'statement' | null>(null)
  // The wallet's own sources only apply when the wallet is the account being printed.
  const effectiveSource: Source = account === 'wallet' ? source : 'all'

  const from = useMemo(() => startOf(period, customFrom), [period, customFrom])
  const to   = useMemo(() => endOf(period, customTo),     [period, customTo])

  // ── Build unified records ────────────────────────────────────────────────────
  const allRecords = useMemo((): ExportRecord[] => {
    const out: ExportRecord[] = []

    // 1. Bank accounts of the open workspace (in the account's own currency, or in dollars for the combined view)
    if (account === 'all' || isBank) {
      for (const a of bankItems) {
        if (isBank && a.fiat?.code !== account) continue
        out.push({
          date:           new Date(a.timestamp).toISOString(),
          source:         business ? 'Business account' : 'Bank account',
          type:           a.type,
          description:    a.description,
          amount:         isBank ? String(a.fiat?.amount ?? 0) : a.amount.toFixed(2),
          sign:           a.sign,
          status:         a.status,
          counterparty:   a.counterparty ?? '',
          txHash:         '',
          chain:          a.chain ?? '',
          agentInitiated: 'no',
          serviceName:    '',
          currency:       isBank ? account : 'USD',
          native:         a.fiat ? { code: a.fiat.code, amount: a.fiat.amount } : undefined,
        })
      }
    }

    // 1a. The business wallet's own payments (USDC and EURC on Arc).
    if (business && (account === 'all' || account === 'wallet')) {
      for (const a of walletItems) {
        out.push({
          date: new Date(a.timestamp).toISOString(), source: 'Business wallet', type: a.type, description: a.description,
          amount: a.amount.toFixed(account === 'all' ? 2 : 6), sign: a.sign, status: a.status, counterparty: a.counterparty ?? '',
          txHash: a.txHash ?? '', chain: a.chain ?? 'Arc', agentInitiated: 'no', serviceName: '',
          currency: a.token ?? 'USDC', native: { code: a.token ?? 'USDC', amount: a.amount },
        })
      }
    }

    // Business and single bank-account statements stop here: the wallet, agent wallet and personal schedules are not part of them.
    if (business || isBank) return out

    // 1b. Main wallet activity
    for (const a of activity) {
      out.push({
        date:           new Date(a.timestamp).toISOString(),
        source:         a.agentInitiated ? 'Agent (Main Wallet)' : 'Main Wallet',
        type:           a.type,
        description:    a.description,
        amount:         String(a.fiat ? a.fiat.amount : a.amount),
        sign:           a.sign,
        status:         a.status,
        counterparty:   a.counterparty ?? '',
        txHash:         a.txHash ?? '',
        chain:          a.chain ?? 'Arc',
        agentInitiated: a.agentInitiated ? 'yes' : 'no',
        serviceName:    '',
        currency:       'USDC',
        native:         { code: 'USDC', amount: a.amount },
      })
    }

    // 2. Agent wallet spend log
    for (const e of agentSpendLog) {
      out.push({
        date:           e.timestamp,
        source:         'Agent Wallet',
        type:           'agent_purchase',
        description:    e.service_name,
        amount:         String(e.amount_usdc),
        sign:           '-',
        status:         e.paid ? 'confirmed' : 'pending',
        counterparty:   e.service_id,
        txHash:         e.txId ?? '',
        chain:          'Arc',
        agentInitiated: 'yes',
        serviceName:    e.service_name,
        currency:       'USDC',
      })
    }

    // 3. Recurring payment runs (completed runs with tx hashes)
    for (const t of recurringTasks) {
      if (t.lastTxHash && t.lastRun) {
        out.push({
          date:           new Date(t.lastRun).toISOString(),
          source:         'Recurring',
          type:           'sent',
          description:    t.name || `Recurring to ${t.recipient}`,
          amount:         t.amount,
          sign:           '-',
          status:         'confirmed',
          counterparty:   t.recipient,
          txHash:         t.lastTxHash,
          chain:          'Arc',
          agentInitiated: 'no',
          serviceName:    '',
          currency:       'USDC',
          native:         { code: 'USDC', amount: parseFloat(t.amount) || 0 },
        })
      }
    }

    // 4. Agent wallet top-level balance record (metadata only — no movement record)
    if (agentWallet.provisioned && agentWallet.address) {
      out.push({
        date:           agentWallet.lastRefreshed ?? new Date().toISOString(),
        source:         'Agent Wallet',
        type:           'balance_snapshot',
        description:    `Agent wallet balance snapshot (${agentWallet.address.slice(0,8)}…)`,
        amount:         agentWallet.balance_usdc,
        sign:           '',
        status:         agentWallet.walletState ?? 'LIVE',
        counterparty:   agentWallet.address,
        txHash:         '',
        chain:          agentWallet.blockchain ?? 'Arc',
        agentInitiated: 'yes',
        serviceName:    '',
        currency:       'USDC',
      })
    }

    return out
  }, [activity, agentSpendLog, recurringTasks, agentWallet, bankItems, walletItems, account, isBank, business])

  // ── Filter ──────────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    return allRecords.filter(r => {
      const d = new Date(r.date)
      if (d < from || d > to) return false
      if (effectiveSource === 'all') return true
      if (effectiveSource === 'wallet')    return r.source === 'Main Wallet' || r.source === 'Agent (Main Wallet)'
      if (effectiveSource === 'agent')     return r.source === 'Agent Wallet'
      if (effectiveSource === 'bridge')    return r.type === 'bridge'
      if (effectiveSource === 'swap')      return r.type === 'swap'
      if (effectiveSource === 'recurring') return r.source === 'Recurring'
      if (effectiveSource === 'gateway')   return r.type === 'gateway'
      return true
    }).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  }, [allRecords, from, to, effectiveSource])

  // ── Summary ─────────────────────────────────────────────────────────────────
  const totalIn  = filtered.filter(r => r.sign === '+').reduce((s, r) => s + parseFloat(r.amount || '0'), 0)
  const totalOut = filtered.filter(r => r.sign === '-').reduce((s, r) => s + parseFloat(r.amount || '0'), 0)
  const net = totalIn - totalOut

  // ── Export ──────────────────────────────────────────────────────────────────
  function getFilename(ext: string) {
    const label = period === 'custom'
      ? `${customFrom}_to_${customTo}`
      : period
    return `nan-export-${account}-${label}-${effectiveSource}.${ext}`
  }

  // CSV and JSON are plain text, so a normal browser download works everywhere.
  function triggerDownload(content: string, filename: string, type: 'text/csv' | 'application/json') {
    saveFile(new Blob([content], { type }), filename)
  }

  function downloadCsv() {
    const header = CSV_HEADERS.join(',')
    const rows   = filtered.map(r => CSV_HEADERS.map(k => escCsv(r[k])).join(','))
    const csv    = [header, ...rows].join('\n')
    triggerDownload(csv, getFilename('csv'), 'text/csv')
    setDownloaded('csv')
    setTimeout(() => setDownloaded(null), 2500)
  }

  function downloadJson() {
    const json = JSON.stringify({ exportedAt: new Date().toISOString(), period, source, from: from.toISOString(), to: to.toISOString(), count: filtered.length, records: filtered }, null, 2)
    triggerDownload(json, getFilename('json'), 'application/json')
    setDownloaded('json')
    setTimeout(() => setDownloaded(null), 2500)
  }

  async function shareExport() {
    try {
      await shareFile(buildStatementBlob(), statementFilename(), 'Nαn statement')
    } catch {
      toast.error('Could not share the statement. Please try again.')
    }
  }

  // ── PDF statement ───────────────────────────────────────────────────────────
  // A statement covers whole accounts, so it ignores the Source filter: every settled record of each account in the period, nothing left out.
  // Each account closes on the balance it held at the end of the period (today's balance, less anything that happened after).
  const kind = business ? 'business' as const : 'personal' as const
  const short = (v: string) => v.startsWith('0x') && v.length > 18 ? `${v.slice(0, 8)}…${v.slice(-6)}` : v
  const walletAddr = mainWalletAddress || auth?.walletAddress || auth?.circleWalletAddress || null
  const current: Record<string, number | undefined> = {}
  if (!business && (account === 'all' || account === 'wallet')) current.USDC = mainWalletBalance ? parseFloat(mainWalletBalance) : undefined
  if (business && bizWallet && (account === 'all' || account === 'wallet')) { current.USDC = walletBalances.USDC; current.EURC = walletBalances.EURC }
  for (const c of codes) if (account === 'all' || account === c) current[c] = balanceOf(c)
  const statementRecords: StatementRecord[] = allRecords.filter(r => r.source !== 'Agent Wallet').map(r => ({
    date: r.date, currency: r.native?.code ?? r.currency, sign: r.sign, amount: r.native ? r.native.amount : parseFloat(r.amount) || 0,
    description: r.description || r.type.replace(/_/g, ' '), ref: r.txHash ? short(r.txHash) : '', counterparty: r.counterparty ? short(r.counterparty) : '', status: r.status,
  }))
  // "All time" starts at the first record, not at 1970.
  const stmtFrom = period === 'all' && statementRecords.length ? new Date(Math.min(...statementRecords.map(r => new Date(r.date).getTime()))) : from
  const statement = buildStatementData(statementRecords, stmtFrom, to, current)
  const canStatement = statement.accounts.length > 0

  function buildStatementBlob(): Blob {
    const generatedAt = new Date()
    const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    const email = auth?.email || null
    const displayName = profile?.displayName?.trim() || null

    let balances: { label: string; detail: string; value: string }[] | undefined
    if (!business && (account === 'wallet' || account === 'all')) {
      const agentBal    = parseFloat(agentWallet.balance_usdc || '0')
      const gatewayBal  = parseFloat(crossChainBalances['Gateway'] ?? crossChainBalances['gateway'] ?? '0')
      const otherChains = Object.entries(crossChainBalances)
        .filter(([name]) => !name.toLowerCase().includes('arc') && !name.toLowerCase().includes('gateway'))
        .filter(([, v]) => parseFloat(v) > 0)
      balances = [
        { label: 'Agent Wallet', detail: agentWallet.provisioned ? (agentWallet.address ? short(agentWallet.address) : 'Live') : 'Not provisioned', value: `${agentBal.toFixed(2)} USDC` },
        { label: 'Gateway (Unified)', detail: 'Circle Gateway', value: `${gatewayBal.toFixed(2)} USDC` },
        ...otherChains.map(([name, bal]) => ({ label: name, detail: 'Cross-chain USDC', value: `${parseFloat(bal).toFixed(2)} USDC` })),
      ]
    }
    const personalDetails = [
      ...(email ? [{ label: 'Email', value: email }] : []),
      ...(walletAddr && (account === 'wallet' || account === 'all') ? [{ label: 'Wallet address (Arc)', value: walletAddr }] : []),
    ]
    const businessDetails = [
      { label: 'Account type', value: 'Nαn Business account' },
      ...(bizWallet && (account === 'wallet' || account === 'all') ? [{ label: 'Business wallet address (Arc)', value: bizWallet }] : []),
      ...(email ? [{ label: 'Contact email', value: email }] : []),
    ]
    return buildStatementPdf({
      kind,
      accountName: business ? (ws.info.businessName || 'Business account') : (displayName ?? (walletAddr ? short(walletAddr) : 'Nαn account holder')),
      details: business ? businessDetails : personalDetails,
      dateRange: `${fmt(stmtFrom)} to ${fmt(to)}`,
      statementId: `NAN-${generatedAt.getTime().toString(36).toUpperCase()}`,
      generatedAt,
      accounts: statement.accounts,
      rows: statement.rows,
      balances,
      omitted: statement.unknown,
    })
  }

  function statementFilename() {
    const label = period === 'custom' ? `${customFrom}_to_${customTo}` : period
    return `nan-${kind}-statement-${account}-${label}.pdf`
  }

  function downloadStatement() {
    try {
      saveFile(buildStatementBlob(), statementFilename())
      setDownloaded('statement')
      setTimeout(() => setDownloaded(null), 2500)
    } catch {
      toast.error('Could not create the statement. Please try again.')
    }
  }

  const PERIOD_OPTIONS: { value: Period; label: string }[] = [
    { value: 'today',    label: 'Today' },
    { value: 'week',     label: 'This week' },
    { value: 'month',    label: 'This month' },
    { value: '3months',  label: 'Last 3 months' },
    { value: 'year',     label: 'This year' },
    { value: 'all',      label: 'All time' },
    { value: 'custom',   label: 'Custom range…' },
  ]

  const SOURCE_OPTIONS: { value: Source; label: string }[] = [
    { value: 'all',       label: 'All sources' },
    { value: 'wallet',    label: 'Main Wallet' },
    { value: 'agent',     label: 'Agent Wallet' },
    { value: 'bridge',    label: 'Bridge' },
    { value: 'swap',      label: 'Swap' },
    { value: 'recurring', label: 'Recurring Payments' },
    { value: 'gateway',   label: 'Gateway' },
  ]

  return (
    <div style={{ maxWidth: 600, margin: '0 auto', padding: '0 0 100px', fontFamily: F }}>

      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 24, fontWeight: 600, color: C.text, letterSpacing: '-0.03em', margin: '0 0 4px' }}>
          Generate Statement
        </h1>
      </div>

      {/* Filters */}
      <div style={{
        background: C.surf, border: `1px solid ${C.bdr}`,
        borderRadius: 16, padding: '16px 16px 18px',
        marginBottom: 16,
      }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
 <Dropdown<string>  label="Account" value={account} options={accountOptions} onChange={setChosen} />
          <Dropdown<Period>  label="Period" value={period} options={PERIOD_OPTIONS} onChange={setPeriod} />
          {account === 'wallet' && !business && <Dropdown<Source>  label="Source" value={source} options={SOURCE_OPTIONS} onChange={setSource} />}
        </div>

        {/* Custom date range */}
        {period === 'custom' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 12 }}>
            {(['From', 'To'] as const).map((lbl, i) => (
              <div key={lbl}>
                <div style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 5 }}>{lbl}</div>
                <input
                  type="date"
                  value={i === 0 ? customFrom : customTo}
                  onChange={e => i === 0 ? setCustomFrom(e.target.value) : setCustomTo(e.target.value)}
                  style={{
                    width: '100%', padding: '10px 12px', borderRadius: 10,
                    background: C.surf2, border: `1px solid ${C.bdr}`,
                    color: C.text, fontSize: 13, fontFamily: F, outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Summary cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10, marginBottom: 16 }}>
        <SummaryCard label="Total In"  value={`+${totalIn.toFixed(2)}`}  sub={`${currency} received`} color="#10B981" />
        <SummaryCard label="Total Out" value={`-${totalOut.toFixed(2)}`} sub={`${currency} sent`} color="#EF4444" />
        <SummaryCard label="Net"       value={`${net >= 0 ? '+' : ''}${net.toFixed(2)}`} sub="Net flow" color={net >= 0 ? '#10B981' : '#EF4444'} />
      </div>

      {/* Download buttons */}
      <div style={{
        background: C.surf, border: `1px solid ${C.bdr}`,
        borderRadius: 16, padding: '14px 16px',
        marginBottom: 16,
      }}>
        {/* Record count label */}
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>
            {filtered.length} record{filtered.length !== 1 ? 's' : ''}
          </div>
          <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>
            {accountLabel} · {periodLabel(period)}{account === 'wallet' ? ` · ${SOURCE_OPTIONS.find(o => o.value === source)?.label}` : ''}
          </div>
        </div>
        {/* Buttons — 2-per-row grid so they never overflow on mobile */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <button
            onClick={downloadCsv}
            disabled={filtered.length === 0}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '11px 12px', borderRadius: 10,
              background: downloaded === 'csv' ? '#10B981' : 'var(--nan-blue)',
              border: 'none', color: '#fff',
              fontSize: 13, fontWeight: 600, cursor: filtered.length === 0 ? 'not-allowed' : 'pointer',
              opacity: filtered.length === 0 ? 0.5 : 1,
              fontFamily: F, transition: 'background 0.2s',
            }}
          >
            {downloaded === 'csv' ? <CheckCircle2 size={14} /> : <FileText size={14} />}
            {downloaded === 'csv' ? 'Downloaded!' : 'CSV'}
          </button>
          <button
            onClick={downloadJson}
            disabled={filtered.length === 0}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '11px 12px', borderRadius: 10,
              background: downloaded === 'json' ? '#10B981' : C.surf2,
              border: `1px solid ${downloaded === 'json' ? '#10B981' : C.bdr}`,
              color: downloaded === 'json' ? '#fff' : C.text,
              fontSize: 13, fontWeight: 600, cursor: filtered.length === 0 ? 'not-allowed' : 'pointer',
              opacity: filtered.length === 0 ? 0.5 : 1,
              fontFamily: F, transition: 'all 0.2s',
            }}
          >
            {downloaded === 'json' ? <CheckCircle2 size={14} /> : <FileJson size={14} />}
            {downloaded === 'json' ? 'Downloaded!' : 'JSON'}
          </button>
          <button
            onClick={downloadStatement}
            disabled={!canStatement}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '11px 12px', borderRadius: 10,
              background: downloaded === 'statement' ? '#10B981' : C.surf2,
              border: `1px solid ${downloaded === 'statement' ? '#10B981' : C.bdr}`,
              color: downloaded === 'statement' ? '#fff' : C.text,
              fontSize: 13, fontWeight: 600, cursor: !canStatement ? 'not-allowed' : 'pointer',
              opacity: !canStatement ? 0.5 : 1,
              fontFamily: F, transition: 'all 0.2s',
            }}
          >
            {downloaded === 'statement' ? <CheckCircle2 size={14} /> : <LayoutTemplate size={14} />}
            {downloaded === 'statement' ? 'Downloaded!' : business ? 'Business Statement' : 'Account Statement'}
          </button>
          <button
            onClick={() => { void shareExport() }}
            disabled={!canStatement}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '11px 12px', borderRadius: 10,
              background: C.surf2, border: `1px solid ${C.bdr}`,
              color: C.t2, fontSize: 13, fontWeight: 600,
              cursor: canStatement ? 'pointer' : 'not-allowed', opacity: canStatement ? 1 : 0.5, fontFamily: F,
            }}
          >
            <Download size={14} />
            Share
          </button>
        </div>
        {!canStatement && (
          <div style={{ fontSize: 11, color: C.t3, marginTop: 10, lineHeight: 1.5 }}>
            The balance for this account is still loading. Try again in a moment.
          </div>
        )}
        {canStatement && account === 'wallet' && source !== 'all' && (
          <div style={{ fontSize: 11, color: C.t3, marginTop: 10, lineHeight: 1.5 }}>
            The PDF statement always includes every source, so its balances add up.
          </div>
        )}
      </div>

      {/* Records list */}
      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '56px 20px', background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16 }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, background: C.surf2, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
            <Calendar size={22} color={C.t3} />
          </div>
          <div style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 5 }}>No records in this period</div>
          <div style={{ fontSize: 13, color: C.t3 }}>Try a different period or source filter.</div>
        </div>
      ) : (
        <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, overflow: 'hidden' }}>
          {/* Table header */}
          <div style={{
            display: 'grid', gridTemplateColumns: '1fr auto',
            padding: '10px 16px 8px',
            borderBottom: `1px solid ${C.bdr}`,
          }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Transaction</span>
            <span style={{ fontSize: 11, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Amount</span>
          </div>
          {filtered.map((rec, i) => (
            <RecordRow key={`${rec.date}-${i}`} rec={rec} last={i === filtered.length - 1} />
          ))}
        </div>
      )}

      {/* Period info footer */}
      {filtered.length > 0 && (
        <div style={{ marginTop: 12, padding: '10px 14px', background: C.surf2, border: `1px solid ${C.bdr}`, borderRadius: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
          <X size={12} color={C.t3} />
          <span style={{ fontSize: 11, color: C.t3 }}>
            Showing {filtered.length} records from {fmtDate(from)} to {fmtDate(to)}.
            Exported files use UTC timestamps.
          </span>
        </div>
      )}
    </div>
  )
}
