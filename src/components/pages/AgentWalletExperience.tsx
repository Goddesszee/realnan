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

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { W3SSdk } from '@circle-fin/w3s-pw-web-sdk'
import {
  ArrowLeft, ArrowRight, Repeat,
  Wallet, Shield, Zap, BarChart3,
  Copy, Check, ChevronDown, ChevronRight,
  RefreshCw, AlertTriangle, Coins, Clock,
  CheckCircle, Wifi, Mail, Loader, X as XIcon,
  Settings, Info, ExternalLink, Bot, ArrowDownToLine, Send,
} from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { executeWithGuard } from '../../lib/circle-execute'
import { useNanTheme } from '../../hooks/useNanTheme'
import { AgentRecurringTab } from './AgentRecurringTab'
import { OnrampCardPanel } from './OnrampCardPanel'
import { syncAgentWallet } from '../../hooks/useBackendSync'
import { LocalWorth } from '../ui/LocalWorth'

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
      setError(e instanceof Error ? e.message : 'Failed to send code — please try again.')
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
        Tap the button below — a popup will open where you enter the code.
      </p>

      <div style={{ background: 'rgba(22,119,255,0.08)', border: '1px solid rgba(8,102,245,0.2)', borderRadius: 10, padding: '12px 16px', marginBottom: 20, fontSize: 13, color: BLUE, lineHeight: 1.5 }}>
        Code sent — check your inbox and spam folder.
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
            { label: 'Wallet ID',      value: walletId ?? '—' },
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

interface CirclePolicy {
  per_tx?: string | number
  daily?: string | number
  weekly?: string | number
  monthly?: string | number
  origin?: string
  [k: string]: unknown
}

