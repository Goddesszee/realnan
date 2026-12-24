/**
 * Transfer from the business account: to a Nαn name or an Arc address, to a bank, or abroad.
 * With a business wallet, USDC and EURC leave that wallet and the person approves with their PIN in Circle's window.
 * Without one (browser-wallet and passkey sign-ins), USDC leaves the Proxim-held business account with the business PIN.
 */
import { useRef, useState } from 'react'
import { ArrowRight, AtSign, Check, Globe, Landmark, Loader2, Send } from 'lucide-react'
import { isAddress } from 'viem'
import { getUsdc } from '@/onchain-facts'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import { ARC_EURC, walletOpts, type BusinessWallet } from '../../lib/business-wallet'
import type { NanTheme } from '../../hooks/useNanTheme'
import { useNanName } from '../../hooks/useNanName'
import { attemptIsOpen, callCustomer, money, newAttemptId } from '../../lib/proxim-customer'
import { nairaRampVisible } from '../../lib/naira-ramp'
import { PinInput, PIN_LENGTH } from '../cards/PinInput'
import { errText } from '../cards/ui'
import { CenterCard, Option } from './CenterCard'
import { F } from './shared'

interface Props {
  C: NanTheme
  address: string
  onClose: () => void
  onGo: (view: string) => void
  /** Called after a send, so the balance reads again. */
  onSent: () => void
  /** The business's own USDC and EURC wallet, when it has one. */
  wallet?: BusinessWallet | null
}

