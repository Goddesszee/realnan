/**
 * BusinessVerifyGate - in the business workspace, the screens our payments partner runs (cards, send abroad, send to a bank, bank top ups)
 * stay closed until the company check is approved. The person is asked to verify first; a personal workspace passes straight through.
 */
import type { ReactNode } from 'react'
import { useAccount } from 'wagmi'
import { BadgeCheck, Loader2 } from 'lucide-react'
import { payerAddress } from '../../lib/ramp-fund'
import { useAppStore } from '../../store/appStore'
import { useBusinessVerified, type BusinessCheck } from '../../hooks/useBusinessVerified'
import { BLUE, Btn, Card, F, T2, TEXT } from './ui'

function useOwnAddress(): string {
  const { address: wagmiAddress } = useAccount()
  // Read so this re-draws once a passkey or email session has been restored after a reload.
  useAppStore(s => s.auth?.walletAddress ?? s.auth?.circleWalletAddress ?? '')
  try { return payerAddress({ address: wagmiAddress }) } catch { return '' }
}

const COPY: Record<'unverified' | 'pending', { title: string; body: string; cta: string }> = {
  unverified: {
    title: 'Verify your business first',
    body: 'Cards, bank accounts, bank top ups and payouts are run by our payments partner, and they open once your business is verified. It takes a few minutes: your company details, one director and your documents.',
    cta: 'Verify my business',
  },
  pending: {
    title: 'We are checking your business',
    body: 'This opens as soon as your business is approved. You can see what is still needed, or add a missing document, on your business account page.',
    cta: 'See progress',
  },
}

/** The prompt itself. `check` is what the company check says now. */
export function BusinessVerifyPrompt({ check }: { check: 'unverified' | 'pending' }) {
  const c = COPY[check]
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: 'rgba(18,89,245,0.12)', color: BLUE, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><BadgeCheck size={20} /></span>
        <div style={{ fontFamily: F, fontSize: 16, fontWeight: 600, color: TEXT, letterSpacing: '-0.01em' }}>{c.title}</div>
      </div>
      <div style={{ fontFamily: F, fontSize: 14, lineHeight: 1.5, color: T2, marginBottom: 14 }}>{c.body}</div>
      <Btn onClick={() => useAppStore.getState().setActiveView('business-account')}>{c.cta}</Btn>
    </Card>
  )
}

const waiting = (check: BusinessCheck) => check === 'unverified' || check === 'pending'

export function BusinessVerifyGate({ children }: { children: ReactNode }) {
  const check = useBusinessVerified(useOwnAddress())
  if (check === 'checking') return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color="var(--nan-text3)" style={{ animation: 'spin 1s linear infinite' }} /></div>
  if (check === 'unverified' || check === 'pending') return <div style={{ padding: '8px 0' }}><BusinessVerifyPrompt check={check} /></div>
  return <>{children}</>
}

/** A slim reminder for the business Home. Shown only while the check is not approved. */
export function BusinessVerifyBanner() {
  const check = useBusinessVerified(useOwnAddress())
  if (!waiting(check)) return null
  return (
    <button onClick={() => useAppStore.getState().setActiveView('business-account')} className="nan-home-hit"
      style={{ marginTop: 12, width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 18, border: '1px solid var(--nan-bdr)', background: 'rgba(18,89,245,0.10)', color: TEXT, fontFamily: F, fontSize: 13.5, textAlign: 'left', cursor: 'pointer' }}>
      <BadgeCheck size={18} color={BLUE} aria-hidden />
      <span style={{ flex: 1 }}>{check === 'pending' ? 'We are checking your business. Cards and bank accounts open once it is approved.' : 'Verify your business to get bank accounts, cards and payouts.'}</span>
      <span style={{ color: BLUE, fontWeight: 600 }}>{check === 'pending' ? 'Progress' : 'Verify'}</span>
    </button>
  )
}