function ManagePolicyModal({ onClose, C }: { onClose: () => void; C: ReturnType<typeof useNanTheme> }) {
  const { agentWallet } = useAppStore()

  const address   = agentWallet.address   ?? ''
  const blockchain = agentWallet.blockchain ?? ''
  // Circle policies: mainnet only. Testnet = ARC, etc.
  const isTestnet  = false // app is on mainnet
  const chainKey   = blockchain.replace(/-TESTNET|-SEPOLIA|-AMOY|-FUJI|-DEVNET/i, '').toUpperCase() || 'ARC'

  const [loading,    setLoading]    = useState(true)
  const [policy,     setPolicy]     = useState<CirclePolicy | null>(null)
  const [cliError,   setCliError]   = useState<string | null>(null)
  const [showCmd,    setShowCmd]    = useState(false)

  // Form fields for the "copy CLI command" helper
  const [perTx,    setPerTx]    = useState('100')
  const [daily,    setDaily]    = useState('500')
  const [weekly,   setWeekly]   = useState('2000')
  const [monthly,  setMonthly]  = useState('5000')
  const [cmdCopied, setCmdCopied] = useState(false)

  const validateForm = (): string[] => {
    const errs: string[] = []
    const tx = parseFloat(perTx) || 0
    const d  = parseFloat(daily) || 0
    const w  = parseFloat(weekly) || 0
    const m  = parseFloat(monthly) || 0
    if (tx <= 0) errs.push('Per-transaction limit must be greater than 0.')
    if (d <= 0)  errs.push('Daily limit must be greater than 0.')
    if (w <= 0)  errs.push('Weekly limit must be greater than 0.')
    if (m <= 0)  errs.push('Monthly limit must be greater than 0.')
    if (tx > d)  errs.push('Per-transaction cannot exceed daily.')
    if (d > w)   errs.push('Daily cannot exceed weekly.')
    if (w > m)   errs.push('Weekly cannot exceed monthly.')
    return errs
  }

  const abortRef = useRef<AbortController | null>(null)

  const fetchPolicy = useCallback(async () => {
    if (abortRef.current) abortRef.current.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl
    if (!address) { setLoading(false); return }
    setLoading(true); setCliError(null)
    try {
      const r = await fetch('/api/agent-wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'policy-read', address, chain: chainKey }),
        signal: ctrl.signal,
      })
      if (ctrl.signal.aborted) return
      const d = await r.json() as {
        mainnet_only?: boolean; message?: string; ok?: boolean
        policy?: CirclePolicy; cli_error?: string
      }
      if (ctrl.signal.aborted) return
      if (d.mainnet_only) {
        setPolicy(null); setCliError(null)
      } else if (d.ok && d.policy) {
        setPolicy(d.policy)
      } else {
        setCliError(d.cli_error ?? 'Could not read policy from Circle.')
      }
    } catch (e) {
      if (!ctrl.signal.aborted) setCliError(e instanceof Error ? e.message : 'Network error')
    } finally {
      if (!ctrl.signal.aborted) setLoading(false)
    }
  }, [address, chainKey])

  const didMountRef = useRef(false)
  useEffect(() => {
    if (!didMountRef.current) { didMountRef.current = true; void fetchPolicy() }
    return () => { abortRef.current?.abort() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const cliCmd = address
    ? `circle wallet limit set \\\n  --address ${address} \\\n  --chain ${chainKey} \\\n  --policy-type stablecoin \\\n  --per-tx ${perTx} \\\n  --daily ${daily} \\\n  --weekly ${weekly} \\\n  --monthly ${monthly}`
    : ''

  const copyCmd = () => {
    void navigator.clipboard.writeText(cliCmd)
    setCmdCopied(true)
    setTimeout(() => setCmdCopied(false), 2000)
  }

  const formErrors = showCmd ? validateForm() : []

  const policyRow = (label: string, value: string | number | undefined) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: `1px solid ${C.bdr}` }}>
      <span style={{ fontSize: 12, color: C.t2 }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: 700, color: value ? C.text : C.t3, fontFamily: MONO }}>
        {value ? `${value} USDC` : 'Not set (default)'}
      </span>
    </div>
  )

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div style={{ width: '100%', maxWidth: 520, background: C.bg, borderRadius: '22px 22px 0 0', padding: '24px 20px 40px', maxHeight: '92vh', overflowY: 'auto' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(22,119,255,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Shield size={17} color={BLUE} strokeWidth={1.8} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, color: C.text, letterSpacing: '-0.02em' }}>Agent Spending Policy</div>
              <div style={{ fontSize: 11, color: C.t3 }}>Source of truth: Circle Agent Wallet</div>
            </div>
          </div>
          <button onClick={onClose} style={{ width: 34, height: 34, borderRadius: 9, background: C.surf2, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }}>
            <XIcon size={15} color={C.t2} />
          </button>
        </div>

        {/* Mainnet-only gate */}
        {isTestnet && (
          <div style={{ background: 'rgba(255,149,0,0.06)', border: '1px solid rgba(255,149,0,0.22)', borderRadius: 14, padding: '14px 16px', marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Info size={14} color={AMBER} />
              <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>Custom spending policies require Mainnet</span>
            </div>
            <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.6 }}>
              Your wallet is on <strong style={{ color: C.text }}>{blockchain || 'Arc'}</strong>.
              Circle on-chain spending policies (per-tx, daily, weekly, monthly limits and allowlists) are supported for mainnet agent wallets only.
              Move your agent wallet to a supported mainnet to configure Circle-enforced limits.
            </div>
            <div style={{ marginTop: 10, padding: '8px 12px', background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 10, fontSize: 11, color: C.t3 }}>
              Supported mainnet chains: ARC, BASE, ETH, MATIC, ARB, AVAX, OP, UNI
            </div>
          </div>
        )}

        {/* Live policy read */}
        {!isTestnet && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: C.t2, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Current Circle Policy</span>
              <button
                onClick={() => void fetchPolicy()}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: BLUE, fontSize: 11, display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderRadius: 7, WebkitTapHighlightColor: 'transparent' }}
              >
                <RefreshCw size={11} /> Refresh
              </button>
            </div>

            <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, padding: '0 16px', marginBottom: 16 }}>
              {loading ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '16px 0', color: C.t3, fontSize: 13 }}>
                  <Loader size={14} style={{ animation: 'spin 1s linear infinite' }} /> Reading from Circle...
                </div>
              ) : cliError ? (
                <div style={{ padding: '12px 0' }}>
                  <div style={{ fontSize: 12, color: RED, marginBottom: 6 }}>Could not read Circle policy:</div>
                  <div style={{ fontSize: 11, color: C.t3, fontFamily: MONO, wordBreak: 'break-all' }}>{cliError}</div>
                  <div style={{ fontSize: 11, color: C.t3, marginTop: 6 }}>
                    Make sure your Circle CLI session is active: <code style={{ fontFamily: MONO }}>circle login</code>
                  </div>
                </div>
              ) : policy ? (
                <>
                  {policyRow('Per transaction', policy.per_tx)}
                  {policyRow('Daily',  policy.daily)}
                  {policyRow('Weekly', policy.weekly)}
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0' }}>
                    <span style={{ fontSize: 12, color: C.t2 }}>Monthly</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: policy.monthly ? C.text : C.t3, fontFamily: MONO }}>
                      {policy.monthly ? `${policy.monthly} USDC` : 'Not set (default)'}
                    </span>
                  </div>
                  {policy.origin && (
                    <div style={{ fontSize: 10, color: C.t3, paddingBottom: 10 }}>Origin: {String(policy.origin)}</div>
                  )}
                </>
              ) : (
                <div style={{ padding: '12px 0', fontSize: 12, color: C.t3 }}>No custom policy set. Circle code defaults apply.</div>
              )}
            </div>
          </>
        )}

        {/* Set Policy section — CLI command helper */}
        <div style={{ marginBottom: 12 }}>
          <button
            onClick={() => setShowCmd(v => !v)}
            style={{ width: '100%', height: 46, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, fontSize: 13, fontWeight: 700, color: BLUE, fontFamily: F, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, WebkitTapHighlightColor: 'transparent' }}
          >
            <Settings size={14} color={BLUE} strokeWidth={2} />
            {showCmd ? 'Hide' : 'Set Policy (via Circle CLI)'}
            <ChevronDown size={13} color={BLUE} style={{ transform: showCmd ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
          </button>
        </div>

        {showCmd && (
          <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, padding: '16px', marginBottom: 16 }}>
            <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.6, marginBottom: 14 }}>
              Circle requires a <strong style={{ color: C.text }}>human OTP confirmation</strong> to set spending policies — for security, this cannot be done automatically.
              Enter your desired limits, copy the command, and run it in your terminal. Circle will send an OTP to your agent session email.
            </div>

            {/* Limit inputs */}
            {[
              { label: 'Per transaction (USDC)', hint: 'Max per single transfer or service call', val: perTx, set: setPerTx },
              { label: 'Daily (USDC)',            hint: 'Rolling 24-hour cap',                   val: daily, set: setDaily },
              { label: 'Weekly (USDC)',           hint: 'Rolling 7-day cap',                     val: weekly, set: setWeekly },
              { label: 'Monthly (USDC)',          hint: 'Rolling 30-day cap',                    val: monthly, set: setMonthly },
            ].map(({ label, hint, val, set }) => (
              <div key={label} style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 11, color: C.t2, marginBottom: 4 }}>{label}</div>
                <input
                  type="number" min="0" step="0.01" value={val}
                  onChange={e => set(e.target.value)}
                  style={{ width: '100%', padding: '9px 12px', border: `1px solid ${C.bdr}`, borderRadius: 10, fontFamily: F, fontSize: 13, fontWeight: 600, color: C.text, background: C.surf2, outline: 'none', boxSizing: 'border-box' }}
                />
                <div style={{ fontSize: 10, color: C.t3, marginTop: 2 }}>{hint}</div>
              </div>
            ))}

            {formErrors.length > 0 && (
              <div style={{ background: 'rgba(239,68,68,0.07)', border: '1px solid rgba(239,68,68,0.22)', borderRadius: 10, padding: '10px 12px', marginBottom: 12 }}>
                {formErrors.map((e, i) => <div key={i} style={{ fontSize: 11, color: RED, lineHeight: 1.5 }}>• {e}</div>)}
              </div>
            )}

            <div style={{ fontSize: 11, color: C.t3, marginBottom: 8 }}>Rule: per-tx ≤ daily ≤ weekly ≤ monthly</div>

            {/* CLI command block */}
            <div style={{ background: C.surf2, border: `1px solid ${C.bdr}`, borderRadius: 12, padding: '12px 14px', marginBottom: 12, position: 'relative' }}>
              <pre style={{ margin: 0, fontSize: 11, color: C.text, fontFamily: MONO, whiteSpace: 'pre-wrap', wordBreak: 'break-all', lineHeight: 1.7 }}>{cliCmd}</pre>
            </div>

            <button
              onClick={formErrors.length === 0 ? copyCmd : undefined}
              disabled={formErrors.length > 0}
              style={{ width: '100%', height: 46, background: formErrors.length > 0 ? C.surf2 : BLUE, border: 'none', borderRadius: 12, fontSize: 13, fontWeight: 700, color: formErrors.length > 0 ? C.t3 : '#fff', fontFamily: F, cursor: formErrors.length > 0 ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, transition: 'background 0.15s', WebkitTapHighlightColor: 'transparent' }}
            >
              {cmdCopied ? <><Check size={14} /> Copied!</> : <><Copy size={14} /> Copy Command</>}
            </button>

            <div style={{ marginTop: 12, fontSize: 11, color: C.t3, lineHeight: 1.6 }}>
              After running the command and entering the OTP, click Refresh above to read the updated policy from Circle.
            </div>
          </div>
        )}

        {/* Source of truth note */}
        <div style={{ fontSize: 11, color: C.t3, lineHeight: 1.6, textAlign: 'center', padding: '0 4px' }}>
          Circle is the source of truth for all spending policy limits. Policy data is read directly from Circle — NAN never stores or simulates policy values.
        </div>
      </div>
    </div>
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
    if (!/^0x[0-9a-fA-F]{40}$/.test(to.trim())) { setErr('Invalid recipient address — must be a 0x Ethereum address'); return }
    const userToken = agentWallet.userToken
    const walletId  = agentWallet.walletId
    if (!userToken || !walletId) { setErr('Agent Wallet session expired — please re-authenticate'); return }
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
        setErr('Session expired — please re-authenticate your Agent Wallet to restore signing access.')
        return
      }
      // Open Circle PIN popup to sign the transaction
      if (!_agentSdk) throw new Error('SDK not initialised — please reload')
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
                <Loader size={13} style={{ animation: 'aw-spin 1s linear infinite' }} /> Circle PIN popup opening — sign to send…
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
      style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div style={{
        width: '100%', maxWidth: 560,
        background: C.bg ?? 'var(--nan-bg)',
        borderRadius: '24px 24px 0 0',
        padding: '0 0 max(32px, env(safe-area-inset-bottom))',
        maxHeight: '92vh', display: 'flex', flexDirection: 'column',
        boxShadow: '0 -8px 40px rgba(0,0,0,0.35)',
        animation: 'drawer-up 0.22s cubic-bezier(0.32,0.72,0,1)',
      }}>
        {/* Drag handle */}
        <div style={{ display: 'flex', justifyContent: 'center', padding: '10px 0 0' }}>
          <div style={{ width: 36, height: 4, borderRadius: 2, background: C.bdr }} />
        </div>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 20px 12px' }}>
          <span style={{ fontSize: 16, fontWeight: 800, color: C.text, letterSpacing: '-0.02em' }}>{DRAWER_TITLES[view]}</span>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: 9, background: C.surf2, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }}>
            <XIcon size={14} color={C.t2} />
          </button>
        </div>
        {/* Scrollable body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0 20px 16px', WebkitOverflowScrolling: 'touch' as const }}>
          {content}
        </div>
      </div>
    </div>
  )
}

type DashTab = 'overview' | 'activity'

const PRIMARY_TABS: { id: DashTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'activity', label: 'Activity' },
]

function DashboardScreen({ C, onDisconnect }: { C: ReturnType<typeof useNanTheme>; onDisconnect: () => void }) {
  const { agentWallet, setAgentWallet, agentSpendLog, activity, recurringTasks, setActiveView, agentPermissions, setAgentPermissions, auth } = useAppStore()
  // Detect if agent wallet shares the same address as the main NAN wallet
  // (affects users who set up the agent wallet before the refId='agent' fix)
  const mainAddr = (auth?.circleWalletAddress ?? auth?.walletAddress ?? '').toLowerCase()
  const agentAddr = (agentWallet.address ?? '').toLowerCase()
  const sameAddressAsMain = !!(mainAddr && agentAddr && mainAddr === agentAddr)
  const [dashTab, setDashTab]         = useState<DashTab>('overview')
  const [refreshing, setRefreshing]   = useState(false)
  const [copied, setCopied]           = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [policyOpen, setPolicyOpen]   = useState(false)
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

  const [migDismissed, setMigDismissed] = useState(false)

  const chainLabel = agentWallet.blockchain
    ? agentWallet.blockchain.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    : 'Arc'

  const createdLabel = agentWallet.createDate
    ? new Date(agentWallet.createDate).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' })
    : '—'

  // Derive a stable label from the ISO timestamp string — no Date.now() at render time
  const lastRefreshedLabel = agentWallet.lastRefreshed
    ? new Date(agentWallet.lastRefreshed).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <div style={{ fontFamily: F, width: '100%', maxWidth: '100%', boxSizing: 'border-box', overflowX: 'hidden', display: 'flex', flexDirection: 'column', background: C.bg }}>

      {/* ── Migration notice: agent address = main address (pre-fix users) ─── */}
      {sameAddressAsMain && !migDismissed && (
        <div style={{ margin: '10px 16px 0', padding: '12px 14px', borderRadius: 12, background: 'rgba(255,149,0,0.08)', border: '1px solid rgba(255,149,0,0.3)', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <AlertTriangle size={16} color={AMBER} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: AMBER, marginBottom: 3 }}>Agent Wallet update needed</div>
            <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.5, marginBottom: 10 }}>
              Your Agent Wallet currently shares the same address as your main NAN wallet. Tap "Fix Now" to disconnect and reconnect — this creates a separate dedicated address.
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

      <style>{`
        @keyframes aw-rise { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: none } }
        @keyframes aw-pulse { 0% { box-shadow: 0 0 0 0 rgba(34,197,94,0.55) } 70% { box-shadow: 0 0 0 7px rgba(34,197,94,0) } 100% { box-shadow: 0 0 0 0 rgba(34,197,94,0) } }
        .aw-hero { animation: aw-rise 0.35s ease-out both }
        .aw-live { animation: aw-pulse 2.2s ease-out infinite }
        .aw-act { transition: transform 0.12s ease, background 0.15s ease }
        .aw-act:active { transform: scale(0.97) }
        @media (prefers-reduced-motion: reduce) { .aw-hero, .aw-live { animation: none } .aw-act { transition: none } }
      `}</style>

      {/* ── Hero: one balance, three actions ─────────────────────────────── */}
      <section
        aria-label="Agent wallet balance"
        className="aw-hero"
        style={{
          position: 'relative', overflow: 'hidden', borderRadius: 26, marginBottom: 14, boxSizing: 'border-box',
          padding: '18px 18px 16px', color: '#fff',
          background: 'radial-gradient(120% 90% at 100% 0%, rgba(22,119,255,0.30) 0%, rgba(22,119,255,0) 58%), #0A1730',
          border: '1px solid rgba(255,255,255,0.08)',
          boxShadow: C.isDark ? '0 1px 0 rgba(255,255,255,0.04) inset' : '0 14px 34px rgba(10,23,48,0.22), 0 2px 6px rgba(10,23,48,0.10)',
        }}
      >
        {/* Fine dotted texture, purely decorative */}
        <svg aria-hidden="true" width="100%" height="100%" style={{ position: 'absolute', inset: 0, opacity: 0.5, pointerEvents: 'none' }}>
          <defs><pattern id="aw-dots" width="18" height="18" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="rgba(255,255,255,0.07)" /></pattern></defs>
          <rect width="100%" height="100%" fill="url(#aw-dots)" />
        </svg>

        <div style={{ position: 'relative' }}>
          {/* Header: identity, status, refresh */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span style={{ width: 36, height: 36, borderRadius: 12, flexShrink: 0, background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Bot size={18} color="#fff" strokeWidth={1.8} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700, letterSpacing: '-0.01em' }}>Agent Wallet</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                  <span className={isActive ? 'aw-live' : undefined} style={{ width: 7, height: 7, borderRadius: '50%', background: isActive ? '#22C55E' : AMBER, flexShrink: 0 }} />
                  <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.68)' }}>{isActive ? 'Active' : 'Inactive'} · Circle Agent Stack</span>
                </div>
              </div>
            </div>
            <button
              onClick={() => void refresh()}
              aria-label="Refresh balance"
              className="aw-act"
              style={{ width: 44, height: 44, borderRadius: 15, flexShrink: 0, background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.14)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
            >
              <RefreshCw size={15} color="#fff" style={{ animation: refreshing ? 'aw-spin 1s linear infinite' : 'none' }} />
            </button>
          </div>

          {/* Balance */}
          <div style={{ marginTop: 22 }}>
            <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.62)' }}>Available balance</div>
            {refreshing && balance === 0 ? (
              <div style={{ height: 46, width: 170, marginTop: 8, borderRadius: 12, background: 'rgba(255,255,255,0.10)', animation: 'nan-shimmer 1.4s ease infinite' }} />
            ) : (
              <div aria-live="polite" style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 6 }}>
                <span style={{ fontSize: 44, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums' }}>{balance.toFixed(2)}</span>
                <span style={{ fontSize: 15, fontWeight: 600, color: 'rgba(255,255,255,0.72)' }}>USDC</span>
              </div>
            )}
            <LocalWorth amount={balance} style={{ color: 'rgba(255,255,255,0.62)', fontSize: 13 }} />
          </div>

          {/* Network + address */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 40, padding: '0 14px', borderRadius: 20, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)', fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.86)' }}>
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#60A5FA' }} />
              {chainLabel} · USDC
            </span>
            <button
              onClick={copyAddress}
              aria-label={copied ? 'Address copied' : 'Copy wallet address'}
              className="aw-act"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 40, padding: '0 14px', borderRadius: 20, background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.86)', fontFamily: MONO, fontSize: 12, cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
            >
              {agentWallet.address ? shortenAddress(agentWallet.address) : '—'}
              {copied ? <Check size={13} color="#22C55E" /> : <Copy size={13} color="rgba(255,255,255,0.72)" />}
            </button>
          </div>

          {/* Actions */}
          <div role="group" aria-label="Wallet actions" style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 8, marginTop: 18 }}>
            {([
              { label: 'Fund',      Icon: ArrowDownToLine, view: 'fund',      primary: true  },
              { label: 'Send',      Icon: Send,            view: 'send',      primary: false },
              { label: 'Recurring', Icon: Repeat,          view: 'recurring', primary: false },
            ] as { label: string; Icon: React.ElementType; view: Exclude<DrawerView, null>; primary: boolean }[]).map(({ label, Icon, view: v, primary }) => (
              <button
                key={label}
                onClick={() => setDrawerView(v)}
                className="aw-act"
                style={{
                  height: 50, minHeight: 44, borderRadius: 16, cursor: 'pointer', fontFamily: F, fontSize: 13.5, fontWeight: 700,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, WebkitTapHighlightColor: 'transparent',
                  background: primary ? '#fff' : 'rgba(255,255,255,0.10)',
                  color: primary ? '#0A1730' : '#fff',
                  border: primary ? 'none' : '1px solid rgba(255,255,255,0.16)',
                }}
              >
                <Icon size={17} strokeWidth={2} />
                {label}
              </button>
            ))}
          </div>

          {lastRefreshedLabel && (
            <div style={{ marginTop: 12, textAlign: 'center', fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>Updated {lastRefreshedLabel}</div>
          )}
        </div>
      </section>

      {/* ── Daily budget meter ────────────────────────────────────────────── */}
      {(() => {
        const DAY_MS = 86_400_000
        const nowMs = new Date().getTime()
        const cutoff = nowMs - DAY_MS
        const daySpent = agentSpendLog
          .filter(e => new Date(e.timestamp ?? 0).getTime() >= cutoff)
          .reduce((s, e) => s + (e.amount_usdc ?? 0), 0)
        // Read daily limit from appStore policy — default 20 USDC if not set
        const dailyLimit = 20 // TODO: read from policy when store exposes it
        const pct = Math.min(100, dailyLimit > 0 ? (daySpent / dailyLimit) * 100 : 0)
        const barColor = pct >= 90 ? RED : pct >= 70 ? AMBER : GREEN
        if (daySpent === 0 && balance === 0) return null
        return (
          <div style={{ marginBottom: 14, padding: '12px 14px', background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, boxSizing: 'border-box' as const }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: C.t2, textTransform: 'uppercase' as const, letterSpacing: '0.06em' }}>Daily spending</span>
              <span style={{ fontSize: 11, fontFamily: MONO, color: pct >= 90 ? RED : C.t2 }}>
                {daySpent.toFixed(2)} / {dailyLimit} USDC
              </span>
            </div>
            <div style={{ height: 6, borderRadius: 999, background: C.surf2, overflow: 'hidden', border: `1px solid ${C.bdr}` }}>
              <div style={{
                height: '100%', borderRadius: 999,
                width: `${pct}%`,
                background: barColor,
                transition: 'width 0.4s ease',
              }} />
            </div>
            {pct >= 80 && (
              <div style={{ fontSize: 10, color: pct >= 90 ? RED : AMBER, marginTop: 5, display: 'flex', alignItems: 'center', gap: 4 }}>
                <AlertTriangle size={10} />
                {pct >= 100 ? 'Daily limit reached' : `${(100 - pct).toFixed(0)}% remaining today`}
              </div>
            )}
          </div>
        )
      })()}

      {/* ── Tabs ──────────────────────────────────────────────────────────── */}
      <div role="tablist" aria-label="Agent wallet sections" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 14, background: C.surf2, marginBottom: 14 }}>
        {PRIMARY_TABS.map(t => {
          const active = dashTab === t.id
          return (
            <button key={t.id} role="tab" aria-selected={active} onClick={() => setDashTab(t.id)} style={{
              flex: 1, height: 40, minHeight: 40, border: 'none', borderRadius: 11,
              background: active ? C.surf : 'transparent', cursor: 'pointer', fontFamily: F, fontSize: 13.5,
              fontWeight: active ? 700 : 500, color: active ? C.text : C.t2,
              boxShadow: active && !C.isDark ? '0 1px 3px rgba(10,23,48,0.10)' : 'none',
              transition: 'background 0.15s, color 0.15s', WebkitTapHighlightColor: 'transparent',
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

        type AgentRow = {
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

        const rows: AgentRow[] = [
          // Service spend entries from agentSpendLog
          ...agentSpendLog.map(e => ({
            key:          e.id,
            time:         new Date(e.timestamp).getTime(),
            label:        e.service_name,
            sublabel:     'Service payment',
            amount:       e.amount_usdc.toFixed(4),
            amountColor:  AMBER,
            sign:         '-',
            txHash:       e.txId,
            paid:         e.paid,
          })),
          // Sent / recurring txs from main activity store that were agent-initiated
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
                                <span style={{ fontSize: 10, color: C.t3 }}>—</span>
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>

          {/* ── Spending Controls ─────────────────────────────────────────────── */}
          <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 18, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 10px', borderBottom: `1px solid ${C.bdr}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Shield size={13} color={BLUE} strokeWidth={2} />
                <span style={{ fontSize: 11, fontWeight: 700, color: C.text, textTransform: 'uppercase' as const, letterSpacing: '0.07em' }}>Spending Controls</span>
              </div>
              <button
                onClick={() => setPolicyOpen(true)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 11, color: BLUE, fontFamily: F, display: 'flex', alignItems: 'center', gap: 3, padding: 0, WebkitTapHighlightColor: 'transparent' }}
              >
                Manage <ChevronRight size={11} color={BLUE} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, padding: 12 }}>
              {[
                { label: 'Policy',    value: isActive ? 'Active' : 'Inactive',   color: isActive ? GREEN : AMBER },
                { label: 'Source',    value: 'Circle Agent Stack',                color: BLUE },
                { label: 'Spent',     value: `${totalSpent.toFixed(2)} USDC`,     color: C.text },
                { label: 'Network',   value: chainLabel,                           color: C.text },
              ].map(({ label, value, color }) => (
                <div key={label} style={{ padding: '11px 12px', borderRadius: 12, background: C.surf2, minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: C.t3, marginBottom: 4 }}>{label}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color, fontVariantNumeric: 'tabular-nums', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const }}>{value}</div>
                </div>
              ))}
            </div>
          </div>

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
                    const nextDate = t.nextRunAt ? new Date(t.nextRunAt).toLocaleDateString('en', { month: 'short', day: 'numeric' }) : '—'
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

          {/* ── What your agent can do — tappable row → drawer ────────────────── */}
          {(() => {
            const perms = agentPermissions
            const caps = [
              { key: 'canSend',        label: 'Send USDC',         note: 'Send to permitted addresses',    icon: '→' },
              { key: 'canPayServices', label: 'Pay for services',  note: 'Pay APIs & tools on your behalf', icon: '⚡' },
              { key: 'canRecurring',   label: 'Recurring payments', note: 'Scheduled automatic payments',  icon: '↻' },
              { key: 'canBridge',      label: 'Bridge USDC',       note: 'Move USDC across chains',        icon: '⇄' },
              { key: 'canSwap',        label: 'Swap tokens',       note: 'Convert USDC to other tokens',   icon: '⇌' },
            ] as const
            const enabledCount = caps.filter(c => perms[c.key] !== false).length
            return (
              <>
                <button
                  onClick={() => setDrawerView('capabilities')}
                  style={{ width: '100%', background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer', fontFamily: F, WebkitTapHighlightColor: 'transparent', textAlign: 'left' as const }}
                >
                  <div>
                    <div style={{ fontSize: 10, fontWeight: 700, color: C.t3, textTransform: 'uppercase' as const, letterSpacing: '0.08em', marginBottom: 6 }}>What Your Agent Can Do</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' as const }}>
                      {caps.map(c => (
                        <span key={c.key} style={{ fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 20, background: perms[c.key] !== false ? 'rgba(16,185,129,0.10)' : C.surf2, color: perms[c.key] !== false ? GREEN : C.t3, border: `1px solid ${perms[c.key] !== false ? 'rgba(16,185,129,0.25)' : C.bdr}` }}>
                          {c.label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column' as const, alignItems: 'flex-end', gap: 4, flexShrink: 0, marginLeft: 12 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: BLUE }}>{enabledCount}/{caps.length}</span>
                    <ChevronRight size={14} color={C.t3} />
                  </div>
                </button>
              </>
            )
          })()}

          {/* ── Wallet details (collapsible) ───────────────────────────────────── */}
          <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, overflow: 'hidden' }}>
            <button
              onClick={() => setDetailsOpen(o => !o)}
              style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', fontFamily: F, WebkitTapHighlightColor: 'transparent' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 7, height: 7, borderRadius: '50%', background: GREEN, boxShadow: `0 0 5px ${GREEN}` }} />
                <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>Circle Agent Stack</span>
                <span style={{ fontSize: 11, color: C.t3 }}>Connected</span>
              </div>
              {detailsOpen ? <ChevronDown size={14} color={C.t3} /> : <ChevronRight size={14} color={C.t3} />}
            </button>
            {detailsOpen && (
              <div style={{ padding: '0 16px 4px', borderTop: `1px solid ${C.bdr}` }}>
                <InfoRow label="Wallet address" value={agentWallet.address ?? '—'}  mono C={C} />
                <InfoRow label="Wallet ID"      value={agentWallet.walletId ?? '—'} mono C={C} />
                <InfoRow label="Network"        value={chainLabel}                        C={C} />
                <InfoRow label="Asset"          value="USDC"                              C={C} />
                <InfoRow label="Account type"   value={agentWallet.accountType ?? '—'}    C={C} />
                <InfoRow label="Wallet status"  value={agentWallet.walletState ?? 'LIVE'} C={C} />
                <InfoRow label="Infrastructure" value="Circle Agent Stack"                C={C} />
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0' }}>
                  <span style={{ fontSize: 12, color: C.t2 }}>Created</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{createdLabel}</span>
                </div>
              </div>
            )}
          </div>

          {/* ── Disconnect ────────────────────────────────────────────────────── */}
          <button onClick={onDisconnect} style={{ width: '100%', height: 42, background: 'none', border: `1px solid ${C.bdr}`, borderRadius: 12, fontSize: 12, fontWeight: 600, color: RED, fontFamily: F, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, WebkitTapHighlightColor: 'transparent' }}>
            <AlertTriangle size={13} color={RED} strokeWidth={2} />
            Disconnect Agent Wallet
          </button>
          <div style={{ fontSize: 11, color: C.t3, textAlign: 'center', paddingBottom: 8 }}>
            Your wallet and funds remain safe. Reconnect any time by logging in again.
          </div>

        </div>
      )}

      </div>{/* end scrollable content */}

      {/* Policy modal */}
      {policyOpen && <ManagePolicyModal onClose={() => setPolicyOpen(false)} C={C} />}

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
      setErrorMsg('Your wallet is taking longer than expected. Please go back and try again — it may already be ready.')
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
              : 'Could not create your Agent Wallet — please try again.')
            setScreen('error')
            return
          }
          await pollForWallet()
        })
        return
      }
      if (!d.ok && d.error) { setErrorMsg(d.error); setScreen('error'); return }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not create your Agent Wallet — please try again.')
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
          setErrorMsg('Wallet setup failed — please try again.')
          setScreen('error')
          return
        }
        await finishProvision(loginRes)
      })
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Setup error — please try again.')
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
          setErrorMsg('Verification failed — please check your code and try again.')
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
    if (!_agentSdk) throw new Error('SDK not ready — please refresh.')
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
      setErrorMsg('Session expired — please request a new code.')
      setScreen('error')
      return
    }
    if (!_agentSdk) {
      setErrorMsg('SDK not ready — please refresh the page.')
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
        {screen === 'dashboard' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20, paddingTop: 4 }}>
            <div style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(22,119,255,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Wallet size={17} color={BLUE} strokeWidth={1.8} />
            </div>
            <span style={{ fontSize: 16, fontWeight: 800, color: C.text }}>Agent Wallet</span>
          </div>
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
        {screen === 'dashboard'    && <DashboardScreen   C={C} onDisconnect={() => {
          if (!window.confirm('Disconnect your Agent Wallet from this device? Your wallet and funds are safe — you can reconnect by logging in again.')) return
          setAgentWallet({ provisioned: false, address: undefined, walletId: undefined, balance_usdc: '0', userToken: undefined, lastRefreshed: undefined })
          try { sessionStorage.removeItem('aw_login_res') } catch { /* ignore */ }
          setScreen('email')
        }} />}
        {screen === 'error'        && <ErrorScreen       message={errorMsg} onRetry={() => { setErrorMsg(''); loginResRef.current = null; try { sessionStorage.removeItem('aw_login_res') } catch { /* ignore */ } setScreen('email') }} C={C} />}
      </div>
    </>
  )
}
