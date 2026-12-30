/**
 * Move dollars between the person's own personal and business wallets. Both are Nαn wallets on Arc, so this is a plain USDC transfer,
 * approved the way every other payment from that wallet is (PIN, passkey or the connected wallet). The payment partner holds no dollars.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { erc20Abi } from 'viem'
import { useAccount, useReadContract, useSwitchChain } from 'wagmi'
import { Check } from 'lucide-react'
import type { AccountKind } from '../../lib/proxim-customer'
import { canHaveBusinessWallet, findBusinessWallet, walletOpts } from '../../lib/business-wallet'
import { ARC_USDC, formatUsdc, sendUsdcOnArc } from '../../lib/ramp-fund'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import type { WagmiEnv } from '../../lib/agent-exec'
import { Btn, Err, F, GREEN, T2, TEXT, errText, field, label } from './ui'
import { SendingScreen } from '../ui/SendingScreen'

const ADDR = /^0x[0-9a-fA-F]{40}$/

export function MoveMoney({ address, kind, onDone }: { address: string; kind: AccountKind; onDone: () => void }) {
  const { address: wagmiAddress, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address: wagmiAddress, chainId, connector, switchChainAsync }), [wagmiAddress, chainId, connector, switchChainAsync])
  const circleTx = useCircleTransaction()
  // The business wallet while the business account is open. From the personal side it is looked up below.
  const { wallet: openBizWallet } = useBusinessMode()
  const [bizFound, setBizFound] = useState<string | null | undefined>(undefined)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState<number | null>(null)
  const sending = useRef(false)
  const to: AccountKind = kind === 'business' ? 'personal' : 'business'

  useEffect(() => {
    if (kind === 'business') return
    let on = true
    void (canHaveBusinessWallet() ? findBusinessWallet().catch(() => null) : Promise.resolve(null)).then(w => { if (on) setBizFound(w?.address ?? null) })
    return () => { on = false }
  }, [kind])

  const bizAddress = kind === 'business' ? (openBizWallet?.address ?? null) : bizFound
  const source = kind === 'business' ? bizAddress : address
  const dest = kind === 'business' ? address : bizAddress
  const { data: raw, refetch } = useReadContract({
    address: ARC_USDC, abi: erc20Abi, functionName: 'balanceOf', args: [(source ?? '0x0') as `0x${string}`], chainId: 5042,
    query: { enabled: !!source && ADDR.test(source), refetchInterval: 10_000 },
  })
  const available = raw !== undefined ? Number(raw) / 1e6 : null
  const n = Number(amount)
  const valid = /^\d{1,7}(\.\d{1,6})?$/.test(amount) && n >= 0.1
  const tooMuch = valid && available !== null && n > available
  const needsWallet = kind === 'business' ? !bizAddress : bizFound === null

  const go = async () => {
    if (!valid || tooMuch || !dest || sending.current) return
    sending.current = true
    setBusy(true); setError('')
    try {
      await sendUsdcOnArc({
        to: dest, amount: formatUsdc(n), env, notify: setProgress, source: 'main', viaCircle: kind === 'business',
        sendFromPinWallet: async (target, amt) => {
          const hash = await circleTx.sendTransfer({ destinationAddress: target, amount: amt, tokenAddress: ARC_USDC, blockchain: 'ARC', ...(kind === 'business' ? walletOpts(openBizWallet) : {}) })
          if (!hash) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
          return hash
        },
      })
      setSent(n); setAmount(''); void refetch(); onDone()
    } catch (e) { setError(errText(e)) }
    setProgress(''); setBusy(false); sending.current = false
  }

  if (sent !== null) {
    return (
      <div style={{ fontFamily: F }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: GREEN, fontSize: 15, fontWeight: 600 }}><Check size={18} /> ${sent.toFixed(2)} is on its way to your {to} wallet.</div>
        <div style={{ marginTop: 12 }}><Btn ghost onClick={() => setSent(null)}>Move more</Btn></div>
      </div>
    )
  }
  if (needsWallet) {
    return <div style={{ fontFamily: F, fontSize: 14, color: T2, lineHeight: 1.5 }}>Create your business wallet first (Home, Accounts, Stablecoin). Money moves between your two Nαn wallets.</div>
  }
  return (
    <div style={{ fontFamily: F }}>
      <div style={{ fontSize: 14, color: T2, marginBottom: 12 }}>From your <b style={{ color: TEXT }}>{kind}</b> wallet to your <b style={{ color: TEXT }}>{to}</b> wallet. Leave a little for the network fee.</div>
      <div style={{ ...label, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>Amount (USDC)</span>
        {available !== null && available >= 0.1 && (
          <button type="button" onClick={() => setAmount((Math.floor(Math.max(0, available - 0.05) * 100) / 100).toFixed(2))} style={{ border: 'none', background: 'none', padding: 0, fontFamily: F, fontSize: 13, fontWeight: 600, color: 'var(--nan-blue)', cursor: 'pointer' }}>
            Move max ${available.toFixed(2)}
          </button>
        )}
      </div>
      <input value={amount} onChange={e => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setError('') }} inputMode="decimal" placeholder="0.00" aria-label="Amount in dollars" style={{ ...field, fontSize: 22, fontWeight: 600 }} />
      {tooMuch && <Err text={`Your ${kind} wallet holds $${(available ?? 0).toFixed(2)} on Arc.`} />}
      {error && <Err text={error} />}
      {progress && <div style={{ fontSize: 13, color: T2, margin: '0 0 10px' }}>{progress}</div>}
      <Btn onClick={() => void go()} disabled={busy || !valid || tooMuch || !dest}>{busy ? 'Moving…' : `Move to ${to}`}</Btn>
      {busy && <SendingScreen title="Moving" detail={`Moving money to ${to}`} />}
    </div>
  )
}
