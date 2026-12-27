/**
 * useBackendSync
 *
 * Syncs PaymentRequests and RecurringTasks between the Zustand store (local,
 * device-specific) and the backend API (server-side, device-independent).
 *
 * Strategy:
 *   - On mount (once per wallet address): pull from backend and MERGE into store.
 *     Items already in the store (by id) are kept; unknown items from the server
 *     are added; no deletions on merge (local deletes are re-synced on next push).
 *   - Every write (add/update/delete): mirror to backend fire-and-forget.
 *   - Backend is keyed by x-wallet-address header (lowercase).
 *
 * Falls back silently when backend is unreachable or returns storage_not_configured.
 */
import { workspaceNow } from '../lib/workspace-now'
import { useEffect, useRef } from 'react'
import { useAccount } from 'wagmi'
import { pullChat, pushChat, mergeChat, getLastSync, setLastSync } from '../lib/chat-sync'
import { useAppStore, type PaymentRequest, type RecurringTask, type GroupPaymentRequest, type AgentWalletState } from '../store/appStore'

function walletHeader(address: string) {
  return { 'x-wallet-address': address.toLowerCase(), 'content-type': 'application/json' }
}

// ── Payment Request sync ─────────────────────────────────────────────────────

export async function syncPrCreate(address: string, pr: PaymentRequest) {
  if (!address) return
  try {
    await fetch('/api/payment-requests', {
      method: 'POST',
      headers: walletHeader(address),
      body: JSON.stringify(pr),
    })
  } catch { /* fire-and-forget */ }
}

export async function syncPrUpdate(address: string, id: string, patch: Partial<PaymentRequest>) {
  if (!address) return
  try {
    await fetch(`/api/payment-requests/${id}`, {
      method: 'PATCH',
      headers: walletHeader(address),
      body: JSON.stringify(patch),
    })
  } catch { /* fire-and-forget */ }
}

export async function syncPrDelete(address: string, id: string) {
  if (!address) return
  try {
    await fetch(`/api/payment-requests/${id}`, {
      method: 'DELETE',
      headers: walletHeader(address),
    })
  } catch { /* fire-and-forget */ }
}

// ── Recurring Task sync ──────────────────────────────────────────────────────

// A business schedule stays on this device: the server never holds it, and nothing runs it by itself (the PIN is never stored).
export async function syncRtCreate(address: string, task: RecurringTask) {
  if (!address || task.workspace === 'business' || workspaceNow() === 'business') return
  try {
    await fetch('/api/recurring-tasks', {
      method: 'POST',
      headers: walletHeader(address),
      body: JSON.stringify(task),
    })
  } catch { /* fire-and-forget */ }
}

export async function syncRtUpdate(address: string, id: string, patch: Partial<RecurringTask>) {
  if (!address || workspaceNow() === 'business') return
  try {
    await fetch(`/api/recurring-tasks/${id}`, {
      method: 'PATCH',
      headers: walletHeader(address),
      body: JSON.stringify(patch),
    })
  } catch { /* fire-and-forget */ }
}

export async function syncRtDelete(address: string, id: string) {
  if (!address || workspaceNow() === 'business') return
  try {
    await fetch(`/api/recurring-tasks/${id}`, {
      method: 'DELETE',
      headers: walletHeader(address),
    })
  } catch { /* fire-and-forget */ }
}

// ── Group Payment Request sync ───────────────────────────────────────────────

export async function syncGprCreate(address: string, gpr: GroupPaymentRequest) {
  if (!address) return
  try {
    await fetch('/api/payments-data?type=group-payment-requests', {
      method: 'POST',
      headers: walletHeader(address),
      body: JSON.stringify(gpr),
    })
  } catch { /* fire-and-forget */ }
}

export async function syncGprUpdate(address: string, id: string, patch: Partial<GroupPaymentRequest>) {
  if (!address) return
  try {
    await fetch(`/api/payments-data?type=group-payment-requests&id=${id}`, {
      method: 'PATCH',
      headers: walletHeader(address),
      body: JSON.stringify(patch),
    })
  } catch { /* fire-and-forget */ }
}

export async function syncGprDelete(address: string, id: string) {
  if (!address) return
  try {
    await fetch(`/api/payments-data?type=group-payment-requests&id=${id}`, {
      method: 'DELETE',
      headers: walletHeader(address),
    })
  } catch { /* fire-and-forget */ }
}

// ── Agent Wallet State sync ──────────────────────────────────────────────────

export async function syncAgentWallet(address: string, state: Partial<AgentWalletState>) {
  if (!address) return
  try {
    // Never send encryptionKey to server
    const { encryptionKey: _drop, ...safe } = state as AgentWalletState & { encryptionKey?: unknown }
    await fetch('/api/payments-data?type=agent-wallet-state', {
      method: 'PATCH',
      headers: walletHeader(address),
      body: JSON.stringify(safe),
    })
  } catch { /* fire-and-forget */ }
}

// ── Pull-on-mount hook ────────────────────────────────────────────────────────
// Mounted once in AppShell. Pulls both collections from the backend and merges
// into the store without replacing locally-created items.

