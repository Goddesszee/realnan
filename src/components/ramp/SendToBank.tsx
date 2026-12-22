/**
 * SendToBank - spend USDC, the receiver gets naira in the Nigerian bank account of their choice.
 * The payout partner (Proxim) pays the bank; NAN sends the exact USDC on Arc to the partner's deposit
 * address and tracks the order until the bank has been paid.
 */
import { toast } from 'sonner'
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
import { downloadReceipt, shareReceipt, type ReceiptData } from '../../lib/receipt'
import { Btn, Card, Err, field, label } from '../cards/ui'
import { PinInput, PIN_LENGTH } from '../cards/PinInput'
import { useProximAccounts } from '../../hooks/useProximAccounts'
import { callCustomer, CustomerError, getToken, payBankFromBalance } from '../../lib/proxim-customer'
import { useFxRate } from '../../lib/display-currency'

const F = "'DM Sans', -apple-system, sans-serif"
const SURF2 = 'var(--nan-surface2)', BDR = 'var(--nan-bdr)', BLUE = 'var(--nan-blue)'
const TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
const RED = '#EF4444', GREEN = '#10B981'
const ACTIVE_KEY = 'nan_ramp_active'

const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', fontSize: 14 }}><span style={{ color: T2 }}>{k}</span><span style={{ color: TEXT, fontWeight: strong ? 700 : 500, textAlign: 'right' }}>{v}</span></div>
}
/** A random reference for one payment attempt. Retrying the same attempt can never pay twice. */
const newAttemptId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('')

