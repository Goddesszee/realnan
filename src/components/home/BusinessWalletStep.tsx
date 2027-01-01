/** Step one for a business: create its own wallet. It holds the business's USDC and EURC; the company check comes after. */
import { Loader2, Wallet } from 'lucide-react'
import type { useBusinessWallet } from '../../hooks/useBusinessWallet'
import { cachedBusinessWallet } from '../../lib/business-wallet'
import { Sheet } from '../cards/Sheet'
import { CircleEmailLogin } from '../CircleEmailLogin'

const F = "'DM Sans', -apple-system, sans-serif"

export function BusinessWalletStep({ bw, onSkip, withSetupSheet }: { bw: ReturnType<typeof useBusinessWallet>; onSkip?: () => void; withSetupSheet?: boolean }) {
  return (
    <div style={{ fontFamily: F, color: 'var(--nan-text)' }}>
      <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 20, padding: 20, textAlign: 'center' }}>
        <div style={{ width: 56, height: 56, borderRadius: 28, margin: '0 auto 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(18,89,245,0.10)' }}>
          <Wallet size={26} color="var(--nan-blue)" />
        </div>
        <div style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--nan-blue)', marginBottom: 6 }}>Step 1</div>
        <div style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em' }}>Create your business wallet</div>
        <p style={{ fontSize: 14, color: 'var(--nan-text2)', lineHeight: 1.5, margin: '8px 0 16px' }}>
          Your business wallet holds your USDC and EURC. Money you receive and spend goes through it. Create it first, then verify your company.
        </p>
        {bw.error && <div role="alert" style={{ fontSize: 13, color: '#EF4444', marginBottom: 12 }}>{bw.error}</div>}
        <button onClick={() => void bw.create()} disabled={bw.creating}
          style={{ width: '100%', minHeight: 50, borderRadius: 25, border: 'none', cursor: bw.creating ? 'default' : 'pointer', background: 'var(--nan-blue)', color: '#fff', fontFamily: F, fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: bw.creating ? 0.7 : 1 }}>
          {bw.creating ? <><Loader2 size={17} style={{ animation: 'spin 1s linear infinite' }} /> Creating…</> : 'Create business wallet'}
        </button>
        {onSkip && <button onClick={onSkip} style={{ marginTop: 10, border: 'none', background: 'none', color: 'var(--nan-text3)', fontFamily: F, fontSize: 13.5, fontWeight: 600, cursor: 'pointer', minHeight: 40 }}>Do this later</button>}
      </div>
      {withSetupSheet && bw.setupOpen && (
        <Sheet full title="Business wallet" onClose={bw.closeSetup} zIndex={1300}>
          <CircleEmailLogin mode="business" onSuccess={() => { const w = cachedBusinessWallet(); if (w) bw.onSetupDone(w) }} />
        </Sheet>
      )}
    </div>
  )
}
