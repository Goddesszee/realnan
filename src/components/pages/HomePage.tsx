import { useState, useEffect, useMemo } from 'react'
import { useAccount, useReadContract } from 'wagmi'
import { erc20Abi } from 'viem'
import { useAppStore, type ActivityItem } from '../../store/appStore'
import { getUsdc } from '../../onchain-facts'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useSyncMultiChainBalances } from '../../hooks/useMultiChainBalances'
import { usePortfolioBalances } from '../../hooks/usePortfolioBalances'
import { useNanName } from '../../hooks/useNanName'
import { nairaRampVisible } from '../../lib/naira-ramp'
import { localAvatar, pullProfile, pushProfile } from '../../lib/profile-sync'
import { useDisplayCurrency, useFxRate, formatLocalNumber, currencyFlag } from '../../lib/display-currency'
import { TokenNetworkSheet } from './TokenNetworkSheet'
import { RewardsSheet } from './RewardsSheet'
import { HomeCalm } from '../home/HomeCalm'
import { MyCodeSheet } from '../home/MyCodeSheet'
import { AddNameSheet } from '../home/AddNameSheet'
import { QRScanModal } from './WalletPage'
import { AccountCards } from '../home/AccountCards'
import { AccountsSheet } from '../home/AccountsSheet'
import { BankAccountsList } from '../home/BankAccountsList'
import { BANK_CURRENCIES, useProximAccounts } from '../../hooks/useProximAccounts'
import { payerAddress } from '../../lib/ramp-fund'
import { AddMoneyPage } from '../home/AddMoneyPage'
import { AddMoneyOptions } from '../home/AddMoneyOptions'
import type { Insight, Period } from '../home/InsightCards'
import { activityToken } from '../../lib/activity-token'
import { TransactionsPage } from '../home/TransactionsPage'
import { TxDetailSheet } from '../home/TxDetailSheet'
import { F, currencySymbol } from '../home/shared'
import '../home/home.css'

