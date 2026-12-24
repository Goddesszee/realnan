/**
 * Move USDC between the business wallet (held by the person, approved with their PIN) and the business bank side (Proxim: cards, bank
 * payouts, bank accounts). Cards and bank payouts are paid from the bank side, so the wallet is topped up there before they are used.
 */
import { useRef, useState } from 'react'
import { ArrowRight, Check, Loader2 } from 'lucide-react'
import { getUsdc } from '@/onchain-facts'
import type { NanTheme } from '../../hooks/useNanTheme'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import { walletOpts, type BusinessWallet } from '../../lib/business-wallet'
import { attemptIsOpen, callCustomer, newAttemptId } from '../../lib/proxim-customer'
import { PinInput, PIN_LENGTH } from '../cards/PinInput'
import { errText } from '../cards/ui'
import { F } from './shared'

interface Props { C: NanTheme; address: string; wallet: BusinessWallet; proxArc: string; walletUsdc: number; bankSideUsdc: number; onDone: () => void }

export function WalletFunding({ C, address, wallet, proxArc, walletUsdc, bankSideUsdc, onDone }: Props) {
  const circleTx = useCircleTransaction()
  const [dir, setDir] = useState<'toBank' | 'toWallet'>('toBank')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const attempt = useRef(newAttemptId())
  const n = Number(amount)
  const valid = /^\d{1,7}(\.\d{1,6})?$/.test(amount) && n >= (dir === 'toWallet' ? 0.5 : 0.000001)
  const max = dir === 'toBank' ? walletUsdc : bankSideUsdc
  const ready = valid && n <= max && (dir === 'toBank' || pin.length >= PIN_LENGTH) && !!proxArc

  const go = async () => {
    if (!ready || busy) return
    setBusy(true); setError(''); setDone('')
    try {
      if (dir === 'toBank') {
        const hash = await circleTx.sendTransfer({ destinationAddress: proxArc, amount: String(n), tokenAddress: getUsdc(5042)?.address, ...walletOpts(wallet) })
        if (!hash) { setBusy(false); return }
      } else {
        await callCustomer(address, 'net-withdraw', { chain: 'Arc', destinationAddress: wallet.address, amountUsdc: n, pin, attemptId: attempt.current, accountKind: 'business' })
        attempt.current = newAttemptId()
      }
      setDone(dir === 'toBank' ? `${n} USDC is on its way to your bank side.` : `${n} USDC is on its way to your wallet.`); setAmount(''); setPin(''); onDone()
    } catch (e) {
      setPin('')
      if (!attemptIsOpen(e)) attempt.current = newAttemptId()
      setError(errText(e))
    }
    setBusy(false)
  }

  const chip = (id: 'toBank' | 'toWallet', label: string) => (
    <button key={id} type="button" onClick={() => { setDir(id); setError(''); setDone('') }} aria-pressed={dir === id}
      style={{ flex: 1, minHeight: 44, borderRadius: 22, border: 'none', fontFamily: F, fontSize: 13, fontWeight: 600, padding: '0 10px', background: dir === id ? (C.isDark ? '#F2F4F8' : '#0B0D12') : (C.isDark ? C.surf2 : '#F5F6F8'), color: dir === id ? (C.isDark ? '#0B0D12' : '#fff') : C.t2 }}>{label}</button>
  )

  return (
    <div style={{ fontFamily: F }}>
      <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.45, marginBottom: 12 }}>
        Your wallet holds USDC and EURC. Cards, bank payouts and bank accounts run on the bank side, so move USDC across before you use them.
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>{chip('toBank', 'Wallet to bank side')}{chip('toWallet', 'Bank side to wallet')}</div>
      <div style={{ fontSize: 12.5, color: C.t3, marginBottom: 8 }}>Available: {max.toFixed(2)} USDC</div>
      <div style={{ display: 'flex', alignItems: 'center', height: 52, padding: '0 16px', borderRadius: 26, background: C.isDark ? C.surf2 : '#F5F6F8', marginBottom: 12 }}>
        <input aria-label="Amount in USDC" className="nan-bare-input" value={amount} onChange={e => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setError(''); setDone('') }} inputMode="decimal" placeholder="0.00"
          style={{ flex: 1, minWidth: 0, height: 48, padding: 0, fontFamily: F, fontSize: 18, fontWeight: 600, color: C.text }} />
        <span style={{ fontSize: 13, color: C.t3 }}>USDC</span>
      </div>
      {dir === 'toWallet' && <PinInput value={pin} onChange={setPin} label="Business account PIN" />}
      {(error || circleTx.error) && <div role="alert" style={{ marginBottom: 10, fontSize: 12.5, color: '#DC4652' }}>{error || circleTx.error}</div>}
      {done && <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.green, fontSize: 14, fontWeight: 600, marginBottom: 10 }}><Check size={17} /> {done}</div>}
      <button onClick={() => void go()} disabled={busy || !ready}
        style={{ width: '100%', height: 48, borderRadius: 24, border: 'none', background: C.isDark ? '#F2F4F8' : '#0B0D12', color: C.isDark ? '#0B0D12' : '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: busy || !ready ? 0.45 : 1 }}>
        {busy ? <Loader2 size={17} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <>Move <ArrowRight size={17} /></>}
      </button>
    </div>
  )
}
