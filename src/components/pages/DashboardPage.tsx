import React, { useState, useEffect } from 'react'
import { onlyActivity } from '../../lib/scope'
import { useAccount } from 'wagmi'
import { Eye, EyeOff, ArrowUpRight, ArrowDownLeft, CreditCard, X, Copy, Check, Share2, FileText, Clock, CheckCircle2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { useAppStore, type ActivityItem } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'
import { usePortfolioBalances } from '../../hooks/usePortfolioBalances'
import { AgentRobot } from './AgentRobot'
import { askAgent } from '../agent-wallet/agent-ask'

const F    = "'DM Sans', -apple-system, sans-serif"
// The flag font comes first so flags are drawn as flags on every computer (it only covers the flag characters).
const MONO = "'Twemoji Country Flags', 'JetBrains Mono', 'SF Mono', Menlo, monospace"

type PerfPeriod = '24H' | '7D' | '1M' | '3M' | '1Y'

/** What Home already knows (the unified balance, the bank accounts, the workspace's own activity). Given, the desktop page shows it instead of the wallet alone. */
export interface DashboardData {
  loading: boolean
  /** The big figure without its symbol, the symbol, and the currency it is in (with its flag). */
  headline: string; symbol: string; code: string; flag: string
  label?: string
  subline: string | null
  /** Dollar total behind the figure, for the balance history line. */
  totalUsd: number
  /** The total for the ring in the middle of the holdings. */
  totalText: string
  strip: Array<{ id: string; label: string; flag?: string }>
  stripSel: string
  onStrip: (id: string) => void
  holdings: Array<{ label: string; flag?: string; color: string; text: string }>
  recent: ActivityItem[]
  fmtTx: (i: ActivityItem) => string
  equivTx: (i: ActivityItem) => string | null
  /** Set in the business workspace. */
  business?: { name: string }
  /** Opens Home's own Receive card, so the business receives into its own wallet. */
  onDeposit?: () => void
  /** Opens Home's History, the same screen a phone shows. */
  onSeeAll?: () => void
}

// ── tiny sparkline SVG ────────────────────────────────────────────────────────
function Sparkline({ points, color, height = 80 }: { points: number[]; color: string; height?: number }) {
  if (points.length < 2) return (
    <div style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.3)', fontFamily: F }}>
        No balance history yet.
      </span>
    </div>
  )
  const W = 560
  const H = height
  const min = Math.min(...points)
  const max = Math.max(...points)
  const range = max - min || 1
  const xs = points.map((_, i) => (i / (points.length - 1)) * W)
  const ys = points.map(v => H - ((v - min) / range) * (H * 0.8) - H * 0.1)
  const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x},${ys[i]}`).join(' ')
  const fill = `${d} L${W},${H} L0,${H} Z`
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height }} preserveAspectRatio="none">
      <defs>
        <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={fill} fill="url(#sg)" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

// ── donut chart ───────────────────────────────────────────────────────────────
/** The ring and its centre text follow the page theme: dark text on a light card, light text on a dark one. */
function Donut({ value, label, color = '#1259F5', track, labelColor, valueColor }: { value: string; label: string; color?: string; track: string; labelColor: string; valueColor: string }) {
  const R = 70
  const cx = 90
  const cy = 90
  const stroke = 18
  const circ = 2 * Math.PI * R
  return (
    <svg width={180} height={180}>
      <circle cx={cx} cy={cy} r={R} fill="none" stroke={track} strokeWidth={stroke} />
      <circle
        cx={cx} cy={cy} r={R} fill="none"
        stroke={color} strokeWidth={stroke}
        strokeDasharray={`${circ * 0.92} ${circ * 0.08}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${cx} ${cy})`}
        style={{ transition: 'stroke-dasharray 0.6s ease' }}
      />
      <text x={cx} y={cy - 8} textAnchor="middle" fill={labelColor} fontSize="11" fontFamily={F}>{label}</text>
      <text x={cx} y={cy + 12} textAnchor="middle" fill={valueColor} fontSize="18" fontWeight="800" fontFamily={MONO}>{value}</text>
    </svg>
  )
}

// ── main ──────────────────────────────────────────────────────────────────────
// ── Live NGN/USD exchange rate ─────────────────────────────────────────────────
interface ErApiResponse { rates?: Record<string, number> }
function useNgnRate() {
  const [rate, setRate] = useState<number>(1630) // sensible fallback
  useEffect(() => {
    void fetch('https://open.er-api.com/v6/latest/USD')
      .then(r => r.json() as Promise<ErApiResponse>)
      .then(d => { if (d?.rates?.NGN) setRate(Number(d.rates.NGN)) })
      .catch(() => {}) // keep fallback silently
  }, [])
  return rate
}

/** `onAddMoney` and `onSend` let Home open its own Add money and Send cards from the same buttons. */
export function DashboardPage({ onAddMoney, onSend, data }: { onAddMoney?: () => void; onSend?: () => void; data?: DashboardData } = {}) {
  const C = useNanTheme()
  const { address: wagmiAddress } = useAccount()
  const { setActiveView, activity, auth, paymentRequests } = useAppStore()
  // Circle wallet users don't connect a browser wallet — fall back to their Circle wallet address
  const address = wagmiAddress ?? (auth?.circleWalletAddress as `0x${string}` | undefined)
  const [hidden, setHidden] = useState(false)
  const [period, setPeriod] = useState<PerfPeriod>('24H')
  const [showReceive, setShowReceive] = useState(false)
  const [ask, setAsk] = useState('')
  const [copied, setCopied] = useState(false)
  const ngnRate = useNgnRate()

  const copyAddress = () => {
    if (!address) return
    void navigator.clipboard.writeText(address)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    toast.success('Address copied')
  }

  // Use the same portfolio hook as HomePage/SwapPage — single source of truth
  const portfolio  = usePortfolioBalances(address)
  const isLoading  = portfolio.isLoading
  const formatted  = portfolio.byToken.USDC.quantity   // Arc USDC, 2 dp
  const numVal     = parseFloat(formatted)

  // Sync into global store so AgentChat can read the balance
  const setMainWalletBalance = useAppStore(s => s.setMainWalletBalance)
  useEffect(() => {
    if (!portfolio.isLoading && address && formatted !== '0.00') {
      setMainWalletBalance(formatted, address)
    }
  }, [formatted, address, portfolio.isLoading, setMainWalletBalance])

  // Build sparkline from activity history (fallback: empty → shows placeholder)
  const [sparkPoints, setSparkPoints] = useState<number[]>([])
  /* eslint-disable react/set-state-in-effect */
  useEffect(() => {
    const items = data ? data.recent : onlyActivity(activity, 'personal')
    if (items.length === 0) { setSparkPoints([]); return }
    let running = data ? data.totalUsd : numVal
    const pts = [running]
    const sorted = [...items].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()).slice(0, 20)
    sorted.forEach(tx => {
      const amt = typeof tx.amount === 'number' ? tx.amount : parseFloat(String(tx.amount))
      running = running - (tx.sign === '+' ? amt : -amt)
      pts.unshift(running)
    })
    setSparkPoints(pts)
  }, [activity, numVal, data])
  /* eslint-enable react/set-state-in-effect */

  const PERIODS: PerfPeriod[] = ['24H', '7D', '1M', '3M', '1Y']

  // Holdings breakdown (USDC only for now, others at 0)
  const holdings: Array<{ label: string; flag?: string; color: string; text: string }> = data ? data.holdings : [
    { label: 'USDC', color: C.blue, text: `$${numVal.toFixed(2)}` },
    { label: 'EURC', color: '#0099CC', text: '$0.00' },
    { label: 'NGN', color: '#00A651', text: '$0.00' },
  ]
  const recent: ActivityItem[] = data ? data.recent : activity
  const loading = data ? data.loading : isLoading

  const card: React.CSSProperties = {
    background: C.surf,
    border: `1px solid ${C.bdr}`,
    borderRadius: 16,
    padding: '20px 24px',
  }

  return (
    <div style={{ fontFamily: F, minHeight: '100%', maxWidth: '100%', minWidth: 0 }}>
      <style>{`
        .nan-dash-cols { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,320px); gap: 16px; }
        @media (max-width: 760px) { .nan-dash-cols { grid-template-columns: minmax(0,1fr); } }
        .nan-dash-bal button { min-height: 0; }
      `}</style>

      {/* ── Header row ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <h1 style={{ fontSize: 28, fontWeight: 600, color: C.text, letterSpacing: '-0.04em', margin: 0 }}>{onAddMoney ? 'Home' : 'Dashboard'}</h1>
          {data?.business && <span style={{ padding: '4px 10px', borderRadius: 20, background: C.blueDim, color: C.blue, fontSize: 12, fontWeight: 600, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Business · {data.business.name}</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        <button
          onClick={() => setActiveView('cards')}
          aria-label="Card. Open your cards"
          style={{
            display: 'flex', alignItems: 'center', gap: 7,
            padding: '11px 18px', borderRadius: 50, flexShrink: 0, whiteSpace: 'nowrap',
            background: C.blue, border: 'none',
            color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F,
            boxShadow: `0 4px 18px ${C.blueDim}`,
            letterSpacing: '-0.01em',
          }}
        >
          <CreditCard size={17} aria-hidden /> Card
        </button>
        </div>
      </div>

      {/* ── Total portfolio balance card ── */}
      <div style={{ ...card, marginBottom: 20 }}>
        <div className="nan-dash-bal" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: C.t3, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                {data ? (data.label ?? 'Total balance') : 'Total Portfolio Balance'}
              </span>
              <button
                onClick={() => setHidden(h => !h)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, display: 'flex' }}
              >
                {hidden ? <EyeOff size={14} color={C.t3} /> : <Eye size={14} color={C.t3} />}
              </button>
            </div>
            {loading ? (
              <div style={{ height: 44, width: 180, background: C.surf2, borderRadius: 8 }} />
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                {data && (
                  <span title={`Balance in ${data.code}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 20, border: `1px solid ${C.bdr}`, background: C.surf2, color: C.text, fontSize: 13, fontWeight: 600 }}>
                    <span aria-hidden style={{ fontSize: 18, lineHeight: 1 }}>{data.flag}</span>{data.code}
                  </span>
                )}
                <div style={{ fontSize: 40, fontWeight: 600, color: C.text, letterSpacing: '-0.04em', fontFamily: MONO, lineHeight: 1 }}>
                  {hidden ? '••••••' : data ? `${data.symbol}${data.headline}` : `$${formatted}`}
                </div>
              </div>
            )}
            <div style={{ fontSize: 13, color: C.t3, marginTop: 6 }}>
              {data ? (data.subline ? (hidden ? '•••••' : data.subline) : null) : <>≈ NGN {hidden ? '•••••' : (numVal * ngnRate).toLocaleString('en', { maximumFractionDigits: 0 })}</>}
            </div>
            {data && data.strip.length > 1 && (
              <div role="tablist" aria-label="Accounts by currency" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                {data.strip.map(t => {
                  const on = t.id === data.stripSel
                  return (
                    <button key={t.id} role="tab" aria-selected={on} onClick={() => data.onStrip(t.id)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 20, border: `1px solid ${on ? C.blue : C.bdr}`, background: on ? C.blueDim : 'transparent', color: on ? C.blue : C.t2, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
                      {t.flag && <span aria-hidden style={{ fontSize: 15, lineHeight: 1 }}>{t.flag}</span>}{t.label}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Deposit / Withdraw */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
            <button
              onClick={() => (onAddMoney ? onAddMoney() : data?.onDeposit ? data.onDeposit() : setShowReceive(true))}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '10px 22px', borderRadius: 10,
                background: C.blue, border: 'none',
                color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F,
                boxShadow: `0 4px 16px ${C.blueDim}`,
              }}
            >
              <ArrowDownLeft size={15} /> Add money
            </button>
            <button
              onClick={() => (onSend ? onSend() : setActiveView('send'))}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '10px 22px', borderRadius: 10,
                background: 'transparent',
                border: `1.5px solid ${C.blue}`,
                color: C.blue, fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F,
              }}
            >
              <ArrowUpRight size={15} /> {onSend ? 'Send' : 'Withdraw'}
            </button>
          </div>
        </div>
      </div>

      {/* ── Nαn AI: on the Home page itself, not behind a menu (personal accounts only; a business has no AI agent) ── */}
      {onAddMoney && !data?.business && (
        <section aria-label="Nαn AI" style={{ ...card, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
          <div style={{ flexShrink: 0 }}><AgentRobot size={72} mood="idle" label="Nαn AI robot" /></div>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 600, color: C.text, letterSpacing: '-0.02em' }}>Nαn AI</div>
            <div style={{ fontSize: 13, color: C.t3, margin: '2px 0 10px', lineHeight: 1.45 }}>Ask in plain words: send money, check a balance, swap, or find a payment.</div>
            <form onSubmit={e => { e.preventDefault(); askAgent(ask.trim(), setActiveView); setAsk('') }} style={{ display: 'flex', gap: 8 }}>
              <input value={ask} onChange={e => setAsk(e.target.value.slice(0, 500))} placeholder="Ask Nαn AI anything…" aria-label="Ask Nαn AI"
                style={{ flex: 1, minWidth: 0, minHeight: 44, borderRadius: 12, border: `1px solid ${C.bdr}`, background: C.surf2, color: C.text, padding: '0 14px', fontSize: 14, fontFamily: F, outline: 'none' }} />
              <button type="submit" style={{ minHeight: 44, padding: '0 20px', borderRadius: 12, border: 'none', background: C.blue, color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F, flexShrink: 0 }}>{ask.trim() ? 'Ask' : 'Open chat'}</button>
            </form>
          </div>
        </section>
      )}

      {/* ── Two column row ── */}
      <div className="nan-dash-cols">


        {/* Portfolio Performance */}
        <div style={{ ...card }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 8, columnGap: 8, marginBottom: 16 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: C.text }}>Portfolio Performance</span>
            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
              {PERIODS.map(p => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  style={{
                    padding: '4px 10px', borderRadius: 7, fontSize: 11, fontWeight: 600,
                    border: 'none', cursor: 'pointer', fontFamily: F,
                    background: period === p ? C.blue : 'transparent',
                    color: period === p ? '#fff' : C.t3,
                    transition: 'all 0.15s',
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <Sparkline points={sparkPoints} color={C.blue} height={120} />
        </div>

        {/* Portfolio Holdings */}
        <div style={{ ...card, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: C.text, alignSelf: 'flex-start', marginBottom: 12 }}>Portfolio Holdings</span>
          <Donut value={hidden ? '••••' : data ? data.totalText : `$${formatted}`} label="Total" color={C.blue} track={C.bdr} labelColor={C.t3} valueColor={C.text} />
          {/* Legend */}
          <div style={{ width: '100%', marginTop: 12 }}>
            {holdings.map(h => (
              <div key={h.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '5px 0', borderTop: `1px solid ${C.bdr}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: h.color, display: 'inline-block' }} />
                  {h.flag && <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>{h.flag}</span>}
                  <span style={{ fontSize: 12, color: C.t2 }}>{h.label}</span>
                </div>
                <span style={{ fontSize: 12, fontWeight: 600, color: C.text, fontFamily: MONO }}>
                  {hidden ? '••••' : h.text}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Recent transactions ── */}
      <div style={{ ...card, marginTop: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <span style={{ fontSize: 15, fontWeight: 600, color: C.text }}>Recent Transactions</span>
          <button
            onClick={() => (data?.onSeeAll ? data.onSeeAll() : setActiveView('activity'))}
            style={{ fontSize: 12, color: C.blue, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontWeight: 600 }}
          >
            View all →
          </button>
        </div>
        {recent.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '28px 0', color: C.t3, fontSize: 13 }}>
            No transactions yet. Send or receive USDC to get started.
          </div>
        ) : (
          recent.slice(0, 6).map((tx, i) => {
            const isIn = tx.sign === '+'
            return (
              <div key={tx.id} style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '10px 0',
                borderBottom: i < Math.min(recent.length, 6) - 1 ? `1px solid ${C.bdr}` : 'none',
              }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 10, flexShrink: 0,
                  background: isIn ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {isIn
                    ? <ArrowDownLeft size={16} color="#10B981" />
                    : <ArrowUpRight size={16} color="#EF4444" />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.description}</div>
                  <div style={{ fontSize: 11, color: C.t3, marginTop: 1 }}>
                    {tx.counterparty || new Date(tx.timestamp).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </div>
                </div>
                <span style={{ fontFamily: MONO, fontSize: 13, fontWeight: 600, color: isIn ? '#10B981' : '#EF4444', flexShrink: 0, textAlign: 'right' }}>
                  {data ? (hidden ? '••••' : data.fmtTx(tx)) : `${tx.sign}${tx.amount} USDC`}
                  {data && !hidden && data.equivTx(tx) && <span style={{ display: 'block', fontSize: 11, fontWeight: 500, color: C.t3 }}>{data.equivTx(tx)}</span>}
                </span>
              </div>
            )
          })
        )}
      </div>

      {/* ── Payment Requests summary (a business feature: not shown on a personal Home) ── */}
      {data?.business && paymentRequests.length > 0 && (() => {
        const pending = paymentRequests.filter(r => r.status === 'pending' || r.status === 'viewed')
        const paid    = paymentRequests.filter(r => r.status === 'paid')
        const pendingAmt = pending.reduce((s, r) => s + r.amount, 0)
        const paidAmt    = paid.reduce((s, r) => s + r.amount, 0)
        return (
          <div style={{ ...card, marginTop: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileText size={15} color={C.blue} />
                <span style={{ fontSize: 15, fontWeight: 600, color: C.text }}>Payment Requests</span>
              </div>
              <button
                onClick={() => setActiveView('payment-requests')}
                style={{ fontSize: 12, color: C.blue, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontWeight: 600 }}
              >
                View all →
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ padding: '12px 14px', background: 'rgba(245,158,11,0.06)', border: '1px solid rgba(245,158,11,0.18)', borderRadius: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <Clock size={12} color='#F59E0B' />
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#F59E0B', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Pending</span>
                </div>
                <div style={{ fontSize: 20, fontWeight: 600, color: C.text, fontFamily: 'var(--nan-mono)', letterSpacing: '-0.02em' }}>{pending.length}</div>
                <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>{pendingAmt.toFixed(2)} USDC outstanding</div>
              </div>
              <div style={{ padding: '12px 14px', background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.18)', borderRadius: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <CheckCircle2 size={12} color='#10B981' />
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#10B981', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Paid</span>
                </div>
                <div style={{ fontSize: 20, fontWeight: 600, color: C.text, fontFamily: 'var(--nan-mono)', letterSpacing: '-0.02em' }}>{paid.length}</div>
                <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>{paidAmt.toFixed(2)} USDC received</div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* ── Receive / Deposit modal ── */}
      {showReceive && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 24,
        }} onClick={() => setShowReceive(false)}>
          <div style={{
            background: C.isDark ? C.surf : '#fff',
            borderRadius: 24, padding: '32px 28px',
            width: '100%', maxWidth: 420,
            display: 'flex', flexDirection: 'column', alignItems: 'center',
            boxShadow: '0 24px 80px rgba(0,0,0,0.5)',
            position: 'relative',
          }} onClick={e => e.stopPropagation()}>

            {/* Close */}
            <button onClick={() => setShowReceive(false)} style={{
              position: 'absolute', top: 16, right: 16,
              background: C.surf2, border: 'none', cursor: 'pointer',
              width: 32, height: 32, borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <X size={16} color={C.t2} />
            </button>

            {/* Title */}
            <h2 style={{ fontSize: 22, fontWeight: 600, color: C.text, letterSpacing: '-0.03em', marginBottom: 28, alignSelf: 'flex-start' }}>
              Receive
            </h2>

            {/* QR */}
            <div style={{
              width: 240, height: 240,
              background: C.surf2, borderRadius: 20, padding: 16,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
              marginBottom: 24,
            }}>
              {address ? (
                <QRCodeSVG
                  value={address}
                  size={208}
                  bgColor="transparent"
                  fgColor={C.isDark ? '#ffffff' : '#000000'}
                  level="M"
                />
              ) : (
                <div style={{ fontSize: 13, color: C.t3, textAlign: 'center' }}>Connect wallet to show QR</div>
              )}
            </div>

            {/* Network + address */}
            <div style={{ textAlign: 'center', marginBottom: 28 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 4 }}>
                <span style={{ fontSize: 16, fontWeight: 600, color: C.text }}>Arc</span>
                <span style={{ width: 5, height: 5, borderRadius: '50%', background: C.t3, display: 'inline-block' }} />
                <span style={{ fontSize: 14, color: C.t3, fontFamily: MONO }}>
                  {address ? `${address.slice(0,8)}...${address.slice(-6)}` : '-'}
                </span>
              </div>
              <p style={{ fontSize: 12, color: C.t3 }}>Only send USDC on Arc to this address</p>
            </div>

            {/* Buttons */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
              <button onClick={copyAddress} style={{
                width: '100%', height: 52, borderRadius: 100,
                background: copied ? '#10B981' : C.blue,
                border: 'none', cursor: 'pointer',
                fontSize: 15, fontWeight: 600, color: '#fff', fontFamily: F,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                transition: 'background 0.2s',
              }}>
                {copied ? <Check size={17} /> : <Copy size={17} />}
                {copied ? 'Copied!' : 'Copy Address'}
              </button>
              <button onClick={() => { void navigator.share?.({ title: 'My Nαn Wallet', text: `Send me USDC: ${address}`, url: window.location.href }) }} style={{
                width: '100%', height: 52, borderRadius: 100,
                background: C.surf2, border: `1px solid ${C.bdr}`,
                cursor: 'pointer', fontSize: 15, fontWeight: 600, color: C.text, fontFamily: F,
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              }}>
                <Share2 size={17} /> Share
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
