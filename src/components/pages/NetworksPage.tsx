/**
 * NetworksPage - put money in from, or send it out to, other blockchain networks.
 * Deposit: an address for every EVM network (Base, Arbitrum, Ethereum and more) and one for Solana. Money lands in
 * the person's payout wallet (the one behind cards, bank deposits and payouts) as USDC on Arc.
 * Withdraw: USDC from that wallet to an address on another network, confirmed with the wallet PIN.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy, Loader2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { callCustomer, CustomerError } from '../../lib/proxim-customer'
import { bridgeFee, chainNames, parseDepositInfo, validAddress, withdrawRef, WITHDRAW_CHAINS_FALLBACK, type DepositInfo } from '../../lib/proxim-networks'
import { Btn, Card, Err, F, Line, MONO, T2, T3, TEXT, BLUE, BDR, GREEN, errText, field, label } from '../cards/ui'
import { Setup } from '../cards/Setup'
import { useCustomer } from '../cards/useCustomer'

const fmt = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const newAttempt = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random().toString(36).slice(2)}`).replace(/-/g, '').padEnd(16, '0')

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} style={{ minHeight: 38, padding: '0 14px', borderRadius: 19, fontFamily: F, fontSize: 13, fontWeight: 600, cursor: 'pointer', border: `1px solid ${on ? BLUE : BDR}`, background: on ? 'rgba(22,119,255,0.10)' : 'transparent', color: on ? BLUE : T2 }}>{children}</button>
  )
}

export function NetworksPage() {
  const { address, state, error: setupError, ready } = useCustomer()
  const [tab, setTab] = useState<'deposit' | 'withdraw'>('deposit')
  const [info, setInfo] = useState<DepositInfo | null>(null)
  const [loadError, setLoadError] = useState('')
  const [bal, setBal] = useState<{ arc: number; solana: number; pending: number } | null>(null)
  const [net, setNet] = useState<'evm' | 'solana'>('evm')
  const [copied, setCopied] = useState(false)
  const [checking, setChecking] = useState(false)
  const [chains, setChains] = useState<string[]>(WITHDRAW_CHAINS_FALLBACK)
  const [chain, setChain] = useState('Base')
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ ref: string; chain: string; amount: number } | null>(null)
  const attempt = useRef(newAttempt())
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])

  const refreshBalance = useCallback(() => {
    if (!address) return
    callCustomer<{ arcUsdc: number; solanaUsdc: number; pendingBridgeUsdc: number }>(address, 'balance')
      .then(r => setBal({ arc: r.arcUsdc, solana: r.solanaUsdc ?? 0, pending: r.pendingBridgeUsdc ?? 0 })).catch(() => setBal(null))
  }, [address])

  useEffect(() => {
    if (state !== 'ready') return
    let on = true
    callCustomer(address, 'net-deposit-info').then(r => { if (on) setInfo(parseDepositInfo(r)) }).catch(e => { if (on) { setInfo(parseDepositInfo(null)); setLoadError(errText(e)) } })
    callCustomer(address, 'net-supported').then(r => { if (!on) return; const l = chainNames(r, WITHDRAW_CHAINS_FALLBACK); setChains(l.some(c => /^arc$/i.test(c)) ? l : ['Arc', ...l]) }).catch(() => undefined)
    const t = setTimeout(refreshBalance, 0)
    return () => { on = false; clearTimeout(t) }
  }, [state, address, refreshBalance])

  const depositAddr = net === 'evm' ? info?.evm : info?.solana
  const copy = () => {
    if (!depositAddr) return
    navigator.clipboard.writeText(depositAddr).then(() => { setCopied(true); clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), 2000) }).catch(() => toast.error('Could not copy'))
  }
  const check = async () => {
    setChecking(true); setError('')
    try { await callCustomer(address, 'net-sweep'); toast.success('Checked. New deposits show up in a few minutes.'); setTimeout(refreshBalance, 3000) } catch (e) { setError(errText(e)) }
    setChecking(false)
  }

  const amt = Number(amount)
  const fee = bridgeFee(chain, amt)
  const addrOk = validAddress(chain, to.trim())
  const amountOk = /^\d{1,7}(\.\d{1,6})?$/.test(amount) && amt >= 0.5
  const short = bal !== null && amountOk && amt > bal.arc
  const withdraw = async () => {
    setBusy(true); setError('')
    try {
      const r = await callCustomer(address, 'net-withdraw', { chain, destinationAddress: to.trim(), amountUsdc: amount, pin, attemptId: attempt.current })
      setDone({ ref: withdrawRef(r), chain, amount: amt }); setPin(''); refreshBalance()
    } catch (e) {
      if (e instanceof CustomerError && e.code === 'wrong_pin') attempt.current = newAttempt()
      setError(errText(e))
    }
    setBusy(false)
  }
  const again = () => { setDone(null); setTo(''); setAmount(''); setError(''); attempt.current = newAttempt() }

  if (state === 'loading') return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>
  if (state === 'off') return <div style={{ fontFamily: F, fontSize: 14, color: T2 }}>Network deposits and withdrawals are launching soon.</div>
  if (!address) return <Err text="Sign in to use other networks." />
  if (state === 'locked') return <Err text="This wallet was set up on another device. Open this page there." />
  if (state === 'setup') return <div style={{ fontFamily: F }}>{setupError && <Err text={setupError} />}<Setup address={address} onDone={a => ready(a)} /></div>

  return (
    <div style={{ fontFamily: F, color: TEXT }}>
      <Card>
        <div style={label}>Payout wallet</div>
        <div style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.03em' }}>{bal ? `$${fmt(bal.arc)}` : '-'}</div>
        <div style={{ fontSize: 13, color: T2, marginTop: 2 }}>USDC on Arc{bal && bal.pending > 0 ? ` · $${fmt(bal.pending)} arriving` : ''}{bal && bal.solana > 0 ? ` · $${fmt(bal.solana)} on Solana` : ''}</div>
      </Card>

      <div role="tablist" aria-label="Deposit or withdraw" style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        {(['deposit', 'withdraw'] as const).map(t => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setError('') }}
            style={{ flex: 1, minHeight: 44, borderRadius: 22, border: 'none', fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer', background: tab === t ? BLUE : 'var(--nan-surface2)', color: tab === t ? '#fff' : T2 }}>{t === 'deposit' ? 'Deposit' : 'Withdraw'}</button>
        ))}
      </div>

      {tab === 'deposit' && (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <Chip on={net === 'evm'} onClick={() => setNet('evm')}>Base, Arbitrum, Ethereum and more</Chip>
            <Chip on={net === 'solana'} onClick={() => setNet('solana')}>Solana</Chip>
          </div>
          {loadError && <Err text={loadError} />}
          {info === null && <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}><Loader2 size={20} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>}
          {info !== null && !depositAddr && <Card><div style={{ fontSize: 14, color: T2 }}>We could not get a deposit address for this network yet. Please try again shortly.</div></Card>}
          {depositAddr && (
            <Card>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
                <div style={{ background: '#fff', padding: 12, borderRadius: 16, lineHeight: 0 }}><QRCodeSVG value={depositAddr} size={160} level="M" role="img" aria-label="Deposit address QR code" /></div>
              </div>
              <div style={{ background: 'var(--nan-surface2)', borderRadius: 12, padding: '12px 14px', fontFamily: MONO, fontSize: 13, lineHeight: 1.5, wordBreak: 'break-all' }}>{depositAddr}</div>
              <div style={{ marginTop: 12 }}><Btn onClick={copy}>{copied ? <><Check size={18} /> Copied</> : <><Copy size={18} /> Copy address</>}</Btn></div>
              <p style={{ margin: '12px 0 0', fontSize: 12.5, lineHeight: 1.5, color: T2 }}>
                {net === 'evm'
                  ? `Send USDC on ${info?.evmChains.join(', ')} to this one address. It is converted to USDC on Arc and credited to your payout wallet after a few minutes. Do not send from a network that is not listed.`
                  : 'Send only USDC on Solana to this address. It is credited to your payout wallet after a few minutes. Other tokens may be lost.'}
              </p>
              {net === 'evm' && <div style={{ marginTop: 10 }}><Btn ghost onClick={() => void check()} disabled={checking}>{checking ? 'Checking…' : 'I sent it, check now'}</Btn></div>}
            </Card>
          )}
          {error && <Err text={error} />}
        </>
      )}

      {tab === 'withdraw' && !done && (
        <>
          <Card>
            <div style={label}>Send to network</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              {chains.map(c => <Chip key={c} on={chain === c} onClick={() => { setChain(c); setError('') }}>{c}</Chip>)}
            </div>
            <input value={to} onChange={e => setTo(e.target.value.trim().slice(0, 100))} placeholder={`${chain} address`} aria-label="Destination address" autoComplete="off" style={{ ...field, fontFamily: MONO, fontSize: 13 }} />
            {to && !addrOk && <div style={{ fontSize: 12, color: '#EF4444', margin: '-4px 0 10px' }}>That is not a valid {chain} address.</div>}
            <div style={{ display: 'flex', gap: 8 }}>
              <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, '').slice(0, 12))} inputMode="decimal" placeholder="Amount in USDC" aria-label="Amount in USDC" style={{ ...field, flex: 1 }} />
              {bal && bal.arc > 0 && <button onClick={() => setAmount(String(Math.floor(bal.arc * 100) / 100))} style={{ height: 46, padding: '0 14px', borderRadius: 12, border: `1px solid ${BDR}`, background: 'transparent', color: BLUE, fontFamily: F, fontWeight: 700, cursor: 'pointer' }}>Max</button>}
            </div>
            {amountOk && (
              <div style={{ marginBottom: 10 }}>
                <Line k="Amount" v={`$${fmt(amt)}`} />
                <Line k="Network fee" v={fee ? `$${fmt(fee)} (taken from the amount)` : 'None'} />
                <Line k="Arrives" v={`about $${fmt(Math.max(0, amt - fee))} on ${chain}`} />
              </div>
            )}
            {amount && !amountOk && <div style={{ fontSize: 12, color: '#EF4444', marginBottom: 10 }}>The smallest withdrawal is 0.50 USDC.</div>}
            {short && <div style={{ fontSize: 12, color: '#EF4444', marginBottom: 10 }}>Your payout wallet has ${fmt(bal?.arc ?? 0)}.</div>}
            <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 12))} type="password" inputMode="numeric" autoComplete="off" placeholder="Wallet PIN" aria-label="Wallet PIN" style={field} />
            {error && <Err text={error} />}
            <Btn onClick={() => void withdraw()} disabled={busy || !addrOk || !amountOk || short || !/^\d{4,12}$/.test(pin)}>{busy ? 'Sending…' : `Withdraw to ${chain}`}</Btn>
          </Card>
          <p style={{ fontSize: 12.5, color: T3, lineHeight: 1.5 }}>Double-check the address and network. A withdrawal to the wrong address cannot be reversed.</p>
        </>
      )}

      {tab === 'withdraw' && done && (
        <Card>
          <div style={{ textAlign: 'center', padding: '8px 0 12px' }}>
            <div style={{ width: 56, height: 56, borderRadius: 28, margin: '0 auto 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(16,185,129,0.12)' }}><Check size={28} color={GREEN} /></div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>${fmt(done.amount)} on its way</div>
            <div style={{ fontSize: 14, color: T2, marginTop: 4 }}>To {done.chain}. It can take a few minutes to arrive.</div>
          </div>
          {done.ref && <Line k="Reference" v={done.ref} mono copy />}
          <div style={{ marginTop: 12 }}><Btn onClick={again}>Make another withdrawal</Btn></div>
        </Card>
      )}
    </div>
  )
}
