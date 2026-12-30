import { workspaceNow } from '../lib/workspace-now'
import { create } from 'zustand'
import { persist, createJSONStorage, type StateStorage } from 'zustand/middleware'
import type { A2APaymentRecord, A2ATask } from '../lib/agent-network'
import { fetchCircleSession, signOutServer } from '../lib/auth-client'
import { noteSessionFailure } from '../lib/session-why'
import { deviceKeyId } from '../lib/device-unlock'
import { forgetThisPhone } from '../lib/quick-signin'
import { clearAllDrafts } from '../lib/kyc-draft'

// Older versions kept the Circle session key here. Remove any copy an earlier visit left behind.
try { sessionStorage.removeItem('circle_ek') } catch { /* storage blocked */ }

/**
 * localStorage with a quota fallback. If the saved state ever grows past the browser's limit the write fails and
 * nothing is kept, so the name, photo and session would be lost on refresh. On failure, retry without the photo
 * and with a shorter activity list so the important parts still survive.
 */
const safeStorage: StateStorage = {
  getItem: (name) => { try { return localStorage.getItem(name) } catch { return null } },
  removeItem: (name) => { try { localStorage.removeItem(name) } catch { /* ignore */ } },
  setItem: (name, value) => {
    try { localStorage.setItem(name, value); return } catch { /* over quota: retry smaller */ }
    try {
      const parsed = JSON.parse(value) as { state?: { profile?: { avatarUrl?: string }; activity?: unknown[]; agentMessages?: unknown[]; agentExecutionLog?: unknown[] } }
      const st = parsed.state
      if (st) {
        if (st.profile) st.profile = { ...st.profile, avatarUrl: '' }
        if (st.activity) st.activity = st.activity.slice(0, 200)
        if (st.agentMessages) st.agentMessages = st.agentMessages.slice(-50)
        if (st.agentExecutionLog) st.agentExecutionLog = st.agentExecutionLog.slice(0, 50)
      }
      localStorage.setItem(name, JSON.stringify(parsed))
    } catch { /* storage unavailable: keep working in memory */ }
  },
}

// ── NAN session auth ───────────────────────────────────────────────────────
export interface PaywellAuth {
  email: string
  sessionToken?: string
  walletAddress?: string
  walletId?: string
  pendingOtpToken?: string
  pendingOtpExpiry?: number
  userToken?: string
  encryptionKey?: string
  /** Circle email/social login refresh token — lets us restore the session key after a reload */
  refreshToken?: string
  /** Circle SDK device id the refresh token is bound to */
  deviceId?: string
  circleWalletAddress?: string
  circleWalletId?: string
  /** Set when the user logged in via Circle Modular Wallet (passkey/WebAuthn) */
  isPasskeyUser?: boolean
  /** NAN user id (not a secret). The email on it was verified by Google or an emailed code. */
  uid?: string
  /** True while the account has no verified email yet (signed in with a wallet or Circle email before accounts existed). */
  legacy?: boolean
}

/**
 * Everything that can act as a login stays in memory. Only these non-secret fields are written to the browser,
 * so nothing typed into the dev console, or read from storage, can resume a session.
 */
export function publicAuth(a: PaywellAuth | null): PaywellAuth | null {
  if (!a) return null
  const { userToken: _u, encryptionKey: _e, refreshToken: _r, deviceId: _d, pendingOtpToken: _p, pendingOtpExpiry: _x, sessionToken: _s, ...rest } = a
  void _u; void _e; void _r; void _d; void _p; void _x; void _s
  return rest
}

// ── Recurring Payment Task ─────────────────────────────────────────────────
export type RecurringFrequency = 'manual' | 'daily' | 'weekly' | 'monthly'

export interface RecurringTask {
  id: string
  name: string
  recipient: string
  amount: string
  active: boolean
  frequency: RecurringFrequency
  nextRunAt?: string
  lastRun?: string
  lastTxHash?: string
  runCount: number
  createdAt: string
  /** 'business' when it was set up in the business workspace: paid from the business account (PIN each time), kept on this device, never run by the server. */
  workspace?: 'business'
}

export type ActivityType = 'received' | 'sent' | 'purchase' | 'agent_purchase' | 'request' | 'bridge' | 'swap'

export interface ActivityItem {
  id: string
  type: ActivityType
  description: string
  amount: number
  sign: '+' | '-'
  timestamp: Date
  status: 'confirmed' | 'pending' | 'failed'
  /** Why a payment that did not complete did not: Cancelled, Expired, Refunded or Declined. Only on bank rows. */
  statusLabel?: string
  counterparty?: string
  txHash?: string
  agentInitiated?: boolean
  /** Which space it belongs to: personal, business or agent. Set when it is saved; missing on older entries (judged by agentInitiated). */
  scope?: 'personal' | 'business' | 'agent'
  /** Token the amount is in. Missing means USDC. */
  token?: 'USDC' | 'EURC'
  /** Chain name for explorer URL routing (e.g. "Arc", "Base Sepolia") */
  chain?: string
  /** A bank account payment: the amount in that account's own currency (amount is its dollar value). */
  fiat?: { code: string; amount: number }
  /** A payout that paid out in another currency from the wallet: what the other side received and the rate (the amount stays in USDC). */
  converted?: { code: string; amount: number; rate?: number }
}

export interface AgentPermissions {
  enabled: boolean
  dailyLimit: number
  weeklyLimit: number
  monthlyLimit: number
  overallLimit: number
  perTxLimit: number
  perServiceLimit: number
  allowedCategories: string[]
  requireApproval: boolean
  autoApproveUnder: number
  requireApprovalAbove: number
  // per-capability toggles
  canSend: boolean
  canPayServices: boolean
  canRecurring: boolean
  canBridge: boolean
  canSwap: boolean
}

export interface AgentExecutionLog {
  id: string
  taskId: string
  userRequest: string
  serviceId?: string
  serviceName?: string
  status: 'complete' | 'blocked' | 'error' | 'awaiting_approval'
  cost: number
  result?: string
  error?: string
  timestamp: Date
}

export interface AgentMessage {
  id: string
  role: 'user' | 'agent'
  content: string
  timestamp: Date
  action?: 'search' | 'purchase_request' | 'purchase_complete' | 'info'
  approved?: boolean
  serviceSource?: string
  nanAction?: Record<string, unknown>
  marketplaceServices?: import('../lib/api').MarketplaceServiceCard[]
  /** A picture, document or voice note the person sent in the chat. The link only lives until the page reloads. */
  attachment?: { kind: 'image' | 'document' | 'voice'; name: string; url: string; size?: number; seconds?: number }
}

