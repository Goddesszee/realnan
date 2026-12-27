/**
 * AgentWalletExperience.tsx
 *
 * Agent Wallet onboarding + dashboard.
 * Mirrors the exact Circle flow from CircleEmailLogin:
 *   1. Email → POST /api/wallet (action=request-otp) → Circle sends OTP
 *   2. sdk.updateConfigs(tokens) → sdk.verifyOtp() → Circle popup
 *   3. onLoginComplete(result) → initializeUser(result)
 *   4. POST /api/agent-wallet (action=provision) → returns challengeId
 *   5. sdk.setAuthentication() → sdk.execute(challengeId, cb) → PIN popup
 *   6. cb fires → fetch status → success screen → dashboard
 *
 * Only AgentWalletExperience.tsx and api/agent-wallet.ts are touched.
 * api/otp.ts, api/_redis.ts, and all main-app files are untouched.
 */

import { createPortal } from 'react-dom'
import React, { useState, useEffect, useRef, useCallback } from 'react'
import { W3SSdk } from '@circle-fin/w3s-pw-web-sdk'
import {
  ArrowLeft, Repeat, X,
  Shield, Zap, Check, ChevronDown, ChevronRight,
  RefreshCw, AlertTriangle, Coins, Clock,
  Info, ExternalLink, Send, Wallet, Plus, Sparkles, Search,
} from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { executeWithGuard } from '../../lib/circle-execute'
import { useNanTheme } from '../../hooks/useNanTheme'
import { AgentRobot } from './AgentRobot'
import { syncAgentWallet } from '../../hooks/useBackendSync'
import { AuthError, bindAgentCircle, dropAgentSession } from '../../lib/auth-client'
import { clearAgentSession, ensureAgentSession, markAgentSessionFresh } from '../../lib/agent-session'
import { LocalWorth } from '../ui/LocalWorth'
import { BudgetRing } from '../agent-wallet/BudgetRing'
import { StartChecklist } from '../agent-wallet/StartChecklist'
import { AskChips } from '../agent-wallet/AskChips'
import { askAgent } from '../agent-wallet/agent-ask'
import { AgentFundPage } from '../agent-wallet/AgentFundPage'
import { ServicesPage } from '../agent-wallet/ServicesPage'
import { PageShell } from '../ui/PageShell'
import { CreatingScreen, EmailScreen, ErrorScreen, InfoRow, OtpSentScreen, SuccessScreen, VerifyingScreen, WelcomeScreen } from '../agent-wallet/OnboardingScreens'
import { CenterCard } from '../home/CenterCard'
import { HomePage } from './HomePage'
import { InHeaderFrame } from '../ui/header-context'

// ── design tokens ─────────────────────────────────────────────────────────────

const F    = "'DM Sans', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
const BLUE  = 'var(--nan-blue)'
const GREEN = 'var(--nan-green)'
const AMBER = '#F59E0B'
const RED   = 'var(--nan-red)'

const CIRCLE_APP_ID = import.meta.env.VITE_CIRCLE_APP_ID as string | undefined
const CIRCLE_API_CONFIGURED = !!import.meta.env.VITE_CIRCLE_APP_ID

// Agent Wallet SDK — a SEPARATE module-level singleton from the main-app
// CircleEmailLogin SDK. The two must never share an instance: each W3SSdk
// constructor registers one onLoginComplete callback, and if they shared an
// instance the last-registered callback would fire for both OTP flows,
// causing the agent-wallet OTP to trigger the main-app login redirect.
//
// Naming convention: _agentSdk / _agentLoginCb to make the isolation obvious.
let _agentSdk: W3SSdk | null = null
let _agentLoginCb: ((err: unknown, result: unknown) => void) | null = null
// Full SDK config (including loginConfigs with the OTP tokens) — must be passed
// to updateConfigs in handleVerify, same pattern as cfgRef in CircleEmailLogin.
let _agentOtpCfg: Parameters<W3SSdk['updateConfigs']>[0] | null = null

function getOrCreateSdk(onLoginComplete: (err: unknown, result: unknown) => void): W3SSdk {
  // Always update the live callback so re-mounts get the fresh closure
  _agentLoginCb = onLoginComplete
  if (!_agentSdk) {
    _agentSdk = new W3SSdk(
      { appSettings: { appId: CIRCLE_APP_ID ?? 'pending-configuration' } },
      (err, result) => { _agentLoginCb?.(err, result) },
    )
    // Expose SDK on window so AgentPage can trigger Circle PIN popup for agent_wallet_send
    ;(window as unknown as Record<string, unknown>)._nanAgentSdk = _agentSdk
  }
  return _agentSdk
}

type Screen =
  | 'detect' | 'welcome' | 'email' | 'otp_sent' | 'verifying' | 'wallet_setup'
  | 'edu' | 'setup' | 'creating' | 'success' | 'dashboard' | 'error'

interface LoginResult { userToken: string; encryptionKey: string; refreshToken?: string }

// Held in memory only (never in browser storage) so a screen re-mount keeps the OTP login without leaving a token to read.
let awLoginRes: LoginResult | null = null
interface OtpTokens   { deviceToken: string; deviceEncryptionKey: string; otpToken: string }


// ── helpers ───────────────────────────────────────────────────────────────────

// status: 'enabled' | 'not_configured' | 'coming_soon'
interface ServerLimits { perTxLimit: number; dailyLimit: number; weeklyLimit: number; monthlyLimit: number }

async function loadServerLimits(userToken: string): Promise<ServerLimits | null> {
  try {
    const r = await fetch('/api/agent-wallet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-token': userToken },
      body: JSON.stringify({ action: 'limits-get' }),
    })
    if (!r.ok) return null
    const d = await r.json() as { ok?: boolean; limits?: ServerLimits | null }
    return d.ok && d.limits ? d.limits : null
  } catch { return null }
}

async function saveServerLimits(userToken: string, limits: ServerLimits): Promise<boolean> {
  try {
    const r = await fetch('/api/agent-wallet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-token': userToken },
      body: JSON.stringify({ action: 'limits-set', ...limits }),
    })
    if (!r.ok) return false
    const d = await r.json() as { ok?: boolean }
    return !!d.ok
  } catch { return false }
}

