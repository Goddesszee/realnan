/** Cards tab: card wallet balance and funding, your cards, and a form to make a new one. */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { toast } from 'sonner'
import { formatUsdc, ARC_USDC, sendUsdcOnArc } from '../../lib/ramp-fund'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import type { WagmiEnv } from '../../lib/agent-exec'
import { callCustomer, money, type VirtualCard } from '../../lib/proxim-customer'
import { CardItem } from './CardItem'
import { BLUE, BDR, Btn, Card, Err, F, Line, T2, T3, TEXT, errText, field, label } from './ui'

export function CardsTab({ address, arc }: { address: string; arc: string }) {
  const { address: wagmiAddress, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address: wagmiAddress, chainId, connector, switchChainAsync }), [wagmiAddress, chainId, connector, switchChainAsync])
  const circleTx = useCircleTransaction()

  const [test, setTest] = useState(false)
  const [balance, setBalance] = useState<number | null>(null)
  const [cards, setCards] = useState<VirtualCard[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [fund, setFund] = useState('')
  const [progress, setProgress] = useState('')
  const [form, setForm] = useState({ amount: '', name: '', pin: '', type: 'virtual' as 'virtual' | 'disposable' })
  const [fee, setFee] = useState<{ feeUsd?: number; totalDebitUsd?: number } | null>(null)

  const load = useCallback(async () => {
    try { const me = await callCustomer<{ environment?: string }>(address, 'me'); setTest(me.environment === 'test') } catch { /* shown below */ }
    callCustomer<{ arcUsdc: number }>(address, 'balance').then(r => setBalance(r.arcUsdc)).catch(() => setBalance(null))
    try { setCards((await callCustomer<{ cards?: VirtualCard[] }>(address, 'cards')).cards ?? []); setError('') } catch (e) { setCards([]); setError(errText(e)) }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  // Show the fee for the amount typed
  useEffect(() => {
    const amt = Number(form.amount)
    const t = setTimeout(() => {
      if (!(amt >= 1)) { setFee(null); return }
      callCustomer<{ quote?: { feeUsd?: number; totalDebitUsd?: number } }>(address, 'card-quote', { amountUsd: amt, kind: 'issue', cardType: form.type })
        .then(r => setFee(r.quote ?? null)).catch(() => setFee(null))
    }, 400)
    return () => clearTimeout(t)
  }, [address, form.amount, form.type])

  const addFunds = async () => {
    setBusy('fund'); setError('')
    try {
      const tx = await sendUsdcOnArc({
        to: arc, amount: formatUsdc(Number(fund)), env, notify: setProgress,
        sendFromPinWallet: async (to, amount) => {
          const hash = await circleTx.sendTransfer({ destinationAddress: to, amount, tokenAddress: ARC_USDC, blockchain: 'ARC' })
          if (!hash) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
          return hash
        },
      })
      toast.success(tx ? 'Sent. Your card wallet updates shortly.' : 'Sent')
      setFund('')
      setTimeout(() => { void load() }, 8000)
    } catch (e) { setError(errText(e)) }
    setBusy(''); setProgress('')
  }

  const issue = async () => {
    setBusy('issue'); setError('')
    try {
      await callCustomer(address, 'card-issue', { amountUsd: Number(form.amount), cardName: form.name, cardType: form.type, pin: form.pin })
      toast.success('Card created')
      setForm({ amount: '', name: '', pin: '', type: 'virtual' })
      await load()
    } catch (e) { setError(errText(e)) }
    setBusy('')
  }

  return (
    <div>
      {error && <Err text={error} />}

      <Card>
        <div style={label}>Card wallet</div>
        <div style={{ fontSize: 26, fontWeight: 800, color: TEXT, marginBottom: 4 }}>{balance === null ? '-' : money(balance)}</div>
        <div style={{ fontSize: 12, color: T3, marginBottom: 12 }}>USDC on Arc. Cards are paid from here.</div>
        {test ? <div style={{ fontSize: 13, color: T2 }}>Test mode: adding money is switched off.</div> : (
          <>
            <div style={{ display: 'flex', gap: 8 }}>
              <input value={fund} onChange={e => setFund(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="Amount in USDC" aria-label="Amount to add" style={{ ...field, marginBottom: 0, flex: 1 }} />
              <Btn small onClick={() => void addFunds()} disabled={busy === 'fund' || !(Number(fund) > 0)}>{busy === 'fund' ? 'Sending…' : 'Add'}</Btn>
            </div>
            {progress && <div style={{ fontSize: 13, color: T2, marginTop: 8 }}>{progress}</div>}
          </>
        )}
      </Card>

      {(cards ?? []).map(c => <CardItem key={c.cardId} address={address} card={c} test={test} onChanged={() => void load()} />)}
      {cards !== null && cards.length === 0 && !error && <div style={{ fontSize: 14, color: T3, textAlign: 'center', margin: '8px 0 16px', fontFamily: F }}>No cards yet</div>}

      <Card>
        <div style={label}>New card</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
          {([['virtual', 'Reusable'], ['disposable', 'Single use']] as const).map(([id, name]) => (
            <button key={id} onClick={() => setForm(f => ({ ...f, type: id }))} aria-pressed={form.type === id}
              style={{ height: 40, borderRadius: 10, cursor: 'pointer', fontFamily: F, fontSize: 13, fontWeight: 600, border: `1px solid ${form.type === id ? BLUE : BDR}`, background: form.type === id ? 'rgba(22,119,255,0.10)' : 'transparent', color: form.type === id ? BLUE : T2 }}>{name}</button>
          ))}
        </div>
        <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value.slice(0, 40) }))} placeholder="Card name (optional)" aria-label="Card name" style={field} />
        <input value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value.replace(/[^0-9.]/g, '') }))} inputMode="decimal" placeholder="Amount to load in USD" aria-label="Amount" style={field} />
        <input value={form.pin} onChange={e => setForm(f => ({ ...f, pin: e.target.value.replace(/\D/g, '').slice(0, 12) }))} type="password" inputMode="numeric" autoComplete="off" placeholder="Your PIN" aria-label="PIN" style={field} />
        {fee && <div style={{ marginBottom: 12 }}><Line k="Fee" v={money(fee.feeUsd)} /><Line k="Total" v={money(fee.totalDebitUsd)} /></div>}
        <Btn onClick={() => void issue()} disabled={busy === 'issue' || !(Number(form.amount) >= 1) || form.pin.length < 4}>{busy === 'issue' ? 'Creating…' : 'Create card'}</Btn>
      </Card>
    </div>
  )
}