/** True for the public-network throttling errors that say nothing about whether the payment itself worked. */
function isNetworkBusy(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e)
  return /rate limit|exceeds defined limit|too many requests|HTTP request failed|rpc\./i.test(m)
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
  const portfolio = usePortfolioBalances((payer || undefined))
  const storeBalance = parseFloat(String(useAppStore(s => s.mainWalletBalance) ?? '0')) || 0
  const arcUsdc = parseFloat(portfolio.byToken.USDC.quantity)
  const prox = useProximAccounts(payer)
  const hasNan = !!payer && !!getToken(payer)
  const nanBalance = hasNan ? (prox.balanceUsd ?? 0) : 0
  const balanceRef = useRef(0)
  const balance = Number.isFinite(arcUsdc) && (arcUsdc > 0 || storeBalance === 0) ? arcUsdc : storeBalance
  const arcEurc = parseFloat(portfolio.byToken.EURC.quantity) || 0
  balanceRef.current = balance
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
  // Where this payment comes from: the NAN balance (PIN, no wallet approval) or the wallet on Arc.
  const [source, setSource] = useState<'nan' | 'wallet'>('wallet')
  const [pin, setPin] = useState('')
  const attemptRef = useRef('')
  // One reference for moving USDC from the NAN balance to the wallet. Kept across retries so a retried tap can never move it twice.
  const topUpAttemptRef = useRef('')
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
  // The NAN balance pays first when it covers the payment (PIN only). Otherwise the wallet on Arc is used.
  const nanCovers = !!quote && !demo && nanBalance >= quote.amountUsdc * 1.02 + 0.05
  const walletShort = !!quote && !demo && !nanCovers && quote.amountUsdc > balance
  // Neither balance covers it alone, but together they do: the missing USDC is moved from the NAN balance to the wallet first (PIN), then the wallet pays.
  const combinedGap = quote ? Math.max(0.5, Math.ceil((quote.amountUsdc * 1.005 - balance + 0.02) * 100) / 100) : 0
  const combined = walletShort && hasNan && nanBalance >= combinedGap + 0.05
  const short = walletShort && !combined
  // Not enough USDC but enough EURC: swap just the gap (plus a little for price movement) and carry on.
  const eurPerUsd = useFxRate('EUR')
  const usdPerEurc = eurPerUsd ? 1 / eurPerUsd : 0
  const shortfall = short && quote ? Math.max(0, quote.amountUsdc * 1.01 + 0.05 - balance) : 0
  const eurcNeeded = usdPerEurc ? Math.ceil((shortfall / usdPerEurc) * 1.03 * 100) / 100 : 0
  const canConvert = short && eurcNeeded > 0 && eurcNeeded <= arcEurc
  // One number for the person: everything here that can pay, without naming tokens or networks.
  const ngnPerUsd = useFxRate('NGN')
  // Everything that can pay, added together: the wallet's USDC and EURC plus the USDC held in the NAN balance.
  const spendable = balance + arcEurc * usdPerEurc + nanBalance
  // On the review screen: USDC that must come from the NAN balance first because the wallet alone cannot fund this order.
  const inReview = (stage === 'review' || stage === 'paying') && !!order && !isDemoOrder(order) && source === 'wallet'
  const topUpNeed = inReview && balance < gross ? Math.max(0.5, Math.ceil((gross - balance + 0.01) * 100) / 100) : 0
  const topUpOk = topUpNeed > 0 && hasNan && nanBalance >= topUpNeed + 0.05
  // Wallet USDC is not enough but wallet EURC is: the conversion happens inside the same tap that pays, not before the review.
  const swapGap = inReview && balance < gross && !topUpOk ? Math.max(0, gross * 1.01 + 0.05 - balance) : 0
  const eurcForSwap = usdPerEurc && swapGap > 0 ? Math.ceil((swapGap / usdPerEurc) * 1.03 * 100) / 100 : 0
  const swapOk = eurcForSwap > 0 && eurcForSwap <= arcEurc
  const maxNgn = quote ? Math.floor(limits.maxUsdc * quote.rate) : 0
  const outOfRange = quote
    ? quote.amountNgn < limits.minNgn
      ? (mode === 'ngn' ? `The smallest amount you can send is ₦${limits.minNgn.toLocaleString('en')}.` : `The smallest amount you can send is about $${fmt(limits.minNgn / quote.rate, 2)}.`)
      : quote.amountUsdc > limits.maxUsdc
        ? (mode === 'ngn' ? `The most you can send at once is ₦${maxNgn.toLocaleString('en')}.` : `The most you can send at once is $${limits.maxUsdc.toLocaleString('en')}.`)
        : ''
    : ''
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
      if (nanCovers && quote) {
        // Paid from the NAN balance: nothing to create or sign yet. The payment is made once the PIN is entered.
        const now = Date.now()
        attemptRef.current = newAttemptId()
        setPin(''); setSource('nan')
        setOrder({
          id: `nan_${now}`, address: '', status: 'preview', phase: 'awaiting_deposit', network: 'arc',
          receiveAddress: '', validUntil: new Date(now + 15 * 60_000).toISOString(),
          amountToTransfer: quote.amountUsdc.toFixed(6), amountUsdc: quote.amountUsdc.toFixed(6),
          naira: String(quote.amountNgn), rate: String(quote.rate), institution: bankCode,
          bankName: bank?.name ?? '', accountLast4: acct.slice(-4), accountName: (holder || typedName || 'Account holder').trim(),
          paymentReference: null, sandbox: false, createdAt: now, updatedAt: now,
        })
        setGross(quote.amountUsdc)
        setRecents(saveRecent({ name: (holder || typedName).trim(), bankCode, bankName: bank?.name ?? '', account: acct }))
        setStage('review')
        return
      }
      setSource('wallet')
      if (combined) { topUpAttemptRef.current = topUpAttemptRef.current || newAttemptId(); setPin('') }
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
      setError(isNetworkBusy(e) ? 'The network is busy right now. Please try again in a minute.' : e instanceof Error ? e.message : 'Could not prepare the payment.')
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
    if (source === 'nan') {
      try {
        const o = await payBankFromBalance<RampOrder>(payerAddress(env), {
          institution: bankCode, accountIdentifier: acct, bankName: bank?.name ?? '', accountName: typedName || undefined, memo: memo.trim() || undefined,
          amountNgn: Math.round(parseFloat(order.naira)), pin, attemptId: attemptRef.current,
        })
        try { sessionStorage.setItem(ACTIVE_KEY, o.id) } catch { /* ignore */ }
        useAppStore.getState().addActivity({
          type: 'sent', description: `Naira payout to ${o.accountName}`, amount: parseFloat(o.amountUsdc) || gross, sign: '-',
          status: 'confirmed', counterparty: `${o.bankName} ••${o.accountLast4}`,
        })
        setPin(''); prox.reload()
        setOrder(o); setStage('tracking')
      } catch (e) {
        setPin('')
        // A reply from the server (wrong PIN, empty balance, limits) means nothing was paid: the next try gets a fresh reference.
        // No reply or a timeout keeps the same one, so a retry can never pay twice.
        if (e instanceof CustomerError && e.code && !/timeout|unreachable/i.test(e.code)) attemptRef.current = newAttemptId()
        const m = e instanceof Error ? e.message : 'The payment did not go through.'
        setError(m); setStage('review')
      } finally { payingRef.current = false; setBusy(false); setProgress('') }
      return
    }
    try {
      try { sessionStorage.setItem(ACTIVE_KEY, order.id) } catch { /* ignore */ }
      if (topUpNeed > 0) {
        // Not enough USDC in the wallet alone: move exactly the missing amount from the NAN balance first, and only pay once it has arrived.
        if (!topUpOk) throw new Error('Your balance is not enough for this payment.')
        setProgress('Moving USDC from your NAN balance…')
        const me = payerAddress(env)
        try {
          await callCustomer(me, 'net-withdraw', { chain: 'Arc', destinationAddress: me, amountUsdc: topUpNeed.toFixed(2), pin, attemptId: topUpAttemptRef.current || (topUpAttemptRef.current = newAttemptId()) })
        } catch (e) {
          // A reply from the server means nothing moved: the next try gets a fresh reference.
          if (e instanceof CustomerError && e.code && !/timeout|unreachable/i.test(e.code)) topUpAttemptRef.current = ''
          try { sessionStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ }
          setPin(''); setError(e instanceof Error ? e.message : 'We could not move your NAN balance. Nothing was sent.'); setStage('review')
          return
        }
        setProgress('Waiting for your USDC to arrive…')
        let arrived = false
        for (let i = 0; i < 20 && !arrived; i++) {
          await wait(3000)
          portfolio.refetch()
          await wait(1200)
          arrived = balanceRef.current >= gross - 0.000001
        }
        if (!arrived) {
          try { sessionStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ }
          setPin('')
          setError('Your USDC is still on its way to your wallet. Nothing was sent to the bank. Wait a minute, then try again.')
          setStage('review')
          return
        }
        topUpAttemptRef.current = ''
        prox.reload()
      } else if (swapOk) {
        setProgress('Converting part of your balance…')
        let swapError: unknown = null
        try { await runAgentSwap({ fromToken: 'EURC', toToken: 'USDC', amount: eurcForSwap.toFixed(2) }, env, setProgress) } catch (e) { swapError = e }
        // The network can throttle the confirmation check after a swap was already sent, so an error is not proof it failed: read the balance.
        setProgress('Updating your balance…')
        let arrived = false
        for (let i = 0; i < 10 && !arrived; i++) {
          await wait(i === 0 && !swapError ? 2500 : 3000)
          portfolio.refetch()
          await wait(1200)
          arrived = balanceRef.current >= gross - 0.000001
        }
        if (!arrived) {
          try { sessionStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ }
          setError(isNetworkBusy(swapError)
            ? 'The network is busy right now. If your balance changed, wait a minute and try again.'
            : swapError instanceof Error ? swapError.message : 'We could not convert your balance. Nothing was sent to the bank.')
          setStage('review')
          return
        }
      }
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
      // A throttled network check can fire after the USDC was already sent. Do not offer a second payment: follow the order instead.
      if (isNetworkBusy(e)) {
        toast.message('The network was busy, so we could not confirm the send. We are checking with the payout partner. Do not pay again.')
        setStage('tracking')
        return
      }
      try { sessionStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ }
      const m = e instanceof Error ? e.message : 'The payment did not go through.'
      setError(/reject|denied|cancel/i.test(m) ? 'You cancelled the payment. Nothing was sent.' : m)
      setStage('review')
    } finally { payingRef.current = false; setBusy(false); setProgress('') }
  }

  const reset = () => {
    try { sessionStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ }
    setStage('recipient'); setOrder(null); setAmount(''); setAcct(''); setMemo(''); setError(''); setGross(0); setBankCode(''); setPickedName(''); setSource('wallet'); setPin(''); topUpAttemptRef.current = ''
  }

  // ── tracking ───────────────────────────────────────────────────────────────
  const frame = (title: string, onBack: () => void, node: ReactNode, action?: ReactNode) => (
    <PageShell title={title} onBack={onBack} action={action} hideInnerTitle>{node}</PageShell>
  )

  if (stage === 'tracking' && order) {
    const done = order.phase === 'paid'
    const bad = order.phase === 'refunded' || order.phase === 'expired' || order.phase === 'refunding' || order.phase === 'failed'
    const steps = [
      { t: order.receiveAddress ? 'USDC sent from your wallet' : 'Taken from your NAN balance', on: true },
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
    const short = !testOrder && (source === 'nan' ? nanBalance < gross : balance < gross && !topUpOk && !swapOk)
    const needsPin = source === 'nan' || topUpOk
    const expired = source === 'wallet' && secondsLeft <= 0
    return frame('Review payment', () => { if (stage !== 'paying') reset() }, (
      <div>
        <Card>
          <div style={label}>Review</div>
          <Row k="They receive" v={`₦${fmt(parseFloat(order.naira), 0)}`} strong />
          <Row k="To" v={order.accountName} />
          <Row k="Bank" v={`${order.bankName || 'Bank'} ••${order.accountLast4}`} />
          <div style={{ borderTop: `1px solid ${BDR}`, margin: '8px 0' }} />
          <Row k="Paid from" v={source === 'nan' ? 'Your NAN balance' : topUpOk ? 'Your wallet and NAN balance' : swapOk ? 'Your wallet (EURC converted automatically)' : 'USDC in your wallet'} />
          <Row k="You pay" v={source === 'nan' ? `about ${fmt(gross, 2)} USDC` : `${fmt(gross, 4)} USDC`} strong />
        </Card>
        {swapOk && source === 'wallet' && stage === 'review' && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>We will convert about {fmt(eurcForSwap, 2)} EURC to USDC for you, then send the payment.</div>}
        {topUpOk && source === 'wallet' && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>Your wallet has {fmt(balance, 2)} USDC. We will first move {fmt(topUpNeed, 2)} USDC from your NAN balance to your wallet, then send the payment.</div>}
        {needsPin && stage === 'review' && <Card><PinInput value={pin} onChange={setPin} label="Enter your PIN to pay" autoFocus /></Card>}
        {testOrder && !demo && <div style={{ fontSize: 12, color: T3, marginBottom: 10 }}>Test mode</div>}
        {short && stage === 'review' && <Err text={`You need about ${fmt(gross, 2)} USDC and have ${fmt(source === 'nan' ? nanBalance : balance, 2)}. Add money first.`} />}
        {expired && stage === 'review' && <Err text="This quote has expired. Go back and start again." />}
        {error && <Err text={error} />}
        {stage === 'paying' && progress && <div style={{ fontSize: 14, color: T2, textAlign: 'center', marginBottom: 14 }}><Loader2 size={14} style={{ verticalAlign: -2, marginRight: 6, animation: 'spin 1s linear infinite' }} />{progress}</div>}
        {source === 'wallet' && <div style={{ fontSize: 12, color: T3, textAlign: 'center', marginBottom: 10 }}>{expired ? 'Quote expired' : `Valid for ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`}</div>}
        <Btn onClick={() => void pay()} disabled={busy || short || expired || stage === 'paying' || (needsPin && pin.length !== PIN_LENGTH)}>{stage === 'paying' ? 'Paying…' : testOrder ? 'Run the test payment' : source === 'nan' ? `Pay ₦${fmt(parseFloat(order.naira), 0)}` : `Pay ${fmt(gross, 2)} USDC`}</Btn>
        <div style={{ height: 10 }} />
        <Btn ghost onClick={reset} disabled={stage === 'paying'}>Back</Btn>
      </div>
    ))
  }

  // ── history ────────────────────────────────────────────────────────────────
  if (stage === 'history') {
    return frame('Transfer history', () => setStage('recipient'), <HistoryPage orders={history} onOpen={o => { setOrder(o); setStage('tracking'); try { void fetchRampOrder(o.id, payerAddress(env)).then(setOrder).catch(() => undefined) } catch { /* not signed in */ } }} />)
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
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <div style={label}>{mode === 'ngn' ? 'They receive (naira)' : 'You send (USDC)'}</div>
          <div style={{ fontSize: 12.5, color: T3, whiteSpace: 'nowrap' }}>Balance: <b style={{ color: TEXT }}>{mode === 'ngn' && ngnPerUsd ? `₦${fmt(spendable * ngnPerUsd, 0)}` : `$${fmt(spendable)}`}</b></div>
        </div>
        {(balance > 0 || arcEurc > 0 || nanBalance > 0) && (
          <div style={{ fontSize: 12, color: T3, marginBottom: 8 }}>
            {[balance > 0 && `Wallet $${fmt(balance)}`, arcEurc > 0 && `EURC €${fmt(arcEurc)}`, nanBalance > 0 && `NAN balance $${fmt(nanBalance)}`].filter(Boolean).join(' · ')}
          </div>
        )}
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
        {quote && !outOfRange && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${BDR}`, fontSize: 14, color: T2 }}>
            {mode === 'ngn' ? <>You send about <b style={{ color: TEXT }}>{fmt(usdcNeeded, 2)} USDC</b></> : <>They receive about <b style={{ color: TEXT }}>₦{fmt(quote.amountNgn, 0)}</b></>}
          </div>
        )}
        {quoteError && <div style={{ fontSize: 12, color: RED, marginTop: 6 }}>{quoteError}</div>}
        {outOfRange && <div style={{ fontSize: 13, color: RED, marginTop: 10 }}>{outOfRange}</div>}
        {!outOfRange && short && !canConvert && <div style={{ fontSize: 13, color: RED, marginTop: 10 }}>Your balance is not enough for this amount.</div>}
      </Card>

          <input value={memo} onChange={e => setMemo(e.target.value.slice(0, 40))} placeholder="Note for the receiver (optional)" aria-label="Note" style={{ ...field, marginBottom: 14 }} />

          {error && <Err text={error} />}
          {busy && progress && <div style={{ fontSize: 14, color: T2, textAlign: 'center', marginBottom: 12 }}>{progress}</div>}
          <Btn onClick={() => void review()} disabled={!canReview}>{busy ? 'Preparing…' : demo ? 'Review payment (demo)' : 'Review payment'}</Btn>
        </>
      )}
    </div>
  ), stage === 'recipient' ? <HeroButton onClick={() => { loadHistory(); setStage('history') }}>History</HeroButton> : undefined)
}
