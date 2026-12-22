/**
 * SendToBank - spend USDC, the receiver gets naira in the Nigerian bank account of their choice.
 * The payout partner (Proxim) pays the bank; NAN sends the exact USDC on Arc to the partner's deposit
 * address and tracks the order until the bank has been paid.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { AlertTriangle, Check, CircleDot, Download, Loader2, Share2 } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import {
  createRampOrder, fetchBanks, fetchQuote, fetchRampOrder, fetchRampOrders, fetchRampStatus, isFinalPhase,
  phaseLabel, verifyAccount, type Bank, type RampOrder, type RampQuote, type RampStatus,
} from '../../lib/naira-ramp'
import { ARC_USDC, formatUsdc, payerAddress, sendUsdcOnArc } from '../../lib/ramp-fund'
import { loadRecents, saveRecent, spaced, type BankRecent } from '../../lib/bank-recents'
import { useGoBack } from '../../hooks/useGoBack'
import { HistoryPage } from './HistoryPage'
import { HeroButton, PageShell } from '../ui/PageShell'
import { RecipientStep } from './RecipientStep'
import { BankLogo } from './BankLogo'
import { useBankLogos } from '../../lib/bank-logos'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import { runAgentSwap, type WagmiEnv } from '../../lib/agent-exec'
import { usePortfolioBalances } from '../../hooks/usePortfolioBalances'
import { useProximAccounts } from '../../hooks/useProximAccounts'
import { downloadReceipt, shareReceipt, type ReceiptData } from '../../lib/receipt'
import { Btn, Card, Err, field, label } from '../cards/ui'
import { TokenLogo } from '../ui/TokenLogo'
import { currencyFlag, useFxRate } from '../../lib/display-currency'
import { currencySymbol } from '../home/shared'

const F = "'DM Sans', -apple-system, sans-serif"
const SURF = 'var(--nan-surface)', SURF2 = 'var(--nan-surface2)', BDR = 'var(--nan-bdr)', BLUE = 'var(--nan-blue)'
const TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
const RED = '#EF4444', GREEN = '#10B981'
const ACTIVE_KEY = 'nan_ramp_active'

const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
/** One line of "Your balances": what is held, and (when it cannot pay yet) how to turn it into USDC. */
function HoldRow({ icon, title, sub, right, active, action, onAction }: { icon: ReactNode; title: string; sub: string; right: string; active?: boolean; action?: string; onAction?: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', marginBottom: 8, borderRadius: 14, border: `1px solid ${active ? BLUE : BDR}`, background: active ? 'rgba(22,119,255,0.08)' : SURF }}>
      {icon}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: TEXT }}>{title}</span>
        <span style={{ display: 'block', fontSize: 12, color: active ? BLUE : T3 }}>{sub}</span>
      </span>
      <span style={{ textAlign: 'right', flexShrink: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: TEXT, whiteSpace: 'nowrap' }}>{right}</span>
        {action && onAction && <button onClick={onAction} style={{ border: 'none', background: 'none', padding: 0, marginTop: 2, color: BLUE, fontFamily: F, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{action}</button>}
      </span>
    </div>
  )
}
function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', fontSize: 14 }}><span style={{ color: T2 }}>{k}</span><span style={{ color: TEXT, fontWeight: strong ? 700 : 500, textAlign: 'right' }}>{v}</span></div>
}
/** The receipt for a paid transfer: what they received, who, which bank, what it cost, and the references. */
function receiptOf(o: RampOrder): ReceiptData {
  const ngn = parseFloat(o.naira) || 0
  const usdc = parseFloat(o.amountUsdc) || 0
  const rate = parseFloat(o.rate) || (usdc ? ngn / usdc : 0)
  const when = o.updatedAt || o.createdAt
  return {
    amount: `₦${fmt(ngn, 2)}`, sign: '', token: 'NGN', status: 'completed', timestamp: when, id: o.id,
    description: `Sent to ${o.accountName} · ${o.bankName || 'Bank'}`,
    rows: [
      { label: 'Date', value: new Date(when).toLocaleString('en', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) },
      { label: 'Recipient', value: o.accountName },
      { label: 'Bank', value: `${o.bankName || 'Bank'} ••${o.accountLast4}` },
      { label: 'You paid', value: `${fmt(usdc, 2)} USDC` },
      ...(rate ? [{ label: 'Rate', value: `$1 ≈ ₦${fmt(rate, 0)}` }] : []),
      ...(o.paymentReference ? [{ label: 'Bank reference', value: o.paymentReference, mono: true }] : []),
      { label: 'NAN reference', value: `NAN-${o.id.slice(-6).toUpperCase()}`, mono: true },
    ],
  }
}

