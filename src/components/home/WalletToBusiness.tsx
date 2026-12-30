/**
 * Move USDC from the person's own wallet (personal workspace) to their business account.
 * The money goes to the business wallet when there is one, else to the business account's own Arc deposit address. It is a plain USDC
 * transfer on Arc, approved the way every other payment from this wallet is (PIN, passkey or the connected wallet).
 */
import { useEffect, useMemo, useState } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { ArrowRight, Check, Loader2 } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import { canHaveBusinessWallet, findBusinessWallet } from '../../lib/business-wallet'
import { callCustomer, getToken } from '../../lib/proxim-customer'
import { ARC_USDC, formatUsdc, sendUsdcOnArc } from '../../lib/ramp-fund'
import type { WagmiEnv } from '../../lib/agent-exec'
import { errText } from '../cards/ui'
import { F } from './shared'
import { SendingScreen } from '../ui/SendingScreen'

interface Props { C: NanTheme; address: string; available: number; onDone: () => void }
type Dest = { to: string; label: string } | null | undefined

export function WalletToBusiness({ C, address, available, onDone }: Props) {
  const { address: wagmiAddress, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address: wagmiAddress, chainId, connector, switchChainAsync }), [wagmiAddress, chainId, connector, switchChainAsync])
  const circleTx = useCircleTransaction()
  const [dest, setDest] = useState<Dest>(undefined)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const n = Number(amount)
  const valid = /^\d{1,7}(\.\d{1,6})?$/.test(amount) && n > 0
  const ready = valid && n <= available && !!dest

  // Where it lands: the business wallet first, else the business account's own deposit address.
  useEffect(() => {
    let on = true
    const find = async (): Promise<Dest> => {
      if (canHaveBusinessWallet()) {
        const w = await findBusinessWallet().catch(() => null)
        if (w?.address) return { to: w.address, label: 'your business wallet' }
      }
      if (getToken(address)) {
        const me = await callCustomer<{ arcAddress?: string }>(address, 'me', { accountKind: 'business' }).catch(() => null)
        if (me?.arcAddress) return { to: me.arcAddress, label: 'your business account' }
      }
      return null
    }
    void find().then(d => { if (on) setDest(d) })
    return () => { on = false }
  }, [address])

  const go = async () => {
    if (!ready || busy || !dest) return
    setBusy(true); setError(''); setDone('')
    try {
      await sendUsdcOnArc({
        to: dest.to, amount: formatUsdc(n), env, notify: setProgress, source: 'main',
        sendFromPinWallet: async (to, amt) => {
          const hash = await circleTx.sendTransfer({ destinationAddress: to, amount: amt, tokenAddress: ARC_USDC, blockchain: 'ARC' })
          if (!hash) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
          return hash
        },
      })
      setDone(`${n} USDC is on its way to ${dest.label}.`); setAmount(''); onDone()
    } catch (e) { setError(errText(e)) }
    setProgress(''); setBusy(false)
  }

  if (dest === undefined) return <div style={{ fontFamily: F, fontSize: 13, color: C.t3 }}>Looking up your business account…</div>
  if (dest === null) return <div style={{ fontFamily: F, fontSize: 13, color: C.t2, lineHeight: 1.45 }}>Open your business account first.</div>

  return (
    <div style={{ fontFamily: F }}>
      <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.45, marginBottom: 12 }}>
        Send USDC from your personal wallet to {dest.label}. Leave a little in your wallet for the network fee.
      </div>
      <div style={{ fontSize: 12.5, color: C.t3, marginBottom: 8 }}>Available in your wallet: {available.toFixed(2)} USDC</div>
      <div style={{ display: 'flex', alignItems: 'center', height: 52, padding: '0 16px', borderRadius: 26, background: C.isDark ? C.surf2 : '#F5F6F8', marginBottom: 12 }}>
        <input aria-label="Amount in USDC" className="nan-bare-input" value={amount} onChange={e => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setError(''); setDone('') }} inputMode="decimal" placeholder="0.00"
          style={{ flex: 1, minWidth: 0, height: 48, padding: 0, fontFamily: F, fontSize: 18, fontWeight: 600, color: C.text }} />
        <span style={{ fontSize: 13, color: C.t3 }}>USDC</span>
      </div>
      {valid && n > available && <div role="alert" style={{ marginBottom: 10, fontSize: 12.5, color: '#EF4444' }}>Your wallet holds {available.toFixed(2)} USDC on Arc.</div>}
      {error && <div role="alert" style={{ marginBottom: 10, fontSize: 12.5, color: '#EF4444' }}>{error}</div>}
      {progress && <div style={{ marginBottom: 10, fontSize: 12.5, color: C.t2 }}>{progress}</div>}
      {done && <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: C.green, fontSize: 14, fontWeight: 600, marginBottom: 10 }}><Check size={17} /> {done}</div>}
      <button onClick={() => void go()} disabled={busy || !ready}
        style={{ width: '100%', height: 48, borderRadius: 24, border: 'none', background: C.blue, color: '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: busy || !ready ? 0.45 : 1 }}>
        {busy ? <Loader2 size={17} style={{ animation: 'nan-spin 1s linear infinite' }} /> : <>Move to business <ArrowRight size={17} /></>}
      </button>
        {busy && <SendingScreen title="Moving" detail="Moving money to your business" note={progress || undefined} />}
    </div>
  )
}
