import { useState, useEffect, useMemo } from 'react'
import { useAccount, useReadContract } from 'wagmi'
import { erc20Abi } from 'viem'
import { Plus, Send, ArrowLeftRight, ArrowDownToLine, Bot } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { getUsdc } from '../../onchain-facts'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useSyncMultiChainBalances } from '../../hooks/useMultiChainBalances'
import { usePortfolioBalances } from '../../hooks/usePortfolioBalances'
import { useFxRates } from '../../hooks/useFxRates'
import { useNanName } from '../../hooks/useNanName'
import { nairaRampVisible } from '../../lib/naira-ramp'
import { showAddMoneySheet } from '../../lib/add-money-sheet'
import { useDisplayCurrency, useFxRate, formatLocalNumber } from '../../lib/display-currency'
import { TokenNetworkSheet } from './TokenNetworkSheet'
import { RewardsSheet } from './RewardsSheet'
import { HomeHeader } from '../home/HomeHeader'
import { BalanceHero } from '../home/BalanceHero'
import { QuickActions, type QuickAction } from '../home/QuickActions'
import { AccountCards } from '../home/AccountCards'
import { AccountsSheet } from '../home/AccountsSheet'
import { PeriodSummary, type Period } from '../home/PeriodSummary'
import { FxTicker, type FxPair } from '../home/FxTicker'
import { PayLinkCard } from '../home/PayLinkCard'
import { RecentActivity } from '../home/RecentActivity'
import { F, cardBox, currencySymbol } from '../home/shared'
import '../home/home.css'

const ARC = 5042
const FX_PAIRS = ['GBP', 'NGN', 'GHS', 'KES', 'ZAR', 'JPY'] as const

/**
 * Home dashboard. This file owns the data (wallet, portfolio, FX, activity, NAN name)
 * and navigation; every visual section lives in src/components/home/.
 */
