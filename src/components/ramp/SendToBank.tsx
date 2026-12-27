/**
 * SendToBank - pay any Nigerian bank account with the USDC in your wallet on Arc. One flow: bank and account, amount, confirm in your wallet.
 * An order gives the exact amount and the address to send it to, and Proxim pays the bank when the USDC arrives. Proxim holds no USDC for you.
 * Naira already held in your naira account can be paid out with your PIN instead. Whichever account holds enough can pay.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { erc20Abi } from 'viem'
import { useAccount, useReadContract, useSwitchChain } from 'wagmi'
import { History, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '../../store/appStore'
import {
  cachedRampOrders, createRampOrder, fetchBanks, fetchQuote, fetchRampOrder, fetchRampOrders, fetchRampStatus, isFinalPhase,
  detectAccount, fetchSuccessRate, verifyAccount, type BankTally, type Bank, type RampOrder, type RampQuote, type RampStatus,
} from '../../lib/naira-ramp'
import { banksByPopularity } from '../../lib/bank-detect'
import { loadRecents, saveRecent, spaced, type BankRecent, type BankRecentView } from '../../lib/bank-recents'
import { useGoBack } from '../../hooks/useGoBack'
import { nairaFeeNgn } from '../../lib/nan-fees'
import { NairaChip } from './NgFlag'
import { HistoryPage } from './HistoryPage'
import { PageShell } from '../ui/PageShell'
import { RecipientStep } from './RecipientStep'
import { BankLine, BankLogo } from './BankLogo'
import { AccountGate } from './AccountGate'
import { NairaKycGate } from './NairaKycGate'
import { useNanBalance } from './NanBalanceCard'
import { describeTransfer } from './TransferReceipt'
import { ReceiptPanel } from '../ui/ReceiptPanel'
import { warmReceiptFonts } from '../../lib/receipt-image'
import { NanLogo } from '../NanLogo'
import { useBankLogos } from '../../lib/bank-logos'
import type { ReceiptData } from '../../lib/receipt'
import { shortPersonName } from '../../lib/receipt-image'
import { Btn, Card, Err, field, label } from '../cards/ui'
import { PinInput, PIN_LENGTH } from '../cards/PinInput'
import { CustomerError, payBankFromNairaAccount } from '../../lib/proxim-customer'
import { ARC_USDC, formatUsdc, sendUsdcOnArc } from '../../lib/ramp-fund'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { walletOpts } from '../../lib/business-wallet'
import type { WagmiEnv } from '../../lib/agent-exec'

const F = "'DM Sans', -apple-system, sans-serif"
const SURF2 = 'var(--nan-surface2)', BDR = 'var(--nan-bdr)', BLUE = 'var(--nan-blue)'
const TEXT = 'var(--nan-text)', T2 = 'var(--nan-text2)', T3 = 'var(--nan-text3)'
const RED = '#EF4444'
const ACTIVE_KEY = 'nan_ramp_active'
const ARC_ID = 5042

/** True for the public-network throttling errors that say nothing about whether the payment itself worked. */
function isNetworkBusy(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e)
  return /rate limit|exceeds defined limit|too many requests|HTTP request failed|rpc\./i.test(m)
}

/** True while an order has more than a minute left, so a retry can safely reuse it. */
const orderStillValid = (o: RampOrder): boolean => new Date(o.validUntil).getTime() > Date.now() + 60_000

const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', fontSize: 14 }}><span style={{ color: T2 }}>{k}</span><span style={{ color: TEXT, fontWeight: strong ? 700 : 500, textAlign: 'right' }}>{v}</span></div>
}
/** A random reference for one payment attempt. Retrying the same attempt can never pay twice. */
const newAttemptId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('')