function ManagePolicyModal({ onClose, onSaved, C }: { onClose: () => void; onSaved?: () => void; C: ReturnType<typeof useNanTheme> }) {
  const { agentPermissions, setAgentPermissions, agentWallet } = useAppStore()
  const [perTx,   setPerTx]   = useState(String(agentPermissions.perTxLimit || ''))
  const [daily,   setDaily]   = useState(String(agentPermissions.dailyLimit || ''))
  const [weekly,  setWeekly]  = useState(String(agentPermissions.weeklyLimit || ''))
  const [monthly, setMonthly] = useState(String(agentPermissions.monthlyLimit || ''))
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [syncNote, setSyncNote] = useState('')

  const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0 }
  const vals = { perTx: num(perTx), daily: num(daily), weekly: num(weekly), monthly: num(monthly) }

  // 0 means "no limit". Only compare limits that are actually set.
  const error = (() => {
    if (vals.perTx && vals.daily && vals.perTx > vals.daily) return 'One payment can\'t be more than the daily limit.'
    if (vals.daily && vals.weekly && vals.daily > vals.weekly) return 'The daily limit can\'t be more than the weekly limit.'
    if (vals.weekly && vals.monthly && vals.weekly > vals.monthly) return 'The weekly limit can\'t be more than the monthly limit.'
    if (vals.perTx && vals.weekly && vals.perTx > vals.weekly) return 'One payment can\'t be more than the weekly limit.'
    if (vals.daily && vals.monthly && vals.daily > vals.monthly) return 'The daily limit can\'t be more than the monthly limit.'
    return ''
  })()

  const save = async () => {
    if (error || saving) return
    const limits = { perTxLimit: vals.perTx, dailyLimit: vals.daily, weeklyLimit: vals.weekly, monthlyLimit: vals.monthly }
    setAgentPermissions(limits)
    setSaving(true)
    const token = agentWallet.userToken
    const onServer = token ? await saveServerLimits(token, limits) : false
    setSaving(false)
    if (onServer) {
      onSaved?.()
      setSaved(true)
      setTimeout(onClose, 700)
    } else {
      setSyncNote('Saved on this phone. Sign in again to sync other devices.')
    }
  }

  const fields = [
    { label: 'Per payment', hint: 'The most your agent can send at once', val: perTx,   set: setPerTx   },
    { label: 'Per day',     hint: 'Total in any 24 hours',               val: daily,   set: setDaily   },
    { label: 'Per week',    hint: 'Total in any 7 days',                 val: weekly,  set: setWeekly  },
    { label: 'Per month',   hint: 'Total in any 30 days',                val: monthly, set: setMonthly },
  ]

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Spending limits"
      style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 3000, background: C.bg, display: 'flex', justifyContent: 'center', overflowY: 'auto' }}
    >
      <div style={{ width: '100%', maxWidth: 520, padding: '12px 20px max(28px, env(safe-area-inset-bottom))', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, marginBottom: 6 }}>
          <button onClick={onClose} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ArrowLeft size={18} color={C.text} />
          </button>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, color: C.text, letterSpacing: '-0.03em' }}>Spending limits</h1>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 14 }}>
          {fields.map(f => (
            <label key={f.label} style={{ display: 'block' }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: C.text }}>{f.label}</span>
              <span style={{ display: 'block', fontSize: 12.5, color: C.t3, margin: '1px 0 6px' }}>{f.hint}</span>
              <span style={{ position: 'relative', display: 'block' }}>
                <input
                  type="text" inputMode="decimal" placeholder="No limit" value={f.val}
                  onChange={e => f.set(e.target.value.replace(/[^0-9.]/g, ''))}
                  style={{ width: '100%', boxSizing: 'border-box', height: 52, padding: '0 64px 0 14px', border: `1px solid ${C.bdr}`, borderRadius: 14, fontFamily: F, fontSize: 17, fontWeight: 600, color: C.text, background: C.surf, outline: 'none' }}
                />
                <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', fontSize: 13, fontWeight: 600, color: C.t3 }}>USDC</span>
              </span>
            </label>
          ))}
        </div>

        {error && <div role="alert" style={{ fontSize: 13, color: RED, marginBottom: 12 }}>{error}</div>}
        {syncNote && <div role="status" style={{ fontSize: 13, color: AMBER, marginBottom: 12, lineHeight: 1.45 }}>{syncNote}</div>}

        <button
          onClick={() => { void save() }}
          disabled={!!error || saved || saving}
          style={{ width: '100%', minHeight: 54, border: 'none', borderRadius: 16, background: error ? C.surf2 : saved ? GREEN : BLUE, color: error ? C.t3 : '#fff', fontFamily: F, fontSize: 16, fontWeight: 600, cursor: error ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          {saved ? <><Check size={18} /> Saved</> : saving ? 'Saving...' : 'Save limits'}
        </button>

      </div>
    </div>,
    document.body,
  )
}

// ── Unified bottom drawer ─────────────────────────────────────────────────────
type DrawerView = 'capabilities' | null

const DRAWER_TITLES: Record<Exclude<DrawerView, null>, string> = {
  capabilities: 'Agent Capabilities',
}

