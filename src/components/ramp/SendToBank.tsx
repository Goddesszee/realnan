/**
 * SendToBank - spend USDC, the receiver gets naira in the Nigerian bank account of their choice.
 * The payout partner (Proxim) pays the bank; NAN sends the exact USDC on Arc to the partner's deposit
 * address and tracks the order until the bank has been paid.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { AlertTriangle, Check, CircleDot, Loader2 } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import {
  createRampOrder, fetchBanks, fetchKyc, fetchQuote, fetchRampOrder, fetchRampOrders, fetchRampStatus, isFinalPhase,
  phaseLabel, RampError, verifyAccount, type Bank, type PublicKyc, type RampOrder, type RampQuote, type RampStatus,
} from '../../lib/naira-ramp'
import { KycCard } from './KycCard'
import { ARC_USDC, formatUsdc, payerAddress, refreshAgentBalance, sendUsdcOnArc } from '../../lib/ramp-fund'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import type { WagmiEnv } from '../../lib/agent-exec'
import { useFxRate } from '../../lib/display-currency'

const F = "'Inter', -apple-system, sans-serif"
const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
const SURF = 'var(--nan-surface)', SURF2 = 'var(--nan-surface2)', BDR = 'var(--nan-bdr)', BLUE = 'var(--nan-blue)'
const TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
const RED = '#EF4444', GREEN = '#10B981'
const ACTIVE_KEY = 'nan_ramp_active'

const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
const label: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: T3, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8 }
const field: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '12px 14px', minHeight: 46, borderRadius: 12, border: `1px solid ${BDR}`, background: SURF2, color: TEXT, fontFamily: F, fontSize: 15, outline: 'none' }

function Card({ children }: { children: React.ReactNode }) {
  return <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 14, padding: 16, marginBottom: 14 }}>{children}</div>
}
function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', fontSize: 14 }}><span style={{ color: T2 }}>{k}</span><span style={{ color: TEXT, fontWeight: strong ? 700 : 500, textAlign: 'right' }}>{v}</span></div>
}
function Button({ children, onClick, disabled, ghost }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; ghost?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled}
      style={{ width: '100%', height: 50, borderRadius: 14, border: ghost ? `1px solid ${BDR}` : 'none', background: ghost ? SURF : BLUE, color: ghost ? TEXT : '#fff', fontSize: 15, fontWeight: 700, fontFamily: F, opacity: disabled ? 0.45 : 1, cursor: disabled ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
      {children}
    </button>
  )
}
const Err = ({ text }: { text: string }) => (
  <div role="alert" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 12, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', color: RED, fontSize: 13, lineHeight: 1.5, marginBottom: 14 }}>
    <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} /> <span>{text}</span>
  </div>
)

/** The signed-in wallet address, or an empty string when nobody is signed in. */
function payerAddressSafe(env: WagmiEnv): string {
  try { return payerAddress(env) } catch { return '' }
}

/** Demo and Proxim test orders never touch a wallet: they only play the steps. */
const isDemoOrder = (o: RampOrder | null) => !!o && (o.id.startsWith('demo_') || o.sandbox === true)
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

type Stage = 'form' | 'review' | 'paying' | 'tracking'
type Mode = 'usdc' | 'ngn'

