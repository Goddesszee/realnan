/** Your Proxim bank accounts for the Home page: naira plus USD, EUR, GBP, CAD and AED. Quiet when not set up. */
import { useEffect, useState } from 'react'
import { callCustomer, fetchCustomerStatus, getToken, type AccountKind, type GlobalAccount, type NairaStatus } from '../lib/proxim-customer'
import { useAccountKind } from './useAccountKind'
import { buildAccounts, type Acct } from '../components/cards/accounts-model'

/** Every currency the bank accounts support, in the order the strip shows them. */
/** Every currency Proxim opens a receiving account in. */
export const BANK_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AED', 'NGN', 'KES', 'GHS', 'TZS', 'MXN'] as const
export const BANK_TITLES: Record<string, string> = { NGN: 'Naira', USD: 'US dollar', EUR: 'Euro', GBP: 'Pound', CAD: 'Canadian dollar', AED: 'Dirham', KES: 'Kenyan shilling', GHS: 'Ghana cedi', TZS: 'Tanzanian shilling', MXN: 'Mexican peso' }

/** Proxim's unified portfolio for one account: totals, on-chain coins, held fiat and every pocket. Anything Proxim did not send is missing. */
export interface Portfolio {
  totalUsd?: number; totalNgn?: number; usdToNgnRate?: number; fiatHoldingUsd?: number; nairaVaBalanceNgn?: number
  onchain?: { total?: number; arcUsdc?: number; baseUsdc?: number; gatewayUsdc?: number; solanaSplUsdc?: number }
  fiatBalances?: Array<{ currency: string; available: number; pending: number; accountRail?: string; accountType?: string }>
  byAccount?: Record<string, unknown>
}

export interface BankTx { id: string; code: string; at: string; kind: 'credit' | 'debit'; amount: number; fee: number; status: string; note: string; from: string }

/**
 * One "did anything change?" poll per account, shared by every screen that shows Proxim balances. Each screen used to run its own
 * every-2-seconds poll, which added up to more requests than the server allows for one person. The poll now runs once, every 10 seconds,
 * only while the app is visible, and tells every subscriber when the answer moves.
 */
const WATCH_MS = 10_000
const watchers = new Map<string, { subs: Set<() => void>; timer: ReturnType<typeof setInterval>; lastAt: number }>()

function watchChanges(address: string, kind: AccountKind, onChange: () => void): () => void {
  const key = `${address.toLowerCase()}:${kind}`
  let w = watchers.get(key)
  if (!w) {
    const entry = { subs: new Set<() => void>(), lastAt: -1, timer: undefined as unknown as ReturnType<typeof setInterval> }
    entry.timer = setInterval(() => {
      if (document.visibilityState !== 'visible' || !getToken(address)) return
      void callCustomer<{ at?: number }>(address, 'changes', { accountKind: kind }).then(c => {
        const at = Number(c?.at) || 0
        if (entry.lastAt === -1) entry.lastAt = at
        else if (at > entry.lastAt) { entry.lastAt = at; entry.subs.forEach(f => f()) }
      }).catch(() => undefined)
    }, WATCH_MS)
    watchers.set(key, entry)
    w = entry
  }
  w.subs.add(onChange)
  return () => {
    const cur = watchers.get(key)
    if (!cur) return
    cur.subs.delete(onChange)
    if (cur.subs.size === 0) { clearInterval(cur.timer); watchers.delete(key) }
  }
}