export interface OnboardingState {
  completed: boolean
  step: number
  useCases: string[]
  agentConfigured: boolean
}

// ── Payment Request ───────────────────────────────────────────────────────────
export type PaymentRequestStatus = 'pending' | 'viewed' | 'paid' | 'expired' | 'cancelled'

export interface PaymentRequest {
  id: string
  refNumber: string
  title: string
  description?: string
  recipientName?: string
  recipientContact?: string
  amount: number
  currency: string
  note?: string
  paymentInstructions?: string
  reference?: string
  dueDate?: string
  createdAt: string
  status: PaymentRequestStatus
  paidAt?: string
  paidTxHash?: string
  paidAmount?: number
  activityId?: string
  creatorAddress?: string
  creatorName?: string
  creatorNanHandle?: string
}

// ── Group Payment Request (split bill) ───────────────────────────────────────
export interface GroupPaymentSplit {
  id: string
  name: string
  email?: string
  amount: number
  status: PaymentRequestStatus
  paidAt?: string
  paidTxHash?: string
  uniqueToken: string   // appended to pay link so each split is uniquely addressable
}

export interface GroupPaymentRequest {
  id: string
  refNumber: string
  title: string
  note?: string
  currency: string
  totalAmount: number
  splits: GroupPaymentSplit[]
  creatorAddress?: string
  creatorNanHandle?: string
  dueDate?: string
  createdAt: string
  status: 'active' | 'completed' | 'cancelled'
}

// ── Favorite type ────────────────────────────────────────────────────────────
export interface FavoriteItem {
  id: string
  refId: string
  type: 'faq' | 'page'
  title: string
  subtitle?: string
  href?: string
  savedAt: string
}

// ── Contact book ─────────────────────────────────────────────────────────────
export interface Contact {
  id: string
  address: string           // 0x…
  name: string
  avatarUrl?: string
  note?: string
  txCount: number           // derived from activity — updated on each send
  lastTxAt?: string         // ISO
  totalSent: number         // USDC
  savedAt: string
}

// ── User profile ─────────────────────────────────────────────────────────────
export interface UserProfile {
  displayName: string
  bio: string
  avatarUrl: string
  /** A business logo, shown on pay links, invoices and receipts. */
  logoUrl?: string
  notifPrefs: {
    supportReplies: boolean
    systemUpdates: boolean
    payments: boolean
  }
}

// ── Notification type ─────────────────────────────────────────────────────────
/** The time as an ISO string when it is a real, past-or-now time; otherwise nothing. */
const validTime = (t?: string): string | undefined => {
  const ms = t ? Date.parse(t) : NaN
  return Number.isFinite(ms) && ms <= Date.now() + 60_000 ? new Date(ms).toISOString() : undefined
}

export interface AppNotification {
  id: string
  userEmail: string
  type: 'support' | 'support_reply' | 'system' | 'payment' | 'invoice_paid' | 'invoice_claimed'
  title: string
  body: string
  read: boolean
  createdAt: string
  ticketId?: string
  invoiceId?: string
  /** Which space it belongs to. Support replies carry none and show in both personal and business. The agent's own never show in either. */
  workspace?: 'personal' | 'business' | 'agent'
}

/** The notifications of one workspace. A local one made before workspaces existed is personal; a server one with no workspace (support) is shown in both. */
export const visibleNotifications = (list: AppNotification[], kind: 'personal' | 'business' | 'agent'): AppNotification[] =>
  kind === 'agent'
    ? list.filter(n => n.workspace === 'agent')
    : list.filter(n => n.workspace ? n.workspace === kind : (n.id.startsWith('local-') ? kind === 'personal' : true))

export interface AgentWalletState {
  provisioned: boolean
  address?: string
  walletId?: string
  balance_usdc: string
  lastRefreshed?: string
  userToken?: string
  encryptionKey?: string
  blockchain?: string
  accountType?: string
  custodyType?: string
  createDate?: string | null
  walletState?: string
}

export interface AgentSpendEntry {
  id: string
  service_id: string
  service_name: string
  amount_usdc: number
  txId?: string
  paid: boolean
  timestamp: string
}

// ── Invoice system ────────────────────────────────────────────────────────────
export type InvoiceStatus = 'draft' | 'sent' | 'viewed' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled'

export interface InvoiceLineItem {
  id: string
  name: string
  description?: string
  quantity: number
  unitPrice: number
  discount?: number   // percentage 0-100
  tax?: number        // percentage 0-100
}

export interface InvoicePayment {
  id: string
  date: string        // ISO
  amount: number
  txHash?: string
  note?: string
}

export interface Invoice {
  id: string
  number: string      // e.g. "INV-0001"
  status: InvoiceStatus
  // Business (sender)
  businessName: string
  businessAddress?: string
  businessEmail?: string
  businessPhone?: string
  logoUrl?: string
  // Customer (recipient)
  customerName: string
  customerEmail?: string
  customerPhone?: string
  customerAddress?: string
  // Invoice meta
  issueDate: string   // ISO date string
  dueDate: string
  currency: string    // 'USDC' | 'EURC' | 'USD' etc.
  notes?: string
  paymentInstructions?: string
  // Items
  items: InvoiceLineItem[]
  // Totals (computed, stored for display)
  subtotal: number
  discountTotal: number
  taxTotal: number
  total: number
  // Payments received
  payments: InvoicePayment[]
  amountPaid: number
  amountDue: number
  // Wallet address to receive payment on-chain (either this or payToNanHandle required)
  payToAddress?: string
  // NAN name handle (e.g. "alice") — alternative to a raw wallet address
  payToNanHandle?: string
  // Optional link to a PaymentRequest
  paymentRequestId?: string
  // 'quick' = simple payment request (amount + note); 'full' = itemized invoice
  mode?: 'quick' | 'full'
  // 'business' when it was made in the business workspace: it is paid into the business account and listed only there.
  workspace?: 'business'
  createdAt: string
  updatedAt: string
}

