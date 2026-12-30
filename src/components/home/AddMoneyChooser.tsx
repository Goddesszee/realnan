import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeftRight, Check, CreditCard, Landmark, Link2, QrCode, Sparkles } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { useAppStore } from '../../store/appStore'
import { AmountKeypad } from '../ui/AmountKeypad'
import { RoundBack } from '../ui/RoundBack'
import { F } from './shared'
import { CardChooser, type ChooserMethod } from './CardChooser'

type Method = ChooserMethod

interface Props {
  C: NanTheme
  business?: boolean
  nanHandle?: string
  onClaim?: () => void
  onMove?: () => void
  onBank: () => void
  onReceive: () => void
  onGo: (view: string) => void
  onClose: () => void
  /** Told when the page moves between the cards and the amount, so Home can drop its own header on the amount page. */
  onStep?: (step: 'choose' | 'amount') => void
}

const PRESETS = [20, 50, 100, 200]

/**
 * Add money, step one: every way to top up, drawn as Nαn cards (blue, white and black). Swipe or tap the strip underneath to move between them,
 * then continue. Buying with a card has one more step, a big-number amount page. Everything else opens its own page as before.
 */
export function AddMoneyChooser({ C, business, nanHandle, onClaim, onMove, onBank, onReceive, onGo, onClose, onStep }: Props) {
  const [step, setStep] = useState<'choose' | 'amount'>('choose')
  const [amount, setAmount] = useState('50')
  const [pending, setPending] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => { onStep?.(step); return () => onStep?.('choose') }, [step, onStep])
  const setOnrampPrefill = useAppStore(s => s.setOnrampPrefill)

  const copyLink = () => {
    if (!nanHandle) return
    navigator.clipboard.writeText(`https://nanarc.xyz/@${nanHandle.replace(/^@/, '')}`).then(() => { setCopied(true); toast.success('Your Nαn link is copied'); setTimeout(() => setCopied(false), 2000) }).catch(() => toast.error('Could not copy the link'))
  }

  const methods = useMemo<Method[]>(() => {
    const list: Method[] = [
      { id: 'bank', look: 'blue', Icon: Landmark, title: 'Bank transfer', kind: 'Naira · USD · EUR', sub: 'Naira or a foreign currency account', foot: 'Fee shown first', cta: 'Continue with bank transfer', run: onBank },
    ]
    if (business) {
      if (onMove) list.push({ id: 'move', look: 'black', Icon: ArrowLeftRight, title: 'Move from personal', kind: 'Between your accounts', sub: 'From your own wallet to the business', foot: 'No fee', cta: 'Continue', run: onMove })
    } else {
      list.push({ id: 'card', look: 'black', Icon: CreditCard, title: 'Buy with card', kind: 'Mastercard · Debit or credit', sub: 'Pay with a Mastercard, USDC lands in your wallet', foot: '1% fee', mastercard: true, cta: 'Continue with card', run: () => setStep('amount') })
    }
    list.push({ id: 'crypto', look: 'white', Icon: QrCode, title: 'Receive crypto', kind: 'USDC · EURC', sub: 'USDC or EURC to your wallet address', foot: 'No Nαn fee', cta: 'Show my address', run: onReceive })
    if (!business && (nanHandle || onClaim)) {
      list.push(nanHandle
        ? { id: 'link', look: 'blue', Icon: Link2, title: `@${nanHandle.replace(/^@/, '')}`, kind: 'Your pay link', sub: 'Share your link so anyone can pay you', foot: 'No fee', cta: copied ? <><Check size={18} /> Copied</> : 'Copy my link', run: copyLink }
        : { id: 'name', look: 'white', Icon: Sparkles, title: 'Claim your Nαn name', kind: 'A name to pay', sub: 'A short name people can pay', foot: 'Takes a minute', cta: 'Claim my name', run: () => onClaim?.() })
    }
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business, nanHandle, onClaim, onMove, onBank, onReceive, copied])

  const amountNum = parseFloat(amount) || 0

  if (step === 'amount') {
    const ok = !pending && amountNum >= 1
    return (
      <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', height: 'calc(100dvh - var(--nan-nav-h, 0px) - var(--nan-desk-top, 0px) - 28px)', minHeight: 420 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 52, flexShrink: 0 }}>
          <RoundBack onClick={() => setStep('choose')} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.2, color: C.text }}>Buy with card</div>
            <div style={{ fontSize: 13, color: C.t3, lineHeight: 1.3 }}>You get USDC in your wallet</div>
          </div>
        </div>
        <AmountKeypad plain calc compact value={amount} onChange={setAmount} symbol="USD" onPendingChange={setPending}
          between={(
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, margin: '0 0 6px' }}>
              {PRESETS.map(p => (
                <button key={p} onClick={() => setAmount(String(p))} aria-pressed={amountNum === p} className="nan-home-hit"
                  style={{ height: 42, borderRadius: 21, border: 'none', background: amountNum === p ? 'var(--nan-blue-dim)' : C.isDark ? C.surf2 : '#F1F3F6', color: amountNum === p ? C.blue : C.text, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
                  ${p}
                </button>
              ))}
            </div>
          )} />
        <button disabled={!ok} onClick={() => { setOnrampPrefill({ amount: amountNum }); onGo('onramp') }} className="nan-home-hit"
          style={{ flexShrink: 0, width: '100%', height: 56, marginTop: 8, borderRadius: 28, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 16.5, fontWeight: 600, cursor: ok ? 'pointer' : 'default', opacity: ok ? 1 : 0.5, boxShadow: ok ? '0 10px 22px rgba(18,89,245,0.28)' : 'none' }}>
          {amountNum >= 1 ? `Continue with $${amount}` : 'Enter an amount'}
        </button>
      </div>
    )
  }

  return <CardChooser C={C} methods={methods} onClose={onClose} label="Ways to add money" />
}
