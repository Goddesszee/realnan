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
  ArrowLeft, ArrowRight, Repeat,
  Wallet, Shield, Zap, BarChart3,
  Copy, Check, ChevronDown, ChevronRight,
  RefreshCw, AlertTriangle, Coins, Clock,
  CheckCircle, Wifi, Mail, Loader,
  Info, ExternalLink, ArrowDownToLine, Send, Settings,
} from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { executeWithGuard } from '../../lib/circle-execute'
import { useNanTheme } from '../../hooks/useNanTheme'
import { AgentRecurringTab } from './AgentRecurringTab'
import { AgentRobot } from './AgentRobot'
import { OnrampCardPanel } from './OnrampCardPanel'
import { syncAgentWallet } from '../../hooks/useBackendSync'
import { LocalWorth } from '../ui/LocalWorth'
import { BudgetRing } from '../agent-wallet/BudgetRing'
import { StartChecklist } from '../agent-wallet/StartChecklist'
import { AskChips } from '../agent-wallet/AskChips'
import { ServicesStrip } from '../agent-wallet/ServicesStrip'
import { SafetyLine } from '../agent-wallet/SafetyLine'
import { askAgent } from '../agent-wallet/agent-ask'

// ── design tokens ─────────────────────────────────────────────────────────────

const F    = "'Inter', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
const BLUE  = 'var(--nan-blue)'
const GREEN = 'var(--nan-green)'
const AMBER = '#FF9500'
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
  | 'detect' | 'email' | 'otp_sent' | 'verifying' | 'wallet_setup'
  | 'edu' | 'setup' | 'creating' | 'success' | 'dashboard' | 'error'

interface LoginResult { userToken: string; encryptionKey: string }
interface OtpTokens   { deviceToken: string; deviceEncryptionKey: string; otpToken: string }

const CREATION_STEPS = [
  'Setting up wallet',
  'Connecting wallet infrastructure',
  'Finalizing your wallet',
]

// ── helpers ───────────────────────────────────────────────────────────────────

function shortenAddress(addr: string) {
  if (!addr || addr.length < 12) return addr
  return `${addr.slice(0, 6)}••••••••••••${addr.slice(-4)}`
}

// ── sub-components ────────────────────────────────────────────────────────────

function BackButton({ onBack, C }: { onBack: () => void; C: ReturnType<typeof useNanTheme> }) {
  return (
    <button
      onClick={onBack}
      style={{
        display: 'flex', alignItems: 'center', gap: 6,
        background: 'none', border: 'none', cursor: 'pointer',
        padding: '4px 0', marginBottom: 20, fontFamily: F,
        WebkitTapHighlightColor: 'transparent',
      }}
    >
      <ArrowLeft size={18} color={C.t2} strokeWidth={2} />
      <span style={{ fontSize: 14, color: C.t2, fontWeight: 500 }}>Back</span>
    </button>
  )
}

function WalletIllustration({ size = 80 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <circle cx="40" cy="40" r="40" fill="rgba(22,119,255,0.10)" />
      <rect x="16" y="26" width="48" height="32" rx="8" fill="rgba(22,119,255,0.20)" stroke={BLUE} strokeWidth="1.5" />
      <rect x="16" y="26" width="48" height="12" rx="8" fill="rgba(22,119,255,0.30)" />
      <rect x="44" y="38" width="14" height="8" rx="4" fill={BLUE} opacity="0.85" />
      <circle cx="58" cy="24" r="9" fill="rgba(22,119,255,0.12)" />
      <path d="M58 19 L59.2 22.8 L63 24 L59.2 25.2 L58 29 L56.8 25.2 L53 24 L56.8 22.8 Z" fill={BLUE} opacity="0.9" />
    </svg>
  )
}

function FeatureCard({ Icon, title, body, C }: {
  Icon: React.ElementType; title: string; body: string
  C: ReturnType<typeof useNanTheme>
}) {
  return (
    <div style={{ display: 'flex', gap: 12, padding: '14px 16px', background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16 }}>
      <div style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, background: 'rgba(22,119,255,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={17} color={BLUE} strokeWidth={1.8} />
      </div>
      <div>
        <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 3 }}>{title}</div>
        <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.5 }}>{body}</div>
      </div>
    </div>
  )
}

function PrimaryBtn({ label, onClick, disabled, loading, C: _C }: {
  label: string; onClick: () => void; disabled?: boolean; loading?: boolean
  C: ReturnType<typeof useNanTheme>
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      style={{
        width: '100%', height: 54,
        background: disabled || loading ? 'rgba(8,102,245,0.45)' : BLUE,
        border: 'none', borderRadius: 16,
        fontSize: 15, fontWeight: 700, color: '#fff',
        fontFamily: F, cursor: disabled || loading ? 'not-allowed' : 'pointer',
        boxShadow: disabled || loading ? 'none' : '0 6px 22px rgba(8,102,245,0.40)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        WebkitTapHighlightColor: 'transparent', transition: 'opacity 0.2s',
      }}
    >
      {loading && (
        <svg width="18" height="18" viewBox="0 0 18 18" style={{ animation: 'aw-spin 0.9s linear infinite' }}>
          <circle cx="9" cy="9" r="7" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2" />
          <path d="M9 2 A7 7 0 0 1 16 9" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
      {label}
    </button>
  )
}

function ConfigRow({ label, value, C }: { label: string; value: string; C: ReturnType<typeof useNanTheme> }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '11px 0', borderBottom: `1px solid ${C.bdr}` }}>
      <span style={{ fontSize: 13, color: C.t2 }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{value}</span>
    </div>
  )
}



// ── SCREEN: Email entry ───────────────────────────────────────────────────────