/** Demo and Proxim test orders never touch a wallet: they only play the steps. */
const isDemoOrder = (o: RampOrder | null) => !!o && (o.id.startsWith('demo_') || o.sandbox === true)
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

type Stage = 'recipient' | 'amount' | 'history' | 'review' | 'paying' | 'tracking'
type Mode = 'usdc' | 'ngn'

export function SendToBank() {
  const { address, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address, chainId, connector, switchChainAsync }), [address, chainId, connector, switchChainAsync])
  // What the person holds. Only USDC on Arc can pay a bank today; everything else is listed with how to turn it into USDC.
  const payer = (() => { try { return payerAddress(env) } catch { return '' } })()
  const portfolio = usePortfolioBalances((payer || undefined) as `0x${string}` | undefined)
  const prox = useProximAccounts(payer)
  const storeBalance = parseFloat(String(useAppStore(s => s.mainWalletBalance) ?? '0')) || 0
  const arcUsdc = parseFloat(portfolio.byToken.USDC.quantity)
  const balance = Number.isFinite(arcUsdc) && (arcUsdc > 0 || storeBalance === 0) ? arcUsdc : storeBalance
  const arcEurc = parseFloat(portfolio.byToken.EURC.quantity) || 0
  const otherChainsUsd = parseFloat(portfolio.nonArcTotalUsd) || 0
  const logoOf = useBankLogos()
  const [tick, setTick] = useState(0)
  const circleTx = useCircleTransaction()
  const goBack = useGoBack('cashout')
  const [recents, setRecents] = useState<BankRecent[]>(loadRecents)
  const [pickedName, setPickedName] = useState('')

  const [limits, setLimits] = useState<RampStatus>({ configured: false, minNgn: 500, maxUsdc: 50_000 })
  const [banks, setBanks] = useState<Bank[]>([])
  const [stage, setStage] = useState<Stage>('recipient')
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
  const payingRef = useRef(false)

  // Without a payout partner the whole flow still runs, as a demo. No wallet is touched and no money moves.
  const demo = !limits.configured
  const bank = banks.find(b => b.code === bankCode)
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

  // Keep the rate live: look again every 30 seconds while this screen is open and visible
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') setTick(t => t + 1) }, 30_000)
    return () => clearInterval(id)
  }, [])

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

  // Ready-made amounts, like the other money screens. The person can still type any amount.
  const presets = mode === 'ngn' ? [1000, 5000, 10000, 20000, 50000] : [1, 5, 10, 25, 50]
  // The most that can be sent now, in the unit being typed. Arc gas is paid in USDC, so a small cushion is kept.
  const maxSpend = Math.floor(Math.max(0, balance - 0.05) * 100) / 100
  const short = !!quote && !demo && quote.amountUsdc > balance
  // Not enough USDC but enough EURC: swap just the gap (plus a little for price movement) and carry on.
  const eurPerUsd = useFxRate('EUR')
  const usdPerEurc = eurPerUsd ? 1 / eurPerUsd : 0
  const shortfall = short && quote ? Math.max(0, quote.amountUsdc * 1.01 + 0.05 - balance) : 0
  const eurcNeeded = usdPerEurc ? Math.ceil((shortfall / usdPerEurc) * 1.03 * 100) / 100 : 0
  const canConvert = short && eurcNeeded > 0 && eurcNeeded <= arcEurc
  const outOfRange = quote ? (quote.amountNgn < limits.minNgn ? `The smallest payout is ₦${limits.minNgn.toLocaleString('en')}.` : quote.amountUsdc > limits.maxUsdc ? `The largest single payout is ${limits.maxUsdc.toLocaleString('en')} USDC.` : '') : ''
  const nameOk = holderState === 'ok' || (holderState === 'manual' && typedName.trim().length >= 3)
  const canReview = !!quote && !outOfRange && (!short || canConvert) && !!bank && /^\d{10}$/.test(acct) && nameOk && !busy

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
      if (canConvert) {
        setProgress(`Swapping about ${fmt(eurcNeeded)} EURC to USDC…`)
        await runAgentSwap({ fromToken: 'EURC', toToken: 'USDC', amount: eurcNeeded.toFixed(2) }, env, setProgress)
        setProgress('Updating your balance…')
        portfolio.refetch()
        setTimeout(() => portfolio.refetch(), 4000)
        await wait(2500)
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
      setRecents(saveRecent({ name: o.accountName, bankCode, bankName: bank?.name ?? '', account: acct }))
      setOrder(o); setStage('review')
    } catch (e) {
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
        to: order.receiveAddress, amount: formatUsdc(gross), env, notify: setProgress, source: 'main',
        sendFromPinWallet: async (to, amount) => {
          const hash = await circleTx.sendTransfer({ destinationAddress: to, amount, tokenAddress: ARC_USDC, blockchain: 'ARC' })
          if (!hash) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
          return hash
        },
      })
      useAppStore.getState().addActivity({
        type: 'sent', description: `Naira payout to ${order.accountName}`, amount: gross, sign: '-',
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
    setStage('recipient'); setOrder(null); setAmount(''); setAcct(''); setMemo(''); setError(''); setGross(0); setBankCode(''); setPickedName('')
  }

  // ── tracking ───────────────────────────────────────────────────────────────
  const frame = (title: string, onBack: () => void, node: ReactNode, action?: ReactNode) => (
    <PageShell title={title} onBack={onBack} action={action} hideInnerTitle>{node}</PageShell>
  )

  if (stage === 'tracking' && order) {
    const done = order.phase === 'paid'
    const bad = order.phase === 'refunded' || order.phase === 'expired' || order.phase === 'refunding' || order.phase === 'failed'
    const steps = [
      { t: 'USDC sent from your wallet', on: true },
      { t: 'Received by our payout partner', on: order.phase !== 'awaiting_deposit' },
      { t: 'Bank account paid', on: done },
    ]
    return frame('Transfer status', reset, (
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
          {order.phase === 'failed' && <div style={{ fontSize: 13, color: T2, marginTop: 8 }}>Order number {order.id}</div>}
        </Card>
        {done && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
            <Btn ghost onClick={() => void shareReceipt(receiptOf(order))}><Share2 size={16} /> Share receipt</Btn>
            <Btn ghost onClick={() => void downloadReceipt(receiptOf(order))}><Download size={16} /> Download</Btn>
          </div>
        )}
        {isFinalPhase(order.phase) && <Btn onClick={reset}>Send another payment</Btn>}
      </div>
    ))
  }

  // ── review / paying ────────────────────────────────────────────────────────
  if ((stage === 'review' || stage === 'paying') && order) {
    const testOrder = isDemoOrder(order)
    const short = !testOrder && balance < gross
    const expired = secondsLeft <= 0
    return frame('Review payment', () => { if (stage !== 'paying') reset() }, (
      <div>
        <Card>
          <div style={label}>Review</div>
          <Row k="They receive" v={`₦${fmt(parseFloat(order.naira), 0)}`} strong />
          <Row k="To" v={order.accountName} />
          <Row k="Bank" v={`${order.bankName || 'Bank'} ••${order.accountLast4}`} />
          <div style={{ borderTop: `1px solid ${BDR}`, margin: '8px 0' }} />
          <Row k="Paid from" v="USDC in your wallet" />
          <Row k="You pay" v={`${fmt(gross, 4)} USDC`} strong />
        </Card>
        {testOrder && !demo && <div style={{ fontSize: 12, color: T3, marginBottom: 10 }}>Test mode</div>}
        {short && <Err text={`You need about ${fmt(gross, 2)} USDC and have ${fmt(balance, 2)}. Add money first.`} />}
        {expired && stage === 'review' && <Err text="This quote has expired. Go back and start again." />}
        {error && <Err text={error} />}
        {stage === 'paying' && progress && <div style={{ fontSize: 14, color: T2, textAlign: 'center', marginBottom: 14 }}><Loader2 size={14} style={{ verticalAlign: -2, marginRight: 6, animation: 'spin 1s linear infinite' }} />{progress}</div>}
        <div style={{ fontSize: 12, color: T3, textAlign: 'center', marginBottom: 10 }}>{expired ? 'Quote expired' : `Valid for ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`}</div>
        <Btn onClick={() => void pay()} disabled={busy || short || expired || stage === 'paying'}>{stage === 'paying' ? 'Paying…' : testOrder ? 'Run the test payment' : `Pay ${fmt(gross, 2)} USDC`}</Btn>
        <div style={{ height: 10 }} />
        <Btn ghost onClick={reset} disabled={stage === 'paying'}>Back</Btn>
      </div>
    ))
  }

  // ── history ────────────────────────────────────────────────────────────────
  if (stage === 'history') {
    return frame('Transfer history', () => setStage('recipient'), <HistoryPage orders={history} onOpen={o => { setOrder(o); setStage('tracking') }} />)
  }

  // ── recipient and amount ───────────────────────────────────────────────────
  const nameShown = holder ?? (typedName.trim() || pickedName)
  const canNext = !!bank && /^\d{10}$/.test(acct) && nameOk
  return frame(stage === 'amount' ? 'Amount' : 'Transfer to bank', () => (stage === 'amount' ? setStage('recipient') : goBack()), (
    <div>
      {stage === 'recipient' ? (
        <RecipientStep
          banks={banks} acct={acct} setAcct={v => { setAcct(v); setPickedName('') }} bankCode={bankCode} setBankCode={setBankCode}
          holder={holder} holderState={holderState} holderError={holderError} typedName={typedName} setTypedName={setTypedName}
          canNext={canNext} onNext={() => setStage('amount')}
          recents={recents} onPickRecent={r => { setBankCode(r.bankCode); setAcct(r.account); setPickedName(r.name); setStage('amount') }}
        />
      ) : (
        <>
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              {bank && <BankLogo name={bank.name} src={logoOf(bank)} size={40} />}
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 700, color: TEXT, textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameShown || 'Recipient'}</span>
                <span style={{ display: 'block', fontSize: 13, color: T2, marginTop: 2 }}>{spaced(acct)} | {bank?.name ?? ''}</span>
              </span>
              <button onClick={() => setStage('recipient')} style={{ border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 14, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>Change</button>
            </div>
          </Card>
          {holderState === 'manual' && <input value={typedName} onChange={e => setTypedName(e.target.value)} placeholder="Account holder name" aria-label="Account holder name" style={{ ...field, marginBottom: 14 }} />}

      <Card>
        <div style={label}>Your balances</div>
        <HoldRow icon={<TokenLogo symbol="USDC" size={36} />} title="USDC · Arc wallet" sub="Paying from this" right={`${fmt(balance)} USDC`} active />
        {arcEurc > 0 && <HoldRow icon={<TokenLogo symbol="EURC" size={36} />} title="EURC · Arc wallet" sub={canConvert ? 'Used automatically for this payment' : 'Swapped to USDC when needed'} right={`${fmt(arcEurc)} EURC`} action="Swap" onAction={() => useAppStore.getState().setActiveView('trade')} />}
        {otherChainsUsd >= 0.01 && <HoldRow icon={<TokenLogo symbol="USDT" size={36} />} title="Other networks" sub="Move it to Arc to send it" right={`$${fmt(otherChainsUsd)}`} action="Move" onAction={() => useAppStore.getState().setActiveView('trade')} />}
        {Object.entries(prox.held).filter(([, v]) => v > 0).map(([code, v]) => (
          <HoldRow key={code} icon={<span aria-hidden style={{ width: 36, height: 36, borderRadius: 18, background: SURF2, border: `1px solid ${BDR}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20 }}>{currencyFlag(code)}</span>} title={`${code} bank account`} sub="Bank balance. Can't be sent from here yet" right={`${currencySymbol(code) || `${code} `}${fmt(v)}`} />
        ))}
        {short && canConvert && <div style={{ fontSize: 13, color: BLUE, marginTop: 10 }}>You are short of USDC for this payment, so about {fmt(eurcNeeded)} EURC will be swapped to USDC first. You approve the swap, then the payment.</div>}
        {short && !canConvert && <div style={{ fontSize: 13, color: RED, marginTop: 10 }}>You need about {fmt(quote?.amountUsdc ?? 0)} USDC on Arc for this payment and have {fmt(balance)}{arcEurc > 0 ? `, and your EURC (${fmt(arcEurc)}) is not enough to cover the rest` : ''}. Add USDC or lower the amount.</div>}
      </Card>

      <Card>
        <div style={label}>{mode === 'ngn' ? 'They receive (naira)' : 'You send (USDC)'}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="0" aria-label="Amount"
            style={{ ...field, flex: 1, minWidth: 0, marginBottom: 0, fontSize: 26, fontWeight: 700, minHeight: 56 }} />
          <button onClick={() => { setMode(mode === 'ngn' ? 'usdc' : 'ngn'); setAmount('') }} aria-label={mode === 'ngn' ? 'Naira. Tap to enter USDC instead' : 'USDC. Tap to enter naira instead'}
            style={{ display: 'flex', alignItems: 'center', gap: 6, height: 40, padding: '0 14px', background: SURF2, border: `1px solid ${BDR}`, borderRadius: 999, cursor: 'pointer', fontFamily: F, flexShrink: 0 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: TEXT }}>{mode === 'ngn' ? '₦ NGN' : '$ USDC'}</span>
            <span style={{ fontSize: 11, color: T3 }}>⇄</span>
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          {presets.map(p => (
            <button key={p} onClick={() => setAmount(String(p))}
              style={{ height: 34, padding: '0 12px', borderRadius: 999, border: `1px solid ${BDR}`, background: SURF2, color: T2, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
              {mode === 'ngn' ? `₦${fmt(p, 0)}` : `$${p}`}
            </button>
          ))}
        </div>
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${BDR}`, fontSize: 14, color: T2, minHeight: 20 }}>
          {quote ? (mode === 'ngn' ? <>You send about <b style={{ color: TEXT }}>{fmt(usdcNeeded, 2)} USDC</b></> : <>They receive about <b style={{ color: TEXT }}>₦{fmt(quote.amountNgn, 0)}</b></>) : <span style={{ color: T3 }}>Enter an amount to see the cost</span>}
          {quote && <div style={{ fontSize: 12, color: T3, marginTop: 4 }}>At today&apos;s rate: $1 ≈ ₦{fmt(quote.rate, 0)}</div>}
          {balance > 0 && <div style={{ fontSize: 12, color: T3, marginTop: 4 }}>Most you can send now: {fmt(maxSpend)} USDC</div>}
        </div>
        {quoteError && <div style={{ fontSize: 12, color: RED, marginTop: 6 }}>{quoteError}</div>}
        {outOfRange && <div style={{ fontSize: 12, color: RED, marginTop: 6 }}>{outOfRange}</div>}
      </Card>

          <input value={memo} onChange={e => setMemo(e.target.value.slice(0, 40))} placeholder="Note for the receiver (optional)" aria-label="Note" style={{ ...field, marginBottom: 14 }} />

          {error && <Err text={error} />}
          {busy && progress && <div style={{ fontSize: 14, color: T2, textAlign: 'center', marginBottom: 12 }}>{progress}</div>}
          <Btn onClick={() => void review()} disabled={!canReview}>{busy ? 'Preparing…' : demo ? 'Review payment (demo)' : canConvert ? 'Swap EURC and review payment' : 'Review payment'}</Btn>
        </>
      )}
    </div>
  ), stage === 'recipient' ? <HeroButton onClick={() => { loadHistory(); setStage('history') }}>History</HeroButton> : undefined)
}