export function HomePage() {
  const C = useNanTheme()
  const { address: wagmiAddress, isConnected } = useAccount()
  const {
    activity, setActiveView, auth, profile, nanHandle, setNanHandle,
    setMainWalletBalance, setCrossChainBalances,
  } = useAppStore()

  const address   = wagmiAddress ?? (auth?.circleWalletAddress as `0x${string}` | undefined)
  const hasWallet = isConnected || !!auth?.circleWalletAddress

  // Resolve the NAN handle here so the name nudge hides as soon as one exists.
  const { resolveName, registrySet } = useNanName()
  useEffect(() => {
    if (!address || !registrySet || nanHandle) return
    resolveName(address).then(h => { if (h) setNanHandle(h) }).catch(() => {})
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, registrySet])

  // Single-chain Arc USDC read: the store setter expects the Arc balance for the payment watcher.
  const usdcFact = getUsdc(ARC)
  const { data: rawBalance } = useReadContract({
    address: usdcFact?.address as `0x${string}`,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: ARC,
    query: { enabled: !!address && !!usdcFact, refetchInterval: 30_000 },
  })

  const portfolio = usePortfolioBalances(address)
  const { usdPerEur, rates } = useFxRates()
  const localCcy  = useDisplayCurrency()
  const ngnPerUsd = useFxRate('NGN')

  const displayTotal     = portfolio.totalUsd
  const totalUsdNum      = Number(String(displayTotal).replace(/[^0-9.-]/g, ''))
  const totalLocalNumber = localCcy.code !== 'USD' ? localCcy.localNumber(totalUsdNum) : null
  // Account card: the chosen display currency, otherwise NGN from its live rate. Never invented.
  const localCard = totalLocalNumber
    ? { code: localCcy.code, amount: totalLocalNumber }
    : ngnPerUsd && Number.isFinite(totalUsdNum)
      ? { code: 'NGN', amount: formatLocalNumber(totalUsdNum, ngnPerUsd) }
      : null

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
  const [period, setPeriod] = useState<Period>('week')

  /* eslint-disable react/set-state-in-effect */
  useEffect(() => { setHydrated(true) }, [])
  /* eslint-enable react/set-state-in-effect */

  // NAN handle wins; otherwise the email prefix (never a raw 0x address), then the profile name.
  const emailPrefix = auth?.email && auth.email.includes('@') && !auth.email.startsWith('0x')
    ? auth.email.split('@')[0]
    : null
  const name = nanHandle
    ? `@${nanHandle}`
    : emailPrefix || profile.displayName?.split(' ')[0] || ''

  const fxPairs = useMemo<FxPair[]>(() => {
    const list: FxPair[] = []
    if (usdPerEur) list.push({ pair: 'EUR/USD', value: usdPerEur })
    for (const c of FX_PAIRS) if (rates[c]) list.push({ pair: `${c}/USD`, value: 1 / rates[c] })
    return list
  }, [usdPerEur, rates])

  const addMoney = () => (nairaRampVisible() ? showAddMoneySheet(setActiveView) : setActiveView('onramp'))

  const actions: QuickAction[] = [
    { id: 'add',     label: 'Add money', Icon: Plus,           onClick: addMoney },
    { id: 'send',    label: 'Send',    Icon: Send,            primary: true, onClick: () => setActiveView('send') },
    { id: 'receive', label: 'Receive', Icon: ArrowDownToLine, onClick: () => setActiveView('receive') },
    { id: 'trade',   label: 'Trade',   Icon: ArrowLeftRight,  onClick: () => setActiveView('trade') },
    { id: 'ai',      label: 'NAN AI',  Icon: Bot,             ai: true, onClick: () => setActiveView('agent') },
  ]

  // Income and expenditure from this wallet's confirmed activity: the last 7 days, or the current calendar month.
  // Swaps and bridges only convert money, and a '-' payment request is not spending, so they are left out.
  const totals = useMemo(() => {
    const now = new Date()
    const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
    const weekStart = startOfDay(now) - 6 * 86_400_000
    const sum = (inRange: (d: Date) => boolean) => {
      let income = 0, expenditure = 0
      for (const i of activity) {
        if (!inRange(new Date(i.timestamp))) continue
        if (i.status !== 'confirmed' || i.type === 'swap' || i.type === 'bridge') continue
        const amt = Math.abs(Number(i.amount)) || 0
        if (i.sign === '+') income += amt
        else if (i.type !== 'request') expenditure += amt
      }
      return { income, expenditure }
    }
    const short = (d: Date | number) => new Date(d).toLocaleDateString('en', { month: 'short', day: 'numeric' })
    return {
      week:  { ...sum(d => d.getTime() >= weekStart), label: `${short(weekStart)} – ${short(now)}` },
      month: { ...sum(d => d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()), label: now.toLocaleDateString('en', { month: 'long' }) },
    }
  }, [activity])

  // Same display currency as the balance: converted with the live rate when one is set, otherwise USD.
  const money = (usd: number) => {
    const local = totalLocalNumber ? localCcy.localNumber(usd) : null
    return local
      ? `${currencySymbol(localCcy.code)}${local}`
      : `$${usd.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
  const current = totals[period]
  const net = current.income - current.expenditure

  const positionsFor = (sym: 'USDC' | 'EURC' | 'USDT') =>
    portfolio.networks.flatMap(n => n.positions.filter(p => p.symbol === sym))

  return (
    <div className="nan-home" style={{ fontFamily: F }}>
      <HomeHeader
        C={C}
        name={name}
        avatarUrl={profile.avatarUrl}
        showNameNudge={hydrated && !nanHandle}
        onProfile={() => setActiveView('profile')}
        onGetName={() => setActiveView('nan-name')}
        onSearch={() => setActiveView('search')}
      />

      <div className="nan-home-cols">
        <div style={{ minWidth: 0 }}>
          <BalanceHero
            C={C}
            hidden={hidden}
            onToggleHidden={() => setHidden(h => !h)}
            onOpenAccounts={() => setAccountsOpen(true)}
            isLoading={portfolio.isLoading}
            hasWallet={hasWallet}
            hydrated={hydrated}
            headline={totalLocalNumber ?? displayTotal}
            currencyCode={totalLocalNumber ? localCcy.code : 'USD'}
            symbol={totalLocalNumber ? currencySymbol(localCcy.code) : '$'}
            subline={totalLocalNumber ? `≈ $${displayTotal} USD` : null}
            updatedAt={portfolio.lastUpdated}
            onRefresh={() => portfolio.refetch()}
          >
            <div style={{ display: 'grid', gap: 12 }}>
              <QuickActions C={C} actions={actions} />
              <PayLinkCard C={C} nanHandle={nanHandle} onGetName={() => setActiveView('nan-name')} embedded />
            </div>
          </BalanceHero>

          <div style={cardBox(C)}>
            <RecentActivity
              C={C}
              activity={activity}
              onViewAll={() => setActiveView('activity')}
              onSend={() => setActiveView('send')}
              onReceive={() => setActiveView('receive')}
            />
          </div>
        </div>

        <div style={{ minWidth: 0 }}>
          <PeriodSummary
            C={C}
            period={period}
            onPeriod={setPeriod}
            rangeLabel={current.label}
            income={money(current.income)}
            expenditure={money(current.expenditure)}
            net={`${net >= 0 ? '+' : '−'}${money(Math.abs(net))}`}
            netPositive={net > 0}
            hidden={hidden}
          />

          <FxTicker C={C} pairs={fxPairs} updatedAt={portfolio.fxUpdatedAt} />
        </div>
      </div>

      {accountsOpen && (
        <AccountsSheet C={C} title="Accounts" onClose={() => setAccountsOpen(false)}>
          <AccountCards
            C={C}
            bare
            hidden={hidden}
            isLoading={portfolio.isLoading}
            usdc={portfolio.byToken.USDC.quantity}
            eurc={portfolio.byToken.EURC.quantity}
            local={localCard}
            onLocal={nairaRampVisible() ? () => { setAccountsOpen(false); setActiveView('cashout') } : undefined}
            other={{ networks: portfolio.nonArcNetworksWithBalance, totalUsd: portfolio.nonArcTotalUsd }}
            onOtherChains={() => { setAccountsOpen(false); setTokenSheet('USDC') }}
            onRewards={() => { setAccountsOpen(false); setRewardsOpen(true) }}
          />
        </AccountsSheet>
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
