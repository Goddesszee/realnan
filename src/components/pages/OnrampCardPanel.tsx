/**
 * OnrampCardPanel - pay by debit card, Apple Pay or Google Pay with Circle's Onramp widget.
 *
 * Built the way Circle documents it (App Kit > Onramp):
 *   1. our server mints a short-lived session (it holds the API key and the referrer domain),
 *   2. the browser mounts Circle's widget with `kit.onramp.mountIframe` and listens to its lifecycle callbacks,
 *   3. Circle delivers the USDC to the destination wallet.
 * The widget origin must be the same on the server and the client, so it is read from the session the server minted and checked against
 * Circle's two known origins (production and sandbox) before it is used. The container needs a fixed height or the iframe collapses.
 * Docs: https://docs.arc.io/app-kit/onramp and /app-kit/references/onramp-hosting-requirements
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { CreditCard, Loader2, CheckCircle2 } from 'lucide-react'
import type { AppKit } from '@circle-fin/app-kit'

const F    = "'DM Sans', -apple-system, sans-serif"
const BLUE = '#1259F5'
const GREEN = '#10B981'
const GREEN_L = '#DCFCE7'

/** Circle's Onramp widget origins: production and sandbox. Anything else is refused. */
const WIDGET_ORIGINS = ['https://onramp.arc.io', 'https://onramp-sandbox.arc.io']
/** The widget is cross-origin, so it cannot size itself: the container must have a fixed height. */
const WIDGET_HEIGHT = 720
/** Smallest card payment to someone else's pay link, in USD. Matches api/_pay-card.ts. */
const MIN_PAY_USD = 1

type OnrampState = 'idle' | 'loading' | 'widget' | 'success' | 'error'
type Session = Parameters<AppKit['onramp']['mountIframe']>[0]['session']

/** What to tell the payer when Circle ends the flow without a payment. Cancelling is not an error. */
function notCompletedText(code: string): string | null {
  switch (code) {
    case 'CANCELED_BY_CUSTOMER': return null
    case 'SESSION_TIMEOUT': return 'The checkout timed out. Please start again.'
    case 'NO_PAYMENT_OPTIONS': return 'No card payment is available for this amount or country. Try a bank transfer or a wallet instead.'
    case 'CUSTOMER_PENDING_REVIEW': return 'Circle is still reviewing your details. You can try again once that is done.'
    case 'CUSTOMER_REJECTED': return 'Circle could not verify your details, so the payment did not go ahead. Try another way to pay.'
    case 'PAYMENT_PROVIDER_ERROR': return 'Your card payment did not go through. Try again or use another way to pay.'
    default: return 'The card payment did not finish. Please try again.'
  }
}

async function mintSession(destinationAddress: string, amount: number, forRecipient: boolean): Promise<{ session?: Session; error?: string }> {
  try {
    // Paying someone else's link: the payer is usually a visitor with no account, and the USDC goes to the link's owner.
    // Topping up your own wallet needs you to be signed in.
    const res = await fetch(forRecipient ? '/api/pay-card' : '/api/onramp-session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(forRecipient
        ? { destinationAddress, amount: String(amount) }
        : { destinationAddress, amount: String(amount), appUserId: destinationAddress }),
    })
    if (!res.ok) {
      const j = await res.json().catch(() => ({})) as { message?: string; error?: string }
      const text = j.message ?? j.error
      if (res.status === 401) return { error: 'Please sign in to add money to your wallet.' }
      if (res.status === 403 && !forRecipient) return { error: 'That wallet is not on your account.' }
      return { error: text && !/^onramp_not_configured$/.test(text) ? text : 'Card payments are not available right now. Please try another way to pay.' }
    }
    const body = await res.json() as Session | { data?: Session }
    const session = ('data' in body && body.data ? body.data : body) as Session
    return { session }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Network error' }
  }
}

/** The widget origin the server minted the session for, if it is one of Circle's. */
function widgetOriginOf(session: Session): string | null {
  try {
    const origin = new URL((session as { widgetUrl?: string }).widgetUrl ?? '').origin
    return WIDGET_ORIGINS.includes(origin) ? origin : null
  } catch { return null }
}

interface Props {
  toAddress: string
  amount: number
  recipientLabel: string   // e.g. "@alice" or "Hoperite Nigeria Ltd"
  currency?: string
  /** True on a pay page: the card payment goes to the owner of the link (toAddress), not to the person paying. */
  /** Leaves out the explaining text. */
  brief?: boolean
  forRecipient?: boolean
}

