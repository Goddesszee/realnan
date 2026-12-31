/**
 * Agent Wallet setup screens: email, one-time code, intro, setup, creating, success and error.
 * Pure presentation. The sign-in logic lives in AgentWalletExperience.
 */

import React, { useState, useEffect, useRef, useContext } from 'react'
import {
  ArrowLeft, ArrowRight, Shield, Zap, BarChart3,
  Check,
  AlertTriangle, Clock,
  Mail, Loader,
  } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { useNanTheme } from '../../hooks/useNanTheme'
import { InHeaderFrame } from '../ui/header-context'
import { AgentGreeting } from './AgentGreeting'
import { AgentRobot } from '../pages/AgentRobot'

// ── design tokens ─────────────────────────────────────────────────────────────

const F    = "'DM Sans', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
const BLUE  = 'var(--nan-blue)'
const GREEN = 'var(--nan-green)'
const RED   = 'var(--nan-red)'


export const CREATION_STEPS = [
  'Waking up your agent',
  'Building your wallet on Arc',
  'Adding the safety locks',
]

export function shortenAddress(addr: string) {
  if (!addr || addr.length < 12) return addr
  return `${addr.slice(0, 6)}••••••••••••${addr.slice(-4)}`
}

// ── sub-components ────────────────────────────────────────────────────────────

export function BackButton({ onBack, C }: { onBack: () => void; C: ReturnType<typeof useNanTheme> }) {
  // The blue page header already has the back arrow
  if (useContext(InHeaderFrame)) return null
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

export function WalletIllustration({ size = 80 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <circle cx="40" cy="40" r="40" fill="rgba(18,89,245,0.10)" />
      <rect x="16" y="26" width="48" height="32" rx="8" fill="rgba(18,89,245,0.20)" stroke={BLUE} strokeWidth="1.5" />
      <rect x="16" y="26" width="48" height="12" rx="8" fill="rgba(18,89,245,0.30)" />
      <rect x="44" y="38" width="14" height="8" rx="4" fill={BLUE} opacity="0.85" />
      <circle cx="58" cy="24" r="9" fill="rgba(18,89,245,0.12)" />
      <path d="M58 19 L59.2 22.8 L63 24 L59.2 25.2 L58 29 L56.8 25.2 L53 24 L56.8 22.8 Z" fill={BLUE} opacity="0.9" />
    </svg>
  )
}

export function FeatureCard({ Icon, title, body, C }: {
  Icon: React.ElementType; title: string; body: string
  C: ReturnType<typeof useNanTheme>
}) {
  return (
    <div style={{ display: 'flex', gap: 12, padding: '14px 16px', background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16 }}>
      <div style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, background: 'rgba(18,89,245,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={17} color={BLUE} strokeWidth={1.8} />
      </div>
      <div>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 3 }}>{title}</div>
        <div style={{ fontSize: 12, color: C.t2, lineHeight: 1.5 }}>{body}</div>
      </div>
    </div>
  )
}

export function PrimaryBtn({ label, onClick, disabled, loading, C: _C }: {
  label: string; onClick: () => void; disabled?: boolean; loading?: boolean
  C: ReturnType<typeof useNanTheme>
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled || loading}
      style={{
        width: '100%', height: 54,
        background: disabled || loading ? 'rgba(18,89,245,0.45)' : BLUE,
        border: 'none', borderRadius: 16,
        fontSize: 15, fontWeight: 600, color: '#fff',
        fontFamily: F, cursor: disabled || loading ? 'not-allowed' : 'pointer',
        boxShadow: disabled || loading ? 'none' : '0 6px 22px rgba(18,89,245,0.40)',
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

export function ConfigRow({ label, value, C }: { label: string; value: string; C: ReturnType<typeof useNanTheme> }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '11px 0', borderBottom: `1px solid ${C.bdr}` }}>
      <span style={{ fontSize: 13, color: C.t2 }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{value}</span>
    </div>
  )
}



// ── SCREEN: Email entry ───────────────────────────────────────────────────────

export function EmailScreen({ onBack, onSend, C }: {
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

      {/* The blue header already has the back arrow; this only shows outside it */}
      <BackButton onBack={onBack} C={C} />

      <AgentGreeting size={Math.min(110, Math.round(window.innerWidth * 0.3))} />

      {/* Input */}
      <div style={{ position: 'relative', marginBottom: error ? 8 : 12 }}>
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
            width: '100%', padding: '11px 14px 11px 42px',
            border: `1.5px solid ${error ? '#EF4444' : C.bdr}`,
            borderRadius: 12, fontSize: 15, fontFamily: F,
            color: C.text, background: C.surf, outline: 'none',
            boxSizing: 'border-box', transition: 'border-color 0.2s',
            boxShadow: 'none',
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
          width: '100%', height: 48,
          background: canSubmit ? BLUE : C.surf2,
          color: canSubmit ? '#fff' : C.t3,
          border: canSubmit ? 'none' : `1px solid ${C.bdr}`,
          borderRadius: 16, fontSize: 15, fontWeight: 600,
          cursor: canSubmit ? 'pointer' : 'not-allowed',
          fontFamily: F,
          boxShadow: canSubmit ? '0 6px 22px rgba(18,89,245,0.32)' : 'none',
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          WebkitTapHighlightColor: 'transparent', transition: 'all 0.2s',
        }}
      >
        {loading
          ? <><svg width="17" height="17" viewBox="0 0 17 17" style={{ animation: 'aw-spin 0.9s linear infinite' }}><circle cx="8.5" cy="8.5" r="6.5" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="2" /><path d="M8.5 2 A6.5 6.5 0 0 1 15 8.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></svg> Sending code…</>
          : <>Continue <ArrowRight size={16} strokeWidth={2.5} /></>}
      </button>

      {/* Trust note */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, opacity: 0.6 }}>
        <Shield size={12} color={C.t3} strokeWidth={1.8} />
        <span style={{ fontSize: 11, color: C.t3 }}>Secured by Circle · separate from your main wallet</span>
      </div>
    </div>
  )
}