function ActionDrawer({ view, onClose, C }: {
  view: Exclude<DrawerView, null>
  onClose: () => void
  C: ReturnType<typeof useNanTheme>
}) {
  const content = (() => {
    if (view === 'capabilities') {
      const { agentPermissions: perms, setAgentPermissions: setPerms } = useAppStore.getState()
      const caps = [
        { key: 'canSend'        as const, label: 'Send USDC',          note: 'Send to permitted addresses',      icon: '→' },
        { key: 'canPayServices' as const, label: 'Pay for services',   note: 'Pay APIs & tools on your behalf',  icon: '⚡' },
        { key: 'canRecurring'   as const, label: 'Recurring payments', note: 'Scheduled automatic payments',     icon: '↻' },
        { key: 'canBridge'      as const, label: 'Bridge USDC',        note: 'Move USDC across chains',          icon: '⇄' },
        { key: 'canSwap'        as const, label: 'Swap tokens',        note: 'Convert USDC to other tokens',     icon: '⇌' },
      ]
      return (
        <div>
          <div style={{ fontSize: 13, color: C.t2, marginBottom: 18, lineHeight: 1.5 }}>
            Set what your agent can do.
          </div>
          {caps.map(({ key, label, note, icon }) => {
            const enabled = perms[key] !== false
            return (
              <div key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '13px 0', borderBottom: `1px solid ${C.bdr}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 34, height: 34, borderRadius: 10, background: enabled ? 'rgba(18,89,245,0.10)' : C.surf2, border: `1px solid ${enabled ? 'rgba(18,89,245,0.2)' : C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>
                    {icon}
                  </div>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: enabled ? C.text : C.t3 }}>{label}</div>
                    <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>{note}</div>
                  </div>
                </div>
                <button
                  onClick={() => setPerms({ [key]: !enabled })}
                  style={{
                    width: 44, height: 26, minWidth: 0, minHeight: 0, padding: 0, borderRadius: 13, border: 'none', cursor: 'pointer',
                    background: enabled ? BLUE : C.surf2,
                    position: 'relative', flexShrink: 0, transition: 'background 0.2s',
                    WebkitTapHighlightColor: 'transparent',
                  }}
                  aria-checked={enabled} role="switch"
                >
                  <div style={{
                    position: 'absolute', top: 3, left: enabled ? 21 : 3,
                    width: 20, height: 20, borderRadius: '50%', background: '#fff',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.22)', transition: 'left 0.2s',
                  }} />
                </button>
              </div>
            )
          })}
        </div>
      )
    }

    return null
  })()

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={DRAWER_TITLES[view]}
      style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1100, background: C.bg ?? 'var(--nan-bg)', display: 'flex', justifyContent: 'center' }}
    >
      <div style={{
        width: '100%', maxWidth: 560, height: '100%',
        padding: '0 0 max(24px, env(safe-area-inset-bottom))',
        display: 'flex', flexDirection: 'column',
      }}>
        {/* Header with back arrow */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '12px 16px 8px' }}>
          <button onClick={onClose} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }}>
            <ArrowLeft size={18} color={C.text} />
          </button>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, color: C.text, letterSpacing: '-0.03em' }}>{DRAWER_TITLES[view]}</h1>
        </div>
        {/* Scrollable body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0 20px 16px', WebkitOverflowScrolling: 'touch' as const }}>
          {content}
        </div>
      </div>
    </div>
  )
}

// Settings: limits, what the agent may do, and wallet details live here, off the main screen.
function AgentSettingsPage({ C, onClose, onLimits, onCapabilities, onDisconnect, chainLabel, createdLabel }: {
  C: ReturnType<typeof useNanTheme>
  onClose: () => void
  onLimits: () => void
  onCapabilities: () => void
  onDisconnect: () => void
  chainLabel: string
  createdLabel: string
}) {
  const { agentWallet, agentPermissions } = useAppStore()
  const [detailsOpen, setDetailsOpen] = useState(false)
  const keys = ['canSend', 'canPayServices', 'canRecurring', 'canBridge', 'canSwap'] as const
  const enabledCount = keys.filter(k => agentPermissions[k] !== false).length
  const row = { width: '100%', minHeight: 64, padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, cursor: 'pointer', fontFamily: F, textAlign: 'left', WebkitTapHighlightColor: 'transparent' } as const
  const title = { display: 'block', fontSize: 15.5, fontWeight: 600, color: C.text } as const
  const sub = { display: 'block', fontSize: 12.5, color: C.t3, marginTop: 1 } as const

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Agent wallet settings" onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(4,10,40,0.5)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px 18px', fontFamily: F }}>
      <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 400, maxHeight: '86dvh', overflowY: 'auto', boxSizing: 'border-box', padding: '16px 16px 14px', background: C.bg, color: C.text, borderRadius: 28, boxShadow: '0 24px 60px rgba(3,10,48,0.4)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, color: C.text, letterSpacing: '-0.025em' }}>Your agent</h1>
          <button onClick={onClose} aria-label="Close" style={{ width: 36, height: 36, borderRadius: 18, flexShrink: 0, background: C.surf2, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}>
            <X size={17} color={C.text} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <button onClick={onLimits} style={row}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <Shield size={20} color={BLUE} strokeWidth={1.9} />
              <span style={{ minWidth: 0 }}>
                <span style={title}>Spending limits</span>
                <span style={sub}>{agentPermissions.perTxLimit > 0 ? `${agentPermissions.perTxLimit} per payment` : 'No per-payment limit'}{agentPermissions.dailyLimit > 0 ? ` · ${agentPermissions.dailyLimit} per day` : ''}</span>
              </span>
            </span>
            <ChevronRight size={18} color={C.t3} />
          </button>

          <button onClick={onCapabilities} style={row}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <Zap size={20} color={BLUE} strokeWidth={1.9} />
              <span style={{ minWidth: 0 }}>
                <span style={title}>What your agent can do</span>
                <span style={sub}>{enabledCount} of {keys.length} allowed</span>
              </span>
            </span>
            <ChevronRight size={18} color={C.t3} />
          </button>

          <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, overflow: 'hidden' }}>
            <button onClick={() => setDetailsOpen(o => !o)} aria-expanded={detailsOpen} style={{ ...row, border: 'none', borderRadius: 0, background: 'transparent' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Info size={20} color={BLUE} strokeWidth={1.9} />
                <span style={title}>About this wallet</span>
              </span>
              {detailsOpen ? <ChevronDown size={18} color={C.t3} /> : <ChevronRight size={18} color={C.t3} />}
            </button>
            {detailsOpen && (
              <div style={{ padding: '0 16px 4px', borderTop: `1px solid ${C.bdr}` }}>
                <InfoRow label="Wallet address" value={agentWallet.address ?? '-'}  mono C={C} />
                <InfoRow label="Wallet ID"      value={agentWallet.walletId ?? '-'} mono C={C} />
                <InfoRow label="Network"        value={chainLabel}                        C={C} />
                <InfoRow label="Asset"          value="USDC"                              C={C} />
                <InfoRow label="Account type"   value={agentWallet.accountType ?? '-'}    C={C} />
                <InfoRow label="Wallet status"  value={agentWallet.walletState ?? 'LIVE'} C={C} />
                <InfoRow label="Infrastructure" value="Circle Agent Stack"                C={C} />
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0' }}>
                  <span style={{ fontSize: 12, color: C.t2 }}>Created</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{createdLabel}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <button onClick={onDisconnect} style={{ width: '100%', minHeight: 48, marginTop: 14, background: 'none', border: 'none', borderRadius: 12, fontSize: 14.5, fontWeight: 600, color: RED, fontFamily: F, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, WebkitTapHighlightColor: 'transparent' }}>
          <AlertTriangle size={15} color={RED} strokeWidth={2} />
          Disconnect Agent Wallet
        </button>
      </div>
    </div>,
    document.body,
  )
}

/** Logs out of the Agent Wallet after a confirmation. The funds stay safe and the wallet stays the person's. Returns true when it went ahead. */
export function disconnectAgentWallet(): boolean {
  if (!window.confirm('Log out of your Agent Wallet? Your funds stay safe, and the wallet stays yours.')) return false
  // Logging out is the one thing that ends the Agent Wallet session. The wallet stays this account's.
  void dropAgentSession(); clearAgentSession()
  useAppStore.getState().setAgentWallet({ provisioned: false, address: undefined, walletId: undefined, balance_usdc: '0', userToken: undefined, encryptionKey: undefined, lastRefreshed: undefined })
  awLoginRes = null
  return true
}

/** The Agent Wallet settings, opened from Profile: spending limits, what the agent can do, wallet details and disconnect. */
export function AgentSettingsHost({ onClose, onDisconnect }: { onClose: () => void; /** Runs instead of the built-in log out, for a screen that has to move on afterwards. */ onDisconnect?: () => void }) {
  const C = useNanTheme()
  const agentWallet = useAppStore(s => s.agentWallet)
  const [policyOpen, setPolicyOpen] = useState(false)
  const [drawer, setDrawer] = useState<DrawerView>(null)
  const chainLabel = agentWallet.blockchain ? agentWallet.blockchain.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'Arc'
  const createdLabel = agentWallet.createDate ? new Date(agentWallet.createDate).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' }) : '-'
  return (
    <>
      {/* The settings card steps aside while a sub-page is open, and comes back when it closes. */}
      {!drawer && !policyOpen && (
        <AgentSettingsPage C={C} onClose={onClose} onLimits={() => setPolicyOpen(true)} onCapabilities={() => setDrawer('capabilities')}
          onDisconnect={() => { if (onDisconnect) onDisconnect(); else if (disconnectAgentWallet()) onClose() }} chainLabel={chainLabel} createdLabel={createdLabel} />
      )}
      {policyOpen && createPortal(<ManagePolicyModal onClose={() => setPolicyOpen(false)} C={C} />, document.body)}
      {drawer && createPortal(<ActionDrawer view={drawer} onClose={() => setDrawer(null)} C={C} />, document.body)}
    </>
  )
}

type AgentStore = ReturnType<typeof useAppStore.getState>

interface AgentRow {
  key: string
  time: number
  label: string
  sublabel: string
  amount: string
  amountColor: string
  sign: string
  txHash?: string
  status?: string
  paid?: boolean
}

// Everything the agent has done: service payments plus sends and recurring runs it started.
function buildAgentRows(agentSpendLog: AgentStore['agentSpendLog'], activity: AgentStore['activity']): AgentRow[] {
  return [
    ...agentSpendLog.map(e => ({
      key:         e.id,
      time:        new Date(e.timestamp).getTime(),
      label:       e.service_name,
      sublabel:    'Service payment',
      amount:      e.amount_usdc.toFixed(4),
      amountColor: AMBER,
      sign:        '-',
      txHash:      e.txId,
      paid:        e.paid,
    })),
    ...activity.filter(a => a.agentInitiated).map(a => ({
      key:         a.id,
      time:        new Date(a.timestamp).getTime(),
      label:       a.description || a.type,
      sublabel:    a.type === 'sent' ? 'Agent Send' : a.type === 'swap' ? 'Agent Swap' : a.type === 'bridge' ? 'Agent Bridge' : 'Agent Payment',
      amount:      String(a.amount),
      amountColor: a.sign === '+' ? GREEN : RED,
      sign:        a.sign,
      txHash:      a.txHash,
      status:      a.status,
    })),
  ].sort((a, b) => b.time - a.time)
}

const welcomeKey = (id: string) => `nan_agent_welcome_${id.toLowerCase()}`

// Shown once, right after the agent wallet is created.
function AgentWelcome({ C, onClose, onFund, onLimits }: { C: ReturnType<typeof useNanTheme>; onClose: () => void; onFund: () => void; onLimits: () => void }) {
  const steps = [
    { n: '1', text: 'Add some USDC so I can get to work.' },
    { n: '2', text: 'Set spending limits so I always stay in budget.' },
    { n: '3', text: 'Chat with me any time to pay, send or swap by typing.' },
  ]
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Welcome to your Agent Wallet"
      style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div style={{ width: '100%', maxWidth: 520, background: C.bg, borderRadius: '24px 24px 0 0', padding: '8px 22px max(26px, env(safe-area-inset-bottom))', boxSizing: 'border-box', textAlign: 'center' }}>
        <div style={{ margin: '0 auto 6px', width: 40, height: 4, borderRadius: 2, background: C.bdr }} />
        <div style={{ margin: '10px 0 2px' }}><AgentRobot size={120} mood="wave" label="Nαn AI robot waving hello" /></div>
        <div style={{ fontSize: 24, fontWeight: 600, color: C.text, letterSpacing: '-0.02em' }}>Hi! I'm Nαn AI.</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left', marginBottom: 20 }}>
          {steps.map(st => (
            <div key={st.n} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ width: 28, height: 28, borderRadius: 14, background: C.surf2, color: BLUE, fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{st.n}</span>
              <span style={{ fontSize: 15, color: C.text, lineHeight: 1.4 }}>{st.text}</span>
            </div>
          ))}
        </div>
        <button onClick={onFund} style={{ width: '100%', minHeight: 54, border: 'none', borderRadius: 16, background: BLUE, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>Add money</button>
        <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
          <button onClick={onLimits} style={{ flex: 1, minHeight: 50, border: `1px solid ${C.bdr}`, borderRadius: 16, background: C.surf, color: C.text, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>Set limits</button>
          <button onClick={onClose} style={{ flex: 1, minHeight: 50, border: 'none', borderRadius: 16, background: 'none', color: C.t2, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>Maybe later</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

type DashTab = 'overview' | 'activity'

const PRIMARY_TABS: { id: DashTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'activity', label: 'Activity' },
]

function DashboardScreen({ C: baseC, onDisconnect }: { C: ReturnType<typeof useNanTheme>; onDisconnect: () => void; onBack: () => void }) {
  // The dashboard lives on the Nαn blue page, so its cards use a white-on-blue palette whatever the app theme is.
  const C: ReturnType<typeof useNanTheme> = { ...baseC, isDark: true, bg: '#0B3BA8', surf: 'rgba(5,30,115,0.55)', surf2: 'rgba(255,255,255,0.12)', surf3: 'rgba(255,255,255,0.18)', bdr: 'rgba(255,255,255,0.14)', bdr2: 'rgba(255,255,255,0.22)', text: '#FFFFFF', t2: 'rgba(255,255,255,0.74)', t3: 'rgba(255,255,255,0.52)' }
  const { agentWallet, setAgentWallet, agentSpendLog, activity, recurringTasks, setActiveView, agentPermissions, setAgentPermissions, auth } = useAppStore()
  // Detect if agent wallet shares the same address as the main NAN wallet
  // (affects users who set up the agent wallet before the refId='agent' fix)
  const mainAddr = (auth?.circleWalletAddress ?? auth?.walletAddress ?? '').toLowerCase()
  const agentAddr = (agentWallet.address ?? '').toLowerCase()
  const sameAddressAsMain = !!(mainAddr && agentAddr && mainAddr === agentAddr)
  const [dashTab, setDashTab]         = useState<DashTab>('overview')
  const welcomeId = agentWallet.walletId ?? agentWallet.address ?? ''
  const [welcomeOpen, setWelcomeOpen] = useState(() => {
    try { return !!welcomeId && !localStorage.getItem(welcomeKey(welcomeId)) } catch { return false }
  })
  const closeWelcome = () => {
    try { localStorage.setItem(welcomeKey(welcomeId), '1') } catch { /* storage blocked */ }
    setWelcomeOpen(false)
  }
  const [refreshing, setRefreshing]   = useState(false)
  const [policyOpen, setPolicyOpen]   = useState(false)
  const [fundOpen, setFundOpen]       = useState(false)
  const [agentOpen, setAgentOpen]     = useState(false)
  const [servicesOpen, setServicesOpen] = useState(false)

  const totalSpent = agentSpendLog.reduce((s, e) => s + e.amount_usdc, 0)
  const balance    = parseFloat(agentWallet.balance_usdc || '0')
  const isActive   = agentWallet.walletState === 'LIVE' || !agentWallet.walletState

  const refresh = useCallback(async () => {
    setRefreshing(true)
    // After a reload or an unlock the session is not in memory yet: get it from the server first, so nobody has to sign in again just to see a balance.
    let userToken = useAppStore.getState().agentWallet.userToken
    if (!userToken) { await ensureAgentSession(); userToken = useAppStore.getState().agentWallet.userToken }
    if (!userToken) { setRefreshing(false); return }
    try {
      const r = await fetch('/api/agent-wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-token': userToken },
        body: JSON.stringify({ action: 'status', userToken }),
      })
      const d = await r.json() as {
        provisioned?: boolean; address?: string; walletId?: string; balance_usdc?: string
        blockchain?: string; accountType?: string; custodyType?: string; createDate?: string | null; walletState?: string
      }
      const patch = {
        provisioned: d.provisioned ?? false,
        address: d.address, walletId: d.walletId,
        balance_usdc: d.balance_usdc ?? '0',
        lastRefreshed: new Date().toISOString(),
        blockchain: d.blockchain,
        accountType: d.accountType,
        custodyType: d.custodyType,
        createDate: d.createDate,
        walletState: d.walletState,
      }
      setAgentWallet(patch)
      if (d.address) void syncAgentWallet(d.address, patch)
    } catch { /* keep stale state */ }
    setRefreshing(false)
  }, [setAgentWallet])

  // Load balance on mount — deferred so it runs outside the render cycle
  const mountedRef = useRef(false)
  useEffect(() => {
    if (mountedRef.current) return
    mountedRef.current = true
    const t = setTimeout(() => { void refresh() }, 0)
    return () => clearTimeout(t)
  }, [refresh])

  // ── Agent progress: limits chosen, first deposit, spend today ──────────────
  const limitsKey = `nan_agent_limits_${welcomeId.toLowerCase()}`
  const [limitsSet, setLimitsSet] = useState(() => {
    try { return !!welcomeId && !!localStorage.getItem(limitsKey) } catch { return false }
  })
  const markLimitsSet = useCallback(() => {
    try { localStorage.setItem(limitsKey, '1') } catch { /* storage blocked */ }
    setLimitsSet(true)
  }, [limitsKey])
  // Pull the limits saved on the server so every device shows the same ones.
  const limitsToken = agentWallet.userToken
  useEffect(() => {
    if (!limitsToken) return
    let live = true
    void loadServerLimits(limitsToken).then(l => {
      if (live && l) {
        setAgentPermissions({ perTxLimit: l.perTxLimit, dailyLimit: l.dailyLimit, weeklyLimit: l.weeklyLimit, monthlyLimit: l.monthlyLimit })
        markLimitsSet()
      }
    })
    return () => { live = false }
  }, [limitsToken, setAgentPermissions, markLimitsSet])

  const [migDismissed, setMigDismissed] = useState(false)

  const [cheering, setCheering] = useState(false)

  // Celebrate once, when an empty wallet receives its first USDC.
  useEffect(() => {
    if (!welcomeId || refreshing) return
    const seenEmpty = `nan_agent_seen_empty_${welcomeId.toLowerCase()}`
    const cheered = `nan_agent_cheered_${welcomeId.toLowerCase()}`
    const t = setTimeout(() => {
      try {
        if (balance <= 0) { localStorage.setItem(seenEmpty, '1'); return }
        if (localStorage.getItem(seenEmpty) && !localStorage.getItem(cheered)) {
          localStorage.setItem(cheered, '1')
          setCheering(true)
        }
      } catch { /* storage blocked */ }
    }, 0)
    return () => clearTimeout(t)
  }, [balance, refreshing, welcomeId])
  useEffect(() => {
    if (!cheering) return
    const t = setTimeout(() => setCheering(false), 6000)
    return () => clearTimeout(t)
  }, [cheering])

  const ask = (text: string) => askAgent(text, setActiveView)
  const agentRows = buildAgentRows(agentSpendLog, activity)
  const dayCutoff = new Date().getTime() - 86_400_000
  const spentToday = agentRows
    .filter(r => r.sign === '-' && r.status !== 'failed' && r.time >= dayCutoff)
    .reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0)
  const dailyLimit = agentPermissions.dailyLimit
  const budgetPct = dailyLimit > 0 ? (spentToday / dailyLimit) * 100 : 0
  const robotMood: 'idle' | 'cheer' | 'warn' = cheering ? 'cheer' : budgetPct >= 80 ? 'warn' : 'idle'

  const chainLabel = agentWallet.blockchain
    ? agentWallet.blockchain.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    : 'Arc'

  // Derive a stable label from the ISO timestamp string — no Date.now() at render time
  const lastRefreshedLabel = agentWallet.lastRefreshed
    ? new Date(agentWallet.lastRefreshed).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <div style={{ fontFamily: F, margin: '-12px -16px -20px', boxSizing: 'border-box', overflowX: 'hidden', display: 'flex', flexDirection: 'column', minHeight: '100dvh', background: baseC.isDark ? baseC.bg : '#FFFFFF' }}>

      {/* ── Migration notice: agent address = main address (pre-fix users) ─── */}
      {sameAddressAsMain && !migDismissed && (
        <div style={{ margin: '10px 16px 0', padding: '12px 14px', borderRadius: 12, background: 'rgba(255,149,0,0.08)', border: '1px solid rgba(255,149,0,0.3)', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <AlertTriangle size={16} color={AMBER} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: AMBER, marginBottom: 3 }}>Agent Wallet update needed</div>
            <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.5, marginBottom: 10 }}>
              Your Agent Wallet shares your main address. Tap Fix Now to give it its own.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={onDisconnect}
                style={{ padding: '7px 14px', borderRadius: 8, background: AMBER, color: '#fff', border: 'none', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: F }}
              >
                Fix Now
              </button>
              <button
                onClick={() => setMigDismissed(true)}
                style={{ padding: '7px 14px', borderRadius: 8, background: 'none', color: C.t3, border: `1px solid ${C.bdr}`, fontSize: 12, cursor: 'pointer', fontFamily: F }}
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Scrollable content ──────────────────────────────────────────────── */}
      <div style={{
        flex: 1, overflowY: 'auto', overflowX: 'hidden', position: 'relative', background: 'transparent',
        // A column, so the blue body below can grow to the bottom of the page and no white strip is left above the nav.
        display: 'flex', flexDirection: 'column',
        padding: '6px 16px 0',
        paddingBottom: 0,
        WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none',
        boxSizing: 'border-box',
      }}>

      {/* ── Header: on a white page. Ask bar, balance, limits pill and four round actions ── */}
      {(() => {
        const [whole, cents] = balance.toFixed(2).split('.')
        const glass = baseC.isDark ? 'rgba(255,255,255,0.10)' : '#EEF3FD'
        const ink = baseC.text, soft = baseC.t2, faint = baseC.t3
        const round = (Icon: React.ElementType, label: string, onClick: () => void) => (
          <button key={label} onClick={onClick} aria-label={label}
            style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: 0, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, color: ink, WebkitTapHighlightColor: 'transparent' }}>
            <span aria-hidden style={{ width: 46, height: 46, borderRadius: 23, background: BLUE, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 18px rgba(18,89,245,0.26)' }}><Icon size={20} strokeWidth={1.9} /></span>
            <span style={{ fontSize: 12, fontWeight: 600 }}>{label}</span>
          </button>
        )
        return (
          <div style={{ position: 'relative', flexShrink: 0, margin: '-6px -16px 6px', padding: '8px 16px 8px', color: ink, overflow: 'hidden' }}>
            {/* Top row: close, the "ask your agent" bar, settings */}
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
              <button onClick={() => setAgentOpen(true)} aria-label="About your agent" style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, padding: 0, overflow: 'hidden', background: '#E3ECFD', border: '2px solid rgba(18,89,245,0.25)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }}>
                <AgentRobot size={34} mood={robotMood} label="Nαn AI robot" />
              </button>
              <button onClick={() => ask('')} aria-label="Ask your agent" style={{ flex: 1, minWidth: 0, height: 40, padding: '0 14px', borderRadius: 20, background: glass, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, color: faint, fontFamily: F, fontSize: 14, textAlign: 'left', WebkitTapHighlightColor: 'transparent' }}>
                <Search size={16} /> <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Ask your agent</span>
              </button>
            </div>

            {/* Balance */}
            <div style={{ position: 'relative', textAlign: 'center', marginTop: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 500, color: soft }}>Agent Wallet · {chainLabel}</div>
              {refreshing ? (
                <div style={{ height: 40, width: 150, margin: '4px auto 0', borderRadius: 14, background: glass, animation: 'nan-shimmer 1.4s ease infinite' }} />
              ) : (
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', margin: '2px 0 0', fontVariantNumeric: 'tabular-nums' }}>
                  <span style={{ fontSize: 'clamp(34px, 10vw, 40px)', fontWeight: 600, letterSpacing: '-0.04em', lineHeight: 1.1 }}>${Number(whole).toLocaleString('en')}</span>
                  <span style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', opacity: 0.85 }}>.{cents}</span>
                </div>
              )}
              <div style={{ minHeight: 16, marginTop: 0 }}><LocalWorth amount={balance} style={{ color: soft }} /></div>
              {!isActive && <div style={{ marginTop: 6, fontSize: 13, color: AMBER, fontWeight: 600 }}>This wallet is inactive</div>}
              <button onClick={() => setPolicyOpen(true)} style={{ marginTop: 6, height: 32, padding: '0 16px', borderRadius: 16, border: 'none', background: glass, color: BLUE, fontFamily: F, fontSize: 14, fontWeight: 600, cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}>
                Spending limits
              </button>
            </div>

            {/* Four round actions */}
            <div style={{ position: 'relative', display: 'flex', gap: 8, marginTop: 12 }}>
              {round(Plus, 'Add money', () => setFundOpen(true))}
              {round(Sparkles, 'Ask', () => ask(''))}
              {round(Zap, 'Pay service', () => setServicesOpen(true))}
              {round(Send, 'Send', () => ask('Send USDC to '))}
            </div>

            <button onClick={() => void refresh()} aria-label="Refresh balance" style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6, margin: '6px auto 0', minHeight: 20, padding: '0 8px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 12, color: faint }}>
              <RefreshCw size={12} style={{ animation: refreshing ? 'aw-spin 1s linear infinite' : 'none' }} />
              {refreshing ? 'Updating…' : lastRefreshedLabel ? `Updated ${lastRefreshedLabel}` : 'Refresh'}
            </button>
          </div>
        )
      })()}

      {/* ── Blue body: the tabs and everything under them sit on the Nαn blue ── */}
      <div style={{ background: '#1259F5', flex: '1 0 auto', margin: '10px -16px 0', padding: '12px 16px max(96px, calc(env(safe-area-inset-bottom) + 84px))', borderRadius: '28px 28px 0 0', minHeight: 'calc(100dvh - 400px)' }}>

      {/* ── Tabs ──────────────────────────────────────────────────────────── */}
      <div role="tablist" aria-label="Agent wallet sections" style={{ display: 'flex', borderBottom: `1px solid ${C.bdr}`, marginBottom: 8 }}>
        {PRIMARY_TABS.map(t => {
          const active = dashTab === t.id
          return (
            <button key={t.id} role="tab" aria-selected={active} onClick={() => setDashTab(t.id)} style={{
              flex: 1, minHeight: 38, border: 'none', borderBottom: `2px solid ${active ? '#fff' : 'transparent'}`, marginBottom: -1,
              background: 'transparent', cursor: 'pointer', fontFamily: F, fontSize: 14,
              fontWeight: active ? 700 : 500, color: active ? '#fff' : C.t3, WebkitTapHighlightColor: 'transparent',
            }}>
              {t.label}
            </button>
          )
        })}
      </div>

      {/* ══ ACTIVITY TAB ══════════════════════════════════════════════════════ */}
      {dashTab === 'activity' && (() => {
        // Agent Wallet activity only — main wallet activity lives in the main Activity page.
        // agentSpendLog = service payments; activity entries with agentInitiated = send/recurring txs.
        const ARC_EXPLORER = 'https://explorer.arc.io'

        const rows = buildAgentRows(agentSpendLog, activity)

        // Group by date
        const groups: Map<string, AgentRow[]> = new Map()
        rows.forEach(r => {
          const d = new Date(r.time)
          const now = new Date()
          const diff = (now.getTime() - d.getTime()) / 86400000
          let dlabel: string
          if (diff < 1) dlabel = 'Today'
          else if (diff < 2) dlabel = 'Yesterday'
          else dlabel = d.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })
          if (!groups.has(dlabel)) groups.set(dlabel, [])
          groups.get(dlabel)!.push(r)
        })

        return (
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>Agent Wallet Activity</span>
              {rows.length > 0 && (
                <span style={{ fontSize: 12, color: C.t3, fontFamily: MONO }}>
                  Total: -{totalSpent.toFixed(4)} USDC
                </span>
              )}
            </div>

            {rows.length === 0 ? (
              <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, padding: '36px 20px', textAlign: 'center' }}>
                <Clock size={24} color={C.t3} style={{ margin: '0 auto 10px', display: 'block' }} />
                <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 4 }}>No activity yet</div>
                <div style={{ fontSize: 12, color: C.t3 }}>Agent sends, service payments and recurring transactions appear here</div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {[...groups.entries()].map(([dlabel, groupRows]) => (
                  <div key={dlabel}>
                    {/* Date group header */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <span style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{dlabel}</span>
                      <div style={{ flex: 1, height: 1, background: C.bdr }} />
                      <span style={{ fontSize: 10, color: C.t3 }}>{groupRows.length} tx{groupRows.length !== 1 ? 's' : ''}</span>
                    </div>

                    <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, overflow: 'hidden' }}>
                      {groupRows.map((row, i) => {
                        const isLast = i === groupRows.length - 1
                        const ts = new Date(row.time)
                        const txUrl = row.txHash ? `${ARC_EXPLORER}/tx/${row.txHash}` : null
                        return (
                          <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', borderBottom: isLast ? 'none' : `1px solid ${C.bdr}` }}>
                            {/* Icon */}
                            <div style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0, background: 'rgba(18,89,245,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Coins size={13} color={BLUE} />
                            </div>

                            {/* Label + meta */}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 12, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.label}</div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 6px', marginTop: 2 }}>
                                <span style={{ fontSize: 10, color: C.t3 }}>
                                  {ts.toLocaleDateString('en', { month: 'short', day: 'numeric' })} · {ts.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                                <span style={{ fontSize: 10, color: C.t3 }}>{row.sublabel}</span>
                                {row.status && (
                                  <span style={{ fontSize: 10, color: row.status === 'confirmed' ? GREEN : AMBER, fontWeight: 600 }}>{row.status}</span>
                                )}
                                {row.paid !== undefined && (
                                  <span style={{ fontSize: 10, color: row.paid ? GREEN : AMBER, fontWeight: 600 }}>{row.paid ? 'settled' : 'pending'}</span>
                                )}
                              </div>
                            </div>

                            {/* Amount + explorer link */}
                            <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                              <div style={{ fontSize: 12, fontWeight: 600, color: row.amountColor, fontFamily: MONO }}>
                                {row.sign}{row.amount} USDC
                              </div>
                              {txUrl ? (
                                <a
                                  href={txUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  style={{ fontSize: 10, color: BLUE, fontFamily: MONO, display: 'flex', alignItems: 'center', gap: 3, textDecoration: 'none' }}
                                >
                                  {row.txHash!.slice(0, 6)}…{row.txHash!.slice(-4)}
                                  <ExternalLink size={9} />
                                </a>
                              ) : (
                                <span style={{ fontSize: 10, color: C.t3 }}>-</span>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })()}

      {/* ══ OVERVIEW TAB ══════════════════════════════════════════════════════ */}
      {dashTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>

          {/* ── Robot greeter ─────────────────────────────────────────────────── */}
          {(() => {
            const rows = agentRows
            const msg = cheering
              ? 'Your first deposit is in. Let us get to work!'
              : robotMood === 'warn'
                ? budgetPct >= 100 ? 'I have reached my daily limit. I will wait until tomorrow.' : 'Careful, I am close to my daily limit.'
                : balance <= 0
                  ? 'My wallet is empty. Add USDC to get started.'
                  : rows.length === 0
                    ? 'I am Nαn AI, ready to pay, send or swap for you.'
                    : `I have handled ${rows.length} ${rows.length === 1 ? 'payment' : 'payments'} so far. What next?`
            return (
              <>
                <button onClick={() => ask('')} style={{ width: '100%', minHeight: 52, padding: '6px 12px', display: 'flex', alignItems: 'center', gap: 10, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, cursor: 'pointer', fontFamily: F, textAlign: 'left', WebkitTapHighlightColor: 'transparent' }}>
                  <AgentRobot size={38} mood={robotMood} label={robotMood === 'cheer' ? 'Nαn AI robot celebrating' : robotMood === 'warn' ? 'Nαn AI robot warning about the daily limit' : undefined} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, color: C.text, lineHeight: 1.3 }}>{msg}</span>
                  </span>
                  <ChevronRight size={18} color={C.t3} />
                </button>

                <StartChecklist C={C} steps={[
                  { id: 'fund', label: 'Fund your wallet', hint: 'Add USDC so your agent can pay', done: balance > 0 || rows.length > 0, onClick: () => setFundOpen(true) },
                  { id: 'limits', label: 'Set spending limits', hint: 'Choose how much it may spend', done: limitsSet, onClick: () => setPolicyOpen(true) },
                  { id: 'task', label: 'Give it a first task', hint: 'Ask Nαn AI to pay or send', done: rows.length > 0, onClick: () => ask('Find a service I can pay for and run it for me. ') },
                ]} />

                {(balance > 0 || spentToday > 0) && (
                  <BudgetRing C={C} spentToday={spentToday} dailyLimit={dailyLimit} onChangeLimit={() => setPolicyOpen(true)} />
                )}

                <AskChips C={C} onAsk={ask} />

                {/* ── Recent activity ─────────────────────────────────────────── */}
                <section aria-label="Recent agent activity" style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, overflow: 'hidden' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 14px 0' }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>Recent activity</span>
                    {rows.length > 0 && (
                      <button onClick={() => setDashTab('activity')} style={{ minHeight: 36, padding: '0 4px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 13.5, fontWeight: 600, color: '#8FB4FF' }}>See all</button>
                    )}
                  </div>
                  {rows.length === 0 ? (
                    <div style={{ padding: '2px 14px 12px', fontSize: 13, color: C.t3 }}>Nothing yet</div>
                  ) : (
                    <div style={{ padding: '0 14px 2px' }}>
                      {rows.slice(0, 3).map((r, i, arr) => (
                        <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 46, borderBottom: i === arr.length - 1 ? 'none' : `1px solid ${C.bdr}` }}>
                          <span style={{ width: 32, height: 32, borderRadius: 16, background: C.surf2, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            {r.sublabel === 'Service payment' ? <Zap size={16} color={BLUE} /> : <Send size={16} color={BLUE} />}
                          </span>
                          <span style={{ flex: 1, minWidth: 0 }}>
                            <span style={{ display: 'block', fontSize: 15, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
                            <span style={{ display: 'block', fontSize: 13, color: C.t2 }}>{r.sublabel} · {new Date(r.time).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</span>
                          </span>
                          <span style={{ fontSize: 15, fontWeight: 600, color: r.amountColor, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{r.sign}{r.amount}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )
          })()}

          {/* ── Pending recurring payments ──────────────────────────────────────── */}
          {(() => {
            const pending = recurringTasks.filter(t => t.active && t.frequency !== 'manual' && t.nextRunAt)
            if (!pending.length) return null
            return (
              <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '13px 16px 10px', borderBottom: `1px solid ${C.bdr}` }}>
                  <div style={{ fontSize: 10, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Upcoming Recurring</div>
                  <button onClick={() => setActiveView('recurring')} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: BLUE, fontFamily: F, display: 'flex', alignItems: 'center', gap: 3, padding: 0 }}>
                    View all <ChevronRight size={11} color={BLUE} />
                  </button>
                </div>
                <div style={{ padding: '4px 16px' }}>
                  {pending.slice(0, 3).map((t, i) => {
                    const isLast = i === Math.min(pending.length, 3) - 1
                    const nextDate = t.nextRunAt ? new Date(t.nextRunAt).toLocaleDateString('en', { month: 'short', day: 'numeric' }) : '-'
                    return (
                      <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: isLast ? 'none' : `1px solid ${C.bdr}` }}>
                        <div style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0, background: 'rgba(18,89,245,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Repeat size={13} color={BLUE} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</div>
                          <div style={{ fontSize: 11, color: C.t3 }}>{t.frequency} · next {nextDate}</div>
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 600, color: C.text, fontFamily: MONO, flexShrink: 0 }}>{t.amount} <span style={{ fontSize: 10, color: C.t3 }}>USDC</span></div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })()}

        </div>
      )}

      </div>{/* end blue body */}

      </div>{/* end scrollable content */}

      {welcomeOpen && (
        <AgentWelcome
          C={baseC}
          onClose={closeWelcome}
          onFund={() => { closeWelcome(); setFundOpen(true) }}
          onLimits={() => { closeWelcome(); setPolicyOpen(true) }}
        />
      )}

      {agentOpen && <AgentSettingsHost onClose={() => setAgentOpen(false)} onDisconnect={() => { setAgentOpen(false); onDisconnect() }} />}

      {fundOpen && agentWallet.address && (
        <AgentFundPage C={baseC} agentAddress={agentWallet.address} onClose={() => setFundOpen(false)} />
      )}
      {servicesOpen && <ServicesPage C={baseC} onClose={() => setServicesOpen(false)} />}

      {/* Policy modal */}
      {policyOpen && <ManagePolicyModal onClose={() => setPolicyOpen(false)} onSaved={markLimitsSet} C={baseC} />}

    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

interface AgentWalletExperienceProps {
  /** Where the back button navigates. Defaults to 'home'.
   *  Pass 'agent' when rendering inside AgentPage so back stays within the agent. */
  backView?: string
  /** Show the set-up steps in a card over the page. Once the wallet is ready, `onReady` is called so the page can show the dashboard. */
  asCard?: boolean
  onReady?: () => void
}

export function AgentWalletExperience({ backView = 'home', asCard, onReady }: AgentWalletExperienceProps) {
  const C = useNanTheme()
  const { agentWallet, setAgentWallet, setActiveView } = useAppStore()

  const [screen, setScreen]         = useState<Screen>('detect')
  const [statusMsg, setStatusMsg]   = useState('')
  const [errorMsg, setErrorMsg]     = useState('')
  const [newAddress, setNewAddress] = useState('')
  const [newWalletId, setNewWalletId] = useState('')

  const emailRef    = useRef('')
  // loginRes is also persisted in sessionStorage so a screen re-mount (e.g.
  // navigating away then back during the edu→setup→create flow) does not wipe
  // the userToken and force the user to re-enter their email.
  const loginResRef = useRef<LoginResult | null>(
    awLoginRes
  )

  // ── fetch wallet address after SDK challenge complete ─────────────────────
  // Circle's wallet provisioning is async server-side — the wallet can take
  // 1-5 seconds to appear in listWallets after the PIN challenge completes.
  // We retry up to 10 times with 2s gaps (20s total) before giving up.
  const finishProvision = useCallback(async (loginRes: LoginResult) => {
    setScreen('creating')
    setStatusMsg('Creating your Agent Wallet…')

    // Poll until the dedicated agent wallet (refId='agent') shows up in the wallet list.
    const pollForWallet = async () => {
      const MAX_ATTEMPTS = 10
      const DELAY_MS     = 2000
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const dots = '.'.repeat(attempt % 4)
        setStatusMsg(`Setting up your wallet${dots}`)
        try {
          const r = await fetch('/api/agent-wallet', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-user-token': loginRes.userToken },
            body: JSON.stringify({ action: 'status', userToken: loginRes.userToken }),
          })
          const d = await r.json() as { provisioned?: boolean; address?: string; walletId?: string; error?: string }
          if (d.provisioned && d.address) {
            // The wallet is tied to this Nαn account for good: nobody else can add it, and the session is kept so the person stays signed in.
            try {
              let deviceId: string | undefined
              try { deviceId = await _agentSdk?.getDeviceId() } catch { /* optional */ }
              await bindAgentCircle({ userToken: loginRes.userToken, refreshToken: loginRes.refreshToken, deviceId })
            } catch (e) {
              // Only a clear "this wallet is someone else's" stops the sign-in. A passing network problem does not.
              if (e instanceof AuthError && e.status === 409) { setErrorMsg(e.message); awLoginRes = null; setScreen('error'); return }
            }
            markAgentSessionFresh()
            const provisionPatch = {
              provisioned: true,
              address: d.address,
              walletId: d.walletId,
              balance_usdc: '0',
              lastRefreshed: new Date().toISOString(),
              userToken: loginRes.userToken,
              encryptionKey: loginRes.encryptionKey,
            }
            setAgentWallet(provisionPatch)
            void syncAgentWallet(d.address, provisionPatch)
            setNewAddress(d.address)
            setNewWalletId(d.walletId ?? '')
            awLoginRes = null
            setScreen('success')
            return
          }
          // Hard error from the server — no point retrying
          if (d.error && !d.error.toLowerCase().includes('not found')) {
            setErrorMsg(d.error)
            setScreen('error')
            return
          }
        } catch {
          // Network error — keep retrying
        }
        if (attempt < MAX_ATTEMPTS) await new Promise(resolve => setTimeout(resolve, DELAY_MS))
      }
      setErrorMsg('Taking longer than expected. Go back and try again.')
      setScreen('error')
    }

    // Ask the server for the dedicated agent wallet. Circle's user-controlled wallets create it
    // through a PIN challenge, and a second wallet on the same chain gets its OWN address
    // (different from the main NAN wallet). If it already exists we go straight to polling.
    try {
      const r = await fetch('/api/agent-wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'provision-agent-wallet', userToken: loginRes.userToken }),
      })
      const d = await r.json() as { ok?: boolean; challengeId?: string; alreadyExisted?: boolean; error?: string }
      if (d.challengeId) {
        if (!_agentSdk) throw new Error('SDK not initialised')
        setStatusMsg('Approve with your PIN to create the Agent Wallet…')
        _agentSdk.setAuthentication({ userToken: loginRes.userToken, encryptionKey: loginRes.encryptionKey })
        const sdk = _agentSdk
        // brief pause so a PIN popup that just closed is fully gone before the next one opens
        await new Promise(resolve => setTimeout(resolve, 800))
        executeWithGuard(sdk, d.challengeId, async (execErr) => {
          if (execErr) {
            const msg = execErr instanceof Error ? execErr.message : String(execErr)
            setErrorMsg(msg.toLowerCase().includes('cancel')
              ? 'Agent Wallet creation was cancelled. Your main Nαn balance has not been affected.'
              : 'Could not create your Agent Wallet. Please try again.')
            setScreen('error')
            return
          }
          await pollForWallet()
        })
        return
      }
      if (!d.ok && d.error) { setErrorMsg(d.error); setScreen('error'); return }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not create your Agent Wallet. Please try again.')
      setScreen('error')
      return
    }

    await pollForWallet()
  }, [setAgentWallet])

  // ── provision: same pattern as CircleEmailLogin.initializeUser ────────────
  const handleProvision = useCallback(async () => {
    setScreen('wallet_setup')
    setStatusMsg('Setting up your Agent Wallet…')
    const loginRes = loginResRef.current
    if (!loginRes) { setErrorMsg('Session expired. Please start again.'); setScreen('error'); return }
    try {
      const res  = await fetch('/api/agent-wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'provision', userToken: loginRes.userToken }),
      })
      const data = await res.json() as { ok?: boolean; challengeId?: string; alreadyInitialized?: boolean; error?: string }

      // Existing user — just load wallets
      if (data.alreadyInitialized) {
        await finishProvision(loginRes)
        return
      }
      if (!data.ok || !data.challengeId) {
        // Check if the error text means "already initialized"
        if (data.error?.toLowerCase().includes('already') || data.error?.toLowerCase().includes('155106')) {
          await finishProvision(loginRes)
          return
        }
        throw new Error(data.error ?? 'Provisioning failed')
      }

      // New user — open Circle PIN setup popup (same as main app initializeUser)
      setStatusMsg('Complete wallet setup in the popup…')
      if (!_agentSdk) throw new Error('SDK not initialised')
      _agentSdk.setAuthentication({ userToken: loginRes.userToken, encryptionKey: loginRes.encryptionKey })
      executeWithGuard(_agentSdk, data.challengeId, async (execErr) => {
        if (execErr) {
          const msg = execErr instanceof Error ? execErr.message : String(execErr)
          if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('155106')) {
            await finishProvision(loginRes)
            return
          }
          setErrorMsg('Wallet setup failed. Please try again.')
          setScreen('error')
          return
        }
        await finishProvision(loginRes)
      })
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Setup error. Please try again.')
      setScreen('error')
    }
  }, [finishProvision])

  // ── init SDK once per page load ───────────────────────────────────────────
  // getOrCreateSdk returns the module-level _agentSdk, creating it only on the
  // very first call. Re-mounts reuse the same instance so the OTP session
  // (set by verifyOtp()) is never lost.
  useEffect(() => {
    const onLoginComplete = (err: unknown, result: unknown) => {
      if (err) {
        const msg = err instanceof Error ? err.message : JSON.stringify(err)
        if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('155106')) {
          const res = result as LoginResult | undefined
          if (res?.userToken) {
            loginResRef.current = res
            awLoginRes = res
            setTimeout(() => setScreen('edu'), 0)
            return
          }
        }
        setTimeout(() => {
          setErrorMsg('Verification failed. Please check your code and try again.')
          setScreen('error')
        }, 0)
        return
      }
      const res = result as LoginResult
      loginResRef.current = res
      awLoginRes = res
      setTimeout(() => setScreen('edu'), 0)
    }
    // Only creates the SDK if it doesn't exist yet
    getOrCreateSdk(onLoginComplete)
  }, [])

  // Verified: go straight to creating the wallet. No extra "what it does" or "confirm" screens in between.
  const autoProvisioned = useRef(false)
  useEffect(() => {
    if (screen !== 'edu' || autoProvisioned.current) return
    autoProvisioned.current = true
    void handleProvision()
  }, [screen, handleProvision])
  useEffect(() => { if (screen !== 'edu') autoProvisioned.current = false }, [screen])
  // In a card, hand over to the full page once the dashboard is next
  useEffect(() => { if (asCard && screen === 'dashboard') onReady?.() }, [asCard, screen, onReady])

  // The wallet can arrive from the server a moment after this screen opened (right after signing back in): go to it instead of set-up.
  const recovered = agentWallet.provisioned && !!agentWallet.address
  useEffect(() => {
    if (recovered && (screen === 'welcome' || screen === 'email' || screen === 'detect')) setScreen('dashboard')
  }, [recovered, screen])

  // ── on mount: route to the right starting screen ─────────────────────────
  useEffect(() => {
    // Already provisioned in store — go straight to dashboard
    if (agentWallet.provisioned && agentWallet.address) {
      setScreen('dashboard')
      return
    }
    // OTP already verified this session (sessionStorage survived a re-mount) —
    // resume at edu so the user doesn't have to enter their email again
    if (loginResRef.current) {
      setScreen('edu')
      return
    }
    // Fresh start: say what the wallet does, then ask for the email
    setScreen('welcome')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Step 1: send OTP (same as CircleEmailLogin.sendOtp) ───────────────────
  const handleSendOtp = useCallback(async (email: string) => {
    emailRef.current = email
    if (!_agentSdk) throw new Error('SDK not ready. Please refresh.')
    const deviceId = await _agentSdk.getDeviceId()
    const res  = await fetch('/api/wallet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'request-otp', deviceId, email }),
    })
    const data = await res.json() as OtpTokens & { error?: string }
    if (data.error) throw new Error(data.error)
    // Store the full config (including loginConfigs) so handleVerify can pass it
    // intact to updateConfigs — same pattern as cfgRef in CircleEmailLogin.
    _agentOtpCfg = {
      appSettings: { appId: CIRCLE_APP_ID ?? 'pending-configuration' },
      loginConfigs: {
        deviceToken:         data.deviceToken,
        deviceEncryptionKey: data.deviceEncryptionKey,
        otpToken:            data.otpToken,
      },
    }
    _agentSdk.updateConfigs(_agentOtpCfg, _agentLoginCb as never)
    setScreen('otp_sent')
  }, [])

  // ── Step 2: open Circle OTP popup ────────────────────────────────────────
  // The W3SSdk is a module-level singleton shared with CircleEmailLogin. Whichever
  // component last called updateConfigs() owns the onLoginComplete callback.
  // Re-register our callback immediately before opening the popup so the agent OTP
  // result is never hijacked by the main-app CircleEmailLogin callback.
  const handleVerify = useCallback(() => {
    if (!_agentOtpCfg) {
      setErrorMsg('Session expired. Please request a new code.')
      setScreen('error')
      return
    }
    if (!_agentSdk) {
      setErrorMsg('SDK not ready. Please refresh the page.')
      setScreen('error')
      return
    }
    setScreen('verifying')
    setStatusMsg('Waiting for verification…')

    // Pass the FULL config including loginConfigs with OTP tokens.
    // The previous bug passed only appSettings, which wiped deviceToken /
    // deviceEncryptionKey / otpToken — causing "invalid OTP" errors in the popup.
    _agentSdk.updateConfigs(_agentOtpCfg, _agentLoginCb as never)

    // Catch popup-level errors — W3SSdk reports them to onComplete, not onLoginComplete.
    ;(_agentSdk as unknown as Record<string, unknown>).onComplete = (err: unknown) => {
      if (!err || loginResRef.current) return
      const e = err as { code?: number; message?: string }
      setErrorMsg(
        `Verification failed${e?.code ? ` (code ${e.code})` : ''}${e?.message ? `: ${e.message}` : ''}. Please try again.`
      )
      setScreen('error')
    }

    _agentSdk.verifyOtp()

    // Watchdog: popup closed without result → return to otp_sent so user can retry
    const started = Date.now()
    let seen = false
    const watchdog = setInterval(() => {
      const el = document.getElementById('sdkIframe')
      if (el) seen = true
      const closed = seen && !el
      const neverOpened = !seen && Date.now() - started > 15_000
      if (!closed && !neverOpened) return
      clearInterval(watchdog)
      setTimeout(() => {
        if (loginResRef.current) return
        setErrorMsg('')
        setScreen('otp_sent')
      }, 800)
    }, 500)
  }, [])

  // ── render ────────────────────────────────────────────────────────────────

  if (screen === 'detect') {
    if (asCard) return null
    return (
      <div style={{ width: '100%', minHeight: '100%', padding: 0, fontFamily: F, boxSizing: 'border-box', background: C.bg }}>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 320 }}>
          <svg width="28" height="28" viewBox="0 0 28 28" style={{ animation: 'aw-spin 0.9s linear infinite' }}>
            <circle cx="14" cy="14" r="11" fill="none" stroke="rgba(18,89,245,0.2)" strokeWidth="3" />
            <path d="M14 3 A11 11 0 0 1 25 14" fill="none" stroke={BLUE} strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      </div>
    )
  }

  const inner = (
      <div style={{ width: '100%', minHeight: '100%', padding: 0, fontFamily: F, boxSizing: 'border-box', overflowX: screen === 'dashboard' ? 'visible' : 'hidden', background: 'transparent' }}>
        {/* header */}
        {/* Warn when Circle credentials are not configured — agent wallet will fail without them */}
        {!CIRCLE_API_CONFIGURED && screen !== 'dashboard' && (
          <div style={{ display: 'flex', gap: 10, padding: '12px 14px', background: 'rgba(255,149,0,0.08)', border: '1px solid rgba(255,149,0,0.25)', borderRadius: 12, marginBottom: 16 }}>
            <AlertTriangle size={16} color={AMBER} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: AMBER, marginBottom: 2 }}>Circle credentials not configured</div>
              <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.5 }}>
                Agent Wallet requires <code style={{ background: C.surf2, padding: '1px 5px', borderRadius: 4, fontSize: 11 }}>VITE_CIRCLE_APP_ID</code> and <code style={{ background: C.surf2, padding: '1px 5px', borderRadius: 4, fontSize: 11 }}>CIRCLE_API_KEY</code> to be set. OTP login will fail until these are added to your environment.
              </div>
            </div>
          </div>
        )}

        {screen === 'welcome'      && <WelcomeScreen    onStart={() => setScreen('email')} C={C} />}
        {screen === 'email'        && <EmailScreen      onBack={() => setActiveView(backView)} onSend={handleSendOtp} C={C} />}
        {screen === 'otp_sent'     && <OtpSentScreen    email={emailRef.current} onVerify={handleVerify} onResend={() => handleSendOtp(emailRef.current)} onChangeEmail={() => setScreen('email')} C={C} />}
        {(screen === 'verifying' || screen === 'wallet_setup') && <VerifyingScreen msg={statusMsg || (screen === 'verifying' ? 'Waiting for verification…' : 'Setting up your wallet…')} C={C} />}
        {(screen === 'edu' || screen === 'setup') && <VerifyingScreen msg="Getting your wallet ready…" C={C} />}
        {screen === 'creating'     && <CreatingScreen    C={C} statusMsg={statusMsg} />}
        {screen === 'success'      && <SuccessScreen     address={newAddress} walletId={newWalletId} onDashboard={() => setScreen('dashboard')} C={C} />}
        {screen === 'dashboard'    && <DashboardScreen   C={C} onBack={() => setActiveView(backView)} onDisconnect={() => { if (disconnectAgentWallet()) setScreen('email') }} />}
        {screen === 'error'        && <ErrorScreen       message={errorMsg} onRetry={() => { setErrorMsg(''); loginResRef.current = null; awLoginRes = null; setScreen('email') }} C={C} />}
      </div>
  )

  return (
    <>
      <style>{`
        @keyframes aw-spin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
        @keyframes aw-pulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(18,89,245,0.22); }
          50%       { box-shadow: 0 0 0 16px rgba(18,89,245,0); }
        }
        @keyframes drawer-up {
          from { transform: translateY(100%); opacity: 0.7; }
          to   { transform: translateY(0);    opacity: 1; }
        }
      `}</style>

      {asCard ? (
        screen === 'dashboard' ? null : (
          <CenterCard full bare C={C} title="Agent Wallet" subtitle="Let Nαn AI pay for you, within your limits" Icon={Wallet} onClose={() => setActiveView(backView)}>
            <InHeaderFrame.Provider value>{inner}</InHeaderFrame.Provider>
          </CenterCard>
        )
      ) : screen === 'dashboard' ? inner : (
        <PageShell title="Agent Wallet" subtitle="Let Nαn AI pay for things, within your limits" onBack={() => setActiveView(backView)} hideInnerTitle>
          {inner}
        </PageShell>
      )}
    </>
  )
}


/** The Agent Wallet tab: new wallets are set up in a card over Home; wallets that exist open the full dashboard. */
export function AgentWalletRoute() {
  const hasWallet = useAppStore(s => s.agentWallet.provisioned && !!s.agentWallet.address)
  const [card, setCard] = useState(!hasWallet)
  const onReady = useCallback(() => setCard(false), [])
  if (card) return <><HomePage /><AgentWalletExperience asCard onReady={onReady} /></>
  return <AgentWalletExperience />
}
