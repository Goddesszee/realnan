/**
 * usePaymentWatcher
 *
 * Mounted ONCE at the AppShell level — runs on every screen.
 * Polls Arc for new incoming USDC transfers every 30 s.
 * On detection: merges into the activity store + fires a local notification.
 * Also exposes a refresh() function stored in a module-level ref so the
 * ActivityPage can trigger an immediate re-poll without prop-drilling.
 */
import { useEffect } from 'react'
import { useAccount } from 'wagmi'
import { useAppStore, ActivityItem } from '../store/appStore'
import { fetchOnchainActivity, fetchOlderActivity, recoverCounterparties, watchArcTransfers, ACTIVITY_POLL_INTERVAL } from './useOnchainActivity'
import { refreshBalancesNow } from '../lib/balance-refresh'
import { workspaceNow } from '../lib/workspace-now'
import { arrivedWhileAway, readLastOpen, stampLastOpen } from '../lib/arrival'
import { matchInvoice, matchRequest, matchSplit, settles, usedHashes } from '../lib/pay-match'

// Module-level: lets ActivityPage call forceRefresh() without prop-drilling
let _forceRefresh: (() => void) | null = null
export function forceActivityRefresh() {
  _forceRefresh?.()
}

/** A time as an ISO string, or nothing when it is not a real time (so a bad date can never break the watcher). */
const iso = (t: Date | string): string | undefined => { const ms = new Date(t).getTime(); return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined }

const short = (a?: string) => (a ?? '').replace(/^(0x[0-9a-fA-F]{4})[0-9a-fA-F]{32}([0-9a-fA-F]{4})$/, '$1…$2')

/** Notifies each payment that arrived while the person was away (newest four, then one line for the rest) and opens Notifications first when they land on Home. */
function announceArrived(list: ActivityItem[]) {
  const { addLocalNotification, activeView, setActiveView } = useAppStore.getState()
  const newest = [...list].sort((x, y) => new Date(y.timestamp).getTime() - new Date(x.timestamp).getTime())
  for (const item of newest.slice(0, 4).reverse()) {
    addLocalNotification({
      type: 'payment',
      workspace: 'personal',
      createdAt: iso(item.timestamp),
      title: `${item.token ?? 'USDC'} received`,
      body: `You received ${item.amount.toFixed(2)} ${item.token ?? 'USDC'}${item.counterparty ? ` from ${short(item.counterparty)}` : ''}`,
    })
  }
  if (newest.length > 4) addLocalNotification({ type: 'payment', workspace: 'personal', createdAt: newest[4] ? iso(newest[4].timestamp) : undefined, title: `${newest.length - 4} more payments received`, body: 'Open your history to see them.' })
  // The money went to the personal wallet, so a business workspace is left as it is.
  if (activeView === 'home' && workspaceNow() === 'personal') setActiveView('notifications')
}

/** A payment that arrives for an open payment request or split share marks it paid, and tells the person who paid. */
function settleOpenRequests(item: ActivityItem, own: string) {
  try {
    const st = useAppStore.getState()
    const used = usedHashes(st.paymentRequests, st.groupPaymentRequests, st.invoices)
    const incoming = { amount: item.amount, token: item.token, txHash: item.txHash, timestamp: item.timestamp }
    const share = matchSplit(st.groupPaymentRequests, incoming, used, own)
    if (share && item.txHash) {
      st.markGroupSplitPaid(share.groupId, share.splitId, item.txHash)
      st.addLocalNotification({ type: 'payment', workspace: 'personal', title: 'Split share paid', body: `${share.name} paid their share of ${item.amount.toFixed(2)} ${item.token ?? 'USDC'}.` })
      return
    }
    const req = matchRequest(st.paymentRequests, incoming, used, own)
    if (req && item.txHash) {
      st.markPaymentRequestPaid(req.id, item.txHash, item.amount)
      st.addLocalNotification({ type: 'payment', workspace: 'personal', title: 'Payment request paid', body: `${req.id ? 'Your request' : 'A request'} for ${req.amount.toFixed(2)} ${req.currency} was paid.` })
    }
    // An invoice or quick request made on the pay link: the payer may have closed the page (a card payment lands a little later), so the money arriving is what marks it paid.
    const inv = req ? null : matchInvoice(st.invoices, incoming, used, own)
    if (inv && item.txHash) {
      st.recordInvoicePayment(inv.id, { date: new Date(item.timestamp).toISOString(), amount: item.amount, txHash: item.txHash, note: 'Received on Arc' })
      // Paid up to 2% short (a card or bank fee) still settles it, the same as on the server.
      const after = useAppStore.getState().invoices.find(i => i.id === inv.id)
      if (after && after.status !== 'paid' && settles(after.amountPaid, after.total)) st.updateInvoice(inv.id, { status: 'paid', amountDue: 0 })
      st.addLocalNotification({ type: 'invoice_paid', workspace: 'personal', invoiceId: inv.id, title: 'Invoice paid', body: `${item.amount.toFixed(2)} ${item.token ?? 'USDC'} arrived for ${(st.invoices.find(i => i.id === inv.id)?.number) ?? 'your request'}.` })
    }
  } catch { /* marking is a convenience: it never gets in the way of the payment itself */ }
}