/** The receipt for a paid transfer: what they received, who, which bank, what it cost, and the references. */
function receiptOf(o: RampOrder): ReceiptData {
  const ngn = parseFloat(o.naira) || 0
  const usdc = parseFloat(o.amountUsdc) || 0
  const rate = parseFloat(o.rate) || (usdc ? ngn / usdc : 0)
  const when = o.updatedAt || o.createdAt
  const d = describeTransfer(o)
  return {
    transfer: { title: d.title, pill: d.pill, step: d.step, bad: d.tone === 'bad', recipient: shortPersonName(o.accountName) },
    amount: `₦${fmt(ngn, 2)}`, sign: '', token: 'NGN', status: 'completed', timestamp: when, id: o.id,
    description: `Sent to ${shortPersonName(o.accountName)} · ${o.bankName || 'Bank'}`,
    rows: [
      { label: 'Date', value: new Date(when).toLocaleString('en', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) },
      ...(o.kind === 'business' ? [{ label: 'Account', value: 'Business' }] : []),
      { label: 'To', value: shortPersonName(o.accountName) },
      { label: 'Bank', value: `${o.bankName || 'Bank'} ••${o.accountLast4}` },
      ...(usdc > 0 ? [{ label: 'You paid', value: `$${fmt(usdc, 2)}` }] : [{ label: 'Paid from', value: 'Naira account' }]),
      ...(rate ? [{ label: 'Rate', value: `$1 ≈ ₦${fmt(rate, 0)}` }] : []),
      ...(o.paymentReference ? [{ label: 'Bank reference', value: o.paymentReference, mono: true }] : []),
      { label: 'Nαn reference', value: `NAN-${o.id.slice(-6).toUpperCase()}`, mono: true },
    ],
  }
}

type Stage = 'recipient' | 'amount' | 'history' | 'review' | 'paying' | 'tracking'
type Mode = 'usdc' | 'ngn'
/** Where the money comes from: the NAN dollar balance, or the naira held in the person's own naira account. */
type Source = 'balance' | 'account'

export function SendToBank() {
  const goBack = useGoBack('cashout')
  const frame = (node: ReactNode) => <PageShell title="Send to bank" onBack={goBack} hideInnerTitle>{node}</PageShell>
  return <AccountGate wrap={frame} setupNote="Choose a PIN, then verify with your BVN or NIN.">{address => <NairaKycGate address={address}><SendFlow address={address} /></NairaKycGate>}</AccountGate>
}

