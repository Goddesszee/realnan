import React, { useEffect, useRef, useState, useCallback } from 'react'
import { useAccount } from 'wagmi'
import { ShoppingCart, AlertCircle, Check, X, RefreshCw, Loader2, ArrowLeft, Mail } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { onrampFee } from '../../lib/fees'
import { InlineAuthPicker } from '../InlineAuthPicker'
import { useGoBack } from '../../hooks/useGoBack'
import { HideInFrame } from '../ui/HideInFrame'
import { useOnrampFee } from '../../hooks/useOnrampFee'
import { OnrampFeeCard } from './OnrampFeeCard'

// NAN design tokens
const F     = "'DM Sans', -apple-system, sans-serif"
const SURF  = 'var(--nan-surface)'
const SURF2 = 'var(--nan-surface2)'
const BDR   = 'var(--nan-bdr)'
const BLUE  = 'var(--nan-blue)'
const TEXT  = 'var(--nan-text)'
const T2    = 'var(--nan-text2)'
const T3    = 'var(--nan-text3)'

// Widget origins for postMessage security. Sandbox is used with Arc; production for mainnet.
// Per https://docs.arc.io/app-kit/references/onramp-hosting-requirements the origin must match
// what the server minted the session against, so we also derive it from session.widgetUrl.
const WIDGET_ORIGINS = ['https://onramp.arc.io']
function widgetOriginOf(url?: string): string | null {
  try { return url ? new URL(url).origin : null } catch { return null }
}

// Onramp session response shape
interface OnrampSession {
  sessionId?: string
  sessionToken?: string
  widgetUrl?: string
  expiresAt?: string
}

// Deposit event payload from the widget
interface DepositPayload {
  amount?: number | string
  tokenSymbol?: string
  paymentMethod?: string
  settlementExpected?: boolean
  orderId?: string
  transactionHash?: string
}

type WidgetEvent =
  | 'INITIALIZATION_SUCCESS'
  | 'INITIALIZATION_ERROR'
  | 'DEPOSIT_SUBMITTED'
  | 'DEPOSIT_SETTLED'
  | 'DEPOSIT_NOT_COMPLETED'

type OnrampState = 'idle' | 'loading' | 'widget' | 'success' | 'error'

const PRESETS = [20, 50, 100, 200]

