/* eslint-disable react/purity */
import React, { useState, useEffect, } from 'react'
import { BotAvatar } from './BotAvatar'
import { extractBalances } from '../../lib/balance-text'
import {
  Check, CheckCheck, FileText, Mic, Zap, Shield,
  Coins, Loader2, AlertTriangle, CheckCircle2,
  Clock, Sparkles, Network, Activity,
  } from 'lucide-react'

import { useAppStore } from '../../store/appStore'
import { TxReceiptCard } from '../ui/TxReceiptCard'
import { parseConfirmation } from '../../lib/tx-confirmation'
import type { AgentMessage } from '../../store/appStore'

import { formatUSDC, formatRelativeTime } from '../../utils/format'
import type { MarketplaceServiceCard } from '../../lib/api'
import {
  BalanceCard, SpendingCard, TransactionCard,
  AddressRevealCard, ErrorCard,
  PurchaseApprovalCard,
} from '../pages/NanFinancialCards'
import { ServiceDiscoveryCard } from '../ServiceDiscoveryCard'
import {
  describeAction, type NanAction,
} from '../../lib/agent-actions'

const F       = "'DM Sans', -apple-system, sans-serif"
const TEXT    = 'var(--nan-text)'
const SURF    = 'var(--nan-surface)'
const SURF2   = 'var(--nan-surface2)'
const BDR     = 'var(--nan-bdr)'
const BLUE    = 'var(--nan-blue)'
const TEXT2   = 'var(--nan-text2)'
const TEXT3   = 'var(--nan-text3)'
const SUCCESS = '#10B981'
const DANGER  = '#EF4444'
const BLACK   = TEXT


// ── MoreMenu — slides up from header when user taps ⋮ ────────────────────────
export type AgentTab = 'chat' | 'discover' | 'network' | 'policy' | 'log' | 'wallet'