/** `only` pins the hook to one account (Home shows the personal account whatever is open elsewhere). Without it the open account is followed. */
export function useProximAccounts(address: string, only?: AccountKind) {
  const [byCode, setByCode] = useState<Record<string, Acct>>({})
  const [live, setLive] = useState(false)
  /** True once the person's identity check for the global accounts is approved. */
  const [verified, setVerified] = useState(false)
  /** Dollars held in the Proxim balance (where naira and global deposits land). Null until it has been read. */
  const [balanceUsd, setBalanceUsd] = useState<number | null>(null)
  /** Deposits and payments on the bank accounts, newest first. */
  const [transactions, setTransactions] = useState<BankTx[]>([])
  /** Euro coin held in the Proxim balance. */
  const [balanceEurc, setBalanceEurc] = useState(0)
  /** USDC that is on Solana or still crossing to Arc: shown as arriving, never as spendable. */
  const [pendingUsd, setPendingUsd] = useState(0)
  /** What each account holds in its own currency, when Proxim reports it (for example { NGN: 1013 }). */
  const [held, setHeld] = useState<Record<string, number>>({})
  /** The part of `held` that Proxim's own balance reports. It is money held apart from the on-chain dollars, so it adds to them. */
  const [fiatHeld, setFiatHeld] = useState<Record<string, number>>({})
  /** Proxim's unified portfolio (null until read). */
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null)
  /** True for an account that was only linked by email: balances show, but nothing can be sent from it. */
  const [readOnly, setReadOnly] = useState(false)
  /** True when the server has switched on paying a bank from the naira held in the person's naira account. */
  const [canWithdrawNgn, setCanWithdrawNgn] = useState(false)
  /** True when the last read of the balance failed, so a missing figure is not mistaken for zero. */
  const [balanceFailed, setBalanceFailed] = useState(false)
  /** Why the last balance read failed (the server's short code), for the notice on screen. */
  const [balanceError, setBalanceError] = useState('')
  /** Bumped by reload() so a freshly created account shows up without leaving the page. */
  const [tick, setTick] = useState(0)
  /** The account that is open: personal or business. Everything below is that account's own. */
  const [open] = useAccountKind(address)
  const kind = only ?? open

  // Switching account clears the other account's figures at once, so one account's money is never shown under the other's name.
  useEffect(() => {
    const t = setTimeout(() => {
      setByCode({}); setLive(false); setVerified(false); setBalanceUsd(null); setTransactions([]); setBalanceEurc(0); setPendingUsd(0); setHeld({}); setFiatHeld({}); setPortfolio(null); setReadOnly(false); setCanWithdrawNgn(false); setBalanceFailed(false)
    }, 0)
    return () => clearTimeout(t)
  }, [kind])

  useEffect(() => {
    if (!address) return
    let on = true
    const run = async () => {
      const s = await fetchCustomerStatus()
      if (!on || !s.configured || !getToken(address)) return
      const [n, g] = await Promise.all([
        callCustomer<NairaStatus>(address, 'naira-status', { accountKind: kind }).catch(() => null),
        callCustomer<{ accounts?: GlobalAccount[]; kyc?: { status?: string } }>(address, 'global-status', { accountKind: kind }).catch(() => ({ accounts: [] as GlobalAccount[], kyc: undefined })),
      ])
      if (!on) return
      const map: Record<string, Acct> = {}
      for (const a of buildAccounts(n, g.accounts ?? [])) map[a.code] = a
      setByCode(map); setLive(true)
      setVerified(/approved|verified|active/i.test(String(g.kyc?.status ?? '')) || (g.accounts ?? []).length > 0)
    }
    const t = setTimeout(() => { void run() }, 0)
    return () => { on = false; clearTimeout(t) }
  }, [address, tick, kind])

  // The Proxim balance: naira and global deposits all settle into this one dollar balance, so a naira deposit shows up here.
  useEffect(() => {
    if (!address) return
    let on = true
    const read = async () => {
      const s = await fetchCustomerStatus()
      if (!on || !s.configured || !getToken(address)) return
      // A business account that is not opened yet has no balance to read. That is not a failure.
      let notOpened = false
      const r = await callCustomer<{ arcUsdc?: number; solanaUsdc?: number; pendingBridgeUsdc?: number; eurc?: number; byCurrency?: Record<string, number>; fiatHeld?: Record<string, number>; portfolio?: Portfolio; readOnly?: boolean; canWithdrawNgn?: boolean; transactions?: BankTx[] }>(address, 'balance', { accountKind: kind }).catch((e: unknown) => { if ((e as { code?: string })?.code === 'business_not_set_up') notOpened = true; else setBalanceError(String((e as { code?: string })?.code ?? (e instanceof Error ? e.message : 'error')).slice(0, 60)); return null })
      if (!on) return
      if (notOpened) { setBalanceFailed(false); return }
      if (r && Number.isFinite(Number(r.arcUsdc))) { setBalanceUsd(Number(r.arcUsdc)); setBalanceEurc(Number(r.eurc) || 0); setPendingUsd((Number(r.solanaUsdc) || 0) + (Number(r.pendingBridgeUsdc) || 0)); setHeld(r.byCurrency ?? {}); setFiatHeld(r.fiatHeld ?? {}); setPortfolio(r.portfolio ?? null); setReadOnly(r.readOnly === true); setCanWithdrawNgn(r.canWithdrawNgn === true); setTransactions(r.transactions ?? []); setBalanceFailed(false); setBalanceError('') } else setBalanceFailed(true)
    }
    const t = setTimeout(() => { void read() }, 0)
    // Proxim tells the server when something changed (a deposit, a payout, an approval). One shared, slow check for that answer replaces
    // re-reading Proxim on a timer: the balance and accounts reload only when the answer moves. A full read every 90 seconds is the safety net.
    const unwatch = watchChanges(address, kind, () => { if (on) setTick(t => t + 1) })
    const id = setInterval(() => { void read() }, 90_000)
    // Coming back to the app (or the tab) reads it straight away, so a new deposit shows without waiting.
    const back = () => { if (document.visibilityState === 'visible') void read() }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => { on = false; clearTimeout(t); clearInterval(id); unwatch(); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back) }
  }, [address, tick, kind])

  /** Takes a payment off the shown balance at once, before Proxim's next reading confirms it. Never goes below zero. */
  const debit = (a: { usd?: number; ngn?: number }) => {
    if (a.usd && a.usd > 0) setBalanceUsd(v => (v === null ? v : Math.max(0, v - a.usd!)))
    if (a.ngn && a.ngn > 0) setHeld(h => (h.NGN === undefined ? h : { ...h, NGN: Math.max(0, h.NGN - a.ngn!) }))
  }

  return { debit, balanceError, kind, byCode, live, verified, canWithdrawNgn, balanceUsd, balanceEurc, pendingUsd, held, fiatHeld, portfolio, readOnly, transactions, balanceFailed, reload: () => {
    // Proxim can take a moment to show a new deposit or payment, so a reload also reads again a few seconds later.
    setTick(t => t + 1)
    setTimeout(() => setTick(t => t + 1), 4_000)
    setTimeout(() => setTick(t => t + 1), 12_000)
  } }
}