export function SendToBank() {
  const { address, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address, chainId, connector, switchChainAsync }), [address, chainId, connector, switchChainAsync])
  const mainBalance = parseFloat(String(useAppStore(s => s.mainWalletBalance) ?? '0')) || 0
  const agent = useAppStore(s => s.agentWallet)
  const agentBalance = parseFloat(String(agent?.balance_usdc ?? '0')) || 0
  const agentReady = !!agent?.provisioned && !!agent?.userToken
  const [source, setSource] = useState<'main' | 'agent'>('main')
  const balance = source === 'agent' ? agentBalance : mainBalance
  const [bankQuery, setBankQuery] = useState('')
  const fxRate = useFxRate('NGN')
  const [refRate, setRefRate] = useState<{ rate: number; source: 'partner' | 'market'; at: number } | null>(null)
  const [tick, setTick] = useState(0)
  const circleTx = useCircleTransaction()

  const [limits, setLimits] = useState<RampStatus>({ configured: false, minNgn: 500, maxUsdc: 50_000, kycFreeUsdc: 0 })
  const [banks, setBanks] = useState<Bank[]>([])
  const [stage, setStage] = useState<Stage>('form')
  const [mode, setMode] = useState<Mode>('ngn')
  const [amount, setAmount] = useState('')
  const [bankCode, setBankCode] = useState('')
  const [acct, setAcct] = useState('')
  const [holder, setHolder] = useState<string | null>(null)
  const [typedName, setTypedName] = useState('')
  const [holderState, setHolderState] = useState<'idle' | 'checking' | 'ok' | 'manual' | 'bad'>('idle')
  const [holderError, setHolderError] = useState('')
  const [memo, setMemo] = useState('')
  const [quote, setQuote] = useState<RampQuote | null>(null)
  const [quoteError, setQuoteError] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const [order, setOrder] = useState<RampOrder | null>(null)
  const [gross, setGross] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [history, setHistory] = useState<RampOrder[]>([])
  const [kyc, setKyc] = useState<PublicKyc>({ status: 'none' })
  const [kycAsked, setKycAsked] = useState(false)
  const [kycOpen, setKycOpen] = useState(false)
  const payingRef = useRef(false)

  // Without a payout partner the whole flow still runs, as a demo. No wallet is touched and no money moves.
  const demo = !limits.configured
  const bank = banks.find(b => b.code === bankCode)
  const bankMatches = useMemo(() => {
    const q = bankQuery.trim().toLowerCase()
    return q ? banks.filter(b => b.name.toLowerCase().includes(q)).slice(0, 6) : []
  }, [banks, bankQuery])
  const n = parseFloat(amount) || 0

  // Banks and limits
  useEffect(() => {
    let live = true
    void fetchRampStatus().then(s => { if (live) setLimits(s) })
    void fetchBanks().then(b => { if (live) setBanks(b) }).catch(() => { if (live) setError('Could not load the list of banks. Please refresh.') })
    return () => { live = false }
  }, [])

  const loadHistory = useCallback(() => {
    try { void fetchRampOrders(payerAddress(env)).then(setHistory).catch(() => undefined) } catch { /* not signed in */ }
  }, [env])
  useEffect(() => { loadHistory() }, [loadHistory])
  useEffect(() => { void refreshAgentBalance() }, [])

  // Keep the rate live: look again every 30 seconds while this screen is open and visible
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') setTick(t => t + 1) }, 30_000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    let live = true
    fetchQuote({ amountUsdc: 100 }).then(q => { if (live) setRefRate({ rate: q.rate, source: q.source ?? 'partner', at: q.at ?? Date.now() }) }).catch(() => undefined)
    return () => { live = false }
  }, [tick])
  useEffect(() => {
    try { void fetchKyc(payerAddress(env)).then(setKyc).catch(() => undefined) } catch { /* not signed in */ }
  }, [env])

  // Resume an unfinished payout after a reload
  useEffect(() => {
    let id = ''
    try { id = sessionStorage.getItem(ACTIVE_KEY) ?? '' } catch { /* storage blocked */ }
    if (!id) return
    try { void fetchRampOrder(id, payerAddress(env)).then(o => { setOrder(o); setStage('tracking') }).catch(() => sessionStorage.removeItem(ACTIVE_KEY)) } catch { /* not signed in */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Live rate for what they typed
  useEffect(() => {
    if (!(n > 0)) { setQuote(null); setQuoteError(''); return }
    const t = setTimeout(() => {
      fetchQuote(mode === 'usdc' ? { amountUsdc: n } : { amountNgn: n })
        .then(q => { setQuote(q); setQuoteError('') })
        .catch(e => { setQuote(null); setQuoteError(e instanceof Error ? e.message : 'Rate unavailable') })
    }, 400)
    return () => clearTimeout(t)
  }, [n, mode, tick])

  // Check the account name as soon as bank and number are complete
  useEffect(() => {
    setHolder(null); setHolderError(''); setTypedName('')
    if (!bankCode || !/^\d{10}$/.test(acct)) { setHolderState('idle'); return }
    if (!limits.configured) { setHolderState('manual'); return } // preview: names cannot be looked up yet
    let live = true
    setHolderState('checking')
    verifyAccount(bankCode, acct)
      .then(name => { if (!live) return; setHolder(name); setHolderState(name ? 'ok' : 'manual') })
      .catch(e => { if (!live) return; setHolderState('bad'); setHolderError(e instanceof Error ? e.message : 'Could not verify that account.') })
    return () => { live = false }
  }, [bankCode, acct, limits.configured])

  // Countdown on an open quote
  useEffect(() => {
    if (!order || (stage !== 'review' && stage !== 'paying')) return
    const tick = () => setSecondsLeft(Math.max(0, Math.floor((new Date(order.validUntil).getTime() - Date.now()) / 1000)))
    tick(); const t = setInterval(tick, 1000); return () => clearInterval(t)
  }, [order, stage])

  // Follow the order until the bank is paid
  useEffect(() => {
    if (stage !== 'tracking' || !order || isFinalPhase(order.phase) || isDemoOrder(order)) return
    const t = setInterval(() => {
      fetchRampOrder(order.id, order.address).then(o => { setOrder(o); if (isFinalPhase(o.phase)) { try { sessionStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ } loadHistory() } }).catch(() => undefined)
    }, 5000)
    return () => clearInterval(t)
  }, [stage, order, loadHistory])

  const usdcNeeded = quote?.amountUsdc ?? 0

  // 25/50/75/100% of the chosen wallet. Arc gas is paid in USDC, so Max keeps a small cushion for it.
  const applyPct = (pct: 25 | 50 | 75 | 'max') => {
    const base = pct === 'max' ? balance : (balance * pct) / 100
    const spend = Math.floor(Math.max(0, pct === 'max' ? base - 0.05 : base) * 100) / 100
    if (!(spend > 0)) { setAmount(''); return }
    if (mode === 'usdc') setAmount(String(spend))
    else { const r = refRate?.rate ?? fxRate; setAmount(r ? String(Math.floor(spend * r)) : '') }
  }
  const outOfRange = quote ? (quote.amountNgn < limits.minNgn ? `The smallest payout is ₦${limits.minNgn.toLocaleString('en')}.` : quote.amountUsdc > limits.maxUsdc ? `The largest single payout is ${limits.maxUsdc.toLocaleString('en')} USDC.` : '') : ''
  const nameOk = holderState === 'ok' || (holderState === 'manual' && typedName.trim().length >= 3)
  // Bigger payouts need a verified person (the server also counts what was already sent today)
  const kycMandatory = limits.kycFreeUsdc <= 0
  const kycWanted = kycMandatory || kycAsked || (!!quote && quote.amountUsdc > limits.kycFreeUsdc)
  const kycBlocked = kycWanted && limits.configured && kyc.status !== 'verified'
  const canReview = !!quote && !outOfRange && !!bank && /^\d{10}$/.test(acct) && nameOk && !busy && !kycBlocked

  const review = async () => {
    setError(''); setBusy(true)
    try {
      if (demo) {
        setProgress('Getting your quote…')
        const usdc = quote ? quote.amountUsdc : 0
        const now = Date.now()
        setOrder({
          id: `demo_${now}`, address: '', status: 'demo', phase: 'awaiting_deposit', network: 'arc',
          receiveAddress: '', validUntil: new Date(now + 10 * 60_000).toISOString(),
          amountToTransfer: usdc.toFixed(6), amountUsdc: usdc.toFixed(6),
          naira: String(quote?.amountNgn ?? 0), rate: String(quote?.rate ?? 0), institution: bankCode,
          bankName: bank?.name ?? '', accountLast4: acct.slice(-4), accountName: (typedName || 'Account holder').trim(),
          paymentReference: null, createdAt: now, updatedAt: now,
        })
        setGross(usdc)
        setStage('review')
        return
      }
      const payer = payerAddress(env)
      setProgress('Getting your exact quote…')
      const o = await createRampOrder({
        address: payer, institution: bankCode, bankName: bank?.name ?? '',
        accountIdentifier: acct, accountName: typedName || undefined, memo: memo.trim() || undefined,
        ...(mode === 'usdc' ? { amountUsdc: n } : { amountNgn: n }),
      })
      // What the wallet sends is exactly what the order asks for: no bridge, no extra fee.
      setGross(parseFloat(o.amountToTransfer))
      setOrder(o); setStage('review')
    } catch (e) {
      if (e instanceof RampError && e.code === 'kyc_required') {
        setKycAsked(true)
        try { void fetchKyc(payerAddress(env)).then(setKyc).catch(() => undefined) } catch { /* not signed in */ }
      }
      setError(e instanceof Error ? e.message : 'Could not prepare the payment.')
    } finally { setBusy(false); setProgress('') }
  }

  const pay = async () => {
    if (!order || payingRef.current) return
    payingRef.current = true
    setError(''); setBusy(true); setStage('paying'); setProgress('Starting the payment…')
    if (isDemoOrder(order)) {
      try {
        for (const m of ['Preparing your USDC…', 'Sending to our payout partner…', 'Waiting for the bank…']) { setProgress(m); await wait(1100) }
        const base = Date.now()
        setOrder({ ...order, phase: 'processing', updatedAt: base }); setStage('tracking')
        await wait(2800)
        setOrder(o => (o && o.id === order.id ? { ...o, phase: 'paid', paymentReference: `DEMO-${String(base).slice(-6)}`, updatedAt: Date.now() } : o))
      } finally { payingRef.current = false; setBusy(false); setProgress('') }
      return
    }
    try {
      try { sessionStorage.setItem(ACTIVE_KEY, order.id) } catch { /* ignore */ }
      const tx = await sendUsdcOnArc({
        to: order.receiveAddress, amount: formatUsdc(gross), env, notify: setProgress, source,
        sendFromPinWallet: async (to, amount) => {
          const hash = await circleTx.sendTransfer({ destinationAddress: to, amount, tokenAddress: ARC_USDC, blockchain: 'ARC' })
          if (!hash) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
          return hash
        },
      })
      useAppStore.getState().addActivity({
        type: 'sent', description: `Naira payout to ${order.accountName}${source === 'agent' ? ' (from Agent Wallet)' : ''}`, amount: gross, sign: '-',
        status: 'confirmed', counterparty: `${order.bankName} ••${order.accountLast4}`, txHash: tx || undefined,
      })
      setStage('tracking')
    } catch (e) {
      try { sessionStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ }
      const m = e instanceof Error ? e.message : 'The payment did not go through.'
      setError(/reject|denied|cancel/i.test(m) ? 'You cancelled the payment. Nothing was sent.' : m)
      setStage('review')
    } finally { payingRef.current = false; setBusy(false); setProgress('') }
  }

  const reset = () => {
    try { sessionStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ }
    setStage('form'); setOrder(null); setAmount(''); setAcct(''); setMemo(''); setError(''); setGross(0); setBankCode(''); setBankQuery('')
  }

  // ── tracking ───────────────────────────────────────────────────────────────
  if (stage === 'tracking' && order) {
    const done = order.phase === 'paid'
    const bad = order.phase === 'refunded' || order.phase === 'expired' || order.phase === 'refunding' || order.phase === 'failed'
    const steps = [
      { t: 'USDC sent from your wallet', on: true },
      { t: 'Received by our payout partner', on: order.phase !== 'awaiting_deposit' },
      { t: 'Bank account paid', on: done },
    ]
    return (
      <div>
        <Card>
          <div style={{ textAlign: 'center', padding: '8px 0 14px' }}>
            <div style={{ width: 56, height: 56, borderRadius: 28, margin: '0 auto 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: done ? 'rgba(16,185,129,0.12)' : bad ? 'rgba(239,68,68,0.10)' : 'rgba(22,119,255,0.10)' }}>
              {done ? <Check size={28} color={GREEN} /> : bad ? <AlertTriangle size={26} color={RED} /> : <Loader2 size={26} color={BLUE} style={{ animation: 'spin 1s linear infinite' }} />}
            </div>
            <div style={{ fontSize: 20, fontWeight: 700, color: TEXT }}>₦{fmt(parseFloat(order.naira), 0)}</div>
            <div style={{ fontSize: 14, color: T2, marginTop: 4 }}>{isDemoOrder(order) ? (done ? 'Demo complete. No money moved' : 'Demo in progress. No money moves') : phaseLabel(order.phase)}</div>
          </div>
          {!bad && steps.map(s => (
            <div key={s.t} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', fontSize: 14, color: s.on ? TEXT : T3 }}>
              {s.on ? <Check size={16} color={GREEN} /> : <CircleDot size={16} color={T3} />} {s.t}
            </div>
          ))}
          <div style={{ borderTop: `1px solid ${BDR}`, marginTop: 10, paddingTop: 8 }}>
            <Row k="To" v={order.accountName} />
            <Row k="Bank" v={`${order.bankName || 'Bank'} ••${order.accountLast4}`} />
            {order.paymentReference && <Row k="Bank reference" v={order.paymentReference} />}
          </div>
          {order.phase === 'expired' && <div style={{ fontSize: 13, color: T2, marginTop: 8 }}>The payment did not arrive in time, so nothing was paid out. If USDC left your wallet, it is returned automatically.</div>}
          {order.phase === 'refunded' && <div style={{ fontSize: 13, color: T2, marginTop: 8 }}>The payout could not be completed and your USDC was refunded to your wallet.</div>}
          {order.phase === 'failed' && <div style={{ fontSize: 13, color: T2, marginTop: 8 }}>The payout did not go through. If USDC left your wallet, contact support with the order number {order.id}.</div>}
        </Card>
        {isFinalPhase(order.phase) && <Button onClick={reset}>Send another payment</Button>}
      </div>
    )
  }

  // ── review / paying ────────────────────────────────────────────────────────
  if ((stage === 'review' || stage === 'paying') && order) {
    const testOrder = isDemoOrder(order)
    const short = !testOrder && balance < gross
    const expired = secondsLeft <= 0
    const tight = secondsLeft > 0 && secondsLeft < 60
    return (
      <div>
        <Card>
          <div style={label}>Review</div>
          <Row k="They receive" v={`₦${fmt(parseFloat(order.naira), 0)}`} strong />
          <Row k="To" v={order.accountName} />
          <Row k="Bank" v={`${order.bankName || 'Bank'} ••${order.accountLast4}`} />
          <div style={{ borderTop: `1px solid ${BDR}`, margin: '8px 0' }} />
          <Row k="Paid from" v={source === 'agent' ? 'Agent Wallet' : 'Main wallet'} />
          <Row k="You pay" v={`${fmt(gross, 4)} USDC`} strong />
          <div style={{ fontSize: 12, color: T3, lineHeight: 1.5 }}>The payout partner's fee is included. Rate: $1 ≈ ₦{fmt(parseFloat(order.rate), 0)}.</div>
        </Card>
        {testOrder && !demo && <div style={{ fontSize: 12, color: T3, marginBottom: 10 }}>Test mode: no real money moves.</div>}
        {short && <Err text={`You need about ${fmt(gross, 2)} USDC and have ${fmt(balance, 2)}. Add money first.`} />}
        {expired && stage === 'review' && <Err text="This quote has expired. Go back and start again for a fresh rate." />}
        {tight && stage === 'review' && <Err text="This quote is about to expire. Pay now, or go back for a fresh one." />}
        {error && <Err text={error} />}
        {stage === 'paying' && progress && <div style={{ fontSize: 14, color: T2, textAlign: 'center', marginBottom: 14 }}><Loader2 size={14} style={{ verticalAlign: -2, marginRight: 6, animation: 'spin 1s linear infinite' }} />{progress}</div>}
        <div style={{ fontSize: 12, color: T3, textAlign: 'center', marginBottom: 10 }}>{expired ? 'Quote expired' : `Quote valid for ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`}</div>
        <Button onClick={() => void pay()} disabled={busy || short || expired || stage === 'paying'}>{stage === 'paying' ? 'Paying…' : testOrder ? 'Run the test payment' : `Pay ${fmt(gross, 2)} USDC`}</Button>
        <div style={{ height: 10 }} />
        <Button ghost onClick={reset} disabled={stage === 'paying'}>Back</Button>
      </div>
    )
  }

  // ── form ───────────────────────────────────────────────────────────────────
  return (
    <div>
      {demo && (
        <div style={{ padding: '12px 14px', borderRadius: 12, background: 'rgba(22,119,255,0.08)', border: '1px solid rgba(22,119,255,0.18)', marginBottom: 14, fontSize: 13, color: T2, lineHeight: 1.55 }}>
          <b style={{ color: TEXT }}>Demo mode.</b> Everything works so you can try it, but no money moves. Real payouts switch on automatically once our payout partner is connected.
        </div>
      )}
      <KycCard address={payerAddressSafe(env)} status={kyc} freeUsdc={limits.kycFreeUsdc} onChange={setKyc} collapsed={!kycWanted && !kycOpen} onExpand={() => setKycOpen(true)} />

      <Card>
        <div style={label}>Pay from</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {([['main', 'Main wallet', mainBalance, true], ['agent', 'Agent Wallet', agentBalance, agentReady]] as const).map(([id, name, bal, ok]) => (
            <button key={id} onClick={() => ok && setSource(id)} disabled={!ok} aria-pressed={source === id}
              style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 12, fontFamily: F, cursor: ok ? 'pointer' : 'not-allowed', opacity: ok ? 1 : 0.5, border: `1px solid ${source === id ? BLUE : BDR}`, background: source === id ? 'rgba(22,119,255,0.10)' : SURF }}>
              <span style={{ display: 'block', fontSize: 12, color: T3 }}>{name}</span>
              <span style={{ display: 'block', fontSize: 16, fontWeight: 700, color: TEXT }}>{ok ? `${fmt(bal)} USDC` : 'Not set up'}</span>
            </button>
          ))}
        </div>
        {source === 'agent' && <div style={{ fontSize: 12, color: T3, marginTop: 8, lineHeight: 1.5 }}>You approve with your Agent Wallet PIN. If a payout fails, the refund goes to your main wallet.</div>}
      </Card>

      <div style={{ background: SURF2, border: `1px solid ${BDR}`, borderRadius: 14, padding: '12px 13px 10px', marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <span style={{ fontSize: 10, fontWeight: 600, color: T3, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{mode === 'ngn' ? 'They receive' : 'You send'}</span>
          <span style={{ fontSize: 11, color: T3 }}>Balance: <span style={{ color: T2, fontWeight: 600 }}>{fmt(balance)} USDC</span></span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="0" aria-label="Amount"
            style={{ flex: 1, minWidth: 0, fontSize: 28, fontWeight: 700, color: TEXT, border: 'none', outline: 'none', background: 'transparent', fontFamily: MONO, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }} />
          <button onClick={() => { setMode(mode === 'ngn' ? 'usdc' : 'ngn'); setAmount('') }} aria-label={mode === 'ngn' ? 'Naira. Tap to enter USDC instead' : 'USDC. Tap to enter naira instead'}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', background: SURF, border: `1px solid ${BDR}`, borderRadius: 100, cursor: 'pointer', fontFamily: F, flexShrink: 0 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: TEXT }}>{mode === 'ngn' ? '₦ NGN' : '$ USDC'}</span>
            <span style={{ fontSize: 9, color: T3 }}>⇄</span>
          </button>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {([25, 50, 75, 'max'] as const).map(pct => (
            <button key={pct} onClick={() => applyPct(pct)} aria-label={pct === 'max' ? 'Use the most I can send' : `Use ${pct} percent of my balance`}
              style={{ flex: 1, padding: '6px 0', border: `1px solid ${BDR}`, borderRadius: 8, background: SURF, color: pct === 'max' ? BLUE : T2, fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
              {pct === 'max' ? 'Max' : `${pct}%`}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 13, color: T2, marginTop: 10, minHeight: 20 }}>
          {quote ? (mode === 'ngn' ? <>You send about <b style={{ color: TEXT }}>{fmt(usdcNeeded, 2)} USDC</b></> : <>They receive about <b style={{ color: TEXT }}>₦{fmt(quote.amountNgn, 0)}</b></>) : null}
          {quote && <span style={{ color: T3 }}> · $1 ≈ ₦{fmt(quote.rate, 0)}</span>}
        </div>
        {quoteError && <div style={{ fontSize: 12, color: RED, marginTop: 6 }}>{quoteError}</div>}
        {outOfRange && <div style={{ fontSize: 12, color: RED, marginTop: 6 }}>{outOfRange}</div>}
        {(quote || refRate) && (
          <div style={{ fontSize: 11, color: T3, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
            <span aria-hidden style={{ width: 6, height: 6, borderRadius: 3, background: GREEN, display: 'inline-block' }} />
            Live rate: $1 ≈ ₦{fmt((quote?.rate ?? refRate?.rate) ?? 0, 2)}
            {((quote?.source ?? refRate?.source) === 'market') ? ' (market rate)' : ''}
            {' · '}updated {new Date(quote?.at ?? refRate?.at ?? Date.now()).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </div>
        )}
        <div style={{ fontSize: 11, color: T3, marginTop: 6 }}>Paying from your {source === 'agent' ? 'Agent Wallet' : 'main wallet'}. Max leaves a little USDC for network fees.</div>
      </div>

      <Card>
        <div style={label}>Pay out to</div>
        {bank ? (
          <div style={{ ...field, display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span style={{ fontWeight: 600 }}>{bank.name}</span>
            <button onClick={() => { setBankCode(''); setBankQuery('') }} style={{ border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Change</button>
          </div>
        ) : (
          <div style={{ marginBottom: 10 }}>
            <input value={bankQuery} onChange={e => setBankQuery(e.target.value)} placeholder={banks.length ? 'Type the bank name' : 'Loading banks…'} aria-label="Bank name" autoComplete="off" style={field} />
            {bankQuery.trim().length > 0 && (
              <div style={{ marginTop: 6, border: `1px solid ${BDR}`, borderRadius: 12, overflow: 'hidden', background: SURF }}>
                {bankMatches.length === 0
                  ? <div style={{ padding: '12px 14px', fontSize: 13, color: T3 }}>No bank matches that name.</div>
                  : bankMatches.map(b => (
                    <button key={b.code} onClick={() => { setBankCode(b.code); setBankQuery('') }}
                      style={{ display: 'block', width: '100%', textAlign: 'left', padding: '12px 14px', border: 'none', borderBottom: `1px solid ${BDR}`, background: 'none', color: TEXT, fontFamily: F, fontSize: 14, cursor: 'pointer' }}>{b.name}</button>
                  ))}
              </div>
            )}
          </div>
        )}
        <input value={acct} onChange={e => setAcct(e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" placeholder="Account number (10 digits)" aria-label="Account number" style={field} />
        <div style={{ fontSize: 13, marginTop: 8, minHeight: 20, color: holderState === 'bad' ? RED : holderState === 'ok' ? GREEN : T3 }}>
          {holderState === 'checking' && 'Checking account…'}
          {holderState === 'ok' && <><Check size={13} style={{ verticalAlign: -2 }} /> {holder}</>}
          {holderState === 'bad' && holderError}
        </div>
        {holderState === 'manual' && (
          <input value={typedName} onChange={e => setTypedName(e.target.value)} placeholder="Account holder name" aria-label="Account holder name" style={{ ...field, marginTop: 6 }} />
        )}
        <input value={memo} onChange={e => setMemo(e.target.value.slice(0, 40))} placeholder="Note for the receiver (optional)" aria-label="Note" style={{ ...field, marginTop: 10 }} />
      </Card>

      {error && !(kycBlocked && /identity check/i.test(error)) && <Err text={error} />}
      {busy && progress && <div style={{ fontSize: 14, color: T2, textAlign: 'center', marginBottom: 12 }}>{progress}</div>}
      <Button onClick={() => void review()} disabled={!canReview}>{busy ? 'Preparing…' : demo ? 'Review payment (demo)' : 'Review payment'}</Button>

      {history.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <div style={label}>Recent bank payments</div>
          {history.slice(0, 5).map(h => (
            <button key={h.id} onClick={() => { setOrder(h); setStage('tracking') }}
              style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, textAlign: 'left', padding: '12px 14px', marginBottom: 8, borderRadius: 12, border: `1px solid ${BDR}`, background: SURF, cursor: 'pointer', fontFamily: F }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.accountName}</span>
                <span style={{ display: 'block', fontSize: 12, color: T3 }}>{phaseLabel(h.phase)}</span>
              </span>
              <span style={{ fontSize: 14, fontWeight: 600, color: TEXT, flexShrink: 0 }}>₦{fmt(parseFloat(h.naira), 0)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