export function useBackendSync() {
  const { address: wagmiAddress } = useAccount()
  const auth = useAppStore(s => s.auth)
  const address = wagmiAddress ?? (auth?.circleWalletAddress) ?? ''

  const didPull = useRef<string>('')

  useEffect(() => {
    if (!address || didPull.current === address) return
    didPull.current = address

    const headers = walletHeader(address)

    // Pull payment requests
    fetch('/api/payment-requests', { headers })
      .then(r => r.ok ? r.json() : null)
      .then((data: { success: boolean; requests?: PaymentRequest[] } | null) => {
        if (!data?.success || !data.requests?.length) return
        const store = useAppStore.getState()
        const existingIds = new Set(store.paymentRequests.map(r => r.id))
        // Add server items not already in the local store
        data.requests.forEach(pr => {
          if (!existingIds.has(pr.id)) {
            // Use internal addPaymentRequest — but we already have id/refNumber,
            // so directly patch the store state
            useAppStore.setState(s => ({
              paymentRequests: [pr, ...s.paymentRequests],
            }))
          }
        })
      })
      .catch(() => {})

    // Pull recurring tasks
    fetch('/api/recurring-tasks', { headers })
      .then(r => r.ok ? r.json() : null)
      .then((data: { success: boolean; tasks?: RecurringTask[] } | null) => {
        if (!data?.success || !data.tasks?.length) return
        const store = useAppStore.getState()
        const existingIds = new Set(store.recurringTasks.map(t => t.id))
        data.tasks.forEach(task => {
          if (!existingIds.has(task.id)) {
            useAppStore.setState(s => ({
              recurringTasks: [...s.recurringTasks, task],
            }))
          }
        })
      })
      .catch(() => {})

    // Pull group payment requests
    fetch('/api/payments-data?type=group-payment-requests', { headers })
      .then(r => r.ok ? r.json() : null)
      .then((data: { success: boolean; groups?: GroupPaymentRequest[] } | null) => {
        if (!data?.success || !data.groups?.length) return
        const store = useAppStore.getState()
        const existingIds = new Set(store.groupPaymentRequests.map(g => g.id))
        data.groups.forEach(gpr => {
          if (!existingIds.has(gpr.id)) {
            useAppStore.setState(s => ({
              groupPaymentRequests: [gpr, ...s.groupPaymentRequests],
            }))
          }
        })
      })
      .catch(() => {})

    // Pull agent wallet state
    fetch('/api/payments-data?type=agent-wallet-state', { headers })
      .then(r => r.ok ? r.json() : null)
      .then((data: { success: boolean; state?: AgentWalletState | null } | null) => {
        if (!data?.success || !data.state) return
        // Only restore if not already provisioned locally
        const store = useAppStore.getState()
        if (!store.agentWallet?.provisioned) {
          useAppStore.setState(s => ({
            agentWallet: { ...s.agentWallet, ...data.state },
          }))
        }
      })
      .catch(() => {})

    // Pull activity history from backend — restores sent tx's on a fresh browser
    fetch(`/api/activity-feed?wallet=${encodeURIComponent(address.toLowerCase())}`)
      .then(r => r.ok ? r.json() : null)
      .then((data: { success: boolean; activities?: Array<{
        id: string; type: string; description: string; amount: string
        sign: string; status: string; counterparty?: string; txHash?: string
        timestamp: string; agentInitiated?: boolean; chain?: string; scope?: string
      }> } | null) => {
        if (!data?.success || !data.activities?.length) return
        const store = useAppStore.getState()
        const existingKeys = new Set(
          store.activity.map(a => a.txHash ?? a.id).filter(Boolean)
        )
        // Merge server items not already in local store (oldest-first so newest ends up on top)
        const toAdd = data.activities
          .filter(a => !existingKeys.has(a.txHash ?? a.id))
          .reverse()
        toAdd.forEach(a => {
          useAppStore.setState(s => ({
            activity: [{
              id: a.id,
              type: a.type as import('../store/appStore').ActivityType,
              description: a.description,
              amount: parseFloat(a.amount),
              sign: a.sign as '+' | '-',
              status: a.status as 'confirmed' | 'pending' | 'failed',
              counterparty: a.counterparty,
              txHash: a.txHash,
              timestamp: new Date(a.timestamp),
              agentInitiated: a.agentInitiated || a.scope === 'agent' || undefined,
              scope: a.scope === 'business' || a.scope === 'agent' ? a.scope : a.agentInitiated ? 'agent' : 'personal',
              chain: a.chain,
            }, ...s.activity],
          }))
        })
      })
      .catch(() => {})

  }, [address]) // eslint-disable-line react-hooks/exhaustive-deps

  // Re-sync the pull cursor when the wallet changes
  useEffect(() => {
    if (!address) didPull.current = ''
  }, [address])

  return null
}

// ── NAN AI chat history ──────────────────────────────────────────────────────
// Signed-in users keep their chat across phones and browsers. Pull once after sign-in, then
// save a moment after every change. Nothing is sent without a NAN session token.
export function useChatSync() {
  const token = useAppStore(s => s.auth?.sessionToken)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let ready = false

    const save = async () => {
      const msgs = useAppStore.getState().agentMessages
      const at = await pushChat(token, msgs)
      if (at) setLastSync(at)
    }

    void (async () => {
      const remote = await pullChat(token)
      if (cancelled) return
      if (remote && remote.messages.length > 0) {
        const local = useAppStore.getState().agentMessages
        useAppStore.setState({ agentMessages: mergeChat(local, remote.messages, getLastSync()) })
        setLastSync(remote.updatedAt)
      }
      ready = true
      timer = setTimeout(() => { void save() }, 1500)
    })()

    const unsub = useAppStore.subscribe((state, prev) => {
      if (!ready || state.agentMessages === prev.agentMessages) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => { void save() }, 1500)
    })

    return () => { cancelled = true; unsub(); if (timer) clearTimeout(timer) }
  }, [token])
}
