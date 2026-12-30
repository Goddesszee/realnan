import { offerCodes } from '../cards/accounts-model'
import { mergeProxFiat } from '../../lib/proxim-fiat'
import { useState, useEffect, useMemo } from 'react'
import { onlyActivity } from '../../lib/scope'
import { useAccount, useReadContract } from 'wagmi'
import { erc20Abi } from 'viem'
import { useAppStore, type ActivityItem } from '../../store/appStore'
import { getUsdc } from '../../onchain-facts'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useSyncMultiChainBalances } from '../../hooks/useMultiChainBalances'
import { usePortfolioBalances } from '../../hooks/usePortfolioBalances'
import { useNanName } from '../../hooks/useNanName'
import { clearPending, localAvatar, pendingProfile, pullProfile, pushProfile, type SavedProfile } from '../../lib/profile-sync'
import { useDisplayCurrency, useFxRate, currencyFlag } from '../../lib/display-currency'
import { TokenNetworkSheet } from './TokenNetworkSheet'
import { RewardsSheet } from './RewardsSheet'
import { HomeCalm } from '../home/HomeCalm'
import { DashboardPage, type DashboardData } from './DashboardPage'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { WorkspaceSheet } from '../home/WorkspaceSheet'
import { MoveMoney } from '../cards/MoveMoney'
import { BusinessSendCard } from '../home/BusinessSendCard'
import { HeldMoneySheet } from '../home/HeldMoneySheet'
import { CircleEmailLogin } from '../CircleEmailLogin'
import { BusinessWalletStep } from '../home/BusinessWalletStep'
import { cachedBusinessWallet } from '../../lib/business-wallet'
import { useBusinessWalletActivity } from '../../hooks/useBusinessWalletActivity'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { useWorkspace } from '../../hooks/useWorkspace'
import { AddNameSheet } from '../home/AddNameSheet'
import { NanNameCard } from '../home/NanNameCard'
import { QRScanModal } from './WalletPage'
import { TopCard } from '../home/TopCard'
import { Globe, Landmark, Plus } from 'lucide-react'
import { CenterCard, ReceiveCryptoCard, SendMoneyCard } from '../home/CenterCard'
import { SendAbroadPage } from './SendAbroadPage'
import { BankAccountDetail } from '../home/BankAccountDetail'
import { NairaDepositPage } from '../home/NairaDeposit'
import { Sheet } from '../cards/Sheet'
import { BankAccountsList } from '../home/BankAccountsList'
import { BANK_CURRENCIES, BANK_TITLES, displayCode, useProximAccounts } from '../../hooks/useProximAccounts'
import { payerAddress } from '../../lib/ramp-fund'
import { AddMoneyChooser } from '../home/AddMoneyChooser'
import { BalanceOverview, type OverviewRow } from '../home/BalanceOverview'
import { CreditStatus } from '../home/CreditStatus'
import { creditReasons } from '../../lib/credit-reasons'
import { buildMotion, money as motionMoney, type MotionInput } from '../../lib/money-motion'
import { heldLines, proximRates, valueHeld } from '../../lib/held-pockets'
import { dropShownTwice } from '../../lib/history-dedupe'
import { callCustomer } from '../../lib/proxim-customer'
import { loadInboundFees } from '../../lib/inbound-fees-live'
import { BankTransferChoice } from '../home/BankTransferChoice'
import type { Insight, Period } from '../home/InsightCards'
import { activityToken } from '../../lib/activity-token'
import { OPEN_ADD_MONEY_EVENT, OPEN_HISTORY_EVENT, OPEN_SEND_EVENT, takeAddMoneyRequest, takeHistoryRequest, takeSendCardRequest } from '../../lib/open-send-card'
import { TransactionsPage } from '../home/TransactionsPage'
import { TxDetailSheet } from '../home/TxDetailSheet'
import { formatAmount } from '../home/TransactionRow'
import { BusinessVerifyGate } from '../cards/BusinessVerifyGate'
import { useBusinessVerified } from '../../hooks/useBusinessVerified'
import { F, currencySymbol } from '../home/shared'
import '../home/home.css'
import { bankActivity } from '../../lib/bank-activity'

type MotionRefund = NonNullable<MotionInput['refunds']>[number]
const ARC = 5042
/** The currencies offered as a virtual international account. */
/** Every currency Proxim opens as a receiving bank account. NGN2 is the global naira account a fully verified person gets, a separate account from the BVN or NIN one (opened from the Nigerian account screen). */
const INTL_CURRENCIES = ['NGN2', 'KES', 'GHS', 'TZS', 'USD', 'EUR', 'GBP', 'CAD', 'AED', 'MXN'] as const


/**
 * Home dashboard. This file owns the data (wallet, portfolio, FX, activity, NAN name)
 * and navigation; every visual section lives in src/components/home/.
 */
/** The local currency the quick switch flips to. Naira is the default for NAN users. */