export function BusinessSendCard({ C, address, onClose, onGo, onSent, wallet }: Props) {
  const circleTx = useCircleTransaction()
  const [token, setToken] = useState<'USDC' | 'EURC'>('USDC')
  const { lookup } = useNanName()
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ amount: number; to: string } | null>(null)
  const attempt = useRef(newAttemptId())
  const n = Number(amount)
  const valid = /^\d{1,7}(\.\d{1,6})?$/.test(amount) && n >= (wallet ? 0.000001 : 0.5)

  const send = async () => {
    const v = to.trim()
    if (!v || !valid || busy) return
    setBusy(true); setError('')
    try {
      let dest = v
      if (!isAddress(v)) {
        const handle = `@${v.replace(/^@/, '').replace(/\s+/g, '').toLowerCase()}`
        if (!/^@[a-z0-9-]{2,32}$/.test(handle)) { setError('Enter a Nαn name or a 0x wallet address.'); setBusy(false); return }
        const found = await lookup(handle).catch(() => ({ address: null, failed: true }))
        if (found.failed) { setError('Could not reach the Nαn registry. Try again.'); setBusy(false); return }
        if (!found.address) { setError(`${handle} is not registered on Nαn.`); setBusy(false); return }
        dest = found.address
      }
      if (wallet) {
        // The business wallet: Circle asks for the person's PIN, then the transfer is sent from that wallet.
        const usdc = getUsdc(5042)?.address
        const hash = await circleTx.sendTransfer({ destinationAddress: dest, amount: String(n), tokenAddress: token === 'EURC' ? ARC_EURC : usdc, ...walletOpts(wallet) })
        if (!hash) { setBusy(false); return }
        setDone({ amount: n, to: v }); onSent(); setBusy(false); return
      }
      // One attempt id is one payment: a retried tap can never send twice.
      await callCustomer(address, 'net-withdraw', { chain: 'Arc', destinationAddress: dest, amountUsdc: n, pin, attemptId: attempt.current, accountKind: 'business' })
      setDone({ amount: n, to: v }); setPin(''); attempt.current = newAttemptId(); onSent()
    } catch (e) {
      setPin('')
      if (!attemptIsOpen(e)) attempt.current = newAttemptId()
      setError(errText(e))
    }
    setBusy(false)
  }

  return (
    <CenterCard C={C} title="Transfer" subtitle="From your business account" Icon={Send} onClose={onClose}>
      {done ? (
        <div style={{ fontFamily: F, display: 'flex', alignItems: 'center', gap: 8, color: C.green, fontSize: 15, fontWeight: 600, padding: '8px 0 4px' }}>
          <Check size={18} /> {wallet ? `${done.amount} ${token}` : money(done.amount)} is on its way to {done.to}.
        </div>
      ) : (
        <>
          <div style={{ fontSize: 13, color: C.t2, marginBottom: 12, lineHeight: 1.45 }}>{wallet ? 'Sent from your business wallet on Arc. You approve it with your PIN.' : 'Sent from your business account in USDC on Arc. You approve it with your business PIN.'}</div>
          <label htmlFor="biz-to" style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: C.t2, marginBottom: 8 }}>Nαn name or wallet address</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 52, padding: '0 16px', borderRadius: 26, background: C.isDark ? C.surf2 : '#F5F6F8', marginBottom: 10 }}>
            <AtSign size={18} color={C.t3} aria-hidden style={{ flexShrink: 0 }} />
            <input id="biz-to" className="nan-bare-input" value={to} onChange={e => { setTo(e.target.value); setError('') }} placeholder="@name or 0x…" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              style={{ flex: 1, minWidth: 0, height: 48, padding: 0, fontFamily: F, fontSize: 15, color: C.text }} />
          </div>
          {wallet && (
            <div role="group" aria-label="Currency" style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              {(['USDC', 'EURC'] as const).map(t => (
                <button key={t} type="button" onClick={() => setToken(t)} aria-pressed={token === t}
                  style={{ flex: 1, height: 40, borderRadius: 20, border: 'none', fontFamily: F, fontSize: 13.5, fontWeight: 600, background: token === t ? (C.isDark ? '#F2F4F8' : '#0B0D12') : (C.isDark ? C.surf2 : '#F5F6F8'), color: token === t ? (C.isDark ? '#0B0D12' : '#fff') : C.t2 }}>{t}</button>
              ))}
            </div>
          )}
          <label htmlFor="biz-amt" style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: C.t2, marginBottom: 8 }}>Amount ({wallet ? token : 'USDC'})</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 52, padding: '0 16px', borderRadius: 26, background: C.isDark ? C.surf2 : '#F5F6F8', marginBottom: 12 }}>
            <input id="biz-amt" className="nan-bare-input" value={amount} onChange={e => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setError('') }} inputMode="decimal" placeholder="0.00"
              style={{ flex: 1, minWidth: 0, height: 48, padding: 0, fontFamily: F, fontSize: 18, fontWeight: 600, color: C.text }} />
          </div>
          {!wallet && <PinInput value={pin} onChange={setPin} label="Business account PIN" />}
          {(error || circleTx.error) && <div role="alert" style={{ marginBottom: 10, fontSize: 12.5, color: '#DC4652' }}>{error || circleTx.error}</div>}
          <button onClick={() => void send()} disabled={busy || !to.trim() || !valid || (!wallet && pin.length < PIN_LENGTH)} className="nan-home-hit"
            style={{ width: '100%', height: 48, borderRadius: 24, border: 'none', background: C.isDark ? '#F2F4F8' : '#0B0D12', color: C.isDark ? '#0B0D12' : '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: busy || !to.trim() || !valid || (!wallet && pin.length < PIN_LENGTH) ? 0.45 : 1 }}>
            {busy ? <Loader2 size={17} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <>Send <ArrowRight size={17} /></>}
          </button>
        </>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '20px 0 14px', color: C.t3, fontSize: 12 }}>
        <span style={{ flex: 1, height: 1, background: C.bdr }} />or choose<span style={{ flex: 1, height: 1, background: C.bdr }} />
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Option C={C} Icon={Globe} label="Send abroad" onClick={() => onGo('send-abroad')} />
        {nairaRampVisible() && <Option C={C} Icon={Landmark} label="Send to bank" onClick={() => onGo('cashout')} />}
      </div>
    </CenterCard>
  )
}