function EmailScreen({ onBack, onSend, C }: {
  onBack: () => void
  onSend: (email: string) => Promise<void>
  C: ReturnType<typeof useNanTheme>
}) {
  const [email, setEmail]     = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')
  const [focused, setFocused] = useState(false)

  const submit = async () => {
    if (!email.trim()) return
    setLoading(true); setError('')
    try {
      await onSend(email.trim())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send code. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const canSubmit = !loading && !!email.trim()

  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', minHeight: '100%' }}>

      {/* Back */}
      <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', padding: '4px 0', marginBottom: 28, WebkitTapHighlightColor: 'transparent' }}>
        <ArrowLeft size={17} color={C.t2} strokeWidth={2} />
        <span style={{ fontSize: 13, color: C.t2, fontWeight: 500 }}>Back</span>
      </button>

      {/* Hero icon */}
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 28 }}>
        <div style={{ position: 'relative' }}>
          <div style={{ width: 80, height: 80, borderRadius: 24, background: 'linear-gradient(135deg, rgba(22,119,255,0.15) 0%, rgba(8,102,245,0.08) 100%)', border: '1px solid rgba(22,119,255,0.22)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Mail size={34} color={BLUE} strokeWidth={1.5} />
          </div>
          {/* Glow ring */}
          <div style={{ position: 'absolute', inset: -8, borderRadius: 32, background: 'radial-gradient(circle, rgba(22,119,255,0.12) 0%, transparent 70%)', pointerEvents: 'none' }} />
        </div>
      </div>

      {/* Heading */}
      <div style={{ textAlign: 'center', marginBottom: 32 }}>
        <h2 style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.03em', margin: '0 0 8px', color: C.text }}>
          Set up your Agent Wallet
        </h2>
        <p style={{ fontSize: 14, color: C.t2, lineHeight: 1.6, margin: 0 }}>
          Enter your email to receive a verification code.<br />
          Your agent will have a dedicated USDC wallet on Arc.
        </p>
      </div>

      {/* Input */}
      <div style={{ position: 'relative', marginBottom: error ? 8 : 16 }}>
        <div style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', zIndex: 1 }}>
          <Mail size={16} color={focused ? BLUE : C.t3} strokeWidth={1.8} style={{ transition: 'color 0.2s' }} />
        </div>
        <input
          type="email"
          placeholder="you@example.com"
          value={email}
          onChange={e => { setEmail(e.target.value); setError('') }}
          onKeyDown={e => e.key === 'Enter' && void submit()}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}

          style={{
            width: '100%', padding: '15px 16px 15px 46px',
            border: `1.5px solid ${error ? '#EF4444' : focused ? BLUE : C.bdr}`,
            borderRadius: 14, fontSize: 16, fontFamily: F,
            color: C.text, background: C.surf, outline: 'none',
            boxSizing: 'border-box', transition: 'border-color 0.2s',
            boxShadow: focused ? `0 0 0 3px rgba(22,119,255,0.12)` : 'none',
          }}
        />
      </div>

      {error && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#EF4444', marginBottom: 14, padding: '8px 12px', background: 'rgba(239,68,68,0.07)', borderRadius: 9, border: '1px solid rgba(239,68,68,0.18)' }}>
          <AlertTriangle size={13} color="#EF4444" strokeWidth={2} />
          {error}
        </div>
      )}

      {/* CTA */}
      <button
        onClick={() => void submit()}
        disabled={!canSubmit}
        style={{
          width: '100%', height: 54,
          background: canSubmit ? BLUE : C.surf2,
          color: canSubmit ? '#fff' : C.t3,
          border: canSubmit ? 'none' : `1px solid ${C.bdr}`,
          borderRadius: 16, fontSize: 15, fontWeight: 700,
          cursor: canSubmit ? 'pointer' : 'not-allowed',
          fontFamily: F,
          boxShadow: canSubmit ? '0 6px 22px rgba(8,102,245,0.32)' : 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          WebkitTapHighlightColor: 'transparent', transition: 'all 0.2s',
        }}
      >
        {loading
          ? <><svg width="17" height="17" viewBox="0 0 17 17" style={{ animation: 'aw-spin 0.9s linear infinite' }}><circle cx="8.5" cy="8.5" r="6.5" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2" /><path d="M8.5 2 A6.5 6.5 0 0 1 15 8.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></svg> Sending code…</>
          : <>Continue <ArrowRight size={16} strokeWidth={2.5} /></>}
      </button>

      {/* Trust note */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 20, opacity: 0.6 }}>
        <Shield size={12} color={C.t3} strokeWidth={1.8} />
        <span style={{ fontSize: 11, color: C.t3 }}>Secured by Circle · separate from your main wallet</span>
      </div>
    </div>
  )
}

// ── SCREEN: OTP sent ──────────────────────────────────────────────────────────

function OtpSentScreen({ email, onVerify, onResend, onChangeEmail, C }: {
  email: string
  onVerify: () => void
  onResend: () => Promise<void>
  onChangeEmail: () => void
  C: ReturnType<typeof useNanTheme>
}) {
  const [resending, setResending] = useState(false)

  const resend = async () => {
    setResending(true)
    try { await onResend() } finally { setResending(false) }
  }

  return (
    <div style={{ fontFamily: F }}>
      <h2 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.025em', marginBottom: 6, color: C.text }}>
        Check your inbox
      </h2>
      <p style={{ fontSize: 14, color: C.t2, marginBottom: 22, lineHeight: 1.55 }}>
        A verification code was sent to <strong style={{ color: C.text }}>{email}</strong>.<br />
        Tap the button below. A popup will open where you enter the code.
      </p>

      <div style={{ background: 'rgba(22,119,255,0.08)', border: '1px solid rgba(8,102,245,0.2)', borderRadius: 10, padding: '12px 16px', marginBottom: 20, fontSize: 13, color: BLUE, lineHeight: 1.5 }}>
        Code sent. Check your inbox and spam folder.
      </div>

      <button
        onClick={onVerify}
        style={{ width: '100%', padding: '13px 20px', background: BLUE, color: '#fff', border: 'none', borderRadius: 12, fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, boxShadow: '0 4px 16px rgba(22,119,255,0.28)', WebkitTapHighlightColor: 'transparent' }}
      >
        Enter verification code →
      </button>

      <button
        onClick={() => void resend()}
        disabled={resending}
        style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', color: C.t2, fontSize: 13, marginTop: 14, fontFamily: F, textDecoration: 'underline', WebkitTapHighlightColor: 'transparent' }}
      >
        {resending ? 'Resending…' : 'Resend code'}
      </button>

      <button
        onClick={onChangeEmail}
        style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', color: C.t3, fontSize: 12, marginTop: 8, fontFamily: F, WebkitTapHighlightColor: 'transparent' }}
      >
        ← Use a different email
      </button>
    </div>
  )
}

// ── SCREEN: Verifying / wallet setup spinner ──────────────────────────────────

function VerifyingScreen({ msg, C }: { msg: string; C: ReturnType<typeof useNanTheme> }) {
  return (
    <div style={{ fontFamily: F, textAlign: 'center', padding: '40px 0' }}>
      <Loader size={30} color={BLUE} style={{ animation: 'aw-spin 1s linear infinite', marginBottom: 18 }} />
      <p style={{ fontSize: 15, color: C.t2, lineHeight: 1.6 }}>{msg}</p>
    </div>
  )
}

// ── SCREEN: Educational intro ─────────────────────────────────────────────────

function EduScreen({ onSetup, C }: { onSetup: () => void; C: ReturnType<typeof useNanTheme> }) {
  return (
    <div style={{ fontFamily: F }}>
      <div style={{ textAlign: 'center', marginBottom: 28, paddingTop: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
          <WalletIllustration size={88} />
        </div>
        <h1 style={{ fontSize: 26, fontWeight: 800, color: C.text, letterSpacing: '-0.03em', margin: '0 0 10px', fontFamily: F }}>
          Your Agent Wallet
        </h1>
        <p style={{ fontSize: 14, color: C.t2, lineHeight: 1.6, margin: '0 auto', maxWidth: 320 }}>
          A dedicated wallet your NAN Agent can use to make payments on your behalf.
        </p>
      </div>

      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 12 }}>
          What can you do with an Agent Wallet?
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <FeatureCard Icon={Zap}       title="Pay for Services"    body="Let your agent pay for approved services using USDC." C={C} />
          <FeatureCard Icon={Clock}     title="Automate Payments"   body="Allow your agent to make authorized payments without manually approving every transaction." C={C} />
          <FeatureCard Icon={Shield}    title="Set Spending Limits" body="Control how much your agent can spend." C={C} />
          <FeatureCard Icon={BarChart3} title="Track Every Payment" body="See exactly what your agent paid for, when it happened, and how much was spent." C={C} />
        </div>
      </div>

      <div style={{ background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.2)', borderRadius: 16, padding: '16px 18px', marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <Shield size={16} color={GREEN} strokeWidth={2} />
          <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>Your money stays under your control</span>
        </div>
        <p style={{ fontSize: 12, color: C.t2, lineHeight: 1.6, margin: 0 }}>
          Your Agent Wallet is separate from your main NAN balance. You decide how much money to provide and what your agent is allowed to spend.
        </p>
      </div>

      <PrimaryBtn label="Set Up Agent Wallet" onClick={onSetup} C={C} />
    </div>
  )
}

// ── SCREEN: Setup confirmation ────────────────────────────────────────────────

function SetupScreen({ onCreate, C }: { onCreate: () => void; C: ReturnType<typeof useNanTheme> }) {
  return (
    <div style={{ fontFamily: F }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: C.text, letterSpacing: '-0.02em', marginBottom: 8, margin: '0 0 8px' }}>
          Create your Agent Wallet
        </h1>
        <p style={{ fontSize: 13, color: C.t2, lineHeight: 1.6, margin: 0 }}>
          NAN will create a dedicated wallet for your AI agent. You can fund it later and control its spending permissions.
        </p>
      </div>

      <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, padding: '4px 18px', marginBottom: 20 }}>
        <ConfigRow label="Wallet type" value="Agent Wallet" C={C} />
        <ConfigRow label="Currency"    value="USDC"         C={C} />
        <ConfigRow label="Network"     value="Arc"          C={C} />
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '11px 0' }}>
          <span style={{ fontSize: 13, color: C.t2 }}>Wallet security</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: C.text, maxWidth: 190, textAlign: 'right', lineHeight: 1.4 }}>
            Protected by Circle wallet infrastructure
          </span>
        </div>
      </div>

      <div style={{ background: 'rgba(22,119,255,0.06)', border: '1px solid rgba(22,119,255,0.15)', borderRadius: 14, padding: '14px 16px', marginBottom: 28 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <Wallet size={16} color={BLUE} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.text, marginBottom: 4 }}>Your main NAN wallet remains separate.</div>
            <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.5 }}>Your Agent Wallet cannot automatically spend from your main NAN balance. You choose when and how much to fund it.</div>
          </div>
        </div>
      </div>

      <PrimaryBtn label="Create Agent Wallet" onClick={onCreate} C={C} />
    </div>
  )
}

