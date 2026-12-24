/**
 * NairaKycGate - sending naira to a bank needs a verified identity (BVN or NIN). Instead of letting a person fill in a payment
 * and then meet an error, this shows the verification first and opens the payment screen only once they have passed it.
 * Business accounts are checked by their own business verification, so they go straight through. If the check cannot be read,
 * the screen opens and the server still refuses an unverified payment.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Loader2, ShieldCheck } from 'lucide-react'
import { callCustomer, type NairaStatus } from '../../lib/proxim-customer'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { NairaAccount } from '../cards/NairaAccount'
import { Card, F, T2, TEXT } from '../cards/ui'

type Gate = 'loading' | 'ok' | 'needed'

export function NairaKycGate({ address, children }: { address: string; children: ReactNode }) {
  const { business } = useBusinessMode()
  const [gate, setGate] = useState<Gate>('loading')

  const check = useCallback(() => {
    callCustomer<NairaStatus>(address, 'naira-status')
      .then(s => setGate(s.verified === true || /^(verified|approved|completed)$/i.test(s.kycStatus ?? '') ? 'ok' : 'needed'))
      .catch(() => setGate('ok'))
  }, [address])

  useEffect(() => {
    if (business) return
    const t = setTimeout(check, 0)
    return () => clearTimeout(t)
  }, [business, check])

  if (business || gate === 'ok') return <>{children}</>
  if (gate === 'loading') return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color="var(--nan-text3)" style={{ animation: 'spin 1s linear infinite' }} /></div>
  return (
    <div style={{ fontFamily: F }}>
      <Card>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <ShieldCheck size={20} color="var(--nan-blue)" aria-hidden />
          <div style={{ fontSize: 16, fontWeight: 600, color: TEXT }}>Verify your identity first</div>
        </div>
        <div style={{ fontSize: 13.5, lineHeight: 1.5, color: T2 }}>To send money to a bank account you need to verify your identity once with your BVN or NIN. It takes a minute, and you can send as soon as it is done.</div>
      </Card>
      <NairaAccount address={address} onChanged={check} />
    </div>
  )
}