// ── Per-user defaults ─────────────────────────────────────────────────────────
const USER_DEFAULTS = {
  nanHandle:        '',
  activity:         [] as ActivityItem[],
  agentMessages:    [] as AgentMessage[],
  agentExecutionLog: [] as AgentExecutionLog[],
  recurringTasks:   [] as RecurringTask[],
  paymentRequests:  [] as PaymentRequest[],
  groupPaymentRequests: [] as GroupPaymentRequest[],
  a2aPayments:      [] as A2APaymentRecord[],
  a2aTasks:         [] as A2ATask[],
  agentWallet:      { provisioned: false, balance_usdc: '0' } as AgentWalletState,
  agentSpendLog:    [] as AgentSpendEntry[],
  agentDailyUsed:   0,
  mainWalletBalance: '0',
  mainWalletAddress: '',
  crossChainBalances: {} as Record<string, string>,
  notifications:    [] as AppNotification[],
  unreadCount:      0,
  profile:          { displayName: '', bio: '', avatarUrl: '', notifPrefs: { supportReplies: true, systemUpdates: true, payments: true } } as UserProfile,
  favorites:        [] as FavoriteItem[],
  contacts:         [] as Contact[],
  recentSearches:   [] as string[],
  selectedServiceIds: [] as string[],
  invoices:           [] as Invoice[],
  invoiceSeq:         1,
}

/** Who the data kept on this phone (activity, contacts, invoices, notifications, profile) belongs to: the ids of the account it was saved for. */
const idsOf = (a: PaywellAuth | null): string[] =>
  a ? [a.uid, a.walletAddress, a.circleWalletAddress, a.email].filter((v): v is string => !!v).map(v => v.toLowerCase()) : []

export interface AppState {
  /** The ids of the account the saved data belongs to. Another account signing in on this phone never sees it: it is cleared first. */
  ownerIds: string[]
  auth: PaywellAuth | null
  setAuth: (auth: PaywellAuth | null) => void
  setWallet: (walletAddress: string, walletId: string) => void
  /** Full logout: clears auth and all per-user data. */
  logout: () => void
  onboarding: OnboardingState
  setOnboarding: (update: Partial<OnboardingState>) => void

  activity: ActivityItem[]
  addActivity: (item: Omit<ActivityItem, 'id' | 'timestamp'>) => void
  /** Adds entries read from the chain (older history, payments made elsewhere) without alerts or server tracking. Entries already held, by transaction hash, are skipped. */
  mergeActivity: (items: Array<Omit<ActivityItem, 'id'>>) => void
  /** Fills in details of an entry already kept (for example the whole address behind a shortened one). */
  patchActivity: (id: string, patch: Partial<Pick<ActivityItem, 'counterparty'>>) => void

  agentPermissions: AgentPermissions
  setAgentPermissions: (update: Partial<AgentPermissions>) => void
  agentDailyUsed: number
  agentMessages: AgentMessage[]
  addAgentMessage: (msg: Omit<AgentMessage, 'id' | 'timestamp'>) => void
  clearAgentMessages: () => void
  approveAgentPurchase: (msgId: string) => void
  rejectAgentPurchase: (msgId: string) => void
  resetDailyUsage: () => void
  agentExecutionLog: AgentExecutionLog[]
  addExecutionLog: (entry: Omit<AgentExecutionLog, 'id' | 'timestamp'>) => void
  clearExecutionLog: () => void

  activeView: string
  setActiveView: (view: string) => void
  previousView: string | null
  /** The pages visited before this one, oldest first. Back returns to the last of them. Kept in memory only. */
  viewHistory: string[]

  nanHandle: string
  setNanHandle: (h: string) => void

  showWelcome: boolean
  setShowWelcome: (v: boolean) => void

  theme: 'dark' | 'light'
  setTheme: (t: 'dark' | 'light') => void

  notifications: AppNotification[]
  unreadCount: number
  setNotifications: (n: AppNotification[]) => void
  /** `createdAt` is when the thing really happened (a bank payment from last week), not when the app found out. It defaults to now. */
  addLocalNotification: (n: Omit<AppNotification, 'id' | 'userEmail' | 'read' | 'createdAt'> & { createdAt?: string }) => void
  markNotificationRead: (id: string) => void
  markAllNotificationsRead: (kind?: 'personal' | 'business' | 'agent') => void
  /** Removes one notification from this phone and keeps it removed when the list is fetched again. */
  deleteNotification: (id: string) => void
  fetchNotifications: () => Promise<void>

  favorites: FavoriteItem[]
  addFavorite: (item: Omit<FavoriteItem, 'id' | 'savedAt'>) => void
  removeFavorite: (id: string) => void
  isFavorite: (refId: string) => boolean

  contacts: Contact[]
  addContact: (c: Omit<Contact, 'id' | 'savedAt' | 'txCount' | 'totalSent'>) => void
  updateContact: (id: string, patch: Partial<Contact>) => void
  removeContact: (id: string) => void
  touchContact: (address: string, amount: number) => void   // called on each send

  recentSearches: string[]
  addSearch: (query: string) => void
  clearSearches: () => void

  profile: UserProfile
  setProfile: (p: Partial<UserProfile>) => void

  recurringTasks: RecurringTask[]
  addRecurringTask: (task: Omit<RecurringTask, 'id' | 'createdAt' | 'runCount'>) => string
  updateRecurringTask: (id: string, patch: Partial<RecurringTask>) => void
  removeRecurringTask: (id: string) => void
  recordRecurringRun: (id: string, txHash: string) => void

  paymentRequests: PaymentRequest[]
  addPaymentRequest: (req: Omit<PaymentRequest, 'id' | 'createdAt' | 'refNumber'>) => string
  updatePaymentRequest: (id: string, patch: Partial<PaymentRequest>) => void
  removePaymentRequest: (id: string) => void
  markPaymentRequestPaid: (id: string, txHash: string, amount: number, activityId?: string) => void

  groupPaymentRequests: GroupPaymentRequest[]
  addGroupPaymentRequest: (req: Omit<GroupPaymentRequest, 'id' | 'createdAt' | 'refNumber' | 'status' | 'totalAmount'>) => GroupPaymentRequest
  updateGroupPaymentRequest: (id: string, patch: Partial<GroupPaymentRequest>) => void
  removeGroupPaymentRequest: (id: string) => void
  markGroupSplitPaid: (groupId: string, splitId: string, txHash: string) => void

  a2aPayments: A2APaymentRecord[]
  addA2APayment: (record: A2APaymentRecord) => void
  a2aTasks: A2ATask[]
  addA2ATask: (task: A2ATask) => void
  clearA2ATasks: () => void

  agentWallet: AgentWalletState
  setAgentWallet: (w: Partial<AgentWalletState>) => void
  agentSpendLog: AgentSpendEntry[]
  addAgentSpend: (e: AgentSpendEntry) => void