// ── SCREEN: Creating (animated progress) ─────────────────────────────────────

function CreatingScreen({ C, statusMsg }: { C: ReturnType<typeof useNanTheme>; statusMsg?: string }) {
  const [step, setStep] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let current = 0
    const advance = () => {
      current += 1
      if (current < CREATION_STEPS.length) {
        setStep(current)
        timer.current = setTimeout(advance, 900)
      }
    }
    timer.current = setTimeout(advance, 900)
    return () => { if (timer.current) clearTimeout(timer.current) }
  }, [])

  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 32 }}>
      <div style={{ width: 88, height: 88, borderRadius: 28, background: 'rgba(22,119,255,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 28, animation: 'aw-pulse 1.6s ease-in-out infinite' }}>
        <Wallet size={38} color={BLUE} strokeWidth={1.5} />
      </div>
      <h2 style={{ fontSize: 20, fontWeight: 800, color: C.text, letterSpacing: '-0.02em', marginBottom: 6, textAlign: 'center' }}>
        Creating your Agent Wallet…
      </h2>
      <p style={{ fontSize: 13, color: C.t2, marginBottom: 32, textAlign: 'center', margin: '0 0 32px' }}>
        {statusMsg || 'This only takes a moment.'}
      </p>
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {CREATION_STEPS.map((label, i) => {
          const done    = i < step
          const current = i === step
          return (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{
                width: 28, height: 28, borderRadius: 9, flexShrink: 0,
                background: done ? 'rgba(16,185,129,0.12)' : current ? 'rgba(22,119,255,0.10)' : C.surf2,
                border: `1.5px solid ${done ? GREEN : current ? BLUE : C.bdr}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.3s',
              }}>
                {done
                  ? <Check size={13} color={GREEN} strokeWidth={2.5} />
                  : current
                    ? <svg width="14" height="14" viewBox="0 0 14 14" style={{ animation: 'aw-spin 0.9s linear infinite' }}><circle cx="7" cy="7" r="5" fill="none" stroke="rgba(22,119,255,0.22)" strokeWidth="2" /><path d="M7 2 A5 5 0 0 1 12 7" fill="none" stroke={BLUE} strokeWidth="2" strokeLinecap="round" /></svg>
                    : <div style={{ width: 6, height: 6, borderRadius: '50%', background: C.t3 }} />}
              </div>
              <span style={{ fontSize: 13, fontWeight: done ? 600 : current ? 700 : 500, color: done ? C.t2 : current ? C.text : C.t3, transition: 'color 0.3s' }}>
                {label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── SCREEN: Success ───────────────────────────────────────────────────────────

function SuccessScreen({ address, walletId, onDashboard, C }: {
  address: string; walletId?: string; onDashboard: () => void
  C: ReturnType<typeof useNanTheme>
}) {
  const [copied, setCopied]           = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)

  const copyAddress = () => {
    navigator.clipboard.writeText(address).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div style={{ fontFamily: F }}>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div style={{ width: 68, height: 68, borderRadius: 22, margin: '0 auto 16px', background: 'rgba(16,185,129,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid rgba(16,185,129,0.3)' }}>
          <CheckCircle size={32} color={GREEN} strokeWidth={1.8} />
        </div>
        <h1 style={{ fontSize: 22, fontWeight: 800, color: C.text, letterSpacing: '-0.02em', margin: '0 0 8px' }}>
          Your Agent Wallet is ready
        </h1>
        <p style={{ fontSize: 13, color: C.t2, margin: 0 }}>Your NAN Agent now has a dedicated wallet.</p>
      </div>

      <div style={{ background: 'linear-gradient(135deg, #0055e0 0%, #0044bb 100%)', border: '1px solid rgba(0,68,187,0.6)', borderRadius: 22, padding: '20px 20px 16px', marginBottom: 20, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: -30, right: -30, width: 120, height: 120, borderRadius: '50%', background: 'rgba(22,119,255,0.12)', filter: 'blur(40px)', pointerEvents: 'none' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>Agent Wallet</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: '#fff', fontFamily: MONO, letterSpacing: '-0.02em', lineHeight: 1 }}>0.00</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', marginTop: 3 }}>USDC · Available balance</div>
          </div>
          <div style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 8, padding: '4px 10px', display: 'flex', alignItems: 'center', gap: 5 }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: GREEN }} />
            <span style={{ fontSize: 11, fontWeight: 700, color: GREEN }}>Active</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 14 }}>
          <div style={{ flex: 1, background: 'rgba(0,0,0,0.2)', borderRadius: 10, padding: '8px 12px' }}>
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', fontFamily: MONO }}>{shortenAddress(address)}</span>
          </div>
          <button onClick={copyAddress} style={{ width: 38, height: 38, borderRadius: 10, flexShrink: 0, background: 'rgba(255,255,255,0.12)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }} aria-label="Copy address">
            {copied ? <Check size={15} color={GREEN} /> : <Copy size={15} color="rgba(255,255,255,0.7)" />}
          </button>
        </div>
        <div style={{ display: 'flex', gap: 10, fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Wifi size={11} /> Arc</span>
          <span>USDC</span>
        </div>
      </div>

      <button onClick={() => setDetailsOpen(o => !o)} style={{ width: '100%', background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', fontFamily: F, marginBottom: 20, WebkitTapHighlightColor: 'transparent' }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>Wallet details</span>
        {detailsOpen ? <ChevronDown size={16} color={C.t3} /> : <ChevronRight size={16} color={C.t3} />}
      </button>

      {detailsOpen && (
        <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, padding: '4px 16px', marginBottom: 20, marginTop: -16 }}>
          {[
            { label: 'Wallet address', value: address },
            { label: 'Wallet ID',      value: walletId ?? '-' },
            { label: 'Network',        value: 'Arc' },
            { label: 'Currency',       value: 'USDC' },
            { label: 'Created',        value: new Date().toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' }) },
            { label: 'Infrastructure', value: 'Circle Agent Wallet' },
          ].map(({ label, value }) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, padding: '10px 0', borderBottom: label === 'Infrastructure' ? 'none' : `1px solid ${C.bdr}` }}>
              <span style={{ fontSize: 12, color: C.t2, flexShrink: 0 }}>{label}</span>
              <span style={{ fontSize: 12, fontWeight: 600, color: C.text, textAlign: 'right', wordBreak: 'break-all', fontFamily: ['Wallet address', 'Wallet ID'].includes(label) ? MONO : F }}>{value}</span>
            </div>
          ))}
        </div>
      )}

      <PrimaryBtn label="Go to Agent Wallet" onClick={onDashboard} C={C} />
    </div>
  )
}

// ── SCREEN: Error ─────────────────────────────────────────────────────────────

function ErrorScreen({ message, onRetry, C }: { message: string; onRetry: () => void; C: ReturnType<typeof useNanTheme> }) {
  const { setActiveView } = useAppStore()
  return (
    <div style={{ fontFamily: F, textAlign: 'center', paddingTop: 24 }}>
      <div style={{ width: 68, height: 68, borderRadius: 22, margin: '0 auto 18px', background: 'rgba(239,68,68,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid rgba(239,68,68,0.2)' }}>
        <AlertTriangle size={32} color={RED} strokeWidth={1.8} />
      </div>
      <h2 style={{ fontSize: 20, fontWeight: 800, color: C.text, letterSpacing: '-0.02em', marginBottom: 8 }}>
        Something went wrong
      </h2>
      <p style={{ fontSize: 13, color: C.t2, lineHeight: 1.6, marginBottom: 32, maxWidth: 300, margin: '0 auto 32px' }}>
        {message || 'Could not set up your Agent Wallet. Your main NAN balance has not been affected.'}
      </p>
      <PrimaryBtn label="Try Again" onClick={onRetry} C={C} />
      <button onClick={() => setActiveView('support')} style={{ width: '100%', marginTop: 12, background: 'none', border: `1px solid ${C.bdr}`, borderRadius: 14, height: 48, fontSize: 14, fontWeight: 600, color: C.t2, fontFamily: F, cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}>
        Contact Support
      </button>
    </div>
  )
}

// ── SCREEN: Dashboard ─────────────────────────────────────────────────────────



function InfoRow({ label, value, mono, C }: { label: string; value: string; mono?: boolean; C: ReturnType<typeof useNanTheme> }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, padding: '10px 0', borderBottom: `1px solid ${C.bdr}` }}>
      <span style={{ fontSize: 12, color: C.t2, flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: 600, color: C.text, textAlign: 'right', wordBreak: 'break-all', fontFamily: mono ? MONO : F }}>{value}</span>
    </div>
  )
}

// status: 'enabled' | 'not_configured' | 'coming_soon'
function CapabilityRow({ label, status, note, C, noBorder }: {
  label: string
  status: 'enabled' | 'not_configured' | 'coming_soon'
  note?: string
  C: ReturnType<typeof useNanTheme>
  noBorder?: boolean
}) {
  const badge = status === 'enabled'
    ? { bg: 'rgba(16,185,129,0.10)', color: GREEN, border: 'rgba(16,185,129,0.25)', text: 'Enabled' }
    : status === 'not_configured'
    ? { bg: C.surf2, color: C.t3, border: C.bdr, text: 'Not configured in NAN' }
    : { bg: 'rgba(255,149,0,0.08)', color: AMBER, border: 'rgba(255,149,0,0.25)', text: 'Coming soon' }
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '9px 0', borderBottom: noBorder ? 'none' : `1px solid ${C.bdr}` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 13, color: status === 'enabled' ? C.text : C.t3, fontWeight: status === 'enabled' ? 600 : 400 }}>{label}</span>
        {note && <div style={{ fontSize: 11, color: C.t3, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{note}</div>}
      </div>
      <div style={{
        fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 6, whiteSpace: 'nowrap', flexShrink: 0,
        background: badge.bg, color: badge.color, border: `1px solid ${badge.border}`,
      }}>
        {badge.text}
      </div>
    </div>
  )
}

// ── Manage Policy Modal ───────────────────────────────────────────────────────
// Reads live Circle on-chain policy via the backend CLI route.
// Setting policy requires `circle wallet limit set` (interactive OTP —
// mainnet only). We show the exact CLI command to copy/run, then re-read
// policy from Circle once the user confirms they ran it.

// Limits are kept on the server too, so they follow the owner to any device.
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
      setSyncNote('Saved on this phone. We could not reach the server, so sign in again and save once more to use these limits on other devices.')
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
      style={{ position: 'fixed', inset: 0, zIndex: 3000, background: C.bg, display: 'flex', justifyContent: 'center', overflowY: 'auto' }}
    >
      <div style={{ width: '100%', maxWidth: 520, padding: '12px 20px max(28px, env(safe-area-inset-bottom))', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, marginBottom: 6 }}>
          <button onClick={onClose} aria-label="Back" style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ArrowLeft size={20} color={C.text} />
          </button>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: C.text, letterSpacing: '-0.02em' }}>Spending limits</h1>
        </div>
        <div style={{ fontSize: 14, color: C.t2, marginBottom: 18, lineHeight: 1.45 }}>Your agent will never spend more than this. Leave a box empty for no limit.</div>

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
          style={{ width: '100%', minHeight: 54, border: 'none', borderRadius: 16, background: error ? C.surf2 : saved ? GREEN : BLUE, color: error ? C.t3 : '#fff', fontFamily: F, fontSize: 16, fontWeight: 700, cursor: error ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
        >
          {saved ? <><Check size={18} /> Saved</> : saving ? 'Saving...' : 'Save limits'}
        </button>

        <div style={{ marginTop: 12, fontSize: 12.5, color: C.t3, textAlign: 'center', lineHeight: 1.5 }}>
          Saved to your account, so they follow you to any device. They apply to everything your agent pays or sends through NAN.
        </div>
      </div>
    </div>,
    document.body,
  )
}

// ── Fund panel — two tabs: Buy with card (onramp) + Send from wallet ─────────
function FundPanel({ agentAddress, copied, onCopy, C }: {
  agentAddress: string
  copied: boolean
  onCopy: () => void
  C: ReturnType<typeof useNanTheme>
}) {
  const [tab, setTab] = React.useState<'card' | 'wallet'>('card')
  const [cardAmount, setCardAmount] = React.useState<string>('10')

  return (
    <div>
      {/* Tab switcher */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 18, background: C.surf2, borderRadius: 12, padding: 4 }}>
        {(['card', 'wallet'] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              flex: 1, height: 36, borderRadius: 9, border: 'none', cursor: 'pointer',
              fontFamily: F, fontSize: 13, fontWeight: 700,
              background: tab === t ? C.surf : 'transparent',
              color: tab === t ? BLUE : C.t2,
              boxShadow: tab === t ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
              transition: 'all 0.15s',
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            {t === 'card' ? 'Buy with card' : 'Send from wallet'}
          </button>
        ))}
      </div>

      {tab === 'card' && (
        <div>
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.t2, textTransform: 'uppercase' as const, letterSpacing: '0.05em', marginBottom: 6 }}>Amount (USDC)</div>
            <div style={{ position: 'relative' as const }}>
              <input
                type="number" min="1" step="1"
                value={cardAmount}
                onChange={e => setCardAmount(e.target.value)}
                style={{ width: '100%', boxSizing: 'border-box' as const, padding: '11px 52px 11px 14px', border: `1.5px solid ${BLUE}`, borderRadius: 12, fontFamily: F, fontSize: 16, fontWeight: 700, color: C.text, background: C.surf2, outline: 'none' }}
              />
              <span style={{ position: 'absolute' as const, right: 14, top: '50%', transform: 'translateY(-50%)', fontSize: 12, fontWeight: 700, color: C.t2 }}>USDC</span>
            </div>
          </div>
          {parseFloat(cardAmount) > 0 && (
            <OnrampCardPanel
              toAddress={agentAddress}
              amount={parseFloat(cardAmount)}
              recipientLabel="Agent Wallet"
              currency="USDC"
            />
          )}
        </div>
      )}

      {tab === 'wallet' && (
        <div>
          <div style={{ fontSize: 13, color: C.t2, marginBottom: 14, lineHeight: 1.5 }}>
            Send USDC on Arc from any wallet to this address.
          </div>
          <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, padding: 16, marginBottom: 12 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: C.t3, textTransform: 'uppercase' as const, letterSpacing: '0.07em', marginBottom: 8 }}>Agent Wallet Address</div>
            <div style={{ fontSize: 12, fontFamily: MONO, color: C.text, wordBreak: 'break-all' as const, lineHeight: 1.7 }}>{agentAddress}</div>
          </div>
          <div style={{ background: 'rgba(255,149,0,0.06)', border: '1px solid rgba(255,149,0,0.2)', borderRadius: 10, padding: '9px 13px', marginBottom: 16, fontSize: 12, color: C.t2, lineHeight: 1.5 }}>
            Only send <strong style={{ color: C.text }}>USDC on Arc</strong>. Other tokens may be lost.
          </div>
          <button
            onClick={onCopy}
            style={{ width: '100%', height: 46, background: BLUE, color: '#fff', border: 'none', borderRadius: 12, fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, WebkitTapHighlightColor: 'transparent' }}
          >
            {copied ? <><Check size={15} /> Copied!</> : <><Copy size={15} /> Copy Address</>}
          </button>
        </div>
      )}
    </div>
  )
}

// ── Unified bottom drawer ─────────────────────────────────────────────────────
type DrawerView = 'fund' | 'send' | 'recurring' | 'capabilities' | null

const DRAWER_TITLES: Record<Exclude<DrawerView, null>, string> = {
  fund:         'Fund Agent Wallet',
  send:         'Send from Agent Wallet',
  recurring:    'Recurring Payments',
  capabilities: 'Agent Capabilities',
}

function ActionDrawer({ view, agentAddress, onClose, C }: {
  view: Exclude<DrawerView, null>
  agentAddress: string
  onClose: () => void
  C: ReturnType<typeof useNanTheme>
}) {
  const { agentWallet, addActivity } = useAppStore()
  const [copied, setCopied]   = useState(false)
  const [to, setTo]           = useState('')
  const [amount, setAmount]   = useState('')
  const [err, setErr]         = useState('')
  const [sending, setSending] = useState(false)
  const [sendDone, setSendDone] = useState(false)
  const [sendTx, setSendTx]   = useState('')

  const copy = () => {
    navigator.clipboard.writeText(agentAddress).catch(() => {})
    setCopied(true); setTimeout(() => setCopied(false), 2000)
  }

  const submitSend = async () => {
    if (!to.trim() || !amount.trim() || parseFloat(amount) <= 0) { setErr('Enter a valid recipient and amount'); return }
    if (!/^0x[0-9a-fA-F]{40}$/.test(to.trim())) { setErr('Invalid recipient address. Must be a 0x Ethereum address'); return }
    const userToken = agentWallet.userToken
    const walletId  = agentWallet.walletId
    if (!userToken || !walletId) { setErr('Agent Wallet session expired. Please re-authenticate'); return }
    setErr(''); setSending(true)
    try {
      const r = await fetch('/api/agent-wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-token': userToken },
        body: JSON.stringify({ action: 'send', userToken, walletId, to: to.trim(), amount }),
      })
      const text = await r.text()
      let d: { ok?: boolean; challengeId?: string; error?: string }
      try { d = JSON.parse(text) as typeof d } catch { throw new Error(`Server error: ${text.slice(0, 120)}`) }
      if (!r.ok || !d.ok || !d.challengeId) throw new Error(d.error ?? 'Send failed')
      // encryptionKey is wiped on page reload for security — if missing, the
      // user must re-authenticate (re-enter OTP) to restore it for this session.
      if (!agentWallet.encryptionKey) {
        setSending(false)
        setErr('Session expired. Please re-authenticate your Agent Wallet to restore signing access.')
        return
      }
      // Open Circle PIN popup to sign the transaction
      if (!_agentSdk) throw new Error('SDK not initialised. Please reload')
      _agentSdk.setAuthentication({ userToken, encryptionKey: agentWallet.encryptionKey })
      executeWithGuard(_agentSdk, d.challengeId, (execErr, execResult) => {
        setSending(false)
        if (execErr) {
          const msg = (execErr as { message?: string } | null)?.message ?? String(execErr)
          setErr(`Transaction signing failed: ${msg}`)
          return
        }
        const tx = (execResult as { txHash?: string } | null)?.txHash ?? ''
        setSendTx(tx)
        setSendDone(true)
        addActivity({
          type: 'sent',
          description: `Agent Send → ${to.trim().slice(0, 8)}…${to.trim().slice(-4)}`,
          amount: parseFloat(amount),
          sign: '-',
          status: 'confirmed',
          counterparty: to.trim(),
          txHash: tx || undefined,
        })
      })
    } catch (e) {
      setSending(false)
      setErr(e instanceof Error ? e.message : 'Send failed')
    }
  }

  const themeColors = { bg: C.bg ?? 'var(--nan-bg)', surf: C.surf, surf2: C.surf2, bdr: C.bdr, text: C.text, t2: C.t2, t3: C.t3 }

  const content = (() => {
    if (view === 'fund') return (
      <FundPanel agentAddress={agentAddress} copied={copied} onCopy={copy} C={C} />
    )

    if (view === 'send') return (
      <div>
        {sendDone ? (
          <div style={{ textAlign: 'center', paddingTop: 16 }}>
            <div style={{ width: 60, height: 60, borderRadius: 18, margin: '0 auto 16px', background: 'rgba(16,185,129,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid rgba(16,185,129,0.3)' }}>
              <Check size={28} color={GREEN} strokeWidth={2} />
            </div>
            <div style={{ fontSize: 16, fontWeight: 800, color: C.text, marginBottom: 6 }}>Sent!</div>
            <div style={{ fontSize: 13, color: C.t2, marginBottom: 4 }}>{amount} USDC sent to</div>
            <div style={{ fontSize: 12, fontFamily: MONO, color: C.t3, marginBottom: 20, wordBreak: 'break-all' as const }}>{to}</div>
            {sendTx && (
              <div style={{ fontSize: 11, color: BLUE, fontFamily: MONO, marginBottom: 20 }}>
                Tx: {sendTx.slice(0, 14)}…{sendTx.slice(-6)}
              </div>
            )}
            <button onClick={onClose} style={{ width: '100%', height: 46, background: BLUE, color: '#fff', border: 'none', borderRadius: 12, fontSize: 14, fontWeight: 700, cursor: 'pointer', fontFamily: F }}>Done</button>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 12, color: C.t3, fontFamily: MONO, marginBottom: 18 }}>From: {agentAddress.slice(0,10)}••••{agentAddress.slice(-6)}</div>
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: C.t2, textTransform: 'uppercase' as const, letterSpacing: '0.05em', marginBottom: 5 }}>Recipient address</div>
              <input placeholder="0x..." value={to} onChange={e => setTo(e.target.value)} disabled={sending}
                style={{ width: '100%', boxSizing: 'border-box' as const, padding: '11px 14px', border: `1px solid ${C.bdr}`, borderRadius: 10, fontFamily: MONO, fontSize: 13, color: C.text, background: C.surf2, outline: 'none' }} />
            </div>
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: C.t2, textTransform: 'uppercase' as const, letterSpacing: '0.05em', marginBottom: 5 }}>Amount (USDC)</div>
              <div style={{ position: 'relative' as const }}>
                <input placeholder="0.00" type="number" min="0" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} disabled={sending}
                  style={{ width: '100%', boxSizing: 'border-box' as const, padding: '11px 56px 11px 14px', border: `1px solid ${C.bdr}`, borderRadius: 10, fontFamily: F, fontSize: 16, fontWeight: 700, color: C.text, background: C.surf2, outline: 'none' }} />
                <span style={{ position: 'absolute' as const, right: 14, top: '50%', transform: 'translateY(-50%)', fontSize: 12, fontWeight: 700, color: C.t2 }}>USDC</span>
              </div>
            </div>
            {err && <div style={{ fontSize: 12, color: RED, marginBottom: 10 }}>{err}</div>}
            {sending && (
              <div style={{ fontSize: 12, color: BLUE, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Loader size={13} style={{ animation: 'aw-spin 1s linear infinite' }} /> Circle PIN popup opening. Sign to send…
              </div>
            )}
            <div style={{ fontSize: 12, color: C.t3, marginBottom: 16, lineHeight: 1.5 }}>A Circle PIN popup will appear to authorise the transaction.</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={onClose} disabled={sending} style={{ flex: 1, height: 46, background: 'transparent', color: C.t2, border: `1px solid ${C.bdr}`, borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: sending ? 'not-allowed' : 'pointer', fontFamily: F }}>Cancel</button>
              <button onClick={() => void submitSend()} disabled={sending || !to.trim() || !amount || parseFloat(amount) <= 0}
                style={{ flex: 2, height: 46, background: sending || !to.trim() || !amount ? C.surf2 : BLUE, color: sending || !to.trim() || !amount ? C.t3 : '#fff', border: 'none', borderRadius: 12, fontSize: 14, fontWeight: 700, cursor: sending || !to.trim() || !amount ? 'not-allowed' : 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                {sending ? <><Loader size={14} style={{ animation: 'aw-spin 1s linear infinite' }} /> Sending…</> : <><ArrowRight size={15} /> Send USDC</>}
              </button>
            </div>
          </>
        )}
      </div>
    )

    if (view === 'recurring') return <AgentRecurringTab C={themeColors} />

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
            Control exactly what your NAN Agent is allowed to do autonomously.
          </div>
          {caps.map(({ key, label, note, icon }) => {
            const enabled = perms[key] !== false
            return (
              <div key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '13px 0', borderBottom: `1px solid ${C.bdr}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 34, height: 34, borderRadius: 10, background: enabled ? 'rgba(22,119,255,0.10)' : C.surf2, border: `1px solid ${enabled ? 'rgba(22,119,255,0.2)' : C.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>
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
                    width: 44, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer',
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
      style={{ position: 'fixed', inset: 0, zIndex: 1100, background: C.bg ?? 'var(--nan-bg)', display: 'flex', justifyContent: 'center' }}
    >
      <div style={{
        width: '100%', maxWidth: 560, height: '100%',
        padding: '0 0 max(24px, env(safe-area-inset-bottom))',
        display: 'flex', flexDirection: 'column',
      }}>
        {/* Header with back arrow */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, padding: '12px 16px 8px' }}>
          <button onClick={onClose} aria-label="Back" style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }}>
            <ArrowLeft size={20} color={C.text} />
          </button>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: C.text, letterSpacing: '-0.02em' }}>{DRAWER_TITLES[view]}</h1>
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
    <div role="dialog" aria-modal="true" aria-label="Agent wallet settings" style={{ position: 'fixed', inset: 0, zIndex: 1000, background: C.bg, display: 'flex', justifyContent: 'center', overflowY: 'auto', fontFamily: F }}>
      <div style={{ width: '100%', maxWidth: 560, padding: '8px 16px max(32px, env(safe-area-inset-bottom))', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, marginBottom: 10 }}>
          <button onClick={onClose} aria-label="Back" style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ArrowLeft size={20} color={C.text} />
          </button>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: C.text, letterSpacing: '-0.02em' }}>Settings</h1>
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

        <button onClick={onDisconnect} style={{ width: '100%', minHeight: 52, marginTop: 28, background: 'none', border: 'none', borderRadius: 12, fontSize: 14.5, fontWeight: 600, color: RED, fontFamily: F, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, WebkitTapHighlightColor: 'transparent' }}>
          <AlertTriangle size={15} color={RED} strokeWidth={2} />
          Disconnect Agent Wallet
        </button>
        <div style={{ fontSize: 12.5, color: C.t3, textAlign: 'center', lineHeight: 1.5 }}>
          Your wallet and funds remain safe. Reconnect any time by logging in again.
        </div>
      </div>
    </div>,
    document.body,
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
      sublabel:    a.type === 'sent' ? 'Agent Send' : 'Agent Payment',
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
        <div style={{ margin: '10px 0 2px' }}><AgentRobot size={120} mood="wave" label="NAN AI robot waving hello" /></div>
        <div style={{ fontSize: 24, fontWeight: 700, color: C.text, letterSpacing: '-0.02em' }}>Hi! I'm NAN AI.</div>
        <div style={{ fontSize: 15, color: C.t2, margin: '6px 0 18px', lineHeight: 1.45 }}>Your Agent Wallet is ready. I'm your assistant. I can pay and send for you, always inside the limits you choose.</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left', marginBottom: 20 }}>
          {steps.map(st => (
            <div key={st.n} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ width: 28, height: 28, borderRadius: 14, background: C.surf2, color: BLUE, fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{st.n}</span>
              <span style={{ fontSize: 15, color: C.text, lineHeight: 1.4 }}>{st.text}</span>
            </div>
          ))}
        </div>
        <button onClick={onFund} style={{ width: '100%', minHeight: 54, border: 'none', borderRadius: 16, background: BLUE, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>Add money</button>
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

function DashboardScreen({ C, onDisconnect, onBack }: { C: ReturnType<typeof useNanTheme>; onDisconnect: () => void; onBack: () => void }) {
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
  const [copied, setCopied]           = useState(false)
  const [policyOpen, setPolicyOpen]   = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [drawerView, setDrawerView]   = useState<DrawerView>(null)

  const totalSpent = agentSpendLog.reduce((s, e) => s + e.amount_usdc, 0)
  const balance    = parseFloat(agentWallet.balance_usdc || '0')
  const isActive   = agentWallet.walletState === 'LIVE' || !agentWallet.walletState

  const refresh = useCallback(async () => {
    const userToken = agentWallet.userToken
    if (!userToken) { setRefreshing(false); return }
    setRefreshing(true)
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
  }, [agentWallet.userToken, setAgentWallet])

  // Load balance on mount — deferred so it runs outside the render cycle
  const mountedRef = useRef(false)
  useEffect(() => {
    if (mountedRef.current) return
    mountedRef.current = true
    const t = setTimeout(() => { void refresh() }, 0)
    return () => clearTimeout(t)
  }, [refresh])

  const copyAddress = () => {
    if (!agentWallet.address) return
    navigator.clipboard.writeText(agentWallet.address).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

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

  const createdLabel = agentWallet.createDate
    ? new Date(agentWallet.createDate).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' })
    : '-'

  // Derive a stable label from the ISO timestamp string — no Date.now() at render time
  const lastRefreshedLabel = agentWallet.lastRefreshed
    ? new Date(agentWallet.lastRefreshed).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <div style={{ fontFamily: F, width: '100%', maxWidth: '100%', boxSizing: 'border-box', overflowX: 'hidden', display: 'flex', flexDirection: 'column', background: C.bg }}>

      {/* ── Top bar: back, title, settings ───────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 16px', minHeight: 60, flexShrink: 0 }}>
        <button onClick={onBack} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }}>
          <ArrowLeft size={18} color={C.text} />
        </button>
        <h1 style={{ margin: 0, flex: 1, minWidth: 0, fontSize: 18, fontWeight: 700, color: C.text, letterSpacing: '-0.02em' }}>Agent Wallet</h1>
        <button onClick={() => setSettingsOpen(true)} aria-label="Agent wallet settings" style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.surf, border: `1px solid ${C.bdr}`, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }}>
          <Settings size={18} color={C.text} />
        </button>
      </div>

      {/* ── Migration notice: agent address = main address (pre-fix users) ─── */}
      {sameAddressAsMain && !migDismissed && (
        <div style={{ margin: '10px 16px 0', padding: '12px 14px', borderRadius: 12, background: 'rgba(255,149,0,0.08)', border: '1px solid rgba(255,149,0,0.3)', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <AlertTriangle size={16} color={AMBER} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: AMBER, marginBottom: 3 }}>Agent Wallet update needed</div>
            <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.5, marginBottom: 10 }}>
              Your Agent Wallet currently shares the same address as your main NAN wallet. Tap "Fix Now" to disconnect and reconnect. This creates a separate dedicated address.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={onDisconnect}
                style={{ padding: '7px 14px', borderRadius: 8, background: AMBER, color: '#fff', border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: F }}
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
        flex: 1, overflowY: 'auto', overflowX: 'hidden',
        padding: '4px 16px 0',
        paddingBottom: 'max(120px, calc(env(safe-area-inset-bottom) + 100px))',
        WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none',
        boxSizing: 'border-box',
      }}>

      {/* ── Balance ─────────────────────────────────────────────────────── */}
      <div style={{ textAlign: 'center', padding: '10px 0 16px' }}>
        <div style={{ fontSize: 14, fontWeight: 500, color: C.t2, marginBottom: 4 }}>Agent Wallet balance</div>
        {refreshing ? (
          <div style={{ height: 36, width: 150, margin: '0 auto', borderRadius: 12, background: C.surf2, animation: 'nan-shimmer 1.4s ease infinite' }} />
        ) : (
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8 }}>
            <span style={{ fontSize: 'clamp(26px, 8vw, 32px)', fontWeight: 700, color: C.text, letterSpacing: '-0.03em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{balance.toFixed(2)}</span>
            <span style={{ fontSize: 14, fontWeight: 600, color: C.t2 }}>USDC</span>
          </div>
        )}
        <div style={{ marginTop: 4, minHeight: 18 }}><LocalWorth amount={balance} /></div>

        <button
          onClick={copyAddress}
          aria-label="Copy wallet address"
          style={{ marginTop: 8, minHeight: 40, padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: 8, background: C.surf2, border: 'none', borderRadius: 20, cursor: 'pointer', fontFamily: MONO, fontSize: 12.5, color: C.t2, WebkitTapHighlightColor: 'transparent' }}
        >
          {agentWallet.address ? shortenAddress(agentWallet.address) : '-'}
          {copied ? <Check size={14} color={GREEN} /> : <Copy size={14} />}
        </button>

        {!isActive && <div style={{ marginTop: 10, fontSize: 13, color: AMBER, fontWeight: 600 }}>This wallet is inactive</div>}
        <div style={{ marginTop: 6 }}>
          <button onClick={() => void refresh()} aria-label="Refresh balance" style={{ minHeight: 32, padding: '0 10px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 12, color: C.t3, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <RefreshCw size={12} style={{ animation: refreshing ? 'aw-spin 1s linear infinite' : 'none' }} />
            {refreshing ? 'Updating…' : lastRefreshedLabel ? `Updated ${lastRefreshedLabel}` : 'Refresh'}
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 16 }}>
        {([
          { label: 'Fund',      Icon: ArrowDownToLine, view: 'fund',      primary: true  },
          { label: 'Send',      Icon: Send,            view: 'send',      primary: false },
          { label: 'Recurring', Icon: Repeat,          view: 'recurring', primary: false },
        ] as { label: string; Icon: React.ElementType; view: Exclude<DrawerView, null>; primary: boolean }[]).map(({ label, Icon, view: v, primary }) => (
          <button key={label} onClick={() => setDrawerView(v)} style={{
            minHeight: 44, borderRadius: 22, cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 0,
            background: primary ? BLUE : C.surf, color: primary ? '#fff' : C.text,
            border: primary ? 'none' : `1px solid ${C.bdr}`, WebkitTapHighlightColor: 'transparent',
          }}>
            <Icon size={16} strokeWidth={2} />
            <span style={{ whiteSpace: 'nowrap' }}>{label}</span>
          </button>
        ))}
      </div>

      {/* ── Tabs ──────────────────────────────────────────────────────────── */}
      <div role="tablist" aria-label="Agent wallet sections" style={{ display: 'flex', borderBottom: `1px solid ${C.bdr}`, marginBottom: 14 }}>
        {PRIMARY_TABS.map(t => {
          const active = dashTab === t.id
          return (
            <button key={t.id} role="tab" aria-selected={active} onClick={() => setDashTab(t.id)} style={{
              flex: 1, minHeight: 44, border: 'none', borderBottom: `2px solid ${active ? C.text : 'transparent'}`, marginBottom: -1,
              background: 'transparent', cursor: 'pointer', fontFamily: F, fontSize: 14,
              fontWeight: active ? 700 : 500, color: active ? C.text : C.t3, WebkitTapHighlightColor: 'transparent',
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
              <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>Agent Wallet Activity</span>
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
                      <span style={{ fontSize: 10, fontWeight: 700, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{dlabel}</span>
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
                            <div style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0, background: 'rgba(22,119,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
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
                              <div style={{ fontSize: 12, fontWeight: 700, color: row.amountColor, fontFamily: MONO }}>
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>

          {/* ── Robot greeter ─────────────────────────────────────────────────── */}
          {(() => {
            const rows = agentRows
            const msg = cheering
              ? 'Your first deposit is in. Let us get to work!'
              : robotMood === 'warn'
                ? budgetPct >= 100 ? 'I have reached my daily limit. I will wait until tomorrow.' : 'Careful, I am close to my daily limit.'
                : balance <= 0
                  ? 'My wallet is empty. Add some USDC and I will get to work.'
                  : rows.length === 0
                    ? 'I am NAN AI, ready to pay, send or swap for you.'
                    : `I have handled ${rows.length} ${rows.length === 1 ? 'payment' : 'payments'} so far. What next?`
            return (
              <>
                <button onClick={() => ask('')} style={{ width: '100%', minHeight: 68, padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 12, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 20, cursor: 'pointer', fontFamily: F, textAlign: 'left', WebkitTapHighlightColor: 'transparent' }}>
                  <AgentRobot size={48} mood={robotMood} label={robotMood === 'cheer' ? 'NAN AI robot celebrating' : robotMood === 'warn' ? 'NAN AI robot warning about the daily limit' : undefined} />
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: C.text, lineHeight: 1.35 }}>{msg}</span>
                    <span style={{ display: 'block', fontSize: 13, color: BLUE, fontWeight: 600, marginTop: 2 }}>Talk to NAN AI</span>
                  </span>
                  <ChevronRight size={18} color={C.t3} />
                </button>

                <StartChecklist C={C} steps={[
                  { id: 'fund', label: 'Fund your wallet', hint: 'Add USDC so your agent can pay', done: balance > 0 || rows.length > 0, onClick: () => setDrawerView('fund') },
                  { id: 'limits', label: 'Set spending limits', hint: 'Choose how much it may spend', done: limitsSet, onClick: () => setPolicyOpen(true) },
                  { id: 'task', label: 'Give it a first task', hint: 'Ask NAN AI to pay or send', done: rows.length > 0, onClick: () => ask('Find a service I can pay for and run it for me. ') },
                ]} />

                {(balance > 0 || spentToday > 0) && (
                  <BudgetRing C={C} spentToday={spentToday} dailyLimit={dailyLimit} onChangeLimit={() => setPolicyOpen(true)} />
                )}

                <AskChips C={C} onAsk={ask} />

                <ServicesStrip C={C} onUse={ask} onBrowse={() => ask('Show me the services you can pay for.')} />

                {/* ── Recent activity ─────────────────────────────────────────── */}
                <section aria-label="Recent agent activity" style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 20, overflow: 'hidden' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px 2px' }}>
                    <span style={{ fontSize: 15, fontWeight: 600, color: C.text }}>Recent activity</span>
                    {rows.length > 0 && (
                      <button onClick={() => setDashTab('activity')} style={{ minHeight: 44, padding: '0 4px', background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, color: BLUE }}>See all</button>
                    )}
                  </div>
                  {rows.length === 0 ? (
                    <div style={{ padding: '6px 16px 18px', fontSize: 13.5, color: C.t3, lineHeight: 1.5 }}>Nothing yet. Payments your agent makes will show up here.</div>
                  ) : (
                    <div style={{ padding: '0 16px 6px' }}>
                      {rows.slice(0, 4).map((r, i, arr) => (
                        <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, borderBottom: i === arr.length - 1 ? 'none' : `1px solid ${C.bdr}` }}>
                          <span style={{ width: 40, height: 40, borderRadius: 20, background: C.surf2, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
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
                  <div style={{ fontSize: 10, fontWeight: 700, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Upcoming Recurring</div>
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
                        <div style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0, background: 'rgba(22,119,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Repeat size={13} color={BLUE} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</div>
                          <div style={{ fontSize: 11, color: C.t3 }}>{t.frequency} · next {nextDate}</div>
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: MONO, flexShrink: 0 }}>{t.amount} <span style={{ fontSize: 10, color: C.t3 }}>USDC</span></div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })()}

          <SafetyLine C={C} />

        </div>
      )}

      </div>{/* end scrollable content */}

      {welcomeOpen && (
        <AgentWelcome
          C={C}
          onClose={closeWelcome}
          onFund={() => { closeWelcome(); setDrawerView('fund') }}
          onLimits={() => { closeWelcome(); setPolicyOpen(true) }}
        />
      )}

      {settingsOpen && (
        <AgentSettingsPage
          C={C}
          onClose={() => setSettingsOpen(false)}
          onLimits={() => setPolicyOpen(true)}
          onCapabilities={() => setDrawerView('capabilities')}
          onDisconnect={() => { setSettingsOpen(false); onDisconnect() }}
          chainLabel={chainLabel}
          createdLabel={createdLabel}
        />
      )}

      {/* Policy modal */}
      {policyOpen && <ManagePolicyModal onClose={() => setPolicyOpen(false)} onSaved={markLimitsSet} C={C} />}

      {/* Unified action drawer */}
      {drawerView && agentWallet.address && (
        <ActionDrawer
          view={drawerView}
          agentAddress={agentWallet.address}
          onClose={() => setDrawerView(null)}
          C={C}
        />
      )}

    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

interface AgentWalletExperienceProps {
  /** Where the back button navigates. Defaults to 'home'.
   *  Pass 'agent' when rendering inside AgentPage so back stays within the agent. */
  backView?: string
}

export function AgentWalletExperience({ backView = 'home' }: AgentWalletExperienceProps) {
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
    (() => { try { const r = sessionStorage.getItem('aw_login_res'); return r ? (JSON.parse(r) as LoginResult) : null } catch { return null } })()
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
            try { sessionStorage.removeItem('aw_login_res') } catch { /* ignore */ }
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
      setErrorMsg('Your wallet is taking longer than expected. Please go back and try again. It may already be ready.')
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
              ? 'Agent Wallet creation was cancelled. Your main NAN balance has not been affected.'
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
            try { sessionStorage.setItem('aw_login_res', JSON.stringify(res)) } catch { /* ignore */ }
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
      try { sessionStorage.setItem('aw_login_res', JSON.stringify(res)) } catch { /* ignore */ }
      setTimeout(() => setScreen('edu'), 0)
    }
    // Only creates the SDK if it doesn't exist yet
    getOrCreateSdk(onLoginComplete)
  }, [])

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
    // Fresh start — enter email
    setScreen('email')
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
    return (
      <div style={{ width: '100%', minHeight: '100%', padding: 0, fontFamily: F, boxSizing: 'border-box', background: C.bg }}>
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 320 }}>
          <svg width="28" height="28" viewBox="0 0 28 28" style={{ animation: 'aw-spin 0.9s linear infinite' }}>
            <circle cx="14" cy="14" r="11" fill="none" stroke="rgba(8,102,245,0.2)" strokeWidth="3" />
            <path d="M14 3 A11 11 0 0 1 25 14" fill="none" stroke={BLUE} strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      </div>
    )
  }

  const showBack = !['dashboard', 'creating', 'success', 'email', 'otp_sent', 'verifying', 'wallet_setup'].includes(screen)

  return (
    <>
      <style>{`
        @keyframes aw-spin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
        @keyframes aw-pulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(22,119,255,0.22); }
          50%       { box-shadow: 0 0 0 16px rgba(8,102,245,0); }
        }
        @keyframes drawer-up {
          from { transform: translateY(100%); opacity: 0.7; }
          to   { transform: translateY(0);    opacity: 1; }
        }
      `}</style>

      <div style={{ width: '100%', minHeight: '100%', padding: 0, fontFamily: F, boxSizing: 'border-box', overflowX: 'hidden', background: C.bg }}>
        {/* header */}
        {showBack && (
          <BackButton onBack={() => { if (screen === 'setup') setScreen('edu'); else setActiveView(backView) }} C={C} />
        )}
        {/* Warn when Circle credentials are not configured — agent wallet will fail without them */}
        {!CIRCLE_API_CONFIGURED && screen !== 'dashboard' && (
          <div style={{ display: 'flex', gap: 10, padding: '12px 14px', background: 'rgba(255,149,0,0.08)', border: '1px solid rgba(255,149,0,0.25)', borderRadius: 12, marginBottom: 16 }}>
            <AlertTriangle size={16} color={AMBER} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: AMBER, marginBottom: 2 }}>Circle credentials not configured</div>
              <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.5 }}>
                Agent Wallet requires <code style={{ background: C.surf2, padding: '1px 5px', borderRadius: 4, fontSize: 11 }}>VITE_CIRCLE_APP_ID</code> and <code style={{ background: C.surf2, padding: '1px 5px', borderRadius: 4, fontSize: 11 }}>CIRCLE_API_KEY</code> to be set. OTP login will fail until these are added to your environment.
              </div>
            </div>
          </div>
        )}

        {screen === 'email'        && <EmailScreen      onBack={() => setActiveView(backView)} onSend={handleSendOtp} C={C} />}
        {screen === 'otp_sent'     && <OtpSentScreen    email={emailRef.current} onVerify={handleVerify} onResend={() => handleSendOtp(emailRef.current)} onChangeEmail={() => setScreen('email')} C={C} />}
        {(screen === 'verifying' || screen === 'wallet_setup') && <VerifyingScreen msg={statusMsg || (screen === 'verifying' ? 'Waiting for verification…' : 'Setting up your wallet…')} C={C} />}
        {screen === 'edu'          && <EduScreen         onSetup={() => setScreen('setup')} C={C} />}
        {screen === 'setup'        && <SetupScreen       onCreate={() => { void handleProvision() }} C={C} />}
        {screen === 'creating'     && <CreatingScreen    C={C} statusMsg={statusMsg} />}
        {screen === 'success'      && <SuccessScreen     address={newAddress} walletId={newWalletId} onDashboard={() => setScreen('dashboard')} C={C} />}
        {screen === 'dashboard'    && <DashboardScreen   C={C} onBack={() => setActiveView(backView)} onDisconnect={() => {
          if (!window.confirm('Disconnect your Agent Wallet from this device? Your wallet and funds are safe. You can reconnect by logging in again.')) return
          setAgentWallet({ provisioned: false, address: undefined, walletId: undefined, balance_usdc: '0', userToken: undefined, lastRefreshed: undefined })
          try { sessionStorage.removeItem('aw_login_res') } catch { /* ignore */ }
          setScreen('email')
        }} />}
        {screen === 'error'        && <ErrorScreen       message={errorMsg} onRetry={() => { setErrorMsg(''); loginResRef.current = null; try { sessionStorage.removeItem('aw_login_res') } catch { /* ignore */ } setScreen('email') }} C={C} />}
      </div>
    </>
  )
}
