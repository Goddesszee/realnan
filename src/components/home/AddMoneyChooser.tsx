import { useLayoutEffect, useMemo, useRef, useState, type ElementType } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, ArrowLeftRight, Check, CreditCard, Landmark, Link2, QrCode, Sparkles } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { useAppStore } from '../../store/appStore'
import { AmountKeypad } from '../ui/AmountKeypad'
import { F } from './shared'
import { MethodCard, NanPouch, type CardLook } from './MethodCard'

interface Method { id: string; look: CardLook; Icon: ElementType; title: string; kind: string; sub: string; foot?: string; cta: string; run: () => void }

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
}

const PRESETS = [20, 50, 100, 200]

/**
 * Add money, step one: every way to top up, drawn as Nαn cards (blue, white and black). Swipe or tap the strip underneath to move between them,
 * then continue. Buying with a card has one more step, a big-number amount page. Everything else opens its own page as before.
 */
export function AddMoneyChooser({ C, business, nanHandle, onClaim, onMove, onBank, onReceive, onGo, onClose }: Props) {
  const [sel, setSel] = useState(0)
  const [step, setStep] = useState<'choose' | 'amount'>('choose')
  const [amount, setAmount] = useState('50')
  const [pending, setPending] = useState(false)
  const [copied, setCopied] = useState(false)
  const down = useRef<number | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(360)
  useLayoutEffect(() => {
    const el = stage.current; if (!el) return
    const read = () => setW(Math.max(280, el.clientWidth))
    read()
    const ro = new ResizeObserver(read); ro.observe(el)
    return () => ro.disconnect()
  }, [step])
  const cardW = Math.round(Math.min(300, w * 0.8)), cardH = cardW / 1.586, padL = Math.round(w * 0.03)
  const setOnrampPrefill = useAppStore(s => s.setOnrampPrefill)

  const copyLink = () => {
    if (!nanHandle) return
    navigator.clipboard.writeText(`https://nanarc.xyz/@${nanHandle.replace(/^@/, '')}`).then(() => { setCopied(true); toast.success('Your Nαn link is copied'); setTimeout(() => setCopied(false), 2000) }).catch(() => toast.error('Could not copy the link'))
  }

  const methods = useMemo<Method[]>(() => {
    const list: Method[] = [
      { id: 'bank', look: 'blue', Icon: Landmark, title: 'Bank transfer', kind: 'Naira and foreign accounts', sub: 'Naira or a foreign currency account', foot: 'Fee shown first', cta: 'Continue with bank transfer', run: onBank },
    ]
    if (business) {
      if (onMove) list.push({ id: 'move', look: 'black', Icon: ArrowLeftRight, title: 'Move from personal', kind: 'Between your accounts', sub: 'From your own wallet to the business', foot: 'No fee', cta: 'Continue', run: onMove })
    } else {
      list.push({ id: 'card', look: 'black', Icon: CreditCard, title: 'Buy with card', kind: 'Visa · Mastercard', sub: 'Visa or Mastercard, paid into your wallet as USDC', foot: '1% fee', cta: 'Continue with card', run: () => setStep('amount') })
    }
    list.push({ id: 'crypto', look: 'white', Icon: QrCode, title: 'Receive crypto', kind: 'USDC · EURC', sub: 'USDC or EURC to your wallet address', foot: 'No Nαn fee', cta: 'Show my address', run: onReceive })
    if (!business && (nanHandle || onClaim)) {
      list.push(nanHandle
        ? { id: 'link', look: 'blue', Icon: Link2, title: `@${nanHandle.replace(/^@/, '')}`, kind: 'Your pay link', sub: 'Share your link so anyone can pay you', foot: 'No fee', cta: 'Copy my link', run: copyLink }
        : { id: 'name', look: 'white', Icon: Sparkles, title: 'Claim your Nαn name', kind: 'A name to pay', sub: 'A short name people can pay', foot: 'Takes a minute', cta: 'Claim my name', run: () => onClaim?.() })
    }
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business, nanHandle, onClaim, onMove, onBank, onReceive])

  const idx = Math.min(sel, methods.length - 1)
  const cur = methods[idx]
  const go = (n: number) => setSel(Math.max(0, Math.min(methods.length - 1, n)))
  const amountNum = parseFloat(amount) || 0

  if (step === 'amount') {
    const ok = !pending && amountNum >= 1
    return (
      <div style={{ fontFamily: F }}>
        <button onClick={() => setStep('choose')} className="nan-home-hit" aria-label="Back" style={{ display: 'flex', alignItems: 'center', gap: 6, border: 'none', background: 'none', color: C.t2, fontFamily: F, fontSize: 14, fontWeight: 500, padding: '4px 0 8px', cursor: 'pointer' }}>
          <ArrowLeft size={16} /> Buy with card
        </button>
        <div style={{ textAlign: 'center', fontSize: 13, color: C.t2, marginBottom: 2 }}>You will get USDC in your wallet</div>
        <AmountKeypad value={amount} onChange={setAmount} symbol="USD" onPendingChange={setPending} />
        <div style={{ display: 'flex', gap: 8, margin: '12px 0' }}>
          {PRESETS.map(p => (
            <button key={p} onClick={() => setAmount(String(p))} aria-pressed={amountNum === p} className="nan-home-hit"
              style={{ flex: 1, height: 40, borderRadius: 20, border: `1.5px solid ${amountNum === p ? C.blue : 'transparent'}`, background: amountNum === p ? 'var(--nan-blue-dim)' : C.isDark ? C.surf2 : '#F5F6F8', color: amountNum === p ? C.blue : C.text, fontFamily: F, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              ${p}
            </button>
          ))}
        </div>
        <button disabled={!ok} onClick={() => { setOnrampPrefill({ amount: amountNum }); onGo('onramp') }} className="nan-home-hit"
          style={{ width: '100%', height: 54, borderRadius: 27, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 600, cursor: ok ? 'pointer' : 'default', opacity: ok ? 1 : 0.5, boxShadow: ok ? '0 10px 22px rgba(18,89,245,0.28)' : 'none' }}>
          {amountNum >= 1 ? `Add $${amount}` : 'Enter an amount'}
        </button>
        <div style={{ textAlign: 'center', fontSize: 12, color: C.t3, marginTop: 10 }}>The card fee is shown on the next page before you pay.</div>
      </div>
    )
  }

  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <style>{`
        .nan-mc { transition: transform .5s cubic-bezier(.2,.8,.2,1), opacity .35s ease; will-change: transform; }
        @media (prefers-reduced-motion: reduce) { .nan-mc { transition: none !important } }
      `}</style>
      {/* The stage: the chosen card in front, the next one waiting behind it, and the Nαn pouch over the lower half of both. */}
      <div
        ref={stage} role="listbox" aria-label="Ways to add money" tabIndex={0}
        onKeyDown={e => { if (e.key === 'ArrowRight') go(idx + 1); if (e.key === 'ArrowLeft') go(idx - 1) }}
        onPointerDown={e => { down.current = e.clientX }}
        onPointerUp={e => { if (down.current !== null) { const dx = e.clientX - down.current; if (Math.abs(dx) > 40) go(idx + (dx < 0 ? 1 : -1)) } down.current = null }}
        onPointerCancel={() => { down.current = null }}
        style={{ position: 'relative', width: '100%', height: cardH * 1.62 + 20, touchAction: 'pan-y', outline: 'none', marginTop: 4, overflowX: 'clip', overflowY: 'visible' }}
      >
        {methods.map((m, i) => {
          const d = i - idx
          const x = d === 0 ? 0 : d === 1 ? cardW - 6 : d > 1 ? cardW + 140 : -cardW * 0.8
          const shown = d === 0 || d === 1
          return (
            <div key={m.id} className="nan-mc" role="option" aria-selected={d === 0} aria-label={m.title} onClick={() => go(i)}
              style={{
                position: 'absolute', left: padL, top: 8, zIndex: d === 0 ? 4 : d === 1 ? 3 : 1, cursor: d === 0 ? 'default' : 'pointer', pointerEvents: shown ? 'auto' : 'none', opacity: shown ? 1 : 0,
                transform: `translate(${x}px, ${d === 0 ? 0 : 26}px) rotate(${d === 0 ? -2 : d === 1 ? 6 : 0}deg) scale(${d === 0 ? 1 : 0.94})`, transformOrigin: 'left top',
              }}>
              <MethodCard look={m.look} Icon={m.Icon} title={m.title} kind={m.kind} foot={m.foot} width={cardW} compact={d !== 0} />
            </div>
          )
        })}
        <NanPouch width={cardW * 1.1} height={cardH * 0.78} style={{ position: 'absolute', left: padL + cardW * 0.09, top: 8 + cardH * 0.7, zIndex: 8 }} />
      </div>

      <div style={{ textAlign: 'center', marginTop: 4 }}>
        <div style={{ fontSize: 26, fontWeight: 600, letterSpacing: '-0.03em', color: C.text }}>{cur.title}</div>
        <div style={{ fontSize: 14, color: C.t2, marginTop: 2 }}>{cur.sub}</div>
      </div>

      {/* Every way to top up in one strip: tap one to bring its card to the front. */}
      <div role="tablist" aria-label="Choose a way to add money" style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center', gap: 6, width: '100%', boxSizing: 'border-box', margin: '20px 0 16px', padding: 8, borderRadius: 26, background: C.isDark ? C.surf2 : '#F2F3F6' }}>
        {methods.map((m, i) => {
          const on = i === idx
          return (
            <button key={m.id} role="tab" aria-selected={on} aria-label={m.title} onClick={() => go(i)} className="nan-home-hit"
              style={{ width: 56, height: 56, borderRadius: 18, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontFamily: F,
                border: `2px solid ${on ? C.blue : 'transparent'}`, background: on ? (C.isDark ? C.surf : '#fff') : 'transparent', color: on ? C.blue : C.t2, boxShadow: on ? '0 6px 14px rgba(18,89,245,0.16)' : 'none', transition: 'background .25s, border-color .25s, color .25s' }}>
              <m.Icon size={22} strokeWidth={2} aria-hidden />
            </button>
          )
        })}
      </div>

      <button onClick={cur.run} className="nan-home-hit"
        style={{ width: '100%', height: 56, borderRadius: 28, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 16, fontWeight: 600, cursor: 'pointer', boxShadow: '0 12px 24px rgba(18,89,245,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {cur.id === 'link' && copied ? <><Check size={18} /> Copied</> : cur.cta}
      </button>
      <button onClick={onClose} className="nan-home-hit" style={{ border: 'none', background: 'none', color: C.text, fontFamily: F, fontSize: 15, fontWeight: 500, padding: '16px 0 4px', cursor: 'pointer' }}>Back to Home</button>
    </div>
  )
}