/** A payment the app already recorded without its transaction hash (a bank payout, for one): same time and same value, so it must not be listed twice. */
function recordedWithoutHash(item: ActivityItem): boolean {
  const t = new Date(item.timestamp).getTime()
  return useAppStore.getState().activity.some(a => a.sign === '-' && !a.txHash && Math.abs(new Date(a.timestamp).getTime() - t) < 10 * 60_000 && (Math.abs(Number(a.amount) - item.amount) < 0.011 || !!a.fiat || !!a.converted))
}

export function usePaymentWatcher() {
  const { address: wagmiAddress } = useAccount()
  const auth = useAppStore(s => s.auth)
  const address = wagmiAddress ?? (auth?.circleWalletAddress as `0x${string}` | undefined)

  useEffect(() => {
    if (!address) {
      _forceRefresh = null
      return
    }

    // Pre-seed seen set from persisted store so items already in storage
    // don't trigger "new received" notifications on the first poll
    const existingActivity = useAppStore.getState().activity
    const seen: Set<string> = new Set(
      existingActivity.map(a => a.txHash ?? a.id).filter(Boolean)
    )
    // When the app was last open. Only money that arrived after that is news; everything older is history and is filled in quietly.
    const lastOpen = readLastOpen(address)
    const stamp = () => stampLastOpen(address)
    window.addEventListener('pagehide', stamp)
    let isFirst = true
    let cancelled = false
    let running = false
    let again = false
    // Sent payments seen on the chain but not yet recorded by the app, kept for a moment (see below).
    const heldSent = new Map<string, ActivityItem>()
    const HOLD_MS = 90_000
    // Older history is read a little at a time, newest first, until about a month is covered.
    let backfillDone = false
    let backfilling = false
    async function backfill() {
      if (backfillDone || backfilling || cancelled) return
      backfilling = true
      try {
        const { items, done } = await fetchOlderActivity(address!)
        if (cancelled) return
        if (items.length > 0) useAppStore.getState().mergeActivity(items.filter(i => i.sign !== '-' || !recordedWithoutHash(i)).map(({ id: _id, ...rest }) => ({ ...rest, scope: 'personal' as const })))
        backfillDone = done
      } catch { /* try again on the next round */ } finally { backfilling = false }
    }

    async function poll() {
      if (cancelled) return
      // One read at a time: a request that arrives meanwhile is run right after, so nothing is missed or added twice.
      if (running) { again = true; return }
      running = true
      try {
        const wasFirst = isFirst
        const { items, newReceived } = await fetchOnchainActivity(address!, seen, isFirst, !isFirst || existingActivity.length > 0)
        isFirst = false
        if (cancelled) return
        stamp()

        const { addActivity, addLocalNotification, activity, patchActivity } = useAppStore.getState()

        // Entries saved with only a shortened address get the whole one back, so the person's name can show instead of 0x…
        if (wasFirst) {
          void recoverCounterparties(activity.filter(a => /…/.test(a.counterparty ?? '')).slice(0, 15), address!)
            .then(found => { for (const [id, full] of Object.entries(found)) patchActivity(id, { counterparty: full }) }).catch(() => undefined)
        }

        // On the first poll (isFirst was true before the call above set it to false):
        // merge the full history into the store without firing notifications.
        // We detect "this was the first run" by checking newReceived is empty
        // AND isFirst is now false (just flipped above) — use a separate flag.
        if (wasFirst && items.length > 0) {
          const existingKeys = new Set(activity.map((a: ActivityItem) => (a.txHash ?? a.id).toLowerCase()))
          // Money that arrived while the person was away: told once, at the start of this session. A brand new device
          // (nothing saved yet) only fills its history, so a first sign-in is never a flood of alerts.
          const arrivedAway = items.filter(item => !existingKeys.has((item.txHash ?? item.id).toLowerCase()) && existingActivity.length > 0 && item.sign === '+' && item.type === 'received' && arrivedWhileAway(item, lastOpen, existingActivity))
          // History is filled in quietly: no alert for each old payment.
          useAppStore.getState().mergeActivity(items.filter(i => i.sign !== '-' || !recordedWithoutHash(i)).map(({ id: _id, ...rest }) => ({ ...rest, scope: 'personal' as const })))
          for (const a of arrivedAway) settleOpenRequests(a, address!)
          if (arrivedAway.length > 0) announceArrived(arrivedAway)
          return
        }

        // Payments sent from somewhere else (another device, another wallet app) are added too. A payment sent from this app is added by
        // the app itself a moment after it is confirmed, so a fresh one is held back briefly to avoid listing it twice.
        const now = Date.now()
        for (const item of items) {
          if (item.sign !== '-') continue
          const key = (item.txHash ?? item.id).toLowerCase()
          if (useAppStore.getState().activity.some(a => (a.txHash ?? a.id).toLowerCase() === key) || recordedWithoutHash(item)) continue
          if (now - new Date(item.timestamp).getTime() < HOLD_MS) heldSent.set(key, item)
          else useAppStore.getState().mergeActivity([{ ...(({ id: _id, ...rest }) => rest)(item), scope: 'personal' }])
        }
        for (const [key, item] of heldSent) {
          if (useAppStore.getState().activity.some(a => (a.txHash ?? a.id).toLowerCase() === key)) { heldSent.delete(key); continue }
          if (now - new Date(item.timestamp).getTime() >= HOLD_MS) {
            heldSent.delete(key)
            useAppStore.getState().mergeActivity([{ ...(({ id: _id, ...rest }) => rest)(item), scope: 'personal' }])
          }
        }

        // On subsequent polls: notify + add only genuinely new received items
        for (const item of newReceived) {
          if (cancelled) break
          const { activity: latest } = useAppStore.getState()
          const key = item.txHash ?? item.id
          const already = latest.some((a: ActivityItem) => (a.txHash ?? a.id) === key)
          if (!already) {
            addActivity({
              type: 'received',
              description: `Received ${item.amount.toFixed(2)} ${item.token ?? 'USDC'}`,
              token: item.token,
              amount: item.amount,
              sign: '+',
              status: 'confirmed',
              counterparty: item.counterparty,
              txHash: item.txHash,
              chain: item.chain,
              timestamp: item.timestamp,
              scope: 'personal',
            } as Omit<ActivityItem, 'id'>)
          }
          settleOpenRequests(item, address!)
          addLocalNotification({
            type: 'payment',
            workspace: 'personal', // the personal wallet received it
            createdAt: iso(item.timestamp),
            title: `${item.token ?? 'USDC'} received`,
            body: `You received ${item.amount.toFixed(2)} ${item.token ?? 'USDC'}${item.counterparty ? ` from ${item.counterparty.replace(/^(0x[0-9a-fA-F]{4})[0-9a-fA-F]{32}([0-9a-fA-F]{4})$/, '$1…$2')}` : ''}`,
          })
        }
      } catch {
        // Silently ignore RPC errors — retry on next interval
      } finally {
        running = false
        if (again && !cancelled) { again = false; void poll() }
        else if (!cancelled) void backfill()
      }
    }

    _forceRefresh = () => { void poll() }

    void poll()
    const timer = setInterval(() => { void poll() }, ACTIVITY_POLL_INTERVAL)
    // Money moved: show it in Activity and read the balances again straight away.
    const stopWatching = watchArcTransfers(address, () => { void poll(); refreshBalancesNow() })

    return () => {
      cancelled = true
      _forceRefresh = null
      window.removeEventListener('pagehide', stamp)
      clearInterval(timer)
      stopWatching()
    }
  }, [address])
}