export function OnrampPage() {
  const goBack = useGoBack('onramp')
  const { address: wagmiAddress, isConnected } = useAccount()
  const { auth, onrampPrefill, setOnrampPrefill, setAuth, setActiveView, setShowWelcome } = useAppStore()
  const userAddress = wagmiAddress ?? (auth?.circleWalletAddress as `0x${string}` | undefined)

  // When a merchant destinationAddress is in the prefill, USDC goes straight to the merchant.
  // The customer doesn't need their own wallet — they just need to authenticate for KYC.
  const merchantDest = onrampPrefill?.destinationAddress ?? null
  const prefillNote  = onrampPrefill?.note ?? null
  // destinationAddress for the Circle session: merchant address if invoice flow, else user's own
  const destinationAddress = merchantDest ?? userAddress
  // The 1% Nαn fee is on USDC that lands in the buyer's own wallet. A purchase paid straight to a merchant never does.
  const fee = useOnrampFee(merchantDest ? undefined : userAddress)
  const { refresh: refreshFee, record: recordFee } = fee

  // In merchant-pay mode the user needs to be logged in (for KYC appUserId) but
  // USDC doesn't go to their wallet — they can log in with email right here.
  const isReady = isConnected || !!userAddress || !!auth?.userToken

  const prefillAmount = onrampPrefill?.amount && onrampPrefill.amount > 0 ? onrampPrefill.amount : null
  const [amount, setAmount] = useState(prefillAmount ?? 100)
  const [custom, setCustom] = useState(String(prefillAmount ?? 100))
  const [state, setState] = useState<OnrampState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [session, setSession] = useState<OnrampSession | null>(null)
  const [widgetReady, setWidgetReady] = useState(false)
  const [depositInfo, setDepositInfo] = useState<DepositPayload | null>(null)

  const iframeRef = useRef<HTMLIFrameElement>(null)
  // Dedupe DEPOSIT_SUBMITTED + DEPOSIT_SETTLED
  const credited = useRef(false)
  const [slowLoad, setSlowLoad] = useState(false)

  // If the widget hasn't reported ready after a while, offer an escape hatch instead of an endless spinner
  useEffect(() => {
    if (state !== 'widget' || widgetReady) { setSlowLoad(false); return }
    const t = setTimeout(() => setSlowLoad(true), 12000)
    return () => clearTimeout(t)
  }, [state, widgetReady, session])

  // Clear the amount prefill after first render so it doesn't persist if the user
  // reopens this page — but KEEP destinationAddress and note for the merchant-pay flow.
  useEffect(() => {
    if (prefillAmount !== null) {
      const { destinationAddress: dest, note } = onrampPrefill ?? {}
      setOnrampPrefill(dest ? { destinationAddress: dest, note: note ?? undefined } : null)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const setAmt = (v: number) => { setAmount(v); setCustom(String(v)) }
  const onCustom = (v: string) => {
    setCustom(v)
    const n = parseFloat(v)
    if (!isNaN(n) && n > 0) setAmount(n)
  }

  // ── Fetch session from server ──────────────────────────────────────────────
  const fetchSession = useCallback(async () => {
    if (!destinationAddress) return
    setState('loading')
    setError(null)
    setWidgetReady(false)
    credited.current = false

    // appUserId identifies the customer for KYC — use their wallet or email as the ID
    const appUserId = userAddress ?? auth?.email ?? destinationAddress

    try {
      const res = await fetch('/api/onramp-session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          appUserId,
          destinationAddress,
          amount: String(amount),
        }),
      })

      if (!res.ok) {
        if (res.status === 503) {
          setError('Onramp is not configured: add CIRCLE_STABLECOIN_KIT_API_KEY (sandbox key) to the server environment')
          setState('error')
          return
        }
        // Read as text first so a non-JSON crash page still gives a useful message
        const raw = await res.text().catch(() => '')
        let msg: string | undefined
        try {
          const j = JSON.parse(raw) as { message?: string; error?: string; code?: string }
          msg = j.message ?? j.error
          // A fee from the last purchase is still due: show it with its Pay button instead of a dead end.
          if (j.code === 'onramp_fee_due') void refreshFee()
        } catch { /* non-JSON body */ }
        throw new Error(msg ?? (raw ? `HTTP ${res.status}: ${raw.slice(0, 160)}` : `HTTP ${res.status}`))
      }

      const data = await res.json() as OnrampSession
      if (!data.widgetUrl) throw new Error('No widget URL returned from Circle')

      setSession(data)
      setState('widget')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start onramp')
      setState('error')
    }
  }, [destinationAddress, userAddress, auth, amount, refreshFee])

  // ── postMessage listener for widget lifecycle events ───────────────────────
  useEffect(() => {
    if (state !== 'widget') return

    function handleMessage(evt: MessageEvent) {
      // Security: only trust messages from the Circle onramp widget origin
      const sessionOrigin = widgetOriginOf(session?.widgetUrl)
      if (evt.origin !== sessionOrigin && !WIDGET_ORIGINS.includes(evt.origin)) return

      const msg = evt.data as { event?: WidgetEvent; code?: string; payload?: DepositPayload }
      if (!msg?.event) return

      switch (msg.event) {
        case 'INITIALIZATION_SUCCESS':
          setWidgetReady(true)
          break

        case 'INITIALIZATION_ERROR':
          if (msg.code === 'INVALID_SESSION_TOKEN' || msg.code === 'SESSION_TIMEOUT') {
            // Re-mint session
            void fetchSession()
          } else {
            setError('Widget failed to initialize. Please try again.')
            setState('error')
          }
          break

        case 'DEPOSIT_SUBMITTED':
        case 'DEPOSIT_SETTLED': {
          if (credited.current) break
          credited.current = true
          // Tell the server which transaction delivered the USDC. It reads the amount from the chain and works out the fee.
          if (msg.payload?.transactionHash) void recordFee(msg.payload.transactionHash)
          setDepositInfo(msg.payload ?? null)
          setState('success')
          break
        }

        case 'DEPOSIT_NOT_COMPLETED':
          if (msg.code === 'CANCELED_BY_CUSTOMER') {
            setState('idle')
          } else if (msg.code === 'SESSION_TIMEOUT' || msg.code === 'INVALID_SESSION_TOKEN') {
            void fetchSession()
          } else {
            setError(`Purchase not completed: ${msg.code ?? 'unknown reason'}`)
            setState('error')
          }
          break
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [state, fetchSession, session, recordFee])

  // ── Reset ──────────────────────────────────────────────────────────────────
  const reset = () => {
    setSession(null)
    setWidgetReady(false)
    setDepositInfo(null)
    setError(null)
    credited.current = false
    setState('idle')
  }

  // ── Copy address helper ────────────────────────────────────────────────────
  const [copied, setCopied] = useState(false)
  const copyAddress = () => {
    if (!destinationAddress) return
    void navigator.clipboard.writeText(destinationAddress).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={{ fontFamily: F, maxWidth: 480, margin: '0 auto', paddingBottom: 96 }}>

      {/* ── Header ── */}
      <div style={{ padding: '20px 0 18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 2 }}>
          <HideInFrame>
          <button onClick={goBack} aria-label="Back" style={{ width: 36, height: 36, minHeight: 0, borderRadius: 10, flexShrink: 0, background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
            <ArrowLeft size={16} color="var(--nan-text)" />
          </button>
          </HideInFrame>
          <div style={{ width: 38, height: 38, borderRadius: 12, background: BLUE, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 4px 12px rgba(18,89,245,0.28)' }}>
            <ShoppingCart size={18} color="#fff" strokeWidth={2} />
          </div>
          <div>
            <div className="nan-page-title" style={{ fontSize: 20, fontWeight: 600, color: TEXT, letterSpacing: '-0.03em', lineHeight: 1.1 }}>Buy USDC</div>
            <div style={{ fontSize: 12, color: T2, marginTop: 1 }}>Powered by Circle · Arc</div>
          </div>

        </div>
      </div>

      <OnrampFeeCard status={fee.status} busy={fee.busy} note={fee.note} error={fee.error} onPay={() => { void fee.pay().then(ok => { if (ok) void fee.refresh() }) }} />

      {/* ── Merchant pay banner ── */}
      {merchantDest && (
        <div style={{ marginBottom: 16, padding: '14px 16px', background: 'rgba(18,89,245,0.08)', borderRadius: 14, border: '1px solid rgba(18,89,245,0.18)' }}>
          <div style={{ fontSize: 10, fontWeight: 600, color: BLUE, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>
            {prefillNote?.toLowerCase().includes('payment request') ? 'Paying payment request' : 'Paying invoice'}
          </div>
          {prefillNote && <div style={{ fontSize: 14, fontWeight: 600, color: TEXT, marginBottom: 4 }}>{prefillNote}</div>}
          <div style={{ fontSize: 12, color: T2 }}>USDC will be sent directly to the merchant after purchase.</div>
        </div>
      )}

      {/* ── Not ready — auth picker ── */}
      {!isReady && (
        <div style={{ marginBottom: 16, padding: '20px 18px', background: SURF, borderRadius: 16, border: `1px solid ${BDR}` }}>
          <InlineAuthPicker
            dark={false}
            onWalletConnected={() => {
              // wagmi wallet connected — isReady will flip true on next render
            }}
            onCircleSuccess={(walletAddress, userToken, email, encryptionKey) => {
              const existing = useAppStore.getState().auth
              setAuth({ ...existing, email, sessionToken: userToken, userToken, encryptionKey: encryptionKey ?? existing?.encryptionKey, walletAddress, walletId: existing?.walletId ?? walletAddress, circleWalletAddress: walletAddress, circleWalletId: existing?.circleWalletId ?? walletAddress })
              setShowWelcome(false)
              setActiveView('onramp')
            }}
          />
        </div>
      )}

      {/* ── IDLE / AMOUNT PICKER ── */}
      {(state === 'idle' || state === 'error') && (
        <>
          {/* Destination wallet card */}
          {destinationAddress && (
            <div style={{ marginBottom: 12, padding: '14px 16px', background: SURF, borderRadius: 16, border: `1px solid ${BDR}` }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: T3, letterSpacing: '0.07em', textTransform: 'uppercase' as const, marginBottom: 8 }}>
                {merchantDest ? 'Merchant receives' : 'Destination'}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: TEXT, fontFamily: 'var(--nan-mono, monospace)', letterSpacing: '0.01em' }}>
                    {destinationAddress.slice(0, 8)}…{destinationAddress.slice(-6)}
                  </div>
                  <div style={{ fontSize: 11, color: T3, marginTop: 3 }}>Arc · USDC · ERC-20</div>
                </div>
                <button onClick={copyAddress}
                  style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '6px 12px', borderRadius: 8, background: copied ? 'rgba(16,185,129,0.10)' : SURF2, border: `1px solid ${copied ? 'rgba(16,185,129,0.25)' : BDR}`, cursor: 'pointer', fontSize: 11, fontWeight: 600, color: copied ? '#10B981' : T2, fontFamily: F, transition: 'all 0.15s', flexShrink: 0 }}>
                  {copied ? <><Check size={11} /> Copied</> : 'Copy'}
                </button>
              </div>
              <details style={{ marginTop: 10 }}>
                <summary style={{ fontSize: 11, color: T3, cursor: 'pointer', userSelect: 'none' as const }}>Verify full address</summary>
                <div style={{ marginTop: 6, padding: '8px 10px', background: SURF2, borderRadius: 8, fontSize: 11, color: T2, fontFamily: 'var(--nan-mono, monospace)', wordBreak: 'break-all' as const, lineHeight: 1.6 }}>{destinationAddress}</div>
              </details>
            </div>
          )}

          {/* Amount card */}
          <div style={{ marginBottom: 12, padding: '14px 16px', background: SURF, borderRadius: 16, border: `1px solid ${BDR}` }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: T3, letterSpacing: '0.07em', textTransform: 'uppercase' as const, marginBottom: 10 }}>Amount (USD)</div>
            {/* Input */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderRadius: 12, border: `1.5px solid ${BDR}`, background: SURF2, marginBottom: 10 }}>
              <span style={{ fontSize: 28, fontWeight: 600, color: T2, lineHeight: 1 }}>$</span>
              <input
                type="number" value={custom} min={1}
                onChange={e => onCustom(e.target.value)}
                style={{ flex: 1, border: 'none', outline: 'none', fontSize: 32, fontWeight: 600, color: TEXT, background: 'transparent', fontFamily: 'var(--nan-mono, monospace)', letterSpacing: '-0.02em', minWidth: 0 }}
              />
              <span style={{ fontSize: 14, fontWeight: 600, color: T2, flexShrink: 0 }}>USD</span>
            </div>
            {/* Preset chips */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8 }}>
              {PRESETS.map(a => (
                <button key={a} onClick={() => setAmt(a)}
                  style={{ height: 44, borderRadius: 10, background: amount === a ? BLUE : SURF2, color: amount === a ? '#fff' : T2, border: `1px solid ${amount === a ? BLUE : BDR}`, fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: F, transition: 'all 0.15s', boxShadow: amount === a ? '0 2px 10px rgba(18,89,245,0.22)' : 'none', WebkitTapHighlightColor: 'transparent' }}>
                  ${a}
                </button>
              ))}
            </div>
          </div>

          {/* Purchase summary */}
          <div style={{ marginBottom: 12, padding: '4px 16px', background: SURF, borderRadius: 14, border: `1px solid ${BDR}` }}>
            {[
              { label: 'You pay',             value: `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD` },
              { label: 'Est. USDC received',  value: `≈ ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC`, note: 'Rate provided by Circle at checkout' },
              ...(merchantDest ? [] : [{ label: 'Nαn fee (1%)', value: `≈ $${onrampFee(amount).toFixed(2)} USDC`, note: 'Paid from your wallet after the purchase' }]),
              { label: 'Destination network', value: 'Arc' },
              { label: 'Provider fees',       value: 'Shown at checkout', note: 'Circle discloses fees before confirmation' },
            ].map(({ label, value, note }, i, arr) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '10px 0', borderBottom: i < arr.length - 1 ? `1px solid ${BDR}` : 'none', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 12, color: T2 }}>{label}</div>
                  {note && <div style={{ fontSize: 10, color: T3, marginTop: 1 }}>{note}</div>}
                </div>
                <span style={{ fontSize: 13, fontWeight: 600, color: TEXT, textAlign: 'right' as const, flexShrink: 0 }}>{value}</span>
              </div>
            ))}
          </div>

          {/* Error */}
          {state === 'error' && error && (
            <div style={{ display: 'flex', gap: 10, padding: '12px 14px', background: 'rgba(255,68,68,0.07)', borderRadius: 12, border: '1px solid rgba(255,68,68,0.20)', marginBottom: 12 }}>
              <AlertCircle size={15} color="#FF4444" style={{ flexShrink: 0, marginTop: 1 }} />
              <p style={{ color: '#FF4444', fontSize: 13, margin: 0, lineHeight: 1.45 }}>{error}</p>
            </div>
          )}

          {/* CTA */}
          <button
            onClick={() => { void fetchSession() }}
            disabled={amount <= 0}
            style={{ width: '100%', height: 54, borderRadius: 14, background: amount > 0 ? BLUE : SURF2, color: amount > 0 ? '#fff' : T2, border: 'none', cursor: amount > 0 ? 'pointer' : 'not-allowed', fontSize: 15, fontWeight: 600, fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, transition: 'all 0.15s', boxShadow: amount > 0 ? '0 4px 16px rgba(18,89,245,0.28)' : 'none', letterSpacing: '-0.01em', WebkitTapHighlightColor: 'transparent' }}>
            {!isReady ? <><Mail size={16} /> Sign in &amp; pay with card</> : merchantDest ? `Pay $${amount} with card` : `Buy $${amount} of USDC`}
          </button>
        </>
      )}

      {/* ── LOADING ── */}
      {state === 'loading' && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '64px 0', gap: 16 }}>
          <div style={{ width: 64, height: 64, borderRadius: 20, background: 'rgba(18,89,245,0.10)', border: '1px solid rgba(18,89,245,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Loader2 size={28} color={BLUE} style={{ animation: 'spin 1s linear infinite' }} />
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, color: TEXT, letterSpacing: '-0.02em' }}>Opening Circle Onramp…</div>
          <div style={{ fontSize: 13, color: T2 }}>Minting a secure session</div>
          <style>{`@keyframes spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }`}</style>
        </div>
      )}

      {/* ── WIDGET (iframe) ── */}
      {state === 'widget' && session?.widgetUrl && (
        <div>
          {/* Back navigation bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, padding: '10px 14px', background: SURF, borderRadius: 14, border: `1px solid ${BDR}` }}>
            <button
              onClick={reset}
              style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: F, WebkitTapHighlightColor: 'transparent' }}
            >
              <ArrowLeft size={16} color={BLUE} strokeWidth={2.2} />
              <span style={{ fontSize: 14, fontWeight: 600, color: BLUE }}>Back</span>
            </button>
            <span style={{ fontSize: 13, color: T2, flex: 1, textAlign: 'center' }}>Circle Onramp</span>
            <button
              onClick={reset}
              style={{ width: 28, height: 28, borderRadius: 8, background: SURF2, border: `1px solid ${BDR}`, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', WebkitTapHighlightColor: 'transparent' }}>
              <X size={13} color={T2} />
            </button>
          </div>
        <div style={{ position: 'relative', borderRadius: 18, overflow: 'hidden', border: `1px solid ${BDR}`, background: SURF }}>
          <button
            onClick={reset}
            style={{ position: 'absolute', top: 12, right: 12, zIndex: 10, width: 34, height: 34, borderRadius: '50%', background: 'rgba(0,0,0,0.35)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }}>
            <X size={16} color="#fff" />
          </button>
          {!widgetReady && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: SURF, zIndex: 5, gap: 14 }}>
              <div style={{ width: 52, height: 52, borderRadius: 16, background: 'rgba(18,89,245,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Loader2 size={24} color={BLUE} style={{ animation: 'spin 1s linear infinite' }} />
              </div>
              <div style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>Loading Circle Onramp…</div>
              <div style={{ fontSize: 12, color: T2 }}>KYC and compliance handled by Circle</div>
              {slowLoad && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginTop: 6, padding: '0 20px', textAlign: 'center' }}>
                  <div style={{ fontSize: 12, color: T2, lineHeight: 1.5 }}>Taking longer than expected.</div>
                  <button onClick={() => window.open(session.widgetUrl, '_blank', 'noopener,noreferrer')}
                    style={{ padding: '10px 18px', borderRadius: 10, background: BLUE, color: '#fff', border: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
                    Open Circle Onramp in browser
                  </button>
                  <button onClick={() => { void fetchSession() }}
                    style={{ padding: '8px 14px', borderRadius: 10, background: 'transparent', color: T2, border: `1px solid ${BDR}`, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
                    Try again
                  </button>
                </div>
              )}
            </div>
          )}
          <iframe
            ref={iframeRef}
            src={session.widgetUrl}
            title="Circle Onramp"
            onLoad={() => setWidgetReady(true)}
            allow="camera; microphone; payment; clipboard-write"
            referrerPolicy="strict-origin-when-cross-origin"
            style={{ width: '100%', height: 720, border: 'none', display: 'block' }}
          />
        </div>
          <div style={{ textAlign: 'center', marginTop: 10 }}>
            <button onClick={() => window.open(session.widgetUrl, '_blank', 'noopener,noreferrer')}
              style={{ background: 'none', border: 'none', color: BLUE, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
              Widget blank or stuck? Open in browser
            </button>
          </div>
        </div>
      )}

      {/* ── SUCCESS ── */}
      {state === 'success' && (
        <div style={{ padding: '32px 20px', background: SURF, borderRadius: 18, border: '1px solid rgba(16,185,129,0.20)', textAlign: 'center' }}>
          <div style={{ width: 64, height: 64, borderRadius: 20, background: 'rgba(16,185,129,0.10)', border: '2px solid rgba(16,185,129,0.20)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 18px' }}>
            <Check size={28} color="#10B981" strokeWidth={2} />
          </div>
          <div style={{ fontWeight: 600, fontSize: 20, color: TEXT, marginBottom: 8, letterSpacing: '-0.03em' }}>
            {depositInfo?.tokenSymbol
              ? `${depositInfo.amount} ${depositInfo.tokenSymbol} incoming`
              : 'Purchase submitted!'}
          </div>
          <div style={{ fontSize: 13, color: T2, marginBottom: 16, lineHeight: 1.6, maxWidth: 280, margin: '0 auto 16px' }}>
            {depositInfo?.settlementExpected === false
              ? 'USDC will arrive in your wallet shortly.'
              : 'Your purchase was submitted. USDC will arrive on Arc once settled by Circle.'}
          </div>
          {depositInfo?.transactionHash && (
            <div style={{ fontSize: 11, color: T3, fontFamily: 'var(--nan-mono, monospace)', marginBottom: 20, wordBreak: 'break-all', padding: '8px 12px', background: SURF2, borderRadius: 8 }}>
              {depositInfo.transactionHash}
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
            <button onClick={reset}
              style={{ padding: '12px 28px', borderRadius: 12, background: BLUE, color: '#fff', border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 600, fontFamily: F, boxShadow: '0 4px 12px rgba(18,89,245,0.22)' }}>
              Buy more USDC
            </button>
            <button onClick={() => { void fetchSession() }}
              style={{ padding: '12px 16px', borderRadius: 12, background: SURF2, color: T2, border: `1px solid ${BDR}`, cursor: 'pointer', fontSize: 14, fontFamily: F, display: 'flex', alignItems: 'center', gap: 6 }}>
              <RefreshCw size={14} /> New session
            </button>
          </div>
        </div>
      )}

      {/* Footer */}
      <p style={{ textAlign: 'center', fontSize: 11, color: T3, marginTop: 16, lineHeight: 1.6 }}>
        Powered by Circle · KYC &amp; compliance handled by Circle
      </p>
    </div>
  )
}