const ARC = 5042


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
    void pullProfile(address).then(sp => {
      if (cancelled || !sp) return
      const now = useAppStore.getState().profile
      const next: { displayName?: string; bio?: string; avatarUrl?: string } = {}
      if (!now.displayName && sp.displayName) next.displayName = sp.displayName
      if (!now.avatarUrl && sp.avatarUrl) next.avatarUrl = sp.avatarUrl
      if (!now.bio && sp.bio) next.bio = sp.bio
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
    query: { enabled: !!address && !!usdcFact, refetchInterval: 30_000 },
  })

  const portfolio = usePortfolioBalances(address)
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
  // Bank accounts (naira, USD, EUR, GBP, CAD, AED): a strip above the balance, 'wallet' being the NAN wallet total.
  const [bank, setBank] = useState('wallet')
  let proxAddress = ''
  try { proxAddress = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const prox = useProximAccounts(proxAddress)
  const [addMoneyOpen, setAddMoneyOpen] = useState(false)
  /** Inside Add money: true while the bank transfer currency list is showing. */
  const [addBank, setAddBank] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [nameOpen, setNameOpen] = useState(false)
  const [myCodeOpen, setMyCodeOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [selectedTx, setSelectedTx] = useState<ActivityItem | null>(null)
  const [period, setPeriod] = useState<Period>('week')

  /* eslint-disable react/set-state-in-effect */
  useEffect(() => { setHydrated(true) }, [])
  /* eslint-enable react/set-state-in-effect */

  // Greeting name: the NAN name once claimed, otherwise the name the person gave us. Empty prompts them to add one.
  const name = nanHandle ? `@${nanHandle.replace(/^@/, '')}` : profile.displayName?.trim() || ''

  const addMoney = () => setAddMoneyOpen(true)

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
      const from = new Map<string, Top>(), to = new Map<string, Top>()
      for (const i of activity) {
        if (!inRange(new Date(i.timestamp))) continue
        if (i.status !== 'confirmed' || i.type === 'swap' || i.type === 'bridge') continue
        // Everything is summed in dollars. EURC is converted at the current euro rate; with no rate it is left out, never guessed.
        const raw = Math.abs(Number(i.amount)) || 0
        const amt = activityToken(i) === 'EURC' ? raw * eurUsd : raw
        if (!amt) continue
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
  }, [activity, eurUsd])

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

  const positionsFor = (sym: 'USDC' | 'EURC' | 'USDT') =>
    portfolio.networks.flatMap(n => n.positions.filter(p => p.symbol === sym))

  const onBank = bank !== 'wallet'
  const bankAcct = onBank ? prox.byCode[bank] : undefined
  // A bank tab shows only the number to pay into. With no account yet it says how to get one.
  const rowOf = (k: string) => bankAcct?.rows.find(r => r[0] === k)?.[1]
  const bankNumber = rowOf('Account number') ?? rowOf('IBAN') ?? ''
  const unavailable = !bankAcct && prox.verified && bank !== 'NGN'
  const bankText = bankAcct ? (bankNumber || 'Account ready') : unavailable ? 'Not available yet' : 'No account yet'
  const bankSub = bankAcct
    ? [rowOf('Bank'), rowOf('Account name') ?? rowOf('Name')].filter(Boolean).join(' · ') || 'Use this to receive money'
    : unavailable ? 'This currency is not open for you yet' : bank === 'NGN' ? 'Tap Set up and verify your BVN or NIN to get your account number' : 'Tap Set up, confirm your identity and we will open your account'
  // The big balance below shows the selected currency, so the strip only needs the codes.
  const strip = [
    { id: 'wallet', label: 'Unified' },
    // Only the fiat currencies the person actually holds. The rest are opened from Add money, then Bank transfer.
    ...BANK_CURRENCIES.filter(code => !!prox.byCode[code]).map(code => ({ id: code, label: code, flag: currencyFlag(code) })),
  ]

  return (
    <div className="nan-home" style={{ fontFamily: F }}>
      <HomeCalm
        C={C}
        name={name}
        hidden={hidden}
        onToggleHidden={() => setHidden(h => !h)}
        onOpenAccounts={() => setAccountsOpen(true)}
        isLoading={portfolio.isLoading}
        headline={onBank ? bankText : (totalLocalNumber ?? displayTotal)}
        symbol={onBank ? '' : totalLocalNumber ? currencySymbol(localCcy.code) : '$'}
        currencyCode={onBank ? 'Accounts' : shownCode}
        subline={onBank ? bankSub : totalLocalNumber ? `≈ $${displayTotal} USD` : null}
        compactHeadline={onBank}
        balanceLabel={onBank ? `${bank === 'NGN' ? 'Naira' : bank} account number` : undefined}
        hasWallet={hasWallet}
        hydrated={hydrated}
        strip={strip}
        stripSel={bank}
        onStrip={setBank}
        hideActions={onBank}
        bankAction={onBank && !bankAcct && !unavailable ? { label: 'Set up account', onClick: () => setAccountsOpen(true) } : undefined}
        nanHandle={nanHandle}
        recent={recent}
        insights={insights}
        period={period}
        onPeriod={setPeriod}
        rangeLabel={current.label}
        go={setActiveView}
        onAddMoney={addMoney}
        onAddName={() => setNameOpen(true)}
        onScan={() => setScanOpen(true)}
        onMyCode={() => setMyCodeOpen(true)}
        onSeeAll={() => setHistoryOpen(true)}
        onSelectTx={setSelectedTx}
      />

      {scanOpen && (
        <QRScanModal
          onClose={() => setScanOpen(false)}
          onScan={to => {
            setScanOpen(false)
            try { localStorage.setItem('nan_send_prefill', JSON.stringify({ to, amount: '', note: '', currency: 'USDC' })) } catch { /* ignore */ }
            setActiveView('send')
          }}
        />
      )}

      {nameOpen && <AddNameSheet C={C} onClose={() => setNameOpen(false)} />}

      {myCodeOpen && <MyCodeSheet C={C} address={address} nanHandle={nanHandle} onClose={() => setMyCodeOpen(false)} />}

      {historyOpen && (
        <TransactionsPage C={C} items={recent} ownAddress={address} onClose={() => setHistoryOpen(false)} />
      )}

      {selectedTx && (
        <TxDetailSheet C={C} item={selectedTx} ownAddress={address} onClose={() => setSelectedTx(null)} />
      )}

      {addMoneyOpen && (
        <AddMoneyPage
          C={C}
          title={addBank ? 'Bank transfer' : 'Add money'}
          subtitle={addBank ? 'Choose the currency you will send' : 'Choose how to add funds'}
          onClose={() => (addBank ? setAddBank(false) : setAddMoneyOpen(false))}
        >
          {addBank ? (
            <>
              <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 22, overflow: 'hidden' }}>
                <BankAccountsList C={C} byCode={prox.byCode} onChanged={prox.reload} verified={prox.verified} />
              </div>
              {nairaRampVisible() && (
                <button onClick={() => { setAddBank(false); setAddMoneyOpen(false); setActiveView('naira-in') }} className="nan-home-hit" style={{ width: '100%', marginTop: 12, minHeight: 48, borderRadius: 16, border: `1px solid ${C.bdr}`, background: C.surf, color: C.blue, fontFamily: F, fontSize: 14, fontWeight: 600 }}>
                  Or pay naira from any Nigerian bank or OPay
                </button>
              )}
            </>
          ) : (
            <AddMoneyOptions
              C={C}
              address={address}
              bankAvailable
              onBank={() => setAddBank(true)}
              onGo={view => { setAddMoneyOpen(false); setActiveView(view) }}
            />
          )}
        </AddMoneyPage>
      )}

      {accountsOpen && (
        <AccountsSheet C={C} title="Accounts" onClose={() => setAccountsOpen(false)}>
          {/* One list: bank accounts first, then the wallet, in a single card */}
          <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 22, overflow: 'hidden' }}>
          <BankAccountsList C={C} byCode={prox.byCode} open={onBank ? bank : undefined} onChanged={prox.reload} verified={prox.verified} />
          <div style={{ borderTop: `1px solid ${C.bdr}` }}>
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
          </div>
          </div>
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