export function HomePage() {
  const C = useNanTheme()
  const { address: wagmiAddress, isConnected } = useAccount()
  const {
    activity, setActiveView, auth, profile, nanHandle, setNanHandle,
    setMainWalletBalance, setCrossChainBalances,
  } = useAppStore()

  const address   = wagmiAddress ?? (auth?.circleWalletAddress as `0x${string}` | undefined)
  const hasWallet = isConnected || !!auth?.circleWalletAddress

  // Resolve the NAN handle here so the name nudge hides as soon as one exists. The name can sit on any wallet
  // this account uses, so every known address is checked, and a failed lookup is tried again shortly after.
  const { resolveName, registrySet } = useNanName()
  const candidates = [...new Set([wagmiAddress, auth?.circleWalletAddress, auth?.walletAddress].filter((a): a is string => !!a).map(a => a.toLowerCase()))].join(',')
  useEffect(() => {
    if (!candidates || !registrySet || nanHandle) return
    let cancelled = false
    let tries = 0
    const run = async () => {
      for (const a of candidates.split(',')) {
        const h = await resolveName(a).catch(() => '')
        if (cancelled) return
        if (h) { setNanHandle(h); return }
      }
      if (++tries < 3 && !cancelled) timer = setTimeout(() => { void run() }, 8_000)
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    void run()
    return () => { cancelled = true; clearTimeout(timer) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, registrySet, nanHandle])

  // Bring back the saved name and photo when this device has lost them (new device, cleared or full storage).
  const sessionToken = auth?.sessionToken
  const { setProfile } = useAppStore.getState()
  const hasAvatar = !!profile.avatarUrl
  const hasName = !!profile.displayName
  useEffect(() => {
    const guard = `nan_profile_sync:${(address ?? sessionToken ?? '').toString().toLowerCase()}`
    try { if (sessionStorage.getItem(guard) && hasAvatar && hasName) return; sessionStorage.setItem(guard, '1') } catch { /* storage blocked: sync anyway */ }
    let cancelled = false
    // The small local copy of the photo comes back first, with no network needed.
    if (!hasAvatar) { const local = localAvatar(); if (local) setProfile({ avatarUrl: local }) }
    // A name or bio that did not reach the server last time is sent now, before anything is read back.
    const waiting = pendingProfile()
    const sendWaiting = waiting ? pushProfile(waiting, address).then(ok => { if (ok) clearPending() }) : Promise.resolve()
    // The first answer can come back empty when the session is still starting, so it is asked again a few times.
    const ask = async (): Promise<SavedProfile | null> => {
      for (let i = 0; i < 3 && !cancelled; i++) {
        const got = await pullProfile(address)
        if (got) return got
        await new Promise(r => setTimeout(r, 4_000))
      }
      return null
    }
    void sendWaiting.then(ask).then(sp => {
      if (cancelled || !sp) return
      const now = useAppStore.getState().profile
      const next: { displayName?: string; bio?: string; avatarUrl?: string; logoUrl?: string } = {}
      if (!now.displayName && sp.displayName) next.displayName = sp.displayName
      if (!now.avatarUrl && sp.avatarUrl) next.avatarUrl = sp.avatarUrl
      if (!now.bio && sp.bio) next.bio = sp.bio
      if (!now.logoUrl && sp.logoUrl) next.logoUrl = sp.logoUrl
      if (Object.keys(next).length) setProfile(next)
      // Back up what only this device has, so it survives a cleared browser
      const backup: { displayName?: string; avatarUrl?: string } = {}
      if (now.avatarUrl && !sp.avatarUrl) backup.avatarUrl = now.avatarUrl
      if (now.displayName && !sp.displayName) backup.displayName = now.displayName
      if (Object.keys(backup).length) void pushProfile(backup, address)
    })
    return () => { cancelled = true }
  }, [sessionToken, address, hasAvatar, hasName, setProfile])

  // Single-chain Arc USDC read: the store setter expects the Arc balance for the payment watcher.
  const usdcFact = getUsdc(ARC)
  const { data: rawBalance } = useReadContract({
    address: usdcFact?.address as `0x${string}`,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: ARC,
    query: { enabled: !!address && !!usdcFact, refetchInterval: 10_000 },
  })

  let proxAddress = ''
  try { proxAddress = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  // Home follows the workspace that is open: the personal wallet, or the business account (switched from the profile at the top).
  const ws = useWorkspace(proxAddress)
  const isBiz = ws.kind === 'business'
  const desktopScreen = useIsDesktop()
  const dashboardHome = desktopScreen
  const prox = useProximAccounts(proxAddress)
  // In business, bank top ups and payouts open only once the company check is approved.
  const bizCheck = useBusinessVerified(proxAddress)
  // The business account's own wallet (USDC and EURC, approved with the person's PIN) and its deposit address. Read only while that workspace is open.
  const { bizArc, wallet: bizWallet, bw } = useBusinessMode()
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  // Move money opens straight on its own sheet, never the workspace switch.
  const [moveOpen, setMoveOpen] = useState(false)
  const [heldOpen, setHeldOpen] = useState(false)
  // A business with no wallet yet sees this first, before anything else (it can be left for later).
  const [walletLater, setWalletLater] = useState(false)

  const portfolio = usePortfolioBalances(address)
  const localCcy  = useDisplayCurrency()
  const ngnPerUsd = useFxRate('NGN')

  // What the bank accounts hold, in each account's own currency.
  const eurPerUsd = useFxRate('EUR'), gbpPerUsd = useFxRate('GBP'), cadPerUsd = useFxRate('CAD'), aedPerUsd = useFxRate('AED')
  const kesPerUsd = useFxRate('KES'), ghsPerUsd = useFxRate('GHS'), tzsPerUsd = useFxRate('TZS'), mxnPerUsd = useFxRate('MXN')
  // Held money is valued at Proxim's own rate when it gives one (each pocket carries its dollar value), so Nαn's totals agree with Proxim's; Nαn's own rate fills the rest.
  const proxRates = useMemo(() => proximRates(prox.portfolio?.fiatBalances ?? []), [prox.portfolio?.fiatBalances])
  const perUsd = useMemo<Record<string, number | undefined>>(() => ({ USD: 1, NGN: ngnPerUsd ?? prox.portfolio?.usdToNgnRate, EUR: eurPerUsd, GBP: gbpPerUsd, CAD: cadPerUsd, AED: aedPerUsd, KES: kesPerUsd, GHS: ghsPerUsd, TZS: tzsPerUsd, MXN: mxnPerUsd, ...proxRates }), [proxRates, ngnPerUsd, prox.portfolio?.usdToNgnRate, eurPerUsd, gbpPerUsd, cadPerUsd, aedPerUsd, kesPerUsd, ghsPerUsd, tzsPerUsd, mxnPerUsd])
  // The naira held in the person's naira account, as Proxim reports it. It is never made up from a dollar balance, so naira is only ever counted once.
  const vaNgn = prox.portfolio?.nairaVaBalanceNgn
  const nairaBalance = prox.held.NGN !== undefined || vaNgn !== undefined ? Math.max(prox.held.NGN ?? 0, vaNgn ?? 0) : undefined
  // Everything Proxim holds for the person in fiat, per currency: its pockets first, then the figure for any currency the pockets did not list (a bank account's
  // balance, or the naira account's own figure), so a virtual account never goes missing from the Unified balance. Each currency is counted once.
  const proxFiat = useMemo(() => mergeProxFiat(prox.fiatHeld, prox.held, nairaBalance), [prox.fiatHeld, prox.held, nairaBalance])
  // Held in each currency, in dollars. USDC and EURC are shown from the wallet, never from this.
  // A currency with no exchange rate is named, never dropped from the total without saying so.
  const heldValue = valueHeld(proxFiat, perUsd, prox.portfolio?.usdToNgnRate)
  const bankUsd = heldValue.usd
  // Each account with what it really holds: the figure Proxim reports for that currency, else the account's own, else nothing.
  const banks = useMemo(() => Object.fromEntries(Object.entries(prox.byCode).map(([code, a]) => [code, { ...a, balance: prox.held[code] ?? a.balance ?? (code === 'NGN' ? nairaBalance : undefined) }])), [prox.byCode, prox.held, nairaBalance])
  // One naira account per person: once someone has a naira account (either kind), the second kind is no longer offered. An account they already hold stays listed.
  const intlCodes = useMemo(() => offerCodes(INTL_CURRENCIES, banks), [banks])

  // Personal: the wallet's on-chain balance. Business: the business account's own USDC. Never both.
  // Business: the wallet's USDC and EURC plus whatever the bank side holds. EURC is valued in dollars at today's rate.
  const bizWalletUsd = bizWallet ? bw.usdc + (eurPerUsd ? bw.eurc / eurPerUsd : bw.eurc) : 0
  // USDC held on the bank side is the person's own money, so the Unified balance counts it in both workspaces (it was left out of the personal one).
  const heldOnBankUsd = Math.max(0, prox.balanceUsd ?? 0)
  // Nothing the person holds is left out of the Unified balance: euro coins held at the bank side, and money on its way (Solana or bridged USDC, and
  // bank deposits Proxim has not released yet) count too. The money on its way is listed apart as "Arriving".
  const heldEurcUsd = Math.max(0, prox.balanceEurc || 0) / (eurPerUsd || 1)
  const pendingFiatUsd = (prox.portfolio?.fiatBalances ?? []).reduce((n, p) => { const r = perUsd[String(p.currency).toUpperCase()]; return r && p.pending > 0 ? n + p.pending / r : n }, 0)
  // Held money Proxim is converting to USDC right now (its own total, else the sum of the conversions it lists), and whether one waits for the person's answer to a request.
  const convs = prox.portfolio?.pendingConversions ?? []
  const convertingUsd = prox.portfolio?.pendingFiatToOnchainUsd ?? convs.reduce((n, c) => n + (c.amountUsd ?? 0), 0)
  const convActionNeeded = convs.some(c => c.actionNeeded)
  const arrivingUsd = Math.max(0, prox.pendingUsd || 0) + pendingFiatUsd + Math.max(0, convertingUsd)
  // USDC Proxim holds for the person on other networks (Base, Gateway): theirs, counted in the total, but not spendable on Arc until it is moved.
  const otherNetUsd = Math.max(0, Number(prox.portfolio?.onchain?.baseUsdc) || 0) + Math.max(0, Number(prox.portfolio?.onchain?.gatewayUsdc) || 0)
  const extraUsd = heldEurcUsd + arrivingUsd + otherNetUsd
  const walletUsdNum = (isBiz ? heldOnBankUsd + bizWalletUsd : Number(String(portfolio.totalUsd).replace(/[^0-9.-]/g, '')) + heldOnBankUsd) + extraUsd
  const totalUsdNum  = (Number.isFinite(walletUsdNum) ? walletUsdNum : 0) + bankUsd
  const displayTotal = bankUsd > 0 || heldOnBankUsd > 0 || extraUsd > 0 || isBiz ? totalUsdNum.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : portfolio.totalUsd
  // Where USDC held on the bank side goes back to: the person's own wallet (business: the business wallet, when it exists).
  const heldDestination = isBiz ? (bizWallet?.address ?? '') : proxAddress
  const homeLoading = isBiz ? prox.balanceUsd === null && !prox.balanceFailed : portfolio.isLoading
  const totalLocalNumber = localCcy.code !== 'USD' ? localCcy.localNumber(totalUsdNum) : null

  useEffect(() => {
    const arcBal = rawBalance !== undefined ? (Number(rawBalance) / 1e6).toFixed(2) : undefined
    if (address && arcBal) setMainWalletBalance(arcBal, address)
  }, [rawBalance, address, setMainWalletBalance])

  useSyncMultiChainBalances(address, setCrossChainBalances)

  const [hidden,      setHidden]      = useState(false)
  const [hydrated,    setHydrated]    = useState(false)
  const [tokenSheet,  setTokenSheet]  = useState<'USDC' | 'EURC' | 'USDT' | null>(null)
  const [rewardsOpen, setRewardsOpen] = useState(false)
  const [accountsOpen, setAccountsOpen] = useState(false)
  // Deposits the receiving bank's fee swallowed, and Nαn's own waiting fee: read when Accounts opens, to explain why money is not here.
  const [creditNotes, setCreditNotes] = useState<{ absorbed: Array<{ code: string; gross: number; fee: number; at?: string; sender?: string }>; owedFeeCount: number; refunds: MotionRefund[] } | null>(null)
  useEffect(() => { loadInboundFees(proxAddress) }, [proxAddress])
  useEffect(() => {
    if (!accountsOpen || !proxAddress) return
    let on = true
    callCustomer<{ absorbed?: Array<{ code: string; gross: number; fee: number; at?: string; sender?: string }>; owedFeeCount?: number; refunds?: MotionRefund[] }>(proxAddress, 'credit-notes')
      .then(r => { if (on) setCreditNotes({ absorbed: r.absorbed ?? [], owedFeeCount: r.owedFeeCount ?? 0, refunds: r.refunds ?? [] }) }).catch(() => undefined)
    return () => { on = false }
  }, [accountsOpen, proxAddress])
  const [addStep, setAddStep] = useState<'choose' | 'amount'>('choose')
  // Bank accounts (naira, USD, EUR, GBP, CAD, AED): a strip above the balance, 'wallet' being the NAN wallet total.
  const [bank, setBank] = useState('wallet')
  // Each workspace has its own bank accounts, so a switch always starts on its unified balance.
  useEffect(() => { const t = setTimeout(() => setBank('wallet'), 0); return () => clearTimeout(t) }, [ws.kind])
  const [addMoneyOpen, setAddMoneyOpen] = useState(() => takeAddMoneyRequest())
  // The desktop sidebar's Add money, while Home is already open.
  useEffect(() => {
    const open = () => setAddMoneyOpen(true)
    window.addEventListener(OPEN_ADD_MONEY_EVENT, open)
    return () => window.removeEventListener(OPEN_ADD_MONEY_EVENT, open)
  }, [])
  /** Inside Add money: true while the bank transfer currency list is showing. */
  /** Bank transfer on Add money: first the Nigerian or international choice, then the international currencies. */
  const [addBank, setAddBank] = useState<false | 'choose' | 'intl'>(false)
  const [abroadOpen, setAbroadOpen] = useState(false)
  const [receiveOpen, setReceiveOpen] = useState(false)
  /** The currency whose account page is open (from the Accounts list). */
  const [acctDetail, setAcctDetail] = useState<string | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  const [nameOpen, setNameOpen] = useState(false)
  const [payLinkOpen, setPayLinkOpen] = useState(false)
  // Opens on arrival when another screen asked for the Send card (the old "Transfer to" page now hands over to it).
  const [sendOpen, setSendOpen] = useState(() => takeSendCardRequest())
  // Send asked for from the desktop search while Home is already open.
  useEffect(() => {
    const open = () => setSendOpen(true)
    window.addEventListener(OPEN_SEND_EVENT, open)
    return () => window.removeEventListener(OPEN_SEND_EVENT, open)
  }, [])
  // History opens on arrival when another screen asked for it (the older Activity page hands over to it), and live when Home is already open.
  const [historyOpen, setHistoryOpen] = useState(() => takeHistoryRequest())
  useEffect(() => {
    const open = () => setHistoryOpen(true)
    window.addEventListener(OPEN_HISTORY_EVENT, open)
    return () => window.removeEventListener(OPEN_HISTORY_EVENT, open)
  }, [])
  const [selectedTx, setSelectedTx] = useState<ActivityItem | null>(null)
  const [period, setPeriod] = useState<Period>('week')

  /* eslint-disable react/set-state-in-effect */
  useEffect(() => { setHydrated(true) }, [])
  /* eslint-enable react/set-state-in-effect */

  // Greeting name: the name the person gave us (they can edit it from the greeting), otherwise the NAN name once claimed. Empty prompts them to add one.
  const name = profile.displayName?.trim() || (nanHandle ? `@${nanHandle.replace(/^@/, '')}` : '')

  const addMoney = () => setAddMoneyOpen(true)

  const onBank = bank !== 'wallet'
  // Deposits and payments on the bank accounts, shaped like wallet activity so History and the Financial overview can show them.
  // `amount` is the dollar value (for the unified view); `fiat` keeps the amount in the account's own currency.
  const bankItems = useMemo<ActivityItem[]>(() => bankActivity(prox.transactions, perUsd), [prox.transactions, perUsd])
  // History also reads the OTHER account's bank side (the business's while personal is open, and the other way round), only while History is open.
  const otherProx = useProximAccounts(historyOpen && bank === 'wallet' ? proxAddress : '', isBiz ? 'personal' : 'business')
  const otherBankItems = useMemo<ActivityItem[]>(() => bankActivity(otherProx.transactions, perUsd, isBiz ? 'bank account' : 'business account'), [otherProx.transactions, perUsd, isBiz])
  // A bank tab lists only that account's activity; Unified lists the wallet and every bank account together.
  // The business account shows only its own activity, never the personal wallet's.
  // The business wallet's own USDC and EURC payments (on Arc) join the bank side in the business workspace.
  const bizChainItems = useBusinessWalletActivity(isBiz ? (bizWallet?.address ?? '') : '')
  const source = useMemo(() => {
    if (onBank) return bankItems.filter(i => i.fiat?.code === bank)
    if (isBiz) return [...bizChainItems, ...bankItems]
    // A naira payout sent from the wallet is already saved as a wallet payment: its bank row is not listed a second time.
    const mine = onlyActivity(activity, 'personal')
    return [...mine, ...dropShownTwice(bankItems.filter(i => i.fiat?.code === 'NGN'), mine), ...bankItems.filter(i => i.fiat?.code !== 'NGN')]
  }, [onBank, bank, bankItems, activity, isBiz, bizChainItems])

  // Income and expenditure from this wallet's confirmed activity: the last 7 days, or the current calendar month.
  // Swaps and bridges only convert money, and a '-' payment request is not spending, so they are left out.
  const eurUsd = portfolio.eurUsdRate
  const totals = useMemo(() => {
    const now = new Date()
    const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
    const weekStart = startOfDay(now) - 6 * 86_400_000
    type Top = { name: string; total: number; count: number }
    const bump = (m: Map<string, Top>, name: string, amt: number) => {
      const key = name.toLowerCase()
      const cur = m.get(key) ?? { name, total: 0, count: 0 }
      cur.total += amt; cur.count += 1
      m.set(key, cur)
    }
    const top = (m: Map<string, Top>): Top | null => [...m.values()].sort((x, y) => y.total - x.total)[0] ?? null
    const sum = (inRange: (d: Date) => boolean) => {
      let income = 0, expenditure = 0
      const inEv: { t: number; amt: number }[] = [], outEv: { t: number; amt: number }[] = []
      const from = new Map<string, Top>(), to = new Map<string, Top>()
      for (const i of source) {
        if (!inRange(new Date(i.timestamp))) continue
        if (i.status !== 'confirmed' || i.type === 'swap' || i.type === 'bridge') continue
        // Everything is summed in dollars. EURC is converted at the current euro rate; with no rate it is left out, never guessed.
        const raw = Math.abs(Number(i.amount)) || 0
        const amt = onBank && i.fiat ? i.fiat.amount : activityToken(i) === 'EURC' ? raw * eurUsd : raw
        if (!amt) continue
        const who = typeof i.counterparty === 'string' ? i.counterparty.trim() : ''
        if (i.sign === '+') inEv.push({ t: new Date(i.timestamp).getTime(), amt })
        else if (i.type !== 'request') outEv.push({ t: new Date(i.timestamp).getTime(), amt })
        if (i.sign === '+') { income += amt; if (who) bump(from, who, amt) }
        else if (i.type !== 'request') { expenditure += amt; if (who) bump(to, who, amt) }
      }
      return { income, expenditure, inEv, outEv, topFrom: top(from), topTo: top(to) }
    }
    const short = (d: Date | number) => new Date(d).toLocaleDateString('en', { month: 'short', day: 'numeric' })
    const total = (evs: { t: number; amt: number }[], from: number, to: number) => evs.filter(e => e.t >= from && e.t < to).reduce((n, e) => n + e.amt, 0)
    const wk = sum(d => d.getTime() >= weekStart)
    const prevWk = sum(d => d.getTime() >= weekStart - 7 * 86_400_000 && d.getTime() < weekStart)
    const weekBars = (evs: { t: number; amt: number }[]) => Array.from({ length: 7 }, (_, k) => {
      const from = weekStart + k * 86_400_000
      return { label: new Date(from).toLocaleDateString('en', { weekday: 'short' }), value: total(evs, from, from + 86_400_000), active: k === 6 }
    })
    const inMonth = (m: Date) => (d: Date) => d.getFullYear() === m.getFullYear() && d.getMonth() === m.getMonth()
    const mo = sum(inMonth(now))
    const prevMo = sum(inMonth(new Date(now.getFullYear(), now.getMonth() - 1, 1)))
    const monthBars = (evs: { t: number; amt: number }[]) => Array.from({ length: 4 }, (_, k) => {
      const from = new Date(now.getFullYear(), now.getMonth(), 1 + k * 7).getTime()
      const to = k === 3 ? new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime() : new Date(now.getFullYear(), now.getMonth(), 8 + k * 7).getTime()
      return { label: `Week ${k + 1}`, value: total(evs, from, to), active: Math.min(3, Math.floor((now.getDate() - 1) / 7)) === k }
    })
    return {
      week:  { ...wk, prevIncome: prevWk.income, prevExpenditure: prevWk.expenditure, incomeBars: weekBars(wk.inEv), spendBars: weekBars(wk.outEv), label: `${short(weekStart)} – ${short(now)}` },
      month: { ...mo, prevIncome: prevMo.income, prevExpenditure: prevMo.expenditure, incomeBars: monthBars(mo.inEv), spendBars: monthBars(mo.outEv), label: now.toLocaleDateString('en', { month: 'long' }) },
    }
  }, [source, eurUsd, onBank])

  // Same display currency as the balance: converted with the live rate when one is set, otherwise USD.
  const money = (usd: number) => {
    if (onBank) return `${currencySymbol(bank) || `${bank} `}${usd.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    const local = totalLocalNumber ? localCcy.localNumber(usd) : null
    return local
      ? `${currencySymbol(localCcy.code)}${local}`
      : `$${usd.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
  /** An entry's worth in dollars, the same way the totals above count it. */
  const historyValue = (i: ActivityItem) => { const raw = Math.abs(Number(i.amount)) || 0; return onBank && i.fiat ? i.fiat.amount : activityToken(i) === 'EURC' ? raw * eurUsd : raw }
  const current = totals[period]
  // Change against the period before, in percent. Without anything before it there is nothing to compare, so nothing is shown.
  const pct = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null)
  // Only what came in and what went out. A real zero is still shown.
  const insights: Insight[] = [
    { id: 'income', tone: 'income', label: 'You received', value: money(current.income), raw: current.income },
    { id: 'spend', tone: 'spend', label: 'You spent', value: money(current.expenditure), raw: current.expenditure },
  ]
  // A transaction is shown in the currency it really happened in (a dollar account in dollars, USDC in dollars, EURC in euros),
  // and the line under it gives the same amount in the currency of the balance, so the two are never confused.
  const sgn = (i: ActivityItem) => (i.sign === '+' ? '+' : '−')
  const fmtTx = (i: ActivityItem) => {
    if (i.fiat) return `${sgn(i)}${currencySymbol(i.fiat.code) || `${i.fiat.code} `}${i.fiat.amount.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    return formatAmount(i)
  }
  /** The currency a transaction was made in, as an ISO code. */
  const originCode = (i: ActivityItem) => i.fiat?.code ?? (activityToken(i) === 'EURC' ? 'EUR' : 'USD')
  const equivTx = (i: ActivityItem): string | null => {
    if (originCode(i) === localCcy.code) return null
    // A payout that went out in the balance's own currency shows what was really sent, not a rate guess.
    if (i.converted?.code === localCcy.code && i.converted.amount > 0) return `${currencySymbol(localCcy.code) || `${localCcy.code} `}${i.converted.amount.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    const usd = Math.abs(Number(i.amount))
    if (!Number.isFinite(usd) || usd <= 0) return null
    const inUsd = activityToken(i) === 'EURC' && !i.fiat ? usd * eurUsd : usd
    if (localCcy.code === 'USD') return `≈ $${inUsd.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    const local = localCcy.localNumber(inUsd)
    return local ? `≈ ${currencySymbol(localCcy.code)}${local}` : null
  }
  // History by space: the person's own, the business account, and the agent wallet. Each reads only its own records, so one space's money never shows in another's totals.
  const historySpaces = useMemo(() => {
    const personalWith = (bank: ActivityItem[]) => {
      const mine = onlyActivity(activity, 'personal')
      return [...mine, ...dropShownTwice(bank.filter(i => i.fiat?.code === 'NGN'), mine), ...bank.filter(i => i.fiat?.code !== 'NGN')]
    }
    const personal = personalWith(isBiz ? otherBankItems : bankItems)
    const business = isBiz ? [...bizChainItems, ...bankItems] : [...onlyActivity(activity, 'business'), ...otherBankItems]
    const agent = onlyActivity(activity, 'agent')
    return [
      { id: 'personal' as const, label: 'Personal', items: personal },
      ...(isBiz || business.length > 0 ? [{ id: 'business' as const, label: 'Business', items: business }] : []),
      ...(agent.length > 0 ? [{ id: 'agent' as const, label: 'Agent wallet', items: agent }] : []),
    ]
  }, [activity, isBiz, bankItems, otherBankItems, bizChainItems])
  const recent = useMemo(
    () => [...source].sort((x, y) => new Date(y.timestamp).getTime() - new Date(x.timestamp).getTime()),
    [source],
  )
  const shownCode = totalLocalNumber ? localCcy.code : 'USD'

  const positionsFor = (sym: 'USDC' | 'EURC' | 'USDT') =>
    portfolio.networks.flatMap(n => n.positions.filter(p => p.symbol === sym))

  const bankAcct = onBank ? banks[bank] : undefined
  const fmt2 = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  // A bank tab shows that currency's balance, or zero when there is nothing yet. Account numbers live under Add money, Bank transfer.
  const bankSymbol = currencySymbol(bank) || `${bank} `
  const bankText = fmt2(bankAcct?.balance ?? prox.held[bank] ?? (bank === 'NGN' ? nairaBalance : undefined) ?? 0)
  // The big balance below shows the selected currency, so the strip only needs the codes.
  const strip = [
    { id: 'wallet', label: 'Unified' },
    // Only the fiat currencies the person actually holds. The rest are opened from Add money, then Bank transfer.
    // The business shows only a currency that holds money, so its strip is as short as a person's (its many opened accounts stay under Add money).
    ...BANK_CURRENCIES.filter(code => isBiz ? (prox.held[code] ?? banks[code]?.balance ?? 0) > 0 : (!!banks[code] || (prox.held[code] ?? 0) > 0))
      // The currencies the person holds money in come first, biggest first (compared in dollars). The rest keep their usual order.
      .map((code, i) => { const held = prox.held[code] ?? banks[code]?.balance ?? 0, r = perUsd[code]; return { code, i, usd: held > 0 ? (r ? held / r : held) : 0 } })
      .sort((x, y) => (y.usd > 0 ? 1 : 0) - (x.usd > 0 ? 1 : 0) || y.usd - x.usd || x.i - y.i)
      .map(({ code }) => ({ id: code, label: code, flag: currencyFlag(code) })),
  ]

  // What the desktop Home shows: the balance in the chosen currency (with its flag), what makes it up, and this workspace's own activity.
  const asMoney = (usd: number) => totalLocalNumber ? `${currencySymbol(localCcy.code)}${localCcy.localNumber(usd)}` : `$${fmt2(usd)}`
  const walletUsdc = isBiz ? (bizWallet ? bw.usdc : 0) : Number(portfolio.byToken.USDC.quantity) || 0
  const walletEurcUsd = isBiz ? (bizWallet ? (eurPerUsd ? bw.eurc / eurPerUsd : bw.eurc) : 0) : (Number(portfolio.byToken.EURC.quantity) || 0) * eurUsd
  const fiatRows = Object.entries(proxFiat).map(([code, amt]) => ({ code, usd: perUsd[code] ? amt / perUsd[code] : 0 })).filter(r => r.usd > 0)
  const knownUsd = walletUsdc + walletEurcUsd + heldOnBankUsd + extraUsd + fiatRows.reduce((n, r) => n + r.usd, 0)
  // When the bank side could not be read, the total is missing what it holds: say so instead of showing a lower figure as if it were complete.
  const partialNote = prox.balanceFailed ? 'Some balances could not load. Pull to refresh.' : heldValue.unpriced.length ? `${heldValue.unpriced.join(', ')} ${heldValue.unpriced.length === 1 ? 'is' : 'are'} waiting for an exchange rate, so the total is not complete yet.` : null
  const otherUsd = Math.max(0, (Number.isFinite(totalUsdNum) ? totalUsdNum : 0) - knownUsd)
  const dashboardData: DashboardData | undefined = dashboardHome ? {
    loading: homeLoading,
    headline: onBank ? bankText : (totalLocalNumber ?? displayTotal),
    symbol: onBank ? bankSymbol : totalLocalNumber ? currencySymbol(localCcy.code) : '$',
    code: onBank ? bank : shownCode,
    flag: currencyFlag(onBank ? bank : shownCode),
    label: onBank ? `${bank === 'NGN' ? 'Naira' : bank} balance` : isBiz ? 'Available balance' : 'Total balance',
    subline: onBank ? null : partialNote ? partialNote : isBiz ? (totalLocalNumber ? `$${displayTotal} USD equivalent` : null) : totalLocalNumber ? `$${displayTotal} USD` : ngnPerUsd ? `≈ ₦${(totalUsdNum * ngnPerUsd).toLocaleString('en', { maximumFractionDigits: 0 })}` : null,
    totalUsd: Number.isFinite(totalUsdNum) ? totalUsdNum : 0,
    totalText: asMoney(Number.isFinite(totalUsdNum) ? totalUsdNum : 0),
    strip, stripSel: bank, onStrip: setBank,
    holdings: [
      { label: 'USDC', flag: currencyFlag('USD'), color: C.blue, text: asMoney(walletUsdc) },
      { label: 'EURC', flag: currencyFlag('EUR'), color: '#0099CC', text: asMoney(walletEurcUsd) },
      ...(heldEurcUsd >= 0.01 ? [{ label: 'EURC at bank', flag: currencyFlag('EUR'), color: '#0099CC', text: asMoney(heldEurcUsd) }] : []),
      ...(arrivingUsd >= 0.01 ? [{ label: 'Arriving', color: '#8A94A6', text: asMoney(arrivingUsd) }] : []),
      ...(heldOnBankUsd > 0 ? [{ label: 'USDC at bank', flag: currencyFlag('USD'), color: '#6366F1', text: asMoney(heldOnBankUsd) }] : []),
      ...fiatRows.map(r => ({ label: r.code, flag: currencyFlag(r.code), color: r.code === 'NGN' ? '#00A651' : '#F59E0B', text: asMoney(r.usd) })),
      ...(otherUsd >= 0.01 ? [{ label: 'Other', color: '#8A94A6', text: asMoney(otherUsd) }] : []),
    ],
    recent, fmtTx, equivTx,
    onSeeAll: () => setHistoryOpen(true),
    ...(isBiz ? { business: { name: ws.label }, onDeposit: () => setReceiveOpen(true) } : {}),
  } : undefined

  return (
    <div className={dashboardHome ? undefined : 'nan-home'} style={{ fontFamily: F }}>
      {dashboardHome ? (
        // Desktop, personal and business: Home is the Dashboard layout, fed with the same unified balance, bank accounts and activity as the phone. Add Money and Send open Home's own cards, which are below.
        <DashboardPage onAddMoney={addMoney} onSend={() => setSendOpen(true)} data={dashboardData} />
      ) : (
      <HomeCalm
        C={C}
        name={name}
        hidden={hidden}
        onToggleHidden={() => setHidden(h => !h)}
        onOpenAccounts={() => setAccountsOpen(true)}
        held={!isBiz ? undefined : { amount: hidden ? '••••' : prox.balanceUsd === null ? (prox.balanceFailed ? 'Tap to retry' : '…') : `$${Math.max(0, prox.balanceUsd).toFixed(2)}`, onOpen: () => setHeldOpen(true) }}
        isLoading={homeLoading}
        business={isBiz ? { name: ws.label, canExchange: !!bizWallet, verified: prox.verified === true } : undefined}
        onWorkspace={() => setWorkspaceOpen(true)}
        formatUsd={money}
        onMoveMoney={() => setMoveOpen(true)}
        headline={onBank ? bankText : (totalLocalNumber ?? displayTotal)}
        symbol={onBank ? bankSymbol : totalLocalNumber ? currencySymbol(localCcy.code) : '$'}
        currencyCode={onBank ? bank : shownCode}
        subline={onBank ? null : partialNote ? partialNote : isBiz ? (totalLocalNumber ? `$${displayTotal} USD equivalent` : null) : totalLocalNumber ? `$${displayTotal} USD · Spend globally` : ngnPerUsd ? `≈ ₦${(totalUsdNum * ngnPerUsd).toLocaleString('en', { maximumFractionDigits: 0 })} · Spend globally` : 'Spend globally'}
        currencyChip={{ flag: currencyFlag(onBank ? bank : shownCode), code: onBank ? bank : shownCode }}
        balanceLabel={onBank ? `${bank === 'NGN' ? 'Naira' : bank} balance` : isBiz ? 'Available balance' : undefined}
        hasWallet={hasWallet}
        hydrated={hydrated}
        strip={strip}
        stripSel={bank}
        onStrip={setBank}
        formatTx={fmtTx}
        equivTx={equivTx}
        incomeChange={pct(current.income, current.prevIncome)}
        spendChange={pct(current.expenditure, current.prevExpenditure)}
        incomeBars={current.incomeBars}
        spendBars={current.spendBars}
        nanHandle={nanHandle}
        recent={recent}
        insights={insights}
        period={period}
        onPeriod={setPeriod}
        rangeLabel={current.label}
        go={setActiveView}
        onAddMoney={addMoney}
        onSend={() => setSendOpen(true)}
        onAddName={() => setNameOpen(true)}
        onNanName={() => setPayLinkOpen(true)}
        onSeeAll={() => setHistoryOpen(true)}
        onSelectTx={setSelectedTx}
      />
      )}

      {scanOpen && !isBiz && (
        <TopCard C={C} title="Scan to pay" onClose={() => setScanOpen(false)}>
          <QRScanModal
            embedded
            onClose={() => setScanOpen(false)}
            onScan={to => {
              setScanOpen(false)
              try { localStorage.setItem('nan_send_prefill', JSON.stringify({ to, amount: '', note: '', currency: 'USDC' })) } catch { /* ignore */ }
              setActiveView('send')
            }}
          />
        </TopCard>
      )}

      {sendOpen && isBiz && <BusinessSendCard C={C} address={proxAddress} onClose={() => setSendOpen(false)} onGo={view => { setSendOpen(false); if (view === 'send-abroad') setAbroadOpen(true); else setActiveView(view) }} onSent={() => { prox.reload(); void bw.refetchBalances() }} wallet={bizWallet} balances={bizWallet ? { usdc: bw.loadingBalances ? null : bw.usdc, eurc: bw.loadingBalances ? null : bw.eurc } : { usdc: prox.balanceUsd, eurc: null }} />}

      {sendOpen && !isBiz && <SendMoneyCard C={C} address={proxAddress || address} onClose={() => setSendOpen(false)} onGo={view => { setSendOpen(false); if (view === 'send-abroad') setAbroadOpen(true); else setActiveView(view) }} onScan={() => { setSendOpen(false); setScanOpen(true) }} />}

      {nameOpen && <AddNameSheet C={C} onClose={() => setNameOpen(false)} />}

      {payLinkOpen && <NanNameCard C={C} nanHandle={nanHandle} onClose={() => setPayLinkOpen(false)} onClaim={() => { setPayLinkOpen(false); setActiveView('nan-name') }} />}

      {historyOpen && (
        <TransactionsPage C={C} fmt={fmtTx} equiv={equivTx} money={money} valueOf={historyValue} items={recent} spaces={onBank ? undefined : historySpaces} initialSpace={isBiz ? 'business' : 'personal'} ownAddress={address} onClose={() => setHistoryOpen(false)} />
      )}

      {selectedTx && (
        <TxDetailSheet C={C} item={selectedTx} fmt={fmtTx} equiv={equivTx} ownAddress={address} onClose={() => setSelectedTx(null)} />
      )}

      {addMoneyOpen && !addBank && (
        <CenterCard full bare={addStep === 'amount'} C={C} title="Add money" subtitle="Choose how to top up" Icon={Plus} onClose={() => setAddMoneyOpen(false)}>
          <AddMoneyChooser onStep={setAddStep} C={C} business={isBiz} nanHandle={isBiz ? undefined : nanHandle} onClaim={isBiz ? undefined : () => { setAddMoneyOpen(false); setActiveView('nan-name') }} onMove={() => { setAddMoneyOpen(false); setMoveOpen(true) }}
            onBank={() => { if (bizCheck === 'unverified' || bizCheck === 'pending') { setAddMoneyOpen(false); setActiveView('business-account') } else setAddBank('choose') }}
            onReceive={() => { setAddMoneyOpen(false); setReceiveOpen(true) }} onGo={view => { setAddMoneyOpen(false); setActiveView(view) }} onClose={() => setAddMoneyOpen(false)} />
        </CenterCard>
      )}

      {addMoneyOpen && addBank === 'choose' && (
        <CenterCard full C={C} title="Bank transfer" subtitle="Choose the account you want" Icon={Landmark} onClose={() => setAddBank(false)}>
          <BankTransferChoice C={C} onNaira={() => setAcctDetail('NGN')} onInternational={() => setAddBank('intl')} />
        </CenterCard>
      )}

      {addMoneyOpen && addBank === 'intl' && (
        <CenterCard full C={C} title="International account" subtitle="Choose the currency" Icon={Globe} onClose={() => setAddBank('choose')}>
          <div>
            <BankAccountsList C={C} byCode={banks} codes={intlCodes} onChanged={prox.reload} verified={prox.verified} onOpen={code => setAcctDetail(code)} />
          </div>
        </CenterCard>
      )}

      {abroadOpen && (
        <CenterCard full C={C} title="Send abroad" subtitle="Pay in another currency" Icon={Globe} onClose={() => setAbroadOpen(false)}>
          <BusinessVerifyGate><SendAbroadPage /></BusinessVerifyGate>
        </CenterCard>
      )}

      {receiveOpen && <ReceiveCryptoCard C={C} business={isBiz} nanHandle={nanHandle} address={(isBiz ? bizArc : (proxAddress || address)) ?? ''} onClose={() => setReceiveOpen(false)} />}

      {accountsOpen && (() => {
        // Everything on its way to or from the accounts (already counted in the total as Arriving) and recent refunds, by account.
        const pocketLines = (code: string) => heldLines(code, prox.portfolio?.fiatBalances ?? [], prox.portfolio?.nairaVaBalanceNgn)
        const fiatPending = (prox.portfolio?.fiatBalances ?? []).map(p => ({ currency: String(p.currency).toUpperCase(), pending: Number(p.pending) || 0 }))
        const pendingIn: Record<string, number> = {}
        for (const p of fiatPending) if (p.pending > 0) pendingIn[p.currency] = (pendingIn[p.currency] ?? 0) + p.pending
        const motion = buildMotion({ fiatBalances: fiatPending, conversions: convs, transactions: prox.transactions, refunds: creditNotes?.refunds ?? [] })
        const fiatRow = (code: string): OverviewRow => {
          const bal = banks[code]?.balance ?? prox.held[code] ?? (code === 'NGN' ? nairaBalance : undefined) ?? 0
          const sym = currencySymbol(code) || `${code} `
          return {
            id: code, label: code === 'NGN' ? 'Naira' : code, sub: code === 'NGN' ? 'NGN' : (BANK_TITLES[code] ?? undefined), flagCode: code,
            usd: perUsd[code] ? bal / (perUsd[code]) : 0, amountText: `${sym}${fmt2(bal)}`, fmt: n => `${sym}${fmt2(n)}`,
            actions: [{ label: 'Account details', onClick: () => setAcctDetail(code) }],
            // Money still clearing into this account, and whether the person has the account at all (a missing one stays listed, so it is one tap to open).
            ...(pendingIn[code] > 0 ? { pendingText: `+${motionMoney(code, pendingIn[code])} clearing` } : {}),
            opened: !!banks[code] || bal > 0 || pendingIn[code] > 0 || (code === 'NGN' && nairaBalance !== undefined),
            // Which account holds it, when more than one does (for example the dedicated naira account and a global naira account, or a company's pocket).
            ...(pocketLines(code).length > 1 ? { held: pocketLines(code).map(l => ({ label: l.label, amountText: `${sym}${fmt2(l.amount)}`, ...(l.pending > 0 ? { pendingText: `+${sym}${fmt2(l.pending)} clearing` } : {}) })) } : {}),
          }
        }
        const leave = (fn: () => void) => () => { setAccountsOpen(false); fn() }
        const eurcAmt = isBiz ? (bizWallet ? bw.eurc : 0) : Number(portfolio.byToken.EURC.quantity) || 0
        const stableActions = [{ label: 'Add money', onClick: leave(addMoney) }, { label: 'Send', onClick: leave(() => setSendOpen(true)) }]
        // Every currency, the ones holding money first and Naira ahead of the rest.
        const currencyRows = [...BANK_CURRENCIES].map(fiatRow)
          .map((r, i) => ({ r, i })).sort((a, b) => (b.r.usd > 0 ? 1 : 0) - (a.r.usd > 0 ? 1 : 0) || b.r.usd - a.r.usd || (a.r.id === 'NGN' ? -1 : 0) - (b.r.id === 'NGN' ? -1 : 0) || a.i - b.i).map(x => x.r)
        return (
          <BalanceOverview C={C} hidden={hidden} money={money} totalUsd={Number.isFinite(totalUsdNum) ? totalUsdNum : 0}
            stables={[
              { id: 'USDC', label: 'USDC', sub: 'USD Coin · Arc', token: 'USDC', usd: walletUsdc, amountText: `$${fmt2(walletUsdc)}`, fmt: n => `$${fmt2(n)}`, actions: stableActions },
              { id: 'EURC', label: 'EURC', sub: 'Euro Coin · Arc', token: 'EURC', usd: walletEurcUsd, amountText: `€${fmt2(eurcAmt)}`, fmt: n => `€${fmt2(n)}`, actions: stableActions },
            ]}
            currencies={currencyRows}
            motion={motion}
            extras={[
              ...(isBiz && bw.canHaveWallet && bw.wallet === null ? [{ id: 'bizwallet', label: 'Business wallet', sub: bw.error || 'Create it to hold USDC and EURC', amountText: bw.creating ? 'Creating…' : 'Create', onClick: () => { void bw.create() } }] : []),
              ...(otherNetUsd >= 0.01 ? [{ id: 'othernet', label: 'USDC on other networks', sub: 'Held for you on Base or Gateway. Not spendable on Arc until it is moved.', amountText: `$${fmt2(otherNetUsd)}`, onClick: () => undefined }] : []),
              ...(heldOnBankUsd >= 0.01 ? [{ id: 'held', label: 'Held money', sub: 'Waiting to move to your wallet', amountText: `$${fmt2(heldOnBankUsd)}`, onClick: leave(() => setHeldOpen(true)) }] : []),
              ...(!isBiz && portfolio.nonArcNetworksWithBalance > 0 ? [{ id: 'chains', label: 'Other chains', sub: `${portfolio.nonArcNetworksWithBalance} ${portfolio.nonArcNetworksWithBalance === 1 ? 'network' : 'networks'}`, amountText: `$${portfolio.nonArcTotalUsd}`, onClick: leave(() => setTokenSheet('USDC')) }] : []),
            ]}
            rewards={isBiz ? undefined : { onOpen: leave(() => setRewardsOpen(true)) }}
            footer={(
              <>
                {prox.balanceFailed && <div role="status" style={{ margin: '14px 2px 0', fontSize: 13, color: C.t2 }}>Some balances could not load. <button onClick={() => { prox.reload(); portfolio.refetch() }} style={{ border: 'none', background: 'none', padding: 0, color: C.blue, fontWeight: 600, fontFamily: F, cursor: 'pointer' }}>Try again</button></div>}
                {convActionNeeded && <div role="status" style={{ margin: '14px 2px 0', fontSize: 13, color: C.blue, fontWeight: 500 }}>A conversion needs your reply. Open the account to answer the request.</div>}
                <div style={{ marginTop: 14 }}>
                  <CreditStatus C={C} reasons={creditReasons({
                    held: Object.entries(proxFiat).map(([code, amount]) => ({ code, amount, usd: perUsd[code] ? amount / perUsd[code] : 0 })).filter(r => r.code !== 'NGN2'),
                    pending: (prox.portfolio?.fiatBalances ?? []).map(p => ({ code: p.currency, pending: p.pending })),
                    conversions: convs, absorbed: creditNotes?.absorbed ?? [], owedFeeCount: creditNotes?.owedFeeCount ?? 0, readOnly: prox.readOnly,
                  })} />
                </div>
              </>
            )}
            onReport={leave(() => setActiveView('exports'))}
            onClose={() => setAccountsOpen(false)} />
        )
      })()}

      {acctDetail === 'NGN' && proxAddress && (
        <NairaDepositPage C={C} address={proxAddress} acct={banks.NGN} held={prox.held.NGN ?? nairaBalance} onChanged={prox.reload} onClose={() => setAcctDetail(null)} />
      )}
      {acctDetail && acctDetail !== 'NGN' && (
        <CenterCard C={C} title={`${displayCode(acctDetail)} account`} subtitle="Your account details" Icon={Landmark} onClose={() => setAcctDetail(null)} zIndex={1200}>
          <BankAccountDetail C={C} code={acctDetail} acct={banks[acctDetail]} unavailable={!banks[acctDetail] && acctDetail !== 'NGN' && acctDetail !== 'NGN2' && prox.verified} onChanged={prox.reload} address={proxAddress} held={prox.held[acctDetail] ?? (acctDetail === 'NGN' ? nairaBalance : undefined)} />
        </CenterCard>
      )}

      {workspaceOpen && (
        <WorkspaceSheet
          C={C} kind={ws.kind} info={ws.info} personalName={name}
          onSwitch={ws.switchTo}
          onOpenBusiness={() => { setWorkspaceOpen(false); setActiveView('business-account') }}
          onClose={() => setWorkspaceOpen(false)}
        />
      )}

      {moveOpen && (
        <Sheet title="Move money" onClose={() => setMoveOpen(false)} zIndex={1300}>
          {/* Both sides are Nαn wallets: money moves between them on Arc. The payment partner holds no dollars. */}
          <MoveMoney address={proxAddress} kind={ws.kind} onDone={() => { void ws.refresh(); void bw.refetchBalances(); portfolio.refetch() }} />
        </Sheet>
      )}

      {heldOpen && (
        <Sheet title="Held money" onClose={() => setHeldOpen(false)} zIndex={1300}>
          <HeldMoneySheet C={C} address={proxAddress} kind={ws.kind} held={prox.balanceUsd} failed={prox.balanceFailed} destination={heldDestination}
            onReload={() => prox.reload()} onCreateWallet={isBiz && bw.canHaveWallet && bw.wallet === null ? () => void bw.create() : undefined} creatingWallet={bw.creating}
            onDone={() => { prox.reload(); void bw.refetchBalances(); portfolio.refetch() }} />
        </Sheet>
      )}

      {isBiz && bw.canHaveWallet && bw.wallet === null && !walletLater && !bw.setupOpen && (
        <Sheet title="Business wallet" onClose={() => setWalletLater(true)} zIndex={1250}>
          <BusinessWalletStep bw={bw} onSkip={() => setWalletLater(true)} />
        </Sheet>
      )}

      {bw.setupOpen && (
        <Sheet title="Business wallet" onClose={bw.closeSetup} zIndex={1300}>
          <CircleEmailLogin mode="business" onSuccess={() => { const w = cachedBusinessWallet(); if (w) bw.onSetupDone(w) }} />
        </Sheet>
      )}

      {rewardsOpen && <RewardsSheet onClose={() => setRewardsOpen(false)} />}

      {tokenSheet && (
        <TokenNetworkSheet
          symbol={tokenSheet}
          positions={positionsFor(tokenSheet)}
          totalQuantity={portfolio.byToken[tokenSheet].quantity}
          totalUsdValue={portfolio.byToken[tokenSheet].usdValue}
          gatewayAvailable={portfolio.gatewayAvailable}
          gatewayPending={portfolio.gatewayPending}
          eurUsdRate={portfolio.eurUsdRate}
          hidden={hidden}
          onClose={() => setTokenSheet(null)}
        />
      )}
    </div>
  )
}