export function MoreMenu({ active, onSelect, onClose }: {
  active: AgentTab
  onSelect: (t: AgentTab) => void
  onClose: () => void
}) {
  const items: { id: AgentTab; label: string; icon: React.ElementType }[] = [
    { id: 'wallet',  label: 'Agent Wallet',   icon: Coins },
    { id: 'network', label: 'Agent Network',  icon: Network },
    { id: 'policy',  label: 'Spending Policy', icon: Shield },
    { id: 'log',     label: 'Execution Log',  icon: Activity },
  ]
  return (
    <>
      <div onClick={onClose} style={{ position:'fixed', inset:0, zIndex:200 }} />
      <div style={{
        position: 'absolute', top: '100%', right: 10, zIndex: 201,
        background: SURF, border: `1px solid ${BDR}`,
        borderRadius: 14, overflow: 'hidden',
        boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
        minWidth: 200,
      }}>
        {items.map(item => {
          const Icon = item.icon
          const isActive = active === item.id
          return (
            <button
              key={item.id}
              onClick={() => { onSelect(item.id); onClose() }}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                padding: '11px 16px', border: 'none',
                background: isActive ? 'rgba(18,89,245,0.08)' : 'transparent',
                cursor: 'pointer', fontFamily: F, textAlign: 'left',
                borderBottom: `1px solid ${BDR}`,
              }}
            >
              <Icon size={14} color={isActive ? BLUE : TEXT2} />
              <span style={{ fontSize: 13, fontWeight: isActive ? 700 : 500, color: isActive ? BLUE : TEXT }}>{item.label}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}

// ── Payment confirmation card ─────────────────────────────────────────────────

export interface PaymentConfirmProps {
  serviceName: string
  provider: string
  costUsdc: number
  agentBalance: string
  policyLabel: string
  onConfirm: () => void
  onCancel: () => void
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function PaymentConfirmCard({ serviceName, provider, costUsdc, agentBalance, policyLabel, onConfirm, onCancel }: PaymentConfirmProps) {
  const bal = parseFloat(agentBalance || '0')
  const insufficient = bal < costUsdc
  return (
    <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 16, padding: 16, marginBottom: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12 }}>
        Agent Payment
      </div>
      {[
        { label: 'Service',             value: serviceName },
        { label: 'Provider',            value: provider },
        { label: 'Estimated cost',      value: `${costUsdc.toFixed(4)} USDC` },
        { label: 'Agent Wallet balance',value: `${bal.toFixed(4)} USDC` },
        { label: 'Policy',              value: policyLabel },
        { label: 'Payment method',      value: 'USDC (Agent Wallet)' },
      ].map(({ label, value }) => (
        <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 0', borderBottom: `1px solid ${BDR}` }}>
          <span style={{ fontSize: 12, color: TEXT2 }}>{label}</span>
          <span style={{ fontSize: 12, fontWeight: 600, color: label === 'Policy' ? SUCCESS : TEXT }}>{value}</span>
        </div>
      ))}
      {insufficient && (
        <div style={{ marginTop: 10, padding: '8px 12px', background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 10, fontSize: 12, color: DANGER }}>
          Insufficient Agent Wallet balance. Fund your Agent Wallet first.
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button
          onClick={onConfirm}
          disabled={insufficient}
          style={{ flex: 1, height: 40, background: insufficient ? 'rgba(18,89,245,0.30)' : BLUE, color: '#fff', border: 'none', borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: insufficient ? 'not-allowed' : 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
        >
          <Check size={13} /> Continue
        </button>
        <button
          onClick={onCancel}
          style={{ flex: 1, height: 40, background: SURF, color: TEXT, border: `1px solid ${BDR}`, borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

// ── Payment success card ──────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function PaymentSuccessCard({ serviceName, costUsdc, txId, C: _C }: { serviceName: string; costUsdc: number; txId?: string; C?: unknown }) {
  return (
    <div style={{ background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.22)', borderRadius: 14, padding: '12px 14px', marginBottom: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
        <CheckCircle2 size={14} color={SUCCESS} />
        <span style={{ fontSize: 13, fontWeight: 600, color: SUCCESS }}>Payment successful</span>
      </div>
      {[
        { label: 'Service', value: serviceName },
        { label: 'Amount',  value: `${costUsdc.toFixed(4)} USDC` },
        { label: 'Status',  value: 'Completed' },
        ...(txId ? [{ label: 'Reference', value: `${txId.slice(0, 14)}…` }] : []),
      ].map(({ label, value }) => (
        <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: 12 }}>
          <span style={{ color: TEXT2 }}>{label}</span>
          <span style={{ fontWeight: 600, color: TEXT, fontFamily: label === 'Reference' ? 'monospace' : F }}>{value}</span>
        </div>
      ))}
    </div>
  )
}

// ── NAN Action confirmation card ──────────────────────────────────────────────

export interface ActionConfirmProps {
  action: NanAction
  onConfirm: () => void
  onCancel: () => void
  executing: boolean
  result?: string
  error?: string
}

export function ActionConfirmCard({ action, onConfirm, onCancel, executing, result, error }: ActionConfirmProps) {
  const desc = describeAction(action)
  return (
    <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 16, padding: 16, marginBottom: 10 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
        <Zap size={11} color={BLUE} /> {desc.title}
      </div>
      {desc.lines.map(({ label, value }) => (
        <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '6px 0', borderBottom: `1px solid ${BDR}`, gap: 8 }}>
          <span style={{ fontSize: 12, color: TEXT2, flexShrink: 0 }}>{label}</span>
          <span style={{ fontSize: 12, fontWeight: 600, color: TEXT, textAlign: 'right', wordBreak: 'break-all' }}>{value}</span>
        </div>
      ))}
      {result && parseConfirmation(result) && (() => {
        const c = parseConfirmation(result)!
        return <div style={{ marginTop: 10 }}><TxReceiptCard amount={c.amount} token={c.token} to={c.to} source={c.source} network={c.network} status={c.status} txHash={c.txHash} /></div>
      })()}
      {result && !parseConfirmation(result) && (
        <div style={{ marginTop: 10, padding: '8px 12px', background: 'rgba(16,185,129,0.07)', border: '1px solid rgba(16,185,129,0.2)', borderRadius: 10, fontSize: 12, color: '#10B981', display: 'flex', alignItems: 'center', gap: 6 }}>
          <CheckCircle2 size={12} color="#10B981" /> {result}
        </div>
      )}
      {error && (
        <div style={{ marginTop: 10, padding: '8px 12px', background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 10, fontSize: 12, color: DANGER }}>
          {error}
        </div>
      )}
      {!result && (
        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button onClick={onConfirm} disabled={executing}
            style={{ flex: 1, height: 40, background: executing ? 'rgba(18,89,245,0.30)' : BLUE, color: '#fff', border: 'none', borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: executing ? 'not-allowed' : 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            {executing ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <Check size={13} />}
            {executing ? 'Working…' : 'Confirm'}
          </button>
          <button onClick={onCancel} disabled={executing}
            style={{ flex: 1, height: 40, background: SURF, color: TEXT, border: `1px solid ${BDR}`, borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
            Cancel
          </button>
        </div>
      )}
    </div>
  )
}

export interface OrchestratorStep {
  label: string
  detail?: string
  status: 'pending' | 'running' | 'done' | 'error'
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export type _X402Service = {
  id: string; name: string; description: string; price: string
  endpoint: string; calls: number; earned: string; active: boolean
}




export function AgentStatusLine() {
  const { agentPermissions, agentDailyUsed } = useAppStore()
  const remaining = agentPermissions.dailyLimit - agentDailyUsed
  if (!agentPermissions.enabled) return (
    <div style={{ fontSize: 11, color: DANGER, display: 'flex', alignItems: 'center', gap: 4, marginTop: 1 }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: DANGER, display: 'inline-block', flexShrink: 0 }} />
      <span>Offline</span>
    </div>
  )
  return (
    <div style={{ fontSize: 11, color: SUCCESS, display: 'flex', alignItems: 'center', gap: 4, marginTop: 1 }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: SUCCESS, display: 'inline-block', flexShrink: 0 }} />
      <span>Your financial assistant · {formatUSDC(remaining)} USDC today</span>
    </div>
  )
}

// ── Service Execution Flow ─────────────────────────────────────────────────────
// Handles the full "Use service" pipeline:
// inspect → balance/policy check → confirmation card → pay → execute → result
// Never fabricates prices or results — everything comes from the backend.

export type ServiceExecState =
  | { phase: 'idle' }
  | { phase: 'checking'; label: string }
  | { phase: 'awaiting_confirmation'; cost_usdc: number; real_balance: string; service: MarketplaceServiceCard | null; svcId: string | null; endpoint: string | null; query: string }
  | { phase: 'paying' }
  | { phase: 'executing' }
  | { phase: 'done'; result: string; cost_usdc: number; tx_ref?: string }
  | { phase: 'error'; reason: string }

export interface ServiceExecResult {
  ok: boolean
  awaiting_confirmation?: boolean
  executed?: boolean
  blocked?: boolean
  execute_error?: boolean
  reason?: string
  cost_usdc?: number
  real_balance?: string
  tx_ref?: string
  result?: string
  service?: MarketplaceServiceCard | null
  message?: string
}

export function ServiceExecutionFlow({ state, onConfirm, onCancel }: {
  state: ServiceExecState
  onConfirm: () => void
  onCancel: () => void
}) {
  if (state.phase === 'idle') return null

  if (state.phase === 'checking') {
    return (
      <div style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 14px', background:SURF, border:`1px solid ${BDR}`, borderRadius:14 }}>
        <Loader2 size={14} color={BLUE} style={{ animation:'spin 1s linear infinite', flexShrink:0 }} />
        <span style={{ fontSize:13, color:TEXT2, fontFamily:F }}>{state.label}</span>
      </div>
    )
  }

  if (state.phase === 'awaiting_confirmation') {
    const { cost_usdc, real_balance, service } = state
    const bal = parseFloat(real_balance || '0')
    const insufficient = bal < cost_usdc
    const providerName = service?.provider ?? state.svcId ?? 'Service'
    return (
      <div style={{ background:SURF, border:`1px solid ${BDR}`, borderRadius:16, padding:16 }}>
        <div style={{ fontSize:11, fontWeight: 600, color:TEXT3, textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:12 }}>
          Ready to Use
        </div>
        {[
          { label:'Service',        value: providerName },
          { label:'What it will do',value: service?.description?.slice(0,90) ?? 'Call this service on your behalf' },
          { label:'Cost',           value: cost_usdc === 0 ? 'Free' : `${cost_usdc.toFixed(cost_usdc < 0.01 ? 6 : 4)} USDC` },
          { label:'Agent Wallet',   value: `${bal.toFixed(4)} USDC available` },
          { label:'Payment',        value: service?.payment_scheme === 'x402' ? 'Circle x402 nanopayment' : cost_usdc === 0 ? 'No payment required' : 'USDC from Agent Wallet' },
          { label:'Spending policy',value: insufficient ? 'Insufficient balance' : 'Payment permitted' },
        ].map(({ label, value }) => (
          <div key={label} style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', padding:'7px 0', borderBottom:`1px solid ${BDR}`, gap:8 }}>
            <span style={{ fontSize:12, color:TEXT2, flexShrink:0 }}>{label}</span>
            <span style={{ fontSize:12, fontWeight:600, color: label === 'Spending policy' ? (insufficient ? DANGER : SUCCESS) : TEXT, textAlign:'right', wordBreak:'break-word', maxWidth:'60%' }}>{value}</span>
          </div>
        ))}
        {insufficient && (
          <div style={{ marginTop:10, padding:'8px 12px', background:'rgba(239,68,68,0.07)', border:'1px solid rgba(239,68,68,0.2)', borderRadius:10, fontSize:12, color:DANGER }}>
            Your Agent Wallet doesn't have enough USDC. Fund it first in the Agent Wallet tab.
          </div>
        )}
        <div style={{ display:'flex', gap:8, marginTop:14 }}>
          <button
            onClick={onConfirm}
            disabled={insufficient}
            style={{ flex:1, height:40, background:insufficient?'rgba(18,89,245,0.30)':BLUE, color:'#fff', border:'none', borderRadius:10, fontSize:13, fontWeight: 600, cursor:insufficient?'not-allowed':'pointer', fontFamily:F, display:'flex', alignItems:'center', justifyContent:'center', gap:6 }}
          >
            <Check size={13} /> Continue
          </button>
          <button
            onClick={onCancel}
            style={{ flex:1, height:40, background:SURF, color:TEXT, border:`1px solid ${BDR}`, borderRadius:10, fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:F }}
          >
            Cancel
          </button>
        </div>
      </div>
    )
  }

  if (state.phase === 'paying') {
    return (
      <div style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 14px', background:SURF, border:`1px solid ${BDR}`, borderRadius:14 }}>
        <Loader2 size={14} color={BLUE} style={{ animation:'spin 1s linear infinite', flexShrink:0 }} />
        <span style={{ fontSize:13, color:TEXT2, fontFamily:F }}>Processing payment...</span>
      </div>
    )
  }

  if (state.phase === 'executing') {
    return (
      <div style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 14px', background:SURF, border:`1px solid ${BDR}`, borderRadius:14 }}>
        <Loader2 size={14} color={BLUE} style={{ animation:'spin 1s linear infinite', flexShrink:0 }} />
        <span style={{ fontSize:13, color:TEXT2, fontFamily:F }}>Connecting to the service...</span>
      </div>
    )
  }

  if (state.phase === 'error') {
    return (
      <div style={{ background:'rgba(239,68,68,0.06)', border:'1px solid rgba(239,68,68,0.22)', borderRadius:14, padding:'12px 14px' }}>
        <div style={{ fontSize:13, fontWeight: 600, color:DANGER, marginBottom:4 }}>I couldn't complete that request.</div>
        <div style={{ fontSize:12, color:TEXT2 }}>{state.reason}</div>
      </div>
    )
  }

  // phase === 'done' — never shown inline here; result goes to chat as a message
  return null
}

// ── Orchestration status stream ───────────────────────────────────────────────

export interface OrchestratorStreamProps {
  steps: OrchestratorStep[]
  onConfirm: () => void
  onCancel: () => void
  awaitingConfirmation: boolean
}

export function OrchestratorStream({ steps, onConfirm, onCancel, awaitingConfirmation }: OrchestratorStreamProps) {
  if (steps.length === 0) return null
  const iconForStatus = (s: OrchestratorStep['status']) => {
    if (s === 'pending') return <Clock size={12} color={TEXT3} />
    if (s === 'running') return <Loader2 size={12} color={BLUE} style={{ animation:'spin 1s linear infinite' }} />
    if (s === 'done')    return <CheckCircle2 size={12} color={SUCCESS} />
    return <AlertTriangle size={12} color={DANGER} />
  }
  return (
    <div style={{ background:SURF, border:`1px solid ${BDR}`, borderRadius:14, padding:14, marginBottom:10 }}>
      <div style={{ display:'flex', alignItems:'center', gap:7, marginBottom:10 }}>
        <Sparkles size={13} color={BLUE} />
        <span style={{ fontSize:12, fontWeight: 600, color:TEXT }}>Agent Orchestration</span>
      </div>
      <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
        {steps.map((step, i) => (
          <div key={i} style={{ display:'flex', alignItems:'flex-start', gap:8 }}>
            <div style={{ marginTop:1, flexShrink:0 }}>{iconForStatus(step.status)}</div>
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:12, fontWeight:600, color:step.status==='done'?TEXT:step.status==='running'?BLUE:TEXT3 }}>{step.label}</div>
              {step.detail && <div style={{ fontSize:11, color:TEXT3, marginTop:1 }}>{step.detail}</div>}
            </div>
          </div>
        ))}
      </div>
      {awaitingConfirmation && (
        <div style={{ marginTop:12, paddingTop:12, borderTop:`1px solid ${BDR}`, display:'flex', gap:8 }}>
          <button onClick={onConfirm} style={{ flex:1, height:36, background:BLUE, color:'#fff', border:'none', borderRadius:10, fontSize:12, fontWeight: 600, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:6, fontFamily:F }}>
            <Check size={12} /> Confirm
          </button>
          <button onClick={onCancel} style={{ flex:1, height:36, background:SURF, color:TEXT, border:`1px solid ${BDR}`, borderRadius:10, fontSize:12, fontWeight:600, cursor:'pointer', fontFamily:F }}>
            Cancel
          </button>
        </div>
      )}
    </div>
  )
}

// ── InlineChatSwap — swap flow embedded directly in the conversation ─────────

export interface InlineSwapProps {
  fromToken: string
  toToken: string
  amount: string
  agentUserToken: string
  agentAddress: string
  agentBalance: string
  onDone: (msg: string) => void
  onCancel: () => void
}

export function InlineChatSwap({ fromToken, toToken, amount, agentUserToken, agentAddress, agentBalance, onDone, onCancel }: InlineSwapProps) {
  type Phase = 'quoting' | 'quoted' | 'swapping' | 'done' | 'error'
  const [phase, setPhase]   = useState<Phase>('quoting')
  const [quote, setQuote]   = useState<{ fromAmount: string; toAmount: string; rate: string; fee?: string; provider: string } | null>(null)
  const [errMsg, setErrMsg] = useState('')
  const [txHash, setTxHash] = useState('')
  const balance = parseFloat(agentBalance || '0')
  const gross   = parseFloat(amount) || 0
  const canAfford = gross <= balance && gross > 0

  // Auto-fetch quote on mount
  useEffect(() => {
    let cancelled = false
    const go = async () => {
      try {
        const r = await fetch('/api/agent-wallet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'swap-quote', fromToken, toToken, fromChain: 'Arc', toChain: 'Arc', amount, agentAddress }),
        })
        const d = await r.json() as { ok?: boolean; error?: string; not_configured?: boolean; quote?: { fromAmount: string; toAmount: string; rate: string; fee?: string; provider: string } }
        if (cancelled) return
        if (d.not_configured) { setErrMsg('Swap backend not configured. Set CIRCLE_API_KEY, AGENT_WALLET_ID in Vercel environment variables.'); setPhase('error'); return }
        if (!r.ok || d.error || !d.quote) throw new Error(d.error ?? 'Could not get a quote right now.')
        setQuote(d.quote); setPhase('quoted')
      } catch (e) {
        if (!cancelled) { setErrMsg(e instanceof Error ? e.message : 'Could not get a quote.'); setPhase('error') }
      }
    }
    void go()
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const executeSwap = async () => {
    if (!quote || !canAfford) return
    setPhase('swapping')
    try {
      const r = await fetch('/api/agent-wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-token': agentUserToken },
        body: JSON.stringify({ action: 'swap', userToken: agentUserToken, fromToken, toToken, fromChain: 'Arc', toChain: 'Arc', amount, agentAddress }),
      })
      const d = await r.json() as { ok?: boolean; error?: string; not_configured?: boolean; txHash?: string; toAmount?: string }
      if (d.not_configured) { setErrMsg('Swap backend not configured.'); setPhase('error'); return }
      if (!r.ok || d.error) throw new Error(d.error ?? 'Swap failed.')
      setTxHash(d.txHash ?? '')
      setPhase('done')
      onDone(`Swap complete. ${amount} ${fromToken} → ${d.toAmount ?? quote.toAmount} ${toToken}${d.txHash ? ` · tx: ${d.txHash.slice(0,10)}…` : ''}`)
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : 'Swap failed.')
      setPhase('error')
    }
  }

  const BLUE = 'var(--nan-blue)'; const GREEN = '#10B981'

  if (phase === 'quoting') return (
    <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 16, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 10, fontFamily: F }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Swap Quote</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: TEXT2 }}>
        <div style={{ width: 14, height: 14, border: `2px solid ${BLUE}`, borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite', flexShrink: 0 }} />
        Getting the best rate for {amount} {fromToken} → {toToken}…
      </div>
    </div>
  )

  if (phase === 'error') return (
    <div style={{ background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 16, padding: '16px 18px', fontFamily: F }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: '#EF4444', marginBottom: 6 }}>Couldn't complete the swap.</div>
      <div style={{ fontSize: 12, color: TEXT2, marginBottom: 12 }}>{errMsg}</div>
      <button onClick={onCancel} style={{ padding: '7px 16px', background: SURF, border: `1px solid ${BDR}`, borderRadius: 10, fontSize: 12, fontWeight: 600, color: TEXT, cursor: 'pointer', fontFamily: F }}>Dismiss</button>
    </div>
  )

  if (phase === 'swapping') return (
    <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 16, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 10, fontFamily: F }}>
      <div style={{ width: 14, height: 14, border: `2px solid ${BLUE}`, borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite', flexShrink: 0 }} />
      <span style={{ fontSize: 13, color: TEXT2 }}>Processing your swap…</span>
    </div>
  )

  if (phase === 'done') return (
    <div style={{ background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.2)', borderRadius: 16, padding: '16px 18px', fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={GREEN} strokeWidth="2.5"><path d="M20 6L9 17l-5-5"/></svg>
        <span style={{ fontSize: 13, fontWeight: 600, color: GREEN }}>Swap complete</span>
      </div>
      {txHash && <div style={{ fontSize: 11, color: BLUE, fontFamily: "'JetBrains Mono',monospace" }}>{txHash.slice(0, 18)}…</div>}
    </div>
  )

  // phase === 'quoted'
  return (
    <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 16, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12, fontFamily: F }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: TEXT3, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Swap Quote</div>

      {/* Big visual rate */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
        <div style={{ fontSize: 22, fontWeight: 600, color: TEXT, fontFamily: "'JetBrains Mono',monospace" }}>{quote?.fromAmount} {fromToken}</div>
        <div style={{ fontSize: 13, color: TEXT3 }}>↓</div>
        <div style={{ fontSize: 22, fontWeight: 600, color: BLUE, fontFamily: "'JetBrains Mono',monospace" }}>{quote?.toAmount} {toToken}</div>
      </div>

      {/* Details */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, borderTop: `1px solid ${BDR}`, paddingTop: 10 }}>
        {[
          { label: 'Rate', value: quote?.rate ?? '-' },
          { label: 'Fee', value: quote?.fee ?? 'None' },
          { label: 'Provider', value: quote?.provider ?? '-' },
          { label: 'Agent Wallet balance', value: `${balance.toFixed(4)} USDC` },
        ].map(row => (
          <div key={row.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}>
            <span style={{ fontSize: 11, color: TEXT2 }}>{row.label}</span>
            <span style={{ fontSize: 11, fontWeight: 600, color: TEXT }}>{row.value}</span>
          </div>
        ))}
      </div>

      {!canAfford && <div style={{ fontSize: 12, color: '#FF9500', background: 'rgba(255,149,0,0.08)', borderRadius: 8, padding: '7px 10px' }}>Your Agent Wallet doesn't have enough USDC for this swap.</div>}

      {/* Actions */}
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          onClick={() => void executeSwap()}
          disabled={!canAfford}
          style={{ flex: 2, height: 42, background: canAfford ? BLUE : SURF2, color: canAfford ? '#fff' : TEXT3, border: 'none', borderRadius: 12, fontSize: 13, fontWeight: 600, cursor: canAfford ? 'pointer' : 'not-allowed', fontFamily: F }}
        >
          Confirm swap
        </button>
        <button
          onClick={onCancel}
          style={{ flex: 1, height: 42, background: 'transparent', color: TEXT2, border: `1px solid ${BDR}`, borderRadius: 12, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

// ── Main chat tab ─────────────────────────────────────────────────────────────


export function isAddressRequest(text: string): boolean {
  const lower = text.toLowerCase()
  return lower.includes('address') && (lower.includes('agent wallet') || lower.includes('wallet address') || lower.includes('my address'))
}

export function extractAddress(text: string): { label: string; address: string } | null {
  const match = text.match(/0x[0-9a-fA-F]{40}/)
  if (!match) return null
  const lower = text.toLowerCase()
  const label = lower.includes('agent') ? 'Agent Wallet Address' : lower.includes('main') ? 'Main Wallet Address' : 'Wallet Address'
  return { label, address: match[0] }
}

export function isErrorMessage(text: string): boolean {
  const lower = text.toLowerCase()
  return lower.startsWith('error') || lower.includes('failed') || lower.includes("couldn't") || lower.includes('could not') || lower.includes('unable to')
}

export function isSuccessMessage(text: string): boolean {
  const lower = text.toLowerCase()
  return (lower.includes('done') || lower.includes('complete') || lower.includes('sent') || lower.includes('succeeded') || lower.includes('payment went through')) && lower.includes('usdc')
}

// Strip raw financial technical text the LLM may leak
export function sanitiseContent(text: string): string {
  return text
    // "Main Wallet Balance: 0 USDC (address: 0x...)"
    .replace(/main wallet balance:\s*\d+(?:\.\d+)?\s*usdc\s*\(address:\s*0x[0-9a-fA-F]+\)/gi, '')
    // "Agent Wallet Balance: 149.167003 USDC (address: 0x...)"
    .replace(/agent wallet balance:\s*\d+(?:\.\d+)?\s*usdc\s*\(address:\s*0x[0-9a-fA-F]+\)/gi, '')
    // "Your current balances are as follows:" intro line
    .replace(/your current balances are as follows[:\s]*/gi, '')
    // Bare wallet addresses (only strip if not at start of message where user asked)
    .replace(/\(address:\s*0x[0-9a-fA-F]{40}\)/gi, '')
    // "Network: arc / chain id: 5042" etc.
    .replace(/network:\s*[^\n]+/gi, '')
    .replace(/chain\s*id:\s*\d+/gi, '')
    // Remove double blank lines left by substitutions
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** "7:18 PM" for the little time under a chat message. */
const timeOf = (d: Date | string | number) => new Date(d).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })

/** What was sent: a picture, a document, or a voice note. */
function AttachmentBody({ a }: { a: NonNullable<AgentMessage['attachment']> }) {
  const [broken, setBroken] = useState(false)
  const kb = a.size ? (a.size >= 1048576 ? `${(a.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(a.size / 1024))} KB`) : ''
  if (a.kind === 'image' && a.url && !broken) {
    return <img src={a.url} alt={a.name} onError={() => setBroken(true)} style={{ display: 'block', width: '100%', maxWidth: 240, maxHeight: 280, objectFit: 'cover', borderRadius: 12 }} />
  }
  if (a.kind === 'voice' && a.url) {
    return <audio controls src={a.url} aria-label="Voice note" style={{ display: 'block', width: 220, maxWidth: '100%', height: 36 }} />
  }
  const Icon = a.kind === 'voice' ? Mic : FileText
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 160 }}>
      <span aria-hidden style={{ width: 36, height: 36, borderRadius: 18, flexShrink: 0, background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={18} /></span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 170 }}>{a.name}</span>
        <span style={{ display: 'block', fontSize: 12, opacity: 0.8 }}>{a.kind === 'voice' && a.seconds ? `${Math.floor(a.seconds / 60)}:${String(a.seconds % 60).padStart(2, '0')}` : kb}</span>
      </span>
    </div>
  )
}

export function MsgBubble({ msg, onApprove, onReject, onUseService, onInspectService }: {
  msg: AgentMessage
  onApprove: (id: string) => void
  onReject: (id: string) => void
  onUseService?: (s: MarketplaceServiceCard) => void
  onInspectService?: (s: MarketplaceServiceCard) => void
}) {
  const { agentPermissions, agentDailyUsed, agentWallet, setActiveView, crossChainBalances } = useAppStore()

  if (msg.role === 'user') return (
    <div style={{ display:'flex', justifyContent:'flex-end', paddingLeft: 48 }}>
      <div style={{
        background: BLUE, color:'#fff', fontSize:14.5,
        borderRadius:16, borderTopRightRadius:4,
        padding:'8px 12px 6px', maxWidth:'82%', lineHeight:1.5,
        wordBreak:'break-word',
      }}>
        {msg.attachment && <AttachmentBody a={msg.attachment} />}
        {msg.content}
        <span style={{ float:'right', margin:'8px 0 -2px 12px', display:'inline-flex', alignItems:'center', gap:3, fontSize:11, color:'rgba(255,255,255,0.78)' }}>
          {timeOf(msg.timestamp)}<CheckCheck size={15} color="#9ADBFF" aria-label="Sent" />
        </span>
      </div>
    </div>
  )

  const clean = sanitiseContent(msg.content)
  const balances = extractBalances(msg.content)
  const addressInfo = isAddressRequest(msg.content) ? extractAddress(msg.content) : null
  const showError = isErrorMessage(clean)
  const confirmation = parseConfirmation(msg.content)
  const showSuccess = !confirmation && isSuccessMessage(clean)

  // Determine a friendly display text (stripped of raw technical content)
  let displayText = clean

  // If it was a balance response, replace the stripped content with a friendly intro
  if (balances && (balances.main !== undefined || balances.agent !== undefined)) {
    displayText = "Here's your current balance."
  } else if (addressInfo) {
    displayText = ''
  } else if (confirmation) {
    displayText = ''
  }

  return (
    <div style={{ display:'flex', alignItems:'flex-end', gap:7, paddingRight: 48 }}>
      <BotAvatar size={30} />
      <div style={{ flex:1, display:'flex', flexDirection:'column', gap:6 }}>

        {/* Main text bubble — hide if empty or fully replaced by a card */}
        {displayText.length > 0 && !showError && (
          <div style={{
            background:SURF, border:`1px solid ${BDR}`,
            borderRadius:16, borderBottomLeftRadius:4,
            padding:'8px 12px 6px', fontSize:14.5, color:BLACK,
            lineHeight:1.5, whiteSpace:'pre-wrap', wordBreak:'break-word',
          }}>
            {displayText}
            <span style={{ float:'right', margin:'8px 0 -2px 12px', fontSize:11, color:TEXT3 }}>{timeOf(msg.timestamp)}</span>
          </div>
        )}

        {/* Receipt for a confirmed USDC send */}
        {confirmation && (
          <TxReceiptCard amount={confirmation.amount} token={confirmation.token} to={confirmation.to} source={confirmation.source}
            network={confirmation.network} status={confirmation.status} timestamp={msg.timestamp} txHash={confirmation.txHash} />
        )}

        {/* Balance card — rendered when backend sends balance info */}
        {balances && (balances.main !== undefined || balances.agent !== undefined) && (
          <BalanceCard data={{
            mainBalance: balances.main ?? '0',
            agentBalance: balances.agent ?? agentWallet.balance_usdc ?? '0',
            crossChainBalances,
            onViewWallet: () => setActiveView('wallet'),
          }} />
        )}

        {/* Address reveal — only shown when user explicitly asked */}
        {addressInfo && (
          <AddressRevealCard data={addressInfo} />
        )}

        {/* Spending card — when message is about spending / daily limit */}
        {/spending|daily limit|remaining today|usdc remaining/i.test(msg.content) && !balances && (
          <SpendingCard data={{
            dailyLimit: agentPermissions.dailyLimit,
            dailyUsed: agentDailyUsed,
          }} />
        )}

        {/* Success transaction card */}
        {showSuccess && (() => {
          const amtMatch = msg.content.match(/(\d+(?:\.\d+)?)\s*usdc/i)
          const amount = amtMatch ? parseFloat(amtMatch[1]) : 0
          return (
            <TransactionCard data={{
              type: 'Agent Payment',
              amount,
              status: 'completed',
              showTxId: false,
            }} />
          )
        })()}

        {/* Error card */}
        {showError && (
          <ErrorCard data={{
            message: (() => {
              const lower = clean.toLowerCase()
              if (lower.includes('insufficient') || lower.includes('not enough')) return "Your Agent Wallet doesn't have enough USDC for this payment."
              if (lower.includes('not set up') || lower.includes('not provisioned')) return "Your Agent Wallet isn't set up yet."
              if (lower.includes('policy') || lower.includes('limit exceeded')) return "This request was blocked by your spending policy."
              if (lower.includes('wallet not connected')) return "Please connect your wallet to continue."
              return "I couldn't complete that request."
            })(),
            technical: clean.length > 20 ? clean : undefined,
          }} />
        )}

        {/* Purchase approval card */}
        {msg.action === 'purchase_request' && (
          <PurchaseApprovalCard data={{
            description: msg.content,
            amount: (() => { const m = msg.content.match(/(\d+(?:\.\d+)?)\s*usdc/i); return m ? parseFloat(m[1]) : 0 })(),
            approved: msg.approved,
            onApprove: () => onApprove(msg.id),
            onReject:  () => onReject(msg.id),
          }} />
        )}

        {/* Live marketplace results */}
        {msg.marketplaceServices && msg.marketplaceServices.length >= 0 && onUseService && onInspectService && (
          <div>
            <ServiceDiscoveryCard
              services={msg.marketplaceServices}
              onUseService={onUseService}
              onInspectService={onInspectService}
            />
          </div>
        )}

        {/* Timestamp + service tag */}
        <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
          <div style={{ fontSize:10, color:TEXT3 }}>{formatRelativeTime(msg.timestamp)}</div>
          {msg.serviceSource && (
            <div style={{ fontSize:10, fontWeight:600, color:'var(--nan-blue)', background:'rgba(18,89,245,0.08)', border:'1px solid rgba(18,89,245,0.2)', borderRadius:6, padding:'1px 7px', display:'flex', alignItems:'center', gap:3 }}>
              <Zap size={9} color='var(--nan-blue)' /> {msg.serviceSource}
            </div>
          )}
          {msg.marketplaceServices && msg.marketplaceServices.length > 0 && (
            <div style={{ fontSize:10, fontWeight:600, color:'#10B981', background:'rgba(16,185,129,0.08)', border:'1px solid rgba(16,185,129,0.2)', borderRadius:6, padding:'1px 7px', display:'flex', alignItems:'center', gap:3 }}>
              <Zap size={9} color='#10B981' /> Circle Marketplace
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