  selectedServiceIds: string[]
  selectService: (id: string) => void
  deselectService: (id: string) => void
  isServiceSelected: (id: string) => boolean

  mainWalletBalance: string
  mainWalletAddress: string
  setMainWalletBalance: (balance: string, address: string) => void

  /**
   * Silently refresh a Circle UCW userToken using the backend refresh-session
   * endpoint. Updates auth.userToken in the store and returns the new token,
   * or returns undefined if the refresh failed (caller should force re-login).
   */
  refreshCircleToken: () => Promise<string | undefined>

  /** USDC balance on each chain keyed by chain name, e.g. { "Arc": "12.50", "Base Sepolia": "0.00" } */
  crossChainBalances: Record<string, string>
  setCrossChainBalances: (balances: Record<string, string>) => void

  bridgePrefill: { amount?: string; toChain?: string } | null
  gatewayPrefill: { mode: 'deposit' | 'transfer'; amount?: string; toChain?: string } | null
  setGatewayPrefill: (p: { mode: 'deposit' | 'transfer'; amount?: string; toChain?: string } | null) => void
  setBridgePrefill: (p: { amount?: string; toChain?: string } | null) => void
  onrampPrefill: { amount?: number; destinationAddress?: string; note?: string } | null
  nanNamePrefill: { name: string; years?: 1 | 2 | 5 } | null
  setNanNamePrefill: (p: { name: string; years?: 1 | 2 | 5 } | null) => void
  setOnrampPrefill: (p: { amount?: number; destinationAddress?: string; note?: string } | null) => void
  swapPrefill: { fromToken?: string; toToken?: string; amount?: string } | null
  setSwapPrefill: (p: { fromToken?: string; toToken?: string; amount?: string } | null) => void

  // ── Invoice ──────────────────────────────────────────────────────────────────
  invoices: Invoice[]
  invoiceSeq: number
  addInvoice: (inv: Omit<Invoice, 'id' | 'number' | 'createdAt' | 'updatedAt'>) => Invoice
  updateInvoice: (id: string, patch: Partial<Invoice>) => void
  removeInvoice: (id: string) => void
  recordInvoicePayment: (invoiceId: string, payment: Omit<InvoicePayment, 'id'>) => void
}