// ── SCREEN: OTP sent ──────────────────────────────────────────────────────────

export function OtpSentScreen({ email, onVerify, onResend, onChangeEmail, C }: {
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
      <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', marginBottom: 6, color: C.text }}>
        Check your inbox
      </h2>
      <p style={{ fontSize: 14, color: C.t2, marginBottom: 22, lineHeight: 1.55 }}>
        A verification code was sent to <strong style={{ color: C.text }}>{email}</strong>.<br />
        Tap below to enter your code.
      </p>

      <div style={{ background: 'rgba(18,89,245,0.08)', border: '1px solid rgba(18,89,245,0.2)', borderRadius: 10, padding: '12px 16px', marginBottom: 20, fontSize: 13, color: BLUE, lineHeight: 1.5 }}>
        Code sent. Check your inbox and spam folder.
      </div>

      <button
        onClick={onVerify}
        style={{ width: '100%', padding: '13px 20px', background: BLUE, color: '#fff', border: 'none', borderRadius: 12, fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, boxShadow: '0 4px 16px rgba(18,89,245,0.28)', WebkitTapHighlightColor: 'transparent' }}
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

export function VerifyingScreen({ msg, C }: { msg: string; C: ReturnType<typeof useNanTheme> }) {
  return (
    <div style={{ fontFamily: F, textAlign: 'center', padding: '40px 0' }}>
      <Loader size={30} color={BLUE} style={{ animation: 'aw-spin 1s linear infinite', marginBottom: 18 }} />
      <p style={{ fontSize: 15, color: C.t2, lineHeight: 1.6 }}>{msg}</p>
    </div>
  )
}

// ── SCREEN: Welcome (what it does, one tap to start) ─────────────────────────

export const CAP_MIN = 5
export const CAP_MAX = 100
export const CAP_STEP = 5
export const CAP_DEFAULT = 20

/** The first step: how much the AI may spend. The cap is saved as the wallet's spending limit once it is created. */
export function WelcomeScreen({ onStart, C }: { onStart: (cap: number) => void; C: ReturnType<typeof useNanTheme> }) {
  const [cap, setCap] = useState(CAP_DEFAULT)
  const pct = ((cap - CAP_MIN) / (CAP_MAX - CAP_MIN)) * 100
  const track = C.isDark ? 'rgba(255,255,255,0.18)' : '#EAEEF6'
  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', minHeight: 'max(560px, calc(100dvh - var(--nan-nav-h, 0px) - var(--nan-desk-top, 0px) - 28px))' }}>
      <style>{`
        /* The app's global input rules (padding, 46px minimum height, border) would swell a slider into a box, so they are reset here. */
        input.nan-cap[type="range"] { -webkit-appearance: none; appearance: none; display: block; box-sizing: border-box; width: 100%; height: 14px !important; min-height: 0 !important; padding: 0 !important; margin: 0; border: 1px solid rgba(120,130,160,0.28) !important; border-radius: 7px; outline: none; cursor: pointer; }
        input.nan-cap[type="range"]::-webkit-slider-runnable-track { height: 12px; background: transparent; border: none; }
        input.nan-cap[type="range"]::-moz-range-track { height: 12px; background: transparent; border: none; }
        input.nan-cap[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 28px; height: 28px; margin-top: -9px; border-radius: 14px; background: #1259F5; border: 3px solid #fff; box-shadow: 0 2px 10px rgba(18,89,245,0.45); }
        input.nan-cap[type="range"]::-moz-range-thumb { width: 22px; height: 22px; border-radius: 14px; background: #1259F5; border: 3px solid #fff; box-shadow: 0 2px 10px rgba(18,89,245,0.45); }
      `}</style>
      <h1 style={{ margin: '4px 0 0', fontSize: 'clamp(26px, 4.4dvh, 34px)', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.1, color: C.text }}>How much can your AI spend?</h1>
      <p style={{ margin: '8px 0 0', fontSize: 15, lineHeight: 1.4, color: C.t2 }}>It pays from its own separate wallet, up to the cap you set.</p>

      <section aria-label="Spending cap" style={{ position: 'relative', flex: 1, minHeight: 340, margin: '14px 0', padding: '28px 22px', borderRadius: 40, background: C.isDark ? C.surf2 : '#FFFFFF', border: `1px solid ${C.isDark ? C.bdr : '#E4E8F7'}`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        <span style={{ width: 88, height: 88, borderRadius: 26, background: '#1259F5', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 12px 26px rgba(18,89,245,0.28)' }}>
          <AgentRobot size={64} mood="wave" label="Nαn AI robot" />
        </span>
        <div aria-live="polite" style={{ marginTop: 'min(22px, 3dvh)', fontSize: 'min(88px, 11dvh)', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: C.text }}>${cap.toLocaleString('en')}</div>
        <div style={{ marginTop: 6, fontSize: 16, fontWeight: 600, color: C.text }}>USDC spending cap</div>
        <div style={{ width: '100%', marginTop: 'min(32px, 4dvh)' }}>
          <input className="nan-cap" type="range" min={CAP_MIN} max={CAP_MAX} step={CAP_STEP} value={cap} onChange={e => setCap(Number(e.target.value))} aria-label="Spending cap in USDC"
            style={{ background: `linear-gradient(to right, #1259F5 ${pct}%, ${track} ${pct}%)` }} />
        </div>
      </section>

      <div style={{ flexShrink: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 600, letterSpacing: '0.02em', textTransform: 'uppercase', color: C.t2, marginBottom: 8 }}>Your AI can</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          {['Pay for APIs', 'Pay on repeat', 'Swap'].map(t => (
            <span key={t} style={{ minHeight: 48, padding: '0 6px', borderRadius: 16, background: C.isDark ? C.surf2 : '#EEF1F8', color: C.text, fontSize: 14.5, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>{t}</span>
          ))}
        </div>
        <div style={{ marginTop: 8, textAlign: 'center', fontSize: 14, color: C.t2 }}>Every payment is tracked.</div>
        <button onClick={() => onStart(cap)}
          style={{ width: '100%', height: 56, marginTop: 10, borderRadius: 28, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 17, fontWeight: 700, cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}>
          Create wallet with ${cap.toLocaleString('en')} cap
        </button>
        <div style={{ marginTop: 8, textAlign: 'center', fontSize: 13, color: C.t3 }}>About a minute: email, code, PIN.</div>
      </div>
    </div>
  )
}

// ── SCREEN: Educational intro ─────────────────────────────────────────────────

export function EduScreen({ onSetup, C }: { onSetup: () => void; C: ReturnType<typeof useNanTheme> }) {
  const tiles = [
    { Icon: Zap, title: 'Pay for services' },
    { Icon: Clock, title: 'Automate payments' },
    { Icon: Shield, title: 'Set spending limits' },
    { Icon: BarChart3, title: 'Track every payment' },
  ]
  return (
    <div style={{ fontFamily: F }}>
      <AgentGreeting size={84} />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
        {tiles.map(({ Icon, title }) => (
          <div key={title} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', minHeight: 52, background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14 }}>
            <span style={{ width: 30, height: 30, borderRadius: 9, flexShrink: 0, background: 'rgba(18,89,245,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon size={15} color={BLUE} strokeWidth={1.9} />
            </span>
            <span style={{ fontSize: 13, fontWeight: 600, color: C.text, lineHeight: 1.25 }}>{title}</span>
          </div>
        ))}
      </div>
      <PrimaryBtn label="Set up Agent Wallet" onClick={onSetup} C={C} />
    </div>
  )
}

// ── SCREEN: Setup confirmation ────────────────────────────────────────────────

export function SetupScreen({ onCreate, C }: { onCreate: () => void; C: ReturnType<typeof useNanTheme> }) {
  return (
    <div style={{ fontFamily: F }}>
      <h2 style={{ fontSize: 22, fontWeight: 600, color: C.text, letterSpacing: '-0.03em', margin: '0 0 12px' }}>Create your wallet</h2>
      <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, padding: '2px 16px', marginBottom: 16 }}>
        <ConfigRow label="Wallet type" value="Agent Wallet" C={C} />
        <ConfigRow label="Currency"    value="USDC"         C={C} />
        <ConfigRow label="Network"     value="Arc"          C={C} />
      </div>
      <PrimaryBtn label="Create Agent Wallet" onClick={onCreate} C={C} />
    </div>
  )
}

// ── SCREEN: Creating (animated progress) ─────────────────────────────────────

export function CreatingScreen({ C, statusMsg }: { C: ReturnType<typeof useNanTheme>; statusMsg?: string }) {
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
      <div style={{ marginBottom: 18 }}><AgentRobot size={96} mood="idle" label="Nαn AI robot building your wallet" /></div>
      <h2 style={{ fontSize: 20, fontWeight: 600, color: C.text, letterSpacing: '-0.02em', marginBottom: 6, textAlign: 'center' }}>
        Building your Agent Wallet…
      </h2>
      <p style={{ fontSize: 13, color: C.t2, marginBottom: 32, textAlign: 'center', margin: '0 0 32px' }}>
        {statusMsg || 'Hang tight, almost there.'}
      </p>
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {CREATION_STEPS.map((label, i) => {
          const done    = i < step
          const current = i === step
          return (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{
                width: 28, height: 28, borderRadius: 9, flexShrink: 0,
                background: done ? 'rgba(16,185,129,0.12)' : current ? 'rgba(18,89,245,0.10)' : C.surf2,
                border: `1.5px solid ${done ? GREEN : current ? BLUE : C.bdr}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.3s',
              }}>
                {done
                  ? <Check size={13} color={GREEN} strokeWidth={2.5} />
                  : current
                    ? <svg width="14" height="14" viewBox="0 0 14 14" style={{ animation: 'aw-spin 0.9s linear infinite' }}><circle cx="7" cy="7" r="5" fill="none" stroke="rgba(18,89,245,0.22)" strokeWidth="2" /><path d="M7 2 A5 5 0 0 1 12 7" fill="none" stroke={BLUE} strokeWidth="2" strokeLinecap="round" /></svg>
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

export function SuccessScreen({ onDashboard, C }: {
  address: string; walletId?: string; onDashboard: () => void
  C: ReturnType<typeof useNanTheme>
}) {
  return (
    <div style={{ fontFamily: F, textAlign: 'center', padding: '8px 0 2px' }}>
      <div style={{ display: 'flex', justifyContent: 'center' }}><AgentRobot size={104} mood="cheer" label="Nαn AI robot celebrating" /></div>
      <h2 style={{ fontSize: 22, fontWeight: 600, color: C.text, letterSpacing: '-0.02em', margin: '10px 0 6px' }}>You are all set</h2>
      <p style={{ fontSize: 13.5, color: C.t2, margin: '0 0 22px' }}>Your Nαn AI now has its own wallet.</p>
      <PrimaryBtn label="Launch wallet" onClick={onDashboard} C={C} />
    </div>
  )
}

// ── SCREEN: Error ─────────────────────────────────────────────────────────────

export function ErrorScreen({ message, onRetry, C }: { message: string; onRetry: () => void; C: ReturnType<typeof useNanTheme> }) {
  const { setActiveView } = useAppStore()
  return (
    <div style={{ fontFamily: F, textAlign: 'center', paddingTop: 24 }}>
      <div style={{ width: 68, height: 68, borderRadius: 22, margin: '0 auto 18px', background: 'rgba(239,68,68,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid rgba(239,68,68,0.2)' }}>
        <AlertTriangle size={32} color={RED} strokeWidth={1.8} />
      </div>
      <h2 style={{ fontSize: 20, fontWeight: 600, color: C.text, letterSpacing: '-0.02em', marginBottom: 8 }}>
        Something went wrong
      </h2>
      <p style={{ fontSize: 13, color: C.t2, lineHeight: 1.6, marginBottom: 32, maxWidth: 300, margin: '0 auto 32px' }}>
        {message || 'Could not set up your Agent Wallet. Your main Nαn balance has not been affected.'}
      </p>
      <PrimaryBtn label="Try Again" onClick={onRetry} C={C} />
      <button onClick={() => setActiveView('support')} style={{ width: '100%', marginTop: 12, background: 'none', border: `1px solid ${C.bdr}`, borderRadius: 14, height: 48, fontSize: 14, fontWeight: 600, color: C.t2, fontFamily: F, cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}>
        Contact Support
      </button>
    </div>
  )
}

// ── SCREEN: Dashboard ─────────────────────────────────────────────────────────



export function InfoRow({ label, value, mono, C }: { label: string; value: string; mono?: boolean; C: ReturnType<typeof useNanTheme> }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, padding: '10px 0', borderBottom: `1px solid ${C.bdr}` }}>
      <span style={{ fontSize: 12, color: C.t2, flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: 600, color: C.text, textAlign: 'right', wordBreak: 'break-all', fontFamily: mono ? MONO : F }}>{value}</span>
    </div>
  )
}

