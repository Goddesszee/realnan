import { useState, useEffect, useMemo } from 'react'
import { useAccount, useReadContract } from 'wagmi'
import { erc20Abi } from 'viem'
import { Plus, Send, ArrowLeftRight, Bot } from 'lucide-react'
import { useAppStore, type ActivityItem } from '../../store/appStore'
import { getUsdc } from '../../onchain-facts'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useSyncMultiChainBalances } from '../../hooks/useMultiChainBalances'
import { usePortfolioBalances } from '../../hooks/usePortfolioBalances'
import { useFxRates } from '../../hooks/useFxRates'
import { useNanName } from '../../hooks/useNanName'
import { nairaRampVisible } from '../../lib/naira-ramp'
import { useDisplayCurrency, useFxRate, formatLocalNumber, currencyFlag } from '../../lib/display-currency'
import { TokenNetworkSheet } from './TokenNetworkSheet'
import { RewardsSheet } from './RewardsSheet'
import { HomeHeader } from '../home/HomeHeader'
import { HomeCalm } from '../home/HomeCalm'
import { BalanceHero } from '../home/BalanceHero'
import { QuickActions, type QuickAction } from '../home/QuickActions'
import { AccountCards } from '../home/AccountCards'
import { AccountsSheet } from '../home/AccountsSheet'
import { AddMoneyPage } from '../home/AddMoneyPage'
import { AddMoneyOptions } from '../home/AddMoneyOptions'
import { InsightCards, type Insight, type Period } from '../home/InsightCards'
import { FxTicker, type FxPair } from '../home/FxTicker'
import { PayLinkCard } from '../home/PayLinkCard'
import { TransactionsPreview } from '../home/TransactionsPreview'
import { TransactionsPage } from '../home/TransactionsPage'
import { TxDetailSheet } from '../home/TxDetailSheet'
import { F, cardBox, currencyName, currencySymbol } from '../home/shared'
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
  const [addMoneyOpen, setAddMoneyOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [selectedTx, setSelectedTx] = useState<ActivityItem | null>(null)
  const [period, setPeriod] = useState<Period>('week')
  // Calmer layout preview. Shown by default; the choice is remembered on this device.
  const [calm, setCalm] = useState(() => { try { return localStorage.getItem('nan_home_look') !== 'old' } catch { return true } })
  const setLook = (v: boolean) => { setCalm(v); try { localStorage.setItem('nan_home_look', v ? 'calm' : 'old') } catch { /* ignore */ } }

  /* eslint-disable react/set-state-in-effect */
  useEffect(() => { setHydrated(true) }, [])
  /* eslint-enable react/set-state-in-effect */

  // Greeting name: the person's name, else their NAN name, else their email. Never a raw 0x address.
  const email = auth?.email && auth.email.includes('@') && !auth.email.startsWith('0x') ? auth.email : ''
  const name = profile.displayName?.trim() || (nanHandle ? `@${nanHandle.replace(/^@/, '')}` : '') || email

  const fxPairs = useMemo<FxPair[]>(() => {
    const list: FxPair[] = []
    if (usdPerEur) list.push({ pair: 'EUR/USD', value: usdPerEur })
    for (const c of FX_PAIRS) if (rates[c]) list.push({ pair: `${c}/USD`, value: 1 / rates[c] })
    return list
  }, [usdPerEur, rates])

  const addMoney = () => setAddMoneyOpen(true)

  const actions: QuickAction[] = [
    { id: 'add',     label: 'Add money', Icon: Plus,           onClick: addMoney },
    { id: 'send',    label: 'Send',    Icon: Send,            primary: true, onClick: () => setActiveView('send') },
    { id: 'trade',   label: 'Trade',   Icon: ArrowLeftRight,  onClick: () => setActiveView('trade') },
    { id: 'ai',      label: 'NAN AI',  Icon: Bot,             ai: true, onClick: () => setActiveView('agent') },
  ]

  // Income and expenditure from this wallet's confirmed activity: the last 7 days, or the current calendar month.
  // Swaps and bridges only convert money, and a '-' payment request is not spending, so they are left out.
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
      const from = new Map<string, Top>(), to = new Map<string, Top>()
      for (const i of activity) {
        if (!inRange(new Date(i.timestamp))) continue
        if (i.status !== 'confirmed' || i.type === 'swap' || i.type === 'bridge') continue
        const amt = Math.abs(Number(i.amount)) || 0
        const who = typeof i.counterparty === 'string' ? i.counterparty.trim() : ''
        if (i.sign === '+') { income += amt; if (who) bump(from, who, amt) }
        else if (i.type !== 'request') { expenditure += amt; if (who) bump(to, who, amt) }
      }
      return { income, expenditure, topFrom: top(from), topTo: top(to) }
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
  const who = (name: string) => (/^0x[0-9a-fA-F]{40}$/.test(name) ? `${name.slice(0, 6)}…${name.slice(-4)}` : name)
  const times = (n: number) => `${n} payment${n === 1 ? '' : 's'}`
  // Income, expenditure and net are always shown (a real $0.00 is still true). Counterparty cards only appear
  // when the activity actually names someone, so nothing is invented.
  const insights: Insight[] = [
    { id: 'income', tone: 'income', label: 'You received', value: money(current.income) },
    { id: 'spend', tone: 'spend', label: 'You spent', value: money(current.expenditure) },
    ...(current.topTo ? [{ id: 'to', tone: 'to' as const, label: 'You sent the most to', value: who(current.topTo.name), sub: `${money(current.topTo.total)} · ${times(current.topTo.count)}` }] : []),
    ...(current.topFrom ? [{ id: 'from', tone: 'from' as const, label: 'You received the most from', value: who(current.topFrom.name), sub: `${money(current.topFrom.total)} · ${times(current.topFrom.count)}` }] : []),
    { id: 'net', tone: 'net', label: 'Your balance changed by', value: `${net >= 0 ? '+' : '−'}${money(Math.abs(net))}` },
  ]
  const recent = useMemo(
    () => [...activity].sort((x, y) => new Date(y.timestamp).getTime() - new Date(x.timestamp).getTime()),
    [activity],
  )
  const shownCode = totalLocalNumber ? localCcy.code : 'USD'
  const accountLabel = `${currencyName(shownCode)} · ${hasWallet ? 'Active' : 'No wallet'}`

  const positionsFor = (sym: 'USDC' | 'EURC' | 'USDT') =>
    portfolio.networks.flatMap(n => n.positions.filter(p => p.symbol === sym))

  return (
    <div className="nan-home" style={{ fontFamily: F }}>
      {calm ? (
        <HomeCalm
          C={C}
          name={name}
          avatarUrl={profile.avatarUrl}
          hidden={hidden}
          onToggleHidden={() => setHidden(h => !h)}
          onOpenAccounts={() => setAccountsOpen(true)}
          isLoading={portfolio.isLoading}
          hasWallet={hasWallet}
          hydrated={hydrated}
          headline={totalLocalNumber ?? displayTotal}
          symbol={totalLocalNumber ? currencySymbol(localCcy.code) : '$'}
          currencyCode={shownCode}
          subline={totalLocalNumber ? `≈ $${displayTotal} USD` : null}
          nanHandle={nanHandle}
          recent={recent}
          weekIncome={money(totals.week.income)}
          weekSpent={money(totals.week.expenditure)}
          weekLabel={totals.week.label}
          go={setActiveView}
          onAddMoney={addMoney}
          onSeeAll={() => setHistoryOpen(true)}
          onSelectTx={setSelectedTx}
          onSwitchOld={() => setLook(false)}
        />
      ) : (
        <>
      <HomeHeader
        C={C}
        name={name}
        avatarUrl={profile.avatarUrl}
        onProfile={() => setActiveView('profile')}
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
            accountLabel={accountLabel}
            flag={currencyFlag(shownCode)}
            symbol={totalLocalNumber ? currencySymbol(localCcy.code) : '$'}
            subline={totalLocalNumber ? `≈ $${displayTotal} USD` : null}
            updatedAt={portfolio.lastUpdated}
            onRefresh={() => portfolio.refetch()}
            footer={
              <>
                <PayLinkCard C={C} nanHandle={nanHandle} onGetName={() => setActiveView('nan-name')} embedded />
              </>
            }
          >
            <QuickActions C={C} actions={actions} />
          </BalanceHero>

        </div>

        <div style={{ minWidth: 0 }}>
          <div style={cardBox(C)}>
            <TransactionsPreview C={C} items={recent} standalone onSeeAll={() => setHistoryOpen(true)} onSelect={setSelectedTx} />
          </div>

          <InsightCards
            C={C}
            period={period}
            onPeriod={setPeriod}
            rangeLabel={current.label}
            hidden={hidden}
            insights={insights}
          />

          <FxTicker C={C} pairs={fxPairs} updatedAt={portfolio.fxUpdatedAt} />
        </div>
      </div>

          <button onClick={() => setLook(true)} style={{ display: 'block', margin: '0 auto', minHeight: 0, padding: '8px 12px', border: 'none', background: 'none', fontFamily: F, fontSize: 12.5, color: C.t3, textDecoration: 'underline' }}>
            Try the calmer look
          </button>
        </>
      )}

      {historyOpen && (
        <TransactionsPage C={C} items={recent} ownAddress={address} onClose={() => setHistoryOpen(false)} />
      )}

      {selectedTx && (
        <TxDetailSheet C={C} item={selectedTx} ownAddress={address} onClose={() => setSelectedTx(null)} />
      )}

      {addMoneyOpen && (
        <AddMoneyPage C={C} onClose={() => setAddMoneyOpen(false)}>
          <AddMoneyOptions
            C={C}
            address={address}
            bankAvailable={nairaRampVisible()}
            onGo={view => { setAddMoneyOpen(false); setActiveView(view) }}
          />
        </AddMoneyPage>
      )}

      {accountsOpen && (
        <AccountsSheet C={C} flush title="Accounts" onClose={() => setAccountsOpen(false)}>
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