export function OnrampCardPanel({ toAddress, amount, recipientLabel, currency = 'USDC', forRecipient = false, brief }: Props) {
  const [state, setState]     = useState<OnrampState>('idle')
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady]     = useState(false)
  const [error, setError]     = useState('')
  const container = useRef<HTMLDivElement>(null)
  const tooSmall = forRecipient && amount > 0 && amount < MIN_PAY_USD

  const start = useCallback(async () => {
    setState('loading'); setError(''); setReady(false)
    const { session: s, error: err } = await mintSession(toAddress, amount, forRecipient)
    if (err || !s) { setError(err ?? 'Could not start checkout'); setState('error'); return }
    if (!widgetOriginOf(s)) { setError('Card checkout is not set up correctly. Please try another way to pay.'); setState('error'); return }
    setSession(s); setState('widget')
  }, [toAddress, amount, forRecipient])

  // Mount Circle's widget once its container is on the page; close it when the payer leaves or starts over.
  useEffect(() => {
    if (state !== 'widget' || !session || !container.current) return
    const origin = widgetOriginOf(session)
    if (!origin) return
    let widget: { close: () => void } | undefined
    let cancelled = false
    const fail = (text: string) => { setError(text); setState('error') }
    void (async () => {
      try {
        const { AppKit: Kit } = await import('@circle-fin/app-kit')
        if (cancelled || !container.current) return
        const kit = new Kit({ onramp: { widgetBaseUrl: origin } })
        widget = kit.onramp.mountIframe({
          session,
          container: container.current,
          title: 'Pay by card',
          onInitializationSuccess: () => setReady(true),
          onInitializationError: () => fail('Card checkout could not open. Please try again or use another way to pay.'),
          onDepositSubmitted: () => setState('success'),
          // Card, Apple Pay and Google Pay only, and only if the widget is still open: a best-effort signal.
          onDepositSettled: () => setState('success'),
          onDepositNotCompleted: ({ code }) => {
            const text = notCompletedText(String(code))
            if (text) fail(text); else setState('idle')
          },
          onSessionExpired: () => fail('The checkout expired. Please start again.'),
        })
      } catch (e) {
        if (!cancelled) fail(e instanceof Error && e.message ? e.message : 'Card checkout could not open.')
      }
    })()
    return () => { cancelled = true; widget?.close() }
  }, [state, session])

  if (state === 'success') return (
    <div role="status" style={{ textAlign: 'center', padding: '20px 0' }}>
      <div style={{ width: 64, height: 64, borderRadius: '50%', background: GREEN_L,
        display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
        <CheckCircle2 size={30} color={GREEN} />
      </div>
      <div style={{ fontSize: 18, fontWeight: 600, color: '#111827', marginBottom: 6 }}>
        {forRecipient ? 'Payment submitted' : 'Purchase submitted'}
      </div>
      <div style={{ fontSize: 13, color: '#6B7280', lineHeight: 1.6 }}>
        {currency} will arrive with {recipientLabel} once Circle settles the card payment. This usually takes a few minutes, and you can close this page.
      </div>
      <button onClick={() => setState('idle')}
        style={{ marginTop: 20, minHeight: 44, padding: '11px 28px', borderRadius: 12,
          background: '#F9FAFB', border: '1px solid #E5E7EB',
          color: '#6B7280', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
        Done
      </button>
    </div>
  )

  if (state === 'widget') return (
    <div style={{ position: 'relative' }}>
      {!ready && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', background: '#fff', zIndex: 5,
          gap: 12, borderRadius: 14, height: WIDGET_HEIGHT }}>
          <Loader2 size={28} color={BLUE} style={{ animation: 'onramp-spin 1s linear infinite' }} />
          <div style={{ fontSize: 13, color: '#6B7280' }}>Loading checkout…</div>
        </div>
      )}
      {/* Circle fills this box; it needs an explicit height. */}
      <div ref={container} style={{ width: '100%', height: WIDGET_HEIGHT, borderRadius: 14, overflow: 'hidden' }} />
      <button onClick={() => setState('idle')}
        style={{ marginTop: 10, width: '100%', minHeight: 44, padding: '10px', borderRadius: 12, background: 'none',
          border: '1px solid #E5E7EB', color: '#6B7280', fontSize: 13, fontWeight: 600,
          cursor: 'pointer', fontFamily: F }}>
        Back
      </button>
      <style>{`@keyframes onramp-spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )

  // idle, loading or error
  const blocked = state === 'loading' || amount <= 0 || tooSmall
  return (
    <div>
      {state === 'error' && (
        <div role="alert" style={{ background: '#FEF2F2', border: '1px solid #FECACA',
          borderRadius: 10, padding: '10px 14px', fontSize: 13, color: '#B91C1C', marginBottom: 14, lineHeight: 1.5 }}>
          {error}
        </div>
      )}
      {!brief && (
      <p style={{ fontSize: 13, color: '#6B7280', lineHeight: 1.6, marginBottom: 16 }}>
        Pay with a debit card, Apple Pay or Google Pay. Circle converts your payment to {currency} and sends it
        directly to <strong style={{ color: '#111827' }}>{recipientLabel}</strong>. No crypto wallet needed.
      </p>
      )}
      {amount <= 0 && (
        <div style={{ fontSize: 12, color: '#6B7280', textAlign: 'center', marginBottom: 10 }}>
          Enter an amount above to continue.
        </div>
      )}
      {tooSmall && (
        <div style={{ fontSize: 12, color: '#6B7280', textAlign: 'center', marginBottom: 10 }}>
          The smallest card payment is {MIN_PAY_USD} USD. For less, pay by bank transfer or from a wallet.
        </div>
      )}
      <button
        onClick={() => { void start() }}
        disabled={blocked}
        style={{ width: '100%', height: 54, borderRadius: 14,
          background: blocked ? '#F9FAFB' : BLUE,
          border: blocked ? '1px solid #E5E7EB' : 'none',
          color: blocked ? '#9CA3AF' : '#fff',
          fontSize: 16, fontWeight: 600,
          cursor: blocked ? 'not-allowed' : 'pointer',
          fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9,
          boxShadow: blocked ? 'none' : '0 4px 24px rgba(18,89,245,0.30)',
          transition: 'all 0.15s' }}>
        {state === 'loading'
          ? <><Loader2 size={18} style={{ animation: 'onramp-spin 1s linear infinite' }} />Opening checkout…</>
          : amount <= 0
            ? <><CreditCard size={18} />Enter amount above</>
            : <><CreditCard size={18} />Pay {amount.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {currency} with Card</>}
      </button>
      <p style={{ fontSize: 11, color: '#6B7280', marginTop: 10, textAlign: 'center', lineHeight: 1.5 }}>
        {brief ? 'Fees shown at checkout' : 'Powered by Circle · Debit card, Apple Pay, Google Pay · Fees shown at checkout'}
      </p>
      <style>{`@keyframes onramp-spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}