/** Signing out or switching account: forget the open workspace and the business wallet, and the lists and balances kept for them on this phone. */
function forgetWorkspaceData(): void {
  void import('../lib/proxim-customer').then(m => m.forgetWorkspaces()).catch(() => undefined)
  void import('../lib/business-wallet').then(m => m.clearBusinessWalletCache()).catch(() => undefined)
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      auth: null,
      ownerIds: [],
      setAuth: (auth) => {
        // The session key and tokens live in memory only (see publicAuth). The signed-in cookie is HttpOnly.
        set((s) => {
          const prevAddr = s.auth?.walletAddress ?? s.auth?.circleWalletAddress ?? ''
          const nextAddr = auth?.walletAddress ?? auth?.circleWalletAddress ?? ''
          const accountChanged = !!auth && !!prevAddr && prevAddr !== nextAddr
          // Signing out ends the session but keeps the saved data tied to its owner (see ownerIds); the next sign-in decides what to do with it.
          if (!auth) { clearAllDrafts(); return { auth } }
          const ids = idsOf(auth)
          const hasData = s.activity.length > 0 || s.contacts.length > 0 || s.invoices.length > 0 || s.notifications.length > 0 || s.paymentRequests.length > 0 ||
            s.recurringTasks.length > 0 || s.agentMessages.length > 0 || s.favorites.length > 0 || !!s.nanHandle || !!s.profile.displayName
          // Saved data with no known owner (kept by an older version) is safe only while the same session is still open; otherwise it is cleared.
          const owned = s.ownerIds.length > 0 ? ids.some(i => s.ownerIds.includes(i)) : (!!s.auth || !hasData)
          const reset = accountChanged || !owned
          if (reset) { clearAllDrafts(); forgetWorkspaceData() }
          return { auth, ownerIds: reset ? ids : [...new Set([...s.ownerIds, ...ids])], ...(reset ? USER_DEFAULTS : {}) }
        })
      },
      logout: () => {
        // A real log out: the server forgets this phone's PIN trust and phone lock too, and so does this phone.
        const uid = get().auth?.uid
        void signOutServer({ deviceKeyId: deviceKeyId(uid) })
        forgetThisPhone(uid)
        try { sessionStorage.removeItem('circle_ek'); localStorage.removeItem('nan_last_view') } catch { /* ignore */ }
        clearAllDrafts()
        forgetWorkspaceData()
        set({ auth: null, ownerIds: [], ...USER_DEFAULTS })
      },
      setWallet: (walletAddress, walletId) =>
        set((s) => ({ auth: s.auth ? { ...s.auth, walletAddress, walletId } : null, ownerIds: s.auth && walletAddress ? [...new Set([...s.ownerIds, walletAddress.toLowerCase()])] : s.ownerIds })),
      onboarding: { completed: false, step: 0, useCases: [], agentConfigured: false },
      setOnboarding: (update) => set((s) => ({ onboarding: { ...s.onboarding, ...update } })),

      activity: [],
      patchActivity: (id, patch) => set((s) => ({ activity: s.activity.map(a => (a.id === id ? { ...a, ...patch } : a)) })),
      mergeActivity: (items) => set((s) => {
        const have = new Set(s.activity.map(a => a.txHash?.toLowerCase()).filter(Boolean) as string[])
        const fresh: ActivityItem[] = []
        for (const it of items) {
          const key = it.txHash?.toLowerCase()
          if (key) { if (have.has(key)) continue; have.add(key) }
          fresh.push({ ...it, scope: it.scope ?? 'personal', id: `act-${key ?? Date.now()}-${Math.random().toString(36).slice(2, 7)}`, timestamp: new Date(it.timestamp) })
        }
        if (fresh.length === 0) return s
        return { activity: [...s.activity, ...fresh].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()) }
      }),
      addActivity: (item) => {
        // Every entry belongs to one space. An agent's stays in the agent space, otherwise it is the workspace that is open (a caller can say otherwise).
        const agentItem = !!item.agentInitiated || item.type === 'agent_purchase'
        const scope: 'personal' | 'business' | 'agent' = item.scope ?? (agentItem ? 'agent' : workspaceNow())
        set((s) => ({
          activity: [
            {
              ...item,
              scope,
              ...(scope === 'agent' ? { agentInitiated: true } : {}),
              id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              timestamp: (item as Partial<ActivityItem>).timestamp ?? new Date(),
            },
            ...s.activity,
          ],
        }))
        // In-app notification for outgoing activity. Incoming payments are announced by usePaymentWatcher,
        // so 'received' is skipped here to avoid duplicates.
        try {
          const verb: Partial<Record<ActivityType, string>> = { sent: 'sent', swap: 'swapped', bridge: 'bridged', purchase: 'spent' }
          const v = verb[item.type]
          // Agent activity raises notifications in the agent space only, never in personal or business.
          if (v && item.status !== 'pending') {
            const amt = Number(item.amount) || 0
            const ok = item.status !== 'failed'
            get().addLocalNotification({
              type: 'payment',
              workspace: scope, // follows the space the payment belongs to
              title: ok ? (scope === 'agent' ? `Agent ${v === 'sent' ? 'payment sent' : v}` : item.type === 'sent' ? 'Payment sent' : `USDC ${v}`) : (scope === 'agent' ? 'Agent transaction failed' : 'Transaction failed'),
              body: ok
                ? `Amount: ${amt.toFixed(2)} USDC${item.counterparty ? `\n${item.type === 'sent' ? 'To' : 'With'}: ${item.counterparty}` : ''}${item.description ? `\nDetails: ${item.description}` : ''}`
                : (item.description || 'Your transaction did not go through.'),
            })
          }
        } catch { /* notifications must never break a transaction */ }
        // Report to server ledger (fire-and-forget — never block the UI)
        const state = get()
        const token = state.auth?.sessionToken
        fetch('/api/tx-track', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({
            walletType: 'main',
            userEmail: state.auth?.email ?? '',
            walletAddress: state.auth?.walletAddress ?? state.mainWalletAddress ?? '',
            type: item.type,
            amount: item.amount,
            description: item.description,
            counterparty: item.counterparty,
            txHash: (item as Partial<ActivityItem>).txHash,
            chain: (item as Partial<ActivityItem>).chain ?? 'Arc',
            scope,
          }),
        }).catch(() => {})
      },

      agentPermissions: {
        enabled: true,
        dailyLimit: 20, weeklyLimit: 100, monthlyLimit: 300, overallLimit: 0,
        perTxLimit: 10, perServiceLimit: 5,
        allowedCategories: ['tech', 'digital', 'home'],
        requireApproval: false, autoApproveUnder: 1, requireApprovalAbove: 5,
        canSend: true, canPayServices: true, canRecurring: true, canBridge: true, canSwap: true,
      },
      setAgentPermissions: (update) =>
        set((s) => ({ agentPermissions: { ...s.agentPermissions, ...update } })),
      agentDailyUsed: 0,
      agentMessages: [{
        id: 'msg-welcome',
        role: 'agent',
        content: "Hi! I'm Nαn. Your AI financial assistant on Arc.\n\nI have full access to your platform state: balances, transactions, recurring payments, invoices, payment requests, agent wallet, and spending policy.\n\nI can send USDC, bridge across chains, swap tokens, set up recurring payments, create invoices and payment requests, manage your agent policy, and connect you to the Circle Agent Marketplace.\n\nWhat would you like to do?",
        timestamp: new Date(Date.now() - 1000 * 60 * 5),
      }],
      addAgentMessage: (msg) =>
        set((s) => ({
          agentMessages: [
            ...s.agentMessages,
            { ...msg, id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, timestamp: new Date() },
          ],
        })),
      clearAgentMessages: () =>
        set({
          agentMessages: [{
            id: 'msg-welcome-reset',
            role: 'agent',
            content: "Sure, starting fresh. I still have full access to your balances, transactions, and platform state. What would you like to do?",
            timestamp: new Date(),
          }],
        }),
      approveAgentPurchase: (msgId) => {
        const state = get()
        const msg = state.agentMessages.find((m) => m.id === msgId)
        if (!msg) return
        set((s) => ({
          agentMessages: s.agentMessages.map((m) => m.id === msgId ? { ...m, approved: true } : m),
        }))
      },
      rejectAgentPurchase: (msgId) =>
        set((s) => ({
          agentMessages: s.agentMessages.map((m) => m.id === msgId ? { ...m, approved: false } : m),
        })),
      resetDailyUsage: () => set({ agentDailyUsed: 0 }),

      agentExecutionLog: [],
      addExecutionLog: (entry) =>
        set((s) => ({
          agentExecutionLog: [
            { ...entry, id: `exec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, timestamp: new Date() },
            ...s.agentExecutionLog,
          ].slice(0, 100),
        })),
      clearExecutionLog: () => set({ agentExecutionLog: [] }),

      activeView: 'landing',
      setActiveView: (view) => set((s) => {
        if (view === s.activeView) return {}
        // Sign-in and landing screens are never somewhere to come back to.
        const keep = s.activeView && s.activeView !== 'login' && s.activeView !== 'landing'
        return { previousView: s.activeView, activeView: view, viewHistory: keep ? [...s.viewHistory, s.activeView].slice(-40) : s.viewHistory }
      }),
      nanHandle: '',
      setNanHandle: (h) => set({ nanHandle: h }),
      showWelcome: false,
      setShowWelcome: (v) => set({ showWelcome: v }),
      previousView: null,
      viewHistory: [],

      theme: 'light',
      setTheme: (t) => { document.documentElement.setAttribute('data-theme', t); set({ theme: t }) },

      notifications: [],
      unreadCount: 0,
      setNotifications: (notifications) =>
        set({ notifications, unreadCount: notifications.filter(n => !n.read).length }),
      addLocalNotification: (n) =>
        set((s) => {
          const auth = s.auth
          const notification: AppNotification = {
            ...n,
            workspace: n.workspace ?? workspaceNow(),
            id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            userEmail: auth?.email ?? '',
            read: false,
            createdAt: validTime(n.createdAt) ?? new Date().toISOString(),
          }
          // Newest first by the time it really happened, so an old payment found late does not jump above newer ones.
          const notifications = [notification, ...s.notifications].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          return { notifications, unreadCount: notifications.filter(x => !x.read).length }
        }),
      markNotificationRead: (id) =>
        set((s) => {
          const notifications = s.notifications.map(n => n.id === id ? { ...n, read: true } : n)
          const auth = s.auth
          if (auth?.sessionToken) {
            fetch('/api/notifications/read', {
              method: 'POST',
              headers: { 'content-type': 'application/json', authorization: `Bearer ${auth.sessionToken}` },
              body: JSON.stringify({ id }),
            }).catch(() => {})
          }
          return { notifications, unreadCount: notifications.filter(n => !n.read).length }
        }),
      deleteNotification: (id) =>
        set((s) => {
          try {
            const gone = JSON.parse(localStorage.getItem('nan_dismissed_notifs') ?? '[]') as string[]
            localStorage.setItem('nan_dismissed_notifs', JSON.stringify([id, ...gone.filter(x => x !== id)].slice(0, 400)))
          } catch { /* storage blocked: it stays removed until the next fetch */ }
          const notifications = s.notifications.filter(n => n.id !== id)
          return { notifications, unreadCount: notifications.filter(n => !n.read).length }
        }),
      markAllNotificationsRead: (kind) =>
        set((s) => {
          // With a workspace given, only that workspace's notifications are marked.
          const shown = new Set(kind ? visibleNotifications(s.notifications, kind).map(n => n.id) : s.notifications.map(n => n.id))
          const notifications = s.notifications.map(n => shown.has(n.id) ? { ...n, read: true } : n)
          const auth = s.auth
          if (auth?.sessionToken) {
            fetch('/api/notifications/read', {
              method: 'POST',
              headers: { 'content-type': 'application/json', authorization: `Bearer ${auth.sessionToken}` },
              body: JSON.stringify({ all: true }),
            }).catch(() => {})
          }
          return { notifications, unreadCount: notifications.filter(n => !n.read).length }
        }),
      fetchNotifications: async () => {
        const auth = get().auth
        if (!auth?.sessionToken) return
        try {
          const res = await fetch('/api/notifications', {
            headers: { authorization: `Bearer ${auth.sessionToken}` },
          })
          if (!res.ok) return
          const data = await res.json() as { notifications: AppNotification[] }
          // Merge server notifications with local ones (e.g. payment notifications
          // generated client-side). Keep local-only entries that aren't on the server,
          // and use server state for everything else so read-status is authoritative.
          set((s) => {
            const serverIds = new Set(data.notifications.map(n => n.id))
            const localOnly = s.notifications.filter(n => n.id.startsWith('local-') && !serverIds.has(n.id))
            let gone = new Set<string>()
            try { gone = new Set(JSON.parse(localStorage.getItem('nan_dismissed_notifs') ?? '[]') as string[]) } catch { /* ignore */ }
            const merged = [...localOnly, ...data.notifications].filter(n => !gone.has(n.id))
              .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            return { notifications: merged, unreadCount: merged.filter(n => !n.read).length }
          })
        } catch { /* ignore */ }
      },

      favorites: [],
      addFavorite: (item) =>
        set((s) => {
          if (s.favorites.some(f => f.refId === item.refId)) return s
          return { favorites: [{ ...item, id: `fav-${Date.now()}`, savedAt: new Date().toISOString() }, ...s.favorites] }
        }),
      removeFavorite: (id) => set((s) => ({ favorites: s.favorites.filter(f => f.id !== id) })),
      isFavorite: (refId) => get().favorites.some(f => f.refId === refId),

      contacts: [],
      addContact: (c) =>
        set((s) => {
          if (s.contacts.some(x => x.address.toLowerCase() === c.address.toLowerCase())) return s
          return {
            contacts: [{
              ...c,
              id: `con-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              txCount: 0,
              totalSent: 0,
              savedAt: new Date().toISOString(),
            }, ...s.contacts],
          }
        }),
      updateContact: (id, patch) =>
        set((s) => ({ contacts: s.contacts.map(c => c.id === id ? { ...c, ...patch } : c) })),
      removeContact: (id) =>
        set((s) => ({ contacts: s.contacts.filter(c => c.id !== id) })),
      touchContact: (address, amount) =>
        set((s) => ({
          contacts: s.contacts.map(c =>
            c.address.toLowerCase() === address.toLowerCase()
              ? { ...c, txCount: c.txCount + 1, totalSent: c.totalSent + amount, lastTxAt: new Date().toISOString() }
              : c
          ),
        })),

      recentSearches: [],
      addSearch: (query) => {
        const q = query.trim()
        if (!q) return
        set((s) => { const filtered = s.recentSearches.filter(r => r !== q); return { recentSearches: [q, ...filtered].slice(0, 10) } })
      },
      clearSearches: () => set({ recentSearches: [] }),

      profile: { displayName: '', bio: '', avatarUrl: '', notifPrefs: { supportReplies: true, systemUpdates: true, payments: true } },
      setProfile: (p) => set((s) => ({ profile: { ...s.profile, ...p } })),

      recurringTasks: [],
      addRecurringTask: (task) => {
        const id = `rec-${Date.now()}-${Math.random().toString(36).slice(2,6)}`
        set((s) => ({ recurringTasks: [...s.recurringTasks, { ...task, id, runCount: 0, createdAt: new Date().toISOString() }] }))
        return id
      },
      updateRecurringTask: (id, patch) =>
        set((s) => ({ recurringTasks: s.recurringTasks.map(t => t.id === id ? { ...t, ...patch } : t) })),
      removeRecurringTask: (id) =>
        set((s) => ({ recurringTasks: s.recurringTasks.filter(t => t.id !== id) })),
      recordRecurringRun: (id, txHash) =>
        set((s) => {
          const now = new Date()
          return {
            recurringTasks: s.recurringTasks.map(t => {
              if (t.id !== id) return t
              let nextRunAt: string | undefined
              if (t.frequency === 'daily')   nextRunAt = new Date(now.getTime() + 86400000).toISOString()
              if (t.frequency === 'weekly')  nextRunAt = new Date(now.getTime() + 7*86400000).toISOString()
              if (t.frequency === 'monthly') nextRunAt = new Date(now.getFullYear(), now.getMonth()+1, now.getDate()).toISOString()
              return { ...t, lastRun: now.toLocaleString(), lastTxHash: txHash, runCount: t.runCount+1, nextRunAt }
            }),
          }
        }),

      paymentRequests: [],
      addPaymentRequest: (req) => {
        const id  = `pr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        const seq = (get().paymentRequests.length + 1).toString().padStart(4, '0')
        const refNumber = `NAN-PR-${seq}`
        const pr: PaymentRequest = { ...req, id, refNumber, createdAt: new Date().toISOString() }
        set((s) => ({ paymentRequests: [pr, ...s.paymentRequests] }))
        return id
      },
      updatePaymentRequest: (id, patch) =>
        set((s) => ({ paymentRequests: s.paymentRequests.map(r => r.id === id ? { ...r, ...patch } : r) })),
      removePaymentRequest: (id) =>
        set((s) => ({ paymentRequests: s.paymentRequests.filter(r => r.id !== id) })),
      markPaymentRequestPaid: (id, txHash, amount, activityId) =>
        set((s) => ({ paymentRequests: s.paymentRequests.map(r => r.id === id
          ? { ...r, status: 'paid', paidAt: new Date().toISOString(), paidTxHash: txHash, paidAmount: amount, activityId }
          : r
        )})),

      groupPaymentRequests: [],
      addGroupPaymentRequest: (req) => {
        const id = `gpr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        const seq = (get().groupPaymentRequests.length + 1).toString().padStart(4, '0')
        const refNumber = `NAN-SPL-${seq}`
        const totalAmount = req.splits.reduce((s, sp) => s + sp.amount, 0)
        const gpr: GroupPaymentRequest = { ...req, id, refNumber: refNumber, totalAmount, status: 'active', createdAt: new Date().toISOString() }
        set((s) => ({ groupPaymentRequests: [gpr, ...s.groupPaymentRequests] }))
        return gpr
      },
      updateGroupPaymentRequest: (id, patch) =>
        set((s) => ({ groupPaymentRequests: s.groupPaymentRequests.map(r => r.id === id ? { ...r, ...patch } : r) })),
      removeGroupPaymentRequest: (id) =>
        set((s) => ({ groupPaymentRequests: s.groupPaymentRequests.filter(r => r.id !== id) })),
      markGroupSplitPaid: (groupId, splitId, txHash) =>
        set((s) => ({
          groupPaymentRequests: s.groupPaymentRequests.map(g => {
            if (g.id !== groupId) return g
            const splits = g.splits.map(sp => sp.id === splitId
              ? { ...sp, status: 'paid' as const, paidAt: new Date().toISOString(), paidTxHash: txHash }
              : sp
            )
            const allPaid = splits.every(sp => sp.status === 'paid')
            return { ...g, splits, status: allPaid ? 'completed' : g.status }
          }),
        })),

      a2aPayments: [],
      addA2APayment: (record) => set((s) => ({ a2aPayments: [record, ...s.a2aPayments].slice(0, 200) })),
      a2aTasks: [],
      addA2ATask: (task) => set((s) => ({ a2aTasks: [task, ...s.a2aTasks].slice(0, 50) })),
      clearA2ATasks: () => set({ a2aTasks: [] }),

      agentWallet: { provisioned: false, balance_usdc: '0' },
      setAgentWallet: (w) => set((s) => ({ agentWallet: { ...s.agentWallet, ...w } })),
      agentSpendLog: [],
      addAgentSpend: (e) => {
        set((s) => ({ agentSpendLog: [e, ...s.agentSpendLog].slice(0, 200) }))
        // Report to server ledger (fire-and-forget)
        const state = get()
        const token = state.auth?.sessionToken
        fetch('/api/tx-track', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({
            walletType: 'agent',
            walletAddress: state.agentWallet?.address ?? '',
            userEmail: state.auth?.email ?? 'anonymous',
            type: 'agent_spend',
            amount: e.amount_usdc,
            description: e.service_name,
            txHash: e.txId,
            chain: 'Arc',
          }),
        }).catch(() => {})
      },

      selectedServiceIds: [],
      selectService: (id) =>
        set((s) => ({ selectedServiceIds: s.selectedServiceIds.includes(id) ? s.selectedServiceIds : [...s.selectedServiceIds, id] })),
      deselectService: (id) =>
        set((s) => ({ selectedServiceIds: s.selectedServiceIds.filter((x) => x !== id) })),
      isServiceSelected: (id) => get().selectedServiceIds.includes(id),

      mainWalletBalance: '0',
      mainWalletAddress: '',
      setMainWalletBalance: (balance, address) => set({ mainWalletBalance: balance, mainWalletAddress: address }),

      refreshCircleToken: async () => {
        // The server keeps the Circle refresh token sealed and checks the signed-in cookie; the page only receives
        // the short-lived session it needs, and keeps it in memory.
        try {
          const live = await fetchCircleSession()
          set((s) => ({
            auth: s.auth
              ? {
                  ...s.auth,
                  userToken: live.userToken,
                  ...(live.deviceId ? { deviceId: live.deviceId } : {}),
                  ...(live.encryptionKey ? { encryptionKey: live.encryptionKey } : {}),
                  circleWalletId: s.auth.circleWalletId ?? live.walletId,
                  circleWalletAddress: s.auth.circleWalletAddress ?? live.address,
                }
              : s.auth,
          }))
          // A session that came back without its key cannot approve anything, so it is not a live sign-in: the caller must ask for a fresh one.
          if (!live.encryptionKey) noteSessionFailure(live.stale ? 'stale session' : 'no key')
          return live.encryptionKey ? live.userToken : undefined
        } catch (e) {
          noteSessionFailure(e instanceof Error && 'code' in e && (e as { code?: string }).code ? String((e as { code?: string }).code) : e instanceof Error ? e.message.slice(0, 40) : 'unreachable')
          return undefined
        }
      },

      crossChainBalances: {},
      setCrossChainBalances: (balances) => set({ crossChainBalances: balances }),

      bridgePrefill: null,
      gatewayPrefill: null,
      setGatewayPrefill: (p) => set({ gatewayPrefill: p }),
      onrampPrefill: null,
      nanNamePrefill: null,
      setNanNamePrefill: (p) => set({ nanNamePrefill: p }),
      setOnrampPrefill: (p) => set({ onrampPrefill: p }),
      setBridgePrefill: (p) => set({ bridgePrefill: p }),
      swapPrefill: null,
      setSwapPrefill: (p) => set({ swapPrefill: p }),

      // ── Invoice ────────────────────────────────────────────────────────────
      invoices: [],
      invoiceSeq: 1,
      addInvoice: (inv) => {
        const seq   = get().invoiceSeq
        const num   = `INV-${String(seq).padStart(4, '0')}`
        const now   = new Date().toISOString()
        const full: Invoice = {
          ...inv,
          id:        `inv-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,
          number:    num,
          createdAt: now,
          updatedAt: now,
        }
        set(s => ({ invoices: [full, ...s.invoices], invoiceSeq: s.invoiceSeq + 1 }))
        // Publish to server so pay links work on any device
        const walletAddress = get().auth?.walletAddress ?? get().auth?.circleWalletAddress ?? ''
        const ownerEmail    = get().auth?.email ?? ''
        fetch('/api/invoices', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(walletAddress ? { 'x-wallet-address': walletAddress } : {}),
            ...(ownerEmail   ? { 'x-owner-email': ownerEmail }        : {}),
          },
          body: JSON.stringify(full),
        }).catch(() => {})
        return full
      },
      updateInvoice: (id, patch) => {
        set(s => ({
          invoices: s.invoices.map(inv =>
            inv.id === id ? { ...inv, ...patch, updatedAt: new Date().toISOString() } : inv
          ),
        }))
        // Sync update to server
        const updated = get().invoices.find(i => i.id === id)
        if (updated) {
          const walletAddress = get().auth?.walletAddress ?? get().auth?.circleWalletAddress ?? ''
          const ownerEmail    = get().auth?.email ?? ''
          fetch('/api/invoices', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(walletAddress ? { 'x-wallet-address': walletAddress } : {}),
              ...(ownerEmail   ? { 'x-owner-email': ownerEmail }        : {}),
            },
            body: JSON.stringify(updated),
          }).catch(() => {})
        }
      },
      removeInvoice: (id) => {
        const walletAddress = get().auth?.walletAddress ?? get().auth?.circleWalletAddress ?? ''
        set(s => ({ invoices: s.invoices.filter(inv => inv.id !== id) }))
        fetch(`/api/invoices/${id}`, {
          method: 'DELETE',
          headers: { ...(walletAddress ? { 'x-wallet-address': walletAddress } : {}) },
        }).catch(() => {})
      },
      recordInvoicePayment: (invoiceId, payment) => {
        set(s => {
          const entry: InvoicePayment = {
            ...payment,
            id: `pmt-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,
          }
          return {
            invoices: s.invoices.map(inv => {
              if (inv.id !== invoiceId) return inv
              const payments   = [...inv.payments, entry]
              const amountPaid = payments.reduce((sum, p) => sum + p.amount, 0)
              const amountDue  = Math.max(0, inv.total - amountPaid)
              const status: InvoiceStatus =
                amountDue <= 0 ? 'paid'
                  : amountPaid > 0 ? 'partially_paid'
                    : inv.status
              return { ...inv, payments, amountPaid, amountDue, status, updatedAt: new Date().toISOString() }
            }),
          }
        })
        // Sync payment record to server
        const updated = get().invoices.find(i => i.id === invoiceId)
        if (updated) {
          const walletAddress = get().auth?.walletAddress ?? get().auth?.circleWalletAddress ?? ''
          const ownerEmail    = get().auth?.email ?? ''
          fetch('/api/invoices', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(walletAddress ? { 'x-wallet-address': walletAddress } : {}),
              ...(ownerEmail   ? { 'x-owner-email': ownerEmail }        : {}),
            },
            body: JSON.stringify(updated),
          }).catch(() => {})
        }
      },
    }),
    {
      name: 'paywell-state-v2',
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => ({
        auth: publicAuth(s.auth), ownerIds: s.ownerIds, onboarding: s.onboarding, nanHandle: s.nanHandle,
        notifications: s.notifications.slice(0, 50),
        agentPermissions: s.agentPermissions,
        agentDailyUsed: s.agentDailyUsed,
        agentMessages: s.agentMessages.map(m => (m.attachment ? { ...m, attachment: { ...m.attachment, url: '' } } : m)),
        agentExecutionLog: s.agentExecutionLog,
        activity: s.activity,
        favorites: s.favorites,
        contacts: s.contacts,
        recentSearches: s.recentSearches,
        profile: s.profile,
        recurringTasks: s.recurringTasks,
        paymentRequests: s.paymentRequests,
        a2aPayments: s.a2aPayments,
        a2aTasks: s.a2aTasks,
        agentWallet: { ...s.agentWallet, userToken: undefined, encryptionKey: undefined },
        agentSpendLog: s.agentSpendLog,
        selectedServiceIds: s.selectedServiceIds,
        invoices: s.invoices,
        invoiceSeq: s.invoiceSeq,
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<AppState>
        // encryptionKey must never survive a page reload (security — it is the
        // W3S PIN-derived key and must only live in memory for the current session).
        // userToken is kept across reloads: it is a valid Circle UCW session token
        // for the full login session. Swap estimation works with userToken alone;
        // swap execution needs encryptionKey too and will prompt re-login if missing.
        if (p.auth) p.auth = publicAuth(p.auth)
        // agentWallet.encryptionKey must also never survive a reload
        if (p.agentWallet) p.agentWallet = { ...p.agentWallet, encryptionKey: undefined }
        return {
          ...current,
          ...p,
          notifications: p.notifications ?? current.notifications,
          unreadCount: (p.notifications ?? []).filter((n) => !n.read).length,
          activity: (p.activity ?? current.activity).map((a) => ({ ...a, timestamp: new Date(a.timestamp) })),
          agentMessages: (p.agentMessages ?? current.agentMessages).map((m) => ({ ...m, timestamp: new Date(m.timestamp) })),
          agentExecutionLog: (p.agentExecutionLog ?? current.agentExecutionLog ?? []).map((e) => ({ ...e, timestamp: new Date(e.timestamp) })),
          favorites: p.favorites ?? current.favorites ?? [],
          contacts: p.contacts ?? current.contacts ?? [],
          recentSearches: p.recentSearches ?? current.recentSearches ?? [],
          profile: p.profile ?? current.profile,
          recurringTasks: p.recurringTasks ?? current.recurringTasks ?? [],
          paymentRequests: p.paymentRequests ?? current.paymentRequests ?? [],
          groupPaymentRequests: p.groupPaymentRequests ?? current.groupPaymentRequests ?? [],
          a2aPayments: p.a2aPayments ?? current.a2aPayments ?? [],
          a2aTasks: p.a2aTasks ?? current.a2aTasks ?? [],
          agentWallet: p.agentWallet ?? current.agentWallet ?? { provisioned: false, balance_usdc: '0' },
          agentSpendLog: p.agentSpendLog ?? current.agentSpendLog ?? [],
          selectedServiceIds: p.selectedServiceIds ?? current.selectedServiceIds ?? [],
          invoices:           p.invoices           ?? current.invoices           ?? [],
          invoiceSeq:         p.invoiceSeq          ?? current.invoiceSeq          ?? 1,
        }
      },
    }
  )
)