function SendFlow({ address }: { address: string }) {
  const balance = useNanBalance(address)
  // The USDC the person pays with is the USDC in their own wallet on Arc: the personal wallet, or the business wallet while business is open.
  const { business, wallet: bizWallet } = useBusinessMode()
  const payer = business ? (bizWallet?.address ?? '') : address
  const { data: rawUsdc, refetch: refetchWallet } = useReadContract({
    address: ARC_USDC, abi: erc20Abi, functionName: 'balanceOf', args: [payer as `0x${string}`], chainId: ARC_ID,
    query: { enabled: /^0x[0-9a-fA-F]{40}$/.test(payer), refetchInterval: 10_000 },
  })
  const walletReady = rawUsdc !== undefined || (business && !bizWallet)
  const available = walletReady ? Number(rawUsdc) / 1e6 : 0
  const { address: wagmiAddress, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address: wagmiAddress, chainId, connector, switchChainAsync }), [wagmiAddress, chainId, connector, switchChainAsync])
  const circleTx = useCircleTransaction()
  const [progress, setProgress] = useState('')
  const logoOf = useBankLogos()
  const goBack = useGoBack('cashout')
  const setActiveView = useAppStore(s => s.setActiveView)
  const [saved, setRecents] = useState<BankRecent[]>(loadRecents)

  const [limits, setLimits] = useState<RampStatus>({ configured: false, minNgn: 1000, maxUsdc: 50_000 })
  const [banks, setBanks] = useState<Bank[]>([])
  const [stage, setStage] = useState<Stage>('recipient')
  const [mode, setMode] = useState<Mode>('ngn')
  const [source, setSource] = useState<Source>('balance')
  const [amount, setAmount] = useState('')
  const [bankCode, setBankCode] = useState('')
  const [acct, setAcct] = useState('')
  const [pickedName, setPickedName] = useState('')
  const [holder, setHolder] = useState<string | null>(null)
  const [typedName, setTypedName] = useState('')
  const [holderState, setHolderState] = useState<'idle' | 'checking' | 'ok' | 'manual' | 'bad'>('idle')
  const [holderError, setHolderError] = useState('')
  // The bank found for the number typed or pasted: one match is chosen for the person, several are offered to pick from.
  const [matches, setMatches] = useState<Array<{ bank: Bank; name: string }>>([])
  const [detectState, setDetectState] = useState<'idle' | 'busy' | 'none' | 'many'>('idle')
  /** True while the chosen bank was found by the app (not picked by the person), so a different number starts the search again. */
  const autoBank = useRef(false)
  /** True while the number typed is a phone number: every bank is scanned for accounts linked to it, not just until the first hit. */
  const [isPhone, setIsPhone] = useState(false)
  /** How often transfers to the chosen bank have gone through lately. */
  const [rate, setRate] = useState<BankTally | null>(null)
  const [memo, setMemo] = useState('')
  const [quote, setQuote] = useState<RampQuote | null>(null)
  const [quoteError, setQuoteError] = useState('')
  const [tick, setTick] = useState(0)
  const [error, setError] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [order, setOrder] = useState<RampOrder | null>(null)
  // The last list seen on this phone shows at once; the fresh one replaces it as soon as it arrives.
  const [orders, setOrders] = useState<RampOrder[]>(() => cachedRampOrders(address))
  const history = useMemo(() => orders.filter(o => (o.kind ?? 'personal') === balance.kind), [orders, balance.kind])
  // People saved when a transfer was started, then anyone paid before that only the last four digits were kept for. Up to 20, newest first.
  const recents = useMemo<BankRecentView[]>(() => {
    const out: BankRecentView[] = [...saved]
    for (const o of [...history].sort((a, b) => b.createdAt - a.createdAt)) {
      if (!o.accountLast4 || !o.institution) continue
      if (out.some(r => r.bankCode === o.institution && (r.account ? r.account.endsWith(o.accountLast4) : r.last4 === o.accountLast4))) continue
      out.push({ name: o.accountName, bankCode: o.institution, bankName: o.bankName, account: '', last4: o.accountLast4, at: o.createdAt })
    }
    return out.slice(0, 20)
  }, [saved, history])
  const attemptRef = useRef('')
  const payingRef = useRef(false)
  /** The order made for this review, kept so a second tap or a retry after a cancel never makes a second order. */
  const createdRef = useRef<RampOrder | null>(null)

  const bank = banks.find(b => b.code === bankCode)
  const n = parseFloat(amount) || 0
  // Paying from the naira account is offered only when the server has it switched on and the account holds enough to send.
  const accountOffered = balance.canWithdrawNgn && balance.heldNgn >= limits.minNgn
  const fromAccount = source === 'account' && accountOffered && mode === 'ngn'

  // Naira held in the naira account is spent first: when it can cover a payout, the screen starts on it (the person can still pick the wallet).
  const autoSourced = useRef(false)
  useEffect(() => {
    if (!accountOffered || autoSourced.current) return
    autoSourced.current = true
    const t = setTimeout(() => { setSource('account'); setMode('ngn') }, 0)
    return () => clearTimeout(t)
  }, [accountOffered])

  // The receipt's fonts are loaded now, so the receipt after a payment is drawn at once.
  useEffect(() => { void warmReceiptFonts() }, [])

  useEffect(() => {
    let live = true
    void fetchRampStatus().then(s => { if (live) setLimits(s) })
    void fetchBanks().then(b => { if (live) setBanks(b) }).catch(() => { if (live) setError('Could not load the list of banks. Please refresh.') })
    return () => { live = false }
  }, [])

  // Each account (personal or business) has its own transfer history.
  const loadHistory = useCallback(() => { void fetchRampOrders(address).then(setOrders).catch(() => undefined) }, [address])
  useEffect(() => { loadHistory() }, [loadHistory])

  // Keep the rate live while this screen is open and visible
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') setTick(t => t + 1) }, 30_000)
    return () => clearInterval(id)
  }, [])

  // Pick up a payment that was still open before a reload
  useEffect(() => {
    let id = ''
    try { id = sessionStorage.getItem(ACTIVE_KEY) ?? '' } catch { /* storage blocked */ }
    if (!id) return
    void fetchRampOrder(id, address).then(o => { setOrder(o); setStage('tracking') }).catch(() => sessionStorage.removeItem(ACTIVE_KEY))
  }, [address])

  // Live rate for what they typed
  useEffect(() => {
    const t = setTimeout(() => {
      if (!(n > 0)) { setQuote(null); setQuoteError(''); return }
      fetchQuote(mode === 'usdc' ? { amountUsdc: n } : { amountNgn: n })
        .then(q => { setQuote(q); setQuoteError('') })
        .catch(e => { setQuote(null); setQuoteError(e instanceof Error ? e.message : 'Rate unavailable') })
    }, n > 0 ? 400 : 0)
    return () => clearTimeout(t)
  }, [n, mode, tick])

  // Find the bank from the account number alone: the most used banks are asked first, a few at a time, and every bank that knows the number answers with the holder's name.
  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      if (!/^\d{10}$/.test(acct) || bankCode || !banks.length || !limits.configured) { setMatches([]); setDetectState('idle'); return }
      // An account number already sent to before is known at once.
      const known = isPhone ? undefined : recents.find(r => r.account === acct)
      if (known) { autoBank.current = true; setBankCode(known.bankCode); setDetectState('idle'); return }
      setDetectState('busy')
      // Every batch of banks is asked at the same time, so the answer takes as long as the slowest one, not all of them added up.
      const ordered = banksByPopularity(banks)
      const batches: Bank[][] = []
      for (let i = 0; i < ordered.length && i < 48; i += 12) batches.push(ordered.slice(i, i + 12))
      const all: Array<{ bank: Bank; name: string }> = []
      let waiting = batches.length, done = false
      const finish = () => {
        done = true
        if (all.length) {
          setMatches([...all])
          if (all.length === 1) { autoBank.current = true; setBankCode(all[0].bank.code); setDetectState('idle') } else setDetectState('many')
        } else { setMatches([]); setDetectState('none') }
      }
      for (const batch of batches) {
        void detectAccount(acct, batch.map(b => b.code)).catch(() => []).then(found => {
          if (!live || done) return
          all.push(...found.map(f => ({ bank: batch.find(b => b.code === f.institution), name: f.accountName })).filter((h): h is { bank: Bank; name: string } => !!h.bank))
          waiting--
          // A bank account number belongs to one bank, so the first answer is enough. A phone number can have accounts at several wallet apps: wait for all of them.
          if (waiting === 0 || (all.length > 0 && !isPhone)) finish()
        })
      }
    }, 300)
    return () => { live = false; clearTimeout(t) }
  }, [acct, bankCode, banks, limits.configured, isPhone, recents])

  // How often transfers to the chosen bank have gone through lately.
  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      setRate(null)
      if (bankCode) void fetchSuccessRate(bankCode).then(r => { if (live) setRate(r) }).catch(() => undefined)
    }, 0)
    return () => { live = false; clearTimeout(t) }
  }, [bankCode])

  // Check the account name as soon as bank and number are complete
  useEffect(() => {
    let live = true
    const t = setTimeout(() => {
      setHolder(null); setHolderError(''); setTypedName('')
      if (!bankCode || !/^\d{10}$/.test(acct)) { setHolderState('idle'); return }
      if (!limits.configured) { setHolderState('manual'); return }
      setHolderState('checking')
      verifyAccount(bankCode, acct)
        .then(name => { if (!live) return; setHolder(name); setHolderState(name ? 'ok' : 'manual') })
        .catch(e => { if (!live) return; setHolderState('bad'); setHolderError(e instanceof Error ? e.message : 'Could not verify that account.') })
    }, 0)
    return () => { live = false; clearTimeout(t) }
  }, [bankCode, acct, limits.configured])

  // Follow the payout until the bank is paid
  useEffect(() => {
    // A payout from held naira is not re-read from Proxim: its state is updated by Proxim's webhook, so the screen only asks for what we saved, less often.
    if (stage !== 'tracking' || !order || isFinalPhase(order.phase)) return
    const t = setInterval(() => {
      fetchRampOrder(order.id, order.address || address).then(o => { setOrder(o); if (isFinalPhase(o.phase)) { try { sessionStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ } loadHistory(); balance.reload() } }).catch(() => undefined)
    }, order.network === 'ngn' ? 15_000 : 3000)
    return () => clearInterval(t)
  }, [stage, order, address, loadHistory, balance])

  const presets = mode === 'ngn' ? [1000, 5000, 10000, 20000, 50000] : [1, 5, 10, 25, 50]
  const maxNgn = quote ? Math.floor(limits.maxUsdc * quote.rate) : 0
  const outOfRange = fromAccount
    ? (n > 0 && n < limits.minNgn ? `The smallest amount you can send is ₦${limits.minNgn.toLocaleString('en')}.` : '')
    : quote
    ? quote.amountNgn < limits.minNgn
      ? (mode === 'ngn' ? `The smallest amount you can send is ₦${limits.minNgn.toLocaleString('en')}.` : `The smallest amount you can send is about $${fmt(limits.minNgn / quote.rate, 2)}.`)
      : quote.amountUsdc > limits.maxUsdc
        ? (mode === 'ngn' ? `The most you can send at once is ₦${maxNgn.toLocaleString('en')}.` : `The most you can send at once is $${limits.maxUsdc.toLocaleString('en')}.`)
        : ''
    : ''
  // A little room for Proxim's fee (0.5%) and NAN's fee (0.6%, taken first from the same balance), so a payment that cannot be covered is caught here and not at the PIN.
  const needUsd = quote ? quote.amountUsdc * 1.012 + 0.02 : 0
  const lacks = !!quote && walletReady && available < needUsd
  const short = fromAccount ? n > balance.heldNgn : lacks
  const nameOk = holderState === 'ok' || (holderState === 'manual' && typedName.trim().length >= 3)
  const canNext = !!bank && /^\d{10}$/.test(acct) && nameOk
  const canReview = (fromAccount ? n > 0 : !!quote) && !outOfRange && !short && canNext && !(fromAccount && balance.readOnly)

  const review = (now: number) => {
    if (!canReview || (!fromAccount && !quote)) return
    attemptRef.current = newAttemptId()
    createdRef.current = null
    const usdcAmt = fromAccount ? 0 : quote?.amountUsdc ?? 0
    const ngnAmt = fromAccount ? Math.round(n) : quote?.amountNgn ?? 0
    const rateVal = fromAccount ? 0 : quote?.rate ?? 0
    setPin(''); setError('')
    setOrder({
      id: `nan_${now}`, address, status: 'preview', phase: 'awaiting_deposit', network: fromAccount ? 'ngn' : 'arc', receiveAddress: '', validUntil: new Date(now + 15 * 60_000).toISOString(),
      amountToTransfer: usdcAmt.toFixed(6), amountUsdc: usdcAmt.toFixed(6), naira: String(ngnAmt), rate: String(rateVal), institution: bankCode,
      bankName: bank?.name ?? '', accountLast4: acct.slice(-4), accountName: (holder || typedName || 'Account holder').trim(), paymentReference: null, createdAt: now, updatedAt: now,
    })
    setRecents(saveRecent({ name: (holder || typedName).trim(), bankCode, bankName: bank?.name ?? '', account: acct }))
    setStage('review')
  }

  const pay = async () => {
    if (!order || payingRef.current) return
    payingRef.current = true
    setError(''); setBusy(true); setStage('paying')

    // Naira held in the person's own naira account: paid by Proxim with the PIN.
    if (order.network === 'ngn') {
      try {
        const o = await payBankFromNairaAccount<RampOrder>(address, { institution: bankCode, accountIdentifier: acct, bankName: bank?.name ?? '', accountName: typedName || undefined, memo: memo.trim() || undefined, amountNgn: Math.round(parseFloat(order.naira)), pin, attemptId: attemptRef.current })
        try { sessionStorage.setItem(ACTIVE_KEY, o.id) } catch { /* ignore */ }
        // The balance drops on screen right away; the reads that follow confirm it.
        balance.debit({ ngn: parseFloat(o.naira) || 0 })
        setPin(''); balance.reload()
        setOrder(o); setStage('tracking')
      } catch (e) {
        setPin('')
        // A reply from the server (wrong PIN, empty balance, limits) means nothing was paid: the next try gets a fresh reference.
        // No reply or a timeout keeps the same one, so a retry can never pay twice.
        if (e instanceof CustomerError && e.code && !/timeout|unreachable/i.test(e.code)) attemptRef.current = newAttemptId()
        setError(e instanceof Error ? e.message : 'The payment did not go through.'); setStage('review')
      } finally { payingRef.current = false; setBusy(false) }
      return
    }

    // USDC from the person's wallet on Arc: make the order, then send exactly what it asks for to the address it gives.
    let created: RampOrder | null = null
    let sendStarted = false
    try {
      setProgress('Preparing your payment…')
      // Reuse this review's order while it is still valid: a retry must never create a second order that could be paid as well.
      const kept = createdRef.current
      created = kept && orderStillValid(kept) ? kept : await createRampOrder({
        address, institution: bankCode, accountIdentifier: acct, bankName: bank?.name ?? '', accountName: typedName || undefined, memo: memo.trim() || undefined, accountKind: business ? 'business' : 'personal',
        ...(mode === 'ngn' ? { amountNgn: Math.round(parseFloat(order.naira)) } : { amountUsdc: parseFloat(order.amountUsdc) }),
      })
      createdRef.current = created
      if (business && !bizWallet) throw new Error('Create your business wallet first, or pay from your business naira account.')
      const toSend = parseFloat(created.amountToTransfer)
      if (!(toSend > 0) || toSend > available) throw new Error('Your wallet does not hold enough USDC on Arc for this payment.')
      try { sessionStorage.setItem(ACTIVE_KEY, created.id) } catch { /* ignore */ }
      setProgress(`Sending ${toSend.toFixed(2)} USDC…`)
      sendStarted = true
      const tx = await sendUsdcOnArc({
        to: created.receiveAddress, amount: formatUsdc(toSend), env, notify: setProgress, source: 'main', viaCircle: business,
        sendFromPinWallet: async (to, amount) => {
          const hash = await circleTx.sendTransfer({ destinationAddress: to, amount, tokenAddress: ARC_USDC, blockchain: 'ARC', ...(business ? walletOpts(bizWallet) : {}) })
          if (!hash) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
          return hash
        },
      })
      useAppStore.getState().addActivity({
        type: 'sent', description: `Naira payout to ${created.accountName}`, amount: parseFloat(created.amountUsdc) || toSend, sign: '-',
        status: 'confirmed', counterparty: `${created.bankName} ••${created.accountLast4}`, txHash: tx || undefined,
        // What the person got in naira, so the receipt shows the conversion.
        ...(parseFloat(created.naira) > 0 ? { converted: { code: 'NGN', amount: parseFloat(created.naira), rate: parseFloat(created.rate) || (parseFloat(created.amountUsdc) > 0 ? parseFloat(created.naira) / parseFloat(created.amountUsdc) : undefined) } } : {}),
      })
      void refetchWallet()
      setOrder(created); setStage('tracking')
    } catch (e) {
      // A throttled network check can fire after the USDC was already sent. Do not offer a second payment: follow the order instead.
      const failedText = e instanceof Error ? e.message : ''
      // Once the send has started, only a clear "you said no" proves nothing left the wallet. Any other failure may have come after the USDC
      // was sent, so follow the order instead of offering a second payment. If nothing arrives, the order expires on its own and nothing is lost.
      const clearlyNotSent = /reject|denied|cancel/i.test(failedText)
      if (created && (isNetworkBusy(e) || (sendStarted && !clearlyNotSent))) {
        toast.message('Send not confirmed yet. We are checking. Do not pay again.')
        setOrder(created); setStage('tracking')
      } else {
        try { sessionStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ }
        const m = e instanceof Error ? e.message : 'The payment did not go through.'
        setError(/reject|denied|cancel/i.test(m) ? 'You cancelled the payment. Nothing was sent.' : m); setStage('review')
      }
    } finally { payingRef.current = false; setBusy(false); setProgress('') }
  }

  const reset = () => {
    try { sessionStorage.removeItem(ACTIVE_KEY) } catch { /* ignore */ }
    setStage('recipient'); setOrder(null); setAmount(''); setAcct(''); setMemo(''); setError(''); setBankCode(''); setPickedName(''); setPin('')
  }
  const shell = (title: string, onBack: () => void, node: ReactNode, action?: ReactNode) => (
    <PageShell title={title} onBack={onBack} action={action} hideInnerTitle>{title === 'Transfer' ? node : <><NairaChip />{node}</>}</PageShell>
  )

  // ── tracking ───────────────────────────────────────────────────────────────
  if (stage === 'tracking' && order) {
    const r = receiptOf(order)
    return shell('Transfer', reset, (
      <div>
        <ReceiptPanel data={r} />
        <button onClick={reset} style={{ width: '100%', minHeight: 50, marginTop: 12, borderRadius: 25, border: '1px solid var(--nan-bdr)', background: 'var(--nan-surface)', color: 'var(--nan-text)', fontFamily: "'DM Sans', -apple-system, sans-serif", fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>Done</button>
      </div>
    ), <NanLogo height={22} showText />)
  }

  // ── review / paying ────────────────────────────────────────────────────────
  if ((stage === 'review' || stage === 'paying') && order) {
    const usdc = parseFloat(order.amountUsdc)
    return shell('Review payment', () => { if (stage !== 'paying') setStage('amount') }, (
      <div>
        {order.network === 'ngn'
          ? <Card><div style={label}>Paying from</div><div style={{ fontSize: 22, fontWeight: 600, color: TEXT }}>Naira account</div><div style={{ fontSize: 13, color: T2, marginTop: 2 }}>₦{fmt(balance.heldNgn, 0)} held</div></Card>
          : null}
        <Card>
          <div style={label}>Review</div>
          <Row k="They receive" v={`₦${fmt(parseFloat(order.naira), 0)}`} strong />
          <Row k="To" v={order.accountName} />
          <BankLine name={order.bankName} code={order.institution} last4={order.accountLast4} />
          <div style={{ borderTop: `1px solid ${BDR}`, margin: '8px 0' }} />
          <Row k="Nαn fee" v={`₦${fmt(nairaFeeNgn(parseFloat(order.naira)), 0)} (0.6%, at most ₦1,000)`} />
          {order.network === 'ngn'
            ? <Row k="You pay" v={`₦${fmt(parseFloat(order.naira), 0)}`} strong />
            : <>
              <Row k="You pay" v={`about $${fmt(usdc, 2)}`} strong />
              <Row k="Rate" v={`$1 ≈ ₦${fmt(parseFloat(order.rate), 0)}`} />
              {quote?.marketRate ? <Row k="Official rate" v={`$1 ≈ ₦${fmt(quote.marketRate, 0)}`} /> : null}
            </>}
        </Card>
        {stage === 'review' && order.network === 'ngn' && <Card><PinInput value={pin} onChange={setPin} label="Enter your PIN to pay" autoFocus /></Card>}
        {error && <Err text={error} />}
        {stage === 'paying' && <div style={{ fontSize: 14, color: T2, textAlign: 'center', marginBottom: 14 }}><Loader2 size={14} style={{ verticalAlign: -2, marginRight: 6, animation: 'spin 1s linear infinite' }} />{progress || 'Paying the bank…'}</div>}
        <Btn onClick={() => void pay()} disabled={busy || stage === 'paying' || (order.network === 'ngn' && pin.length < PIN_LENGTH)}>{stage === 'paying' ? 'Paying…' : `Pay ₦${fmt(parseFloat(order.naira), 0)}`}</Btn>
        <div style={{ height: 10 }} />
        <Btn ghost onClick={() => setStage('amount')} disabled={stage === 'paying'}>Back</Btn>
      </div>
    ))
  }

  if (stage === 'history') {
    return shell('Transfer history', () => setStage('recipient'), <HistoryPage orders={history} onOpen={o => { setOrder(o); setStage('tracking'); void fetchRampOrder(o.id, address).then(setOrder).catch(() => undefined) }} />)
  }

  // ── recipient and amount ───────────────────────────────────────────────────
  const nameShown = holder ?? (typedName.trim() || pickedName)
  return shell(stage === 'amount' ? 'Amount' : 'Transfer to bank', () => (stage === 'amount' ? setStage('recipient') : goBack()), (
    <div>
      {stage === 'recipient' ? (
        <>
          {!limits.configured && <Card><div style={{ fontSize: 14, color: T2, fontFamily: F }}>Bank payouts are not available right now.</div></Card>}
          <RecipientStep
            banks={banks} acct={acct} bankCode={bankCode}
            setAcct={(v, phone) => { setAcct(v); setIsPhone(!!phone); setPickedName(''); if (autoBank.current && v !== acct) { autoBank.current = false; setBankCode('') }; setMatches([]) }}
            setBankCode={c => { autoBank.current = false; setBankCode(c); setMatches([]) }}
            matches={matches} detectState={detectState} isPhone={isPhone} rate={rate} onPickMatch={m => { autoBank.current = true; setBankCode(m.bank.code); setMatches([]) }}
            holder={holder} holderState={holderState} holderError={holderError} typedName={typedName} setTypedName={setTypedName}
            canNext={canNext && limits.configured} onNext={() => setStage('amount')}
            recents={recents} onPickRecent={r => { autoBank.current = false; setBankCode(r.bankCode); setAcct(r.account); setPickedName(r.name); if (r.account) setStage('amount'); else toast('Enter the full account number to continue') }}
          />
          {/* The latest transfers show right here, like the other pages; the History button opens the full list. */}
          {history.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 2px 2px' }}>
                <span style={{ fontSize: 16, fontWeight: 600, color: TEXT, fontFamily: F }}>Recent transfers</span>
                <button onClick={() => setStage('history')} style={{ border: 'none', background: 'none', padding: 0, color: BLUE, fontFamily: F, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>See all</button>
              </div>
              <HistoryPage orders={history.slice(0, 3)} onOpen={o => { setOrder(o); setStage('tracking'); void fetchRampOrder(o.id, address).then(setOrder).catch(() => undefined) }} />
            </div>
          )}
        </>
      ) : (
        <>
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              {bank && <BankLogo name={bank.name} src={logoOf(bank)} size={40} />}
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontSize: 16, fontWeight: 600, color: TEXT, textTransform: 'uppercase', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameShown || 'Recipient'}</span>
                <span style={{ display: 'block', fontSize: 13, color: T2, marginTop: 2 }}>{spaced(acct)} | {bank?.name ?? ''}</span>
              </span>
              <button onClick={() => setStage('recipient')} style={{ border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 14, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>Change</button>
            </div>
          </Card>
          {holderState === 'manual' && <input value={typedName} onChange={e => setTypedName(e.target.value)} placeholder="Account holder name" aria-label="Account holder name" style={{ ...field, marginBottom: 14 }} />}

          {accountOffered && (
            <Card>
              <div style={label}>Pay from</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {([['balance', 'Wallet (USDC)', walletReady ? (balance.perUsd ? `₦${fmt(available * balance.perUsd, 0)}` : `$${fmt(available)}`) : '…'], ['account', 'Naira account', `₦${fmt(balance.heldNgn, 0)}`]] as const).map(([id, name, held]) => (
                  <button key={id} onClick={() => { setSource(id); if (id === 'account') { setMode('ngn'); setAmount('') } }} aria-pressed={source === id}
                    style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 12, cursor: 'pointer', fontFamily: F, border: `1px solid ${source === id ? BLUE : BDR}`, background: source === id ? 'rgba(18,89,245,0.10)' : 'transparent' }}>
                    <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: TEXT }}>{name}</span>
                    <span style={{ display: 'block', fontSize: 12.5, color: T2, marginTop: 2 }}>{held}</span>
                  </button>
                ))}
              </div>
            </Card>
          )}

          <Card>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
              <div style={label}>{mode === 'ngn' ? 'They receive (naira)' : 'You send (USD)'}</div>
              <div style={{ fontSize: 12.5, color: T3, whiteSpace: 'nowrap' }}>Balance: <b style={{ color: TEXT }}>{fromAccount ? `₦${fmt(balance.heldNgn, 0)}` : !walletReady ? '…' : mode === 'ngn' && balance.perUsd ? `₦${fmt(available * balance.perUsd, 0)}` : `$${fmt(available)}`}</b></div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="0" aria-label="Amount"
                style={{ ...field, flex: 1, minWidth: 0, marginBottom: 0, fontSize: 26, fontWeight: 600, minHeight: 56 }} />
              <button onClick={() => { setMode(mode === 'ngn' ? 'usdc' : 'ngn'); setSource('balance'); setAmount('') }} aria-label={mode === 'ngn' ? 'Naira. Tap to enter dollars instead' : 'Dollars. Tap to enter naira instead'}
                style={{ display: 'flex', alignItems: 'center', gap: 6, height: 40, padding: '0 14px', background: SURF2, border: `1px solid ${BDR}`, borderRadius: 999, cursor: 'pointer', fontFamily: F, flexShrink: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: TEXT }}>{mode === 'ngn' ? '₦ NGN' : '$ USD'}</span>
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
            {quote && !outOfRange && !fromAccount && (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${BDR}`, fontSize: 14, color: T2 }}>
                {mode === 'ngn' ? <>You pay about <b style={{ color: TEXT }}>${fmt(quote.amountUsdc, 2)}</b></> : <>They receive about <b style={{ color: TEXT }}>₦{fmt(quote.amountNgn, 0)}</b></>}
              </div>
            )}
            {quoteError && !fromAccount && <div style={{ fontSize: 12, color: RED, marginTop: 6 }}>{quoteError}</div>}
            {outOfRange && <div style={{ fontSize: 13, color: RED, marginTop: 10 }}>{outOfRange}</div>}
            {!outOfRange && short && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 13, color: RED, marginBottom: 8 }}>{fromAccount ? 'Not enough in your naira account.' : 'Not enough USDC in your wallet.'}</div>
                {/* Any account that holds enough can pay: the wallet's USDC, or the naira held in the naira account. */}
                {fromAccount && walletReady && available >= 1 && <Btn ghost onClick={() => { setSource('balance'); setAmount('') }}>Pay from your wallet instead</Btn>}
                {!fromAccount && accountOffered && n > 0 && balance.heldNgn >= n && mode === 'ngn' && <Btn ghost onClick={() => setSource('account')}>Pay from your naira account instead</Btn>}
                {!fromAccount && <Btn ghost onClick={() => setActiveView('receive')}>Add USDC to your wallet</Btn>}
              </div>
            )}
          </Card>

          <input value={memo} onChange={e => setMemo(e.target.value.slice(0, 40))} placeholder="Note for the receiver (optional)" aria-label="Note" style={{ ...field, marginBottom: 14 }} />
          {error && <Err text={error} />}
          <Btn onClick={() => review(Date.now())} disabled={!canReview || !limits.configured}>Review payment</Btn>
        </>
      )}
    </div>
  ), stage === 'recipient' ? (
    <button onClick={() => { loadHistory(); setStage('history') }} aria-label="Transfer history"
      style={{ display: 'flex', alignItems: 'center', gap: 6, height: 36, padding: '0 14px', borderRadius: 18, border: 'none', background: 'var(--nan-blue-dim, rgba(18,89,245,0.12))', color: BLUE, fontFamily: F, fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}>
      <History size={16} />History
    </button>
  ) : undefined)
}
