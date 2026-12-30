import { Suspense, useState, useMemo, useEffect } from 'react'
import { lazyWithReload } from './lib/lazy-reload'
import { ErrorBoundary } from './components/ErrorBoundary'
import { useAppStore } from './store/appStore'
import { lockNow } from './lib/app-lock'
import { hasSavedAccount, viewAfterLanding } from './lib/landing-gate'
import { getCircleCreds, fetchPrimaryWallet } from './lib/circle-session'
import { restoreSession } from './lib/session-restore'
import { RETURNING_FROM_GOOGLE_WALLET } from './lib/google-return'
import { PaymentRequestPayPage } from './components/pages/PaymentRequestPayPage'
import { PayByNamePage } from './components/pages/PayByNamePage'
import { NairaRampPage } from './components/pages/NairaRampPage'
import { CardsPage } from './components/cards/CardsPage'
import { BusinessVerifyGate } from './components/cards/BusinessVerifyGate'
import { AccountsPage } from './components/cards/AccountsPage'
import { nairaRampVisible } from './lib/naira-ramp'
import { PayByInvoicePage } from './components/pages/PayByInvoicePage'
import { SafeCheckoutPage } from './components/pages/SafeCheckoutPage'
import { ShopPage } from './components/pages/ShopPage'
import { SplashScreen } from './components/SplashScreen'
import { AppShell } from './components/layout/AppShell'
import { FramedView } from './components/layout/FramedView'
import { AgentWalletRoute } from './components/pages/AgentWalletExperience'
import { LandingPage } from './components/pages/LandingPage'
import { LoginPage } from './components/pages/LoginPage'
import { OnboardingPage } from './components/pages/OnboardingPage'
import { HomePage } from './components/pages/HomePage'
import { WalletPage } from './components/pages/WalletPage'
import { NamePage } from './components/pages/NamePage'

import { TermsPage, PrivacyPage, PublicLegalPage } from './components/pages/LegalPage'
import { MainnetSetupPage } from './components/pages/MainnetSetupPage'
import { WelcomeBalloon } from './components/WelcomeBalloon'
import { SeasonGreeting } from './components/SeasonGreeting'
import { useActivityStream } from './hooks/useActivityStream'
import { usePresence } from './hooks/usePresence'

// Lazy-load Circle App Kit pages — they import @circle-fin/app-kit which
// initialises sub-kit module-level code. Loading them lazily ensures React's
// internal dispatcher is fully set up before any kit code runs.
// TradePage wraps both Swap and Bridge in a unified card with tab switching
const WithdrawCryptoPage = lazyWithReload('withdraw-crypto', () => import('./components/pages/NetworksPage').then(m => ({ default: m.WithdrawCryptoPage })))
const TradePage  = lazyWithReload('trade', () => import('./components/pages/TradePage').then(m => ({ default: m.TradePage })))

// Pages people open less often load on demand, so the first screen opens faster.
const InvoicePage = lazyWithReload('invoicePage', () => import('./components/pages/InvoicePage').then(m => ({ default: m.InvoicePage })))
const BusinessAccountPage = lazyWithReload('businessAccountPage', () => import('./components/pages/BusinessAccountPage').then(m => ({ default: m.BusinessAccountPage })))
const BatchPayrollPage = lazyWithReload('batchPayrollPage', () => import('./components/pages/BatchPayrollPage').then(m => ({ default: m.BatchPayrollPage })))
const BusinessReportPage = lazyWithReload('businessReportPage', () => import('./components/pages/BusinessReportPage').then(m => ({ default: m.BusinessReportPage })))
const BusinessCustomersPage = lazyWithReload('businessCustomersPage', () => import('./components/pages/BusinessCustomersPage').then(m => ({ default: m.BusinessCustomersPage })))
const SafeSalePage = lazyWithReload('safeSalePage', () => import('./components/pages/SafeSalePage').then(m => ({ default: m.SafeSalePage })))
const AgentPage = lazyWithReload('agentPage', () => import('./components/pages/AgentPage').then(m => ({ default: m.AgentPage })))
const ActivityPage = lazyWithReload('activityPage', () => import('./components/pages/ActivityPage').then(m => ({ default: m.ActivityPage })))
const SettingsPage = lazyWithReload('settingsPage', () => import('./components/pages/SettingsPage').then(m => ({ default: m.SettingsPage })))
const OnrampPage = lazyWithReload('onrampPage', () => import('./components/pages/OnrampPage').then(m => ({ default: m.OnrampPage })))
const SplitBillPage = lazyWithReload('splitBillPage', () => import('./components/pages/SplitBillPage').then(m => ({ default: m.SplitBillPage })))
const SendAbroadPage = lazyWithReload('sendAbroadPage', () => import('./components/pages/SendAbroadPage').then(m => ({ default: m.SendAbroadPage })))
const VerifyIdentityPage = lazyWithReload('verifyIdentityPage', () => import('./components/pages/VerifyIdentityPage').then(m => ({ default: m.VerifyIdentityPage })))
const FaucetPage = lazyWithReload('faucetPage', () => import('./components/pages/FaucetPage').then(m => ({ default: m.FaucetPage })))
const AdminDashboard = lazyWithReload('adminDashboard', () => import('./components/pages/AdminDashboard').then(m => ({ default: m.AdminDashboard })))
const GatewayPage = lazyWithReload('gatewayPage', () => import('./components/pages/GatewayPage').then(m => ({ default: m.GatewayPage })))
const RecurringPage = lazyWithReload('recurringPage', () => import('./components/pages/RecurringPage').then(m => ({ default: m.RecurringPage })))
const NotificationsPage = lazyWithReload('notificationsPage', () => import('./components/pages/NotificationsPage').then(m => ({ default: m.NotificationsPage })))
const SupportPage = lazyWithReload('supportPage', () => import('./components/pages/SupportPage').then(m => ({ default: m.SupportPage })))
const FAQPage = lazyWithReload('fAQPage', () => import('./components/pages/FAQPage').then(m => ({ default: m.FAQPage })))
const AboutPage = lazyWithReload('aboutPage', () => import('./components/pages/AboutPage').then(m => ({ default: m.AboutPage })))
const FeedbackPage = lazyWithReload('feedbackPage', () => import('./components/pages/FeedbackPage').then(m => ({ default: m.FeedbackPage })))
const SuggestionsPage = lazyWithReload('suggestionsPage', () => import('./components/pages/SuggestionsPage').then(m => ({ default: m.SuggestionsPage })))
const MorePage = lazyWithReload('morePage', () => import('./components/pages/MorePage').then(m => ({ default: m.MorePage })))
const ProfilePage = lazyWithReload('profilePage', () => import('./components/pages/ProfilePage').then(m => ({ default: m.ProfilePage })))
const SearchPage = lazyWithReload('searchPage', () => import('./components/pages/SearchPage').then(m => ({ default: m.SearchPage })))
const FavoritesPage = lazyWithReload('favoritesPage', () => import('./components/pages/FavoritesPage').then(m => ({ default: m.FavoritesPage })))
const DashboardPage = lazyWithReload('dashboardPage', () => import('./components/pages/DashboardPage').then(m => ({ default: m.DashboardPage })))
const ExportsPage = lazyWithReload('exportsPage', () => import('./components/pages/ExportsPage').then(m => ({ default: m.ExportsPage })))
const ContactsPage = lazyWithReload('contactsPage', () => import('./components/pages/ContactsPage').then(m => ({ default: m.ContactsPage })))
const NanNamePage = lazyWithReload('nanNamePage', () => import('./components/pages/NanNamePage').then(m => ({ default: m.NanNamePage })))
const ReferralPage = lazyWithReload('referralPage', () => import('./components/pages/ReferralPage').then(m => ({ default: m.ReferralPage })))
const RatesPage = lazyWithReload('ratesPage', () => import('./components/pages/RatesPage').then(m => ({ default: m.RatesPage })))
const CurrencyConverterPage = lazyWithReload('currencyConverterPage', () => import('./components/pages/CurrencyConverterPage').then(m => ({ default: m.CurrencyConverterPage })))

function PageLoading() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '64px 0', color: 'var(--nan-text2)', fontSize: 14 }}>
      Loading…
    </div>
  )
}


// Redirect old payment-requests view to the merged invoices page
function PaymentRequestsRedirect() {
  const setActiveView = useAppStore(s => s.setActiveView)
  useEffect(() => { setActiveView('invoices') }, [setActiveView])
  return null
}

export default function App() {
  // The admin dashboard has its own address (nanarc.xyz/admin). It asks for the admin password, which the server checks, so nothing opens without it.
  useEffect(() => {
    if (window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/admin') useAppStore.getState().setActiveView('admin')
  }, [])
  // Email/Google (Circle) users: the signing session key lives in memory/sessionStorage only, so it is
  // gone after the tab is closed. Restore it silently with the login refreshToken (Circle returns a
  // fresh key), on startup and whenever the tab becomes visible again. If this isn't possible the
  // actions themselves tell the user to sign in again.
  // Referral links look like nanarc.xyz/join?ref=<nan-name>. Remember the code when someone lands
  // with one, then credit the referrer ONCE (per joined wallet — the server enforces it) after the
  // friend has signed in.
  const joinedWallet = useAppStore(st => st.auth?.circleWalletAddress ?? st.auth?.walletAddress ?? '')
  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get('ref')
      if (ref && /^[a-zA-Z0-9-]{2,32}$/.test(ref)) localStorage.setItem('nan_pending_ref', ref)
    } catch { /* storage unavailable */ }
  }, [])
  // When a (referred) user's confirmed outgoing transfer is $100 or more, ask the server to verify it
  // on-chain. The server only credits the referrer if this wallet joined via a link, the transfer is a
  // real USDC transfer made after joining, and it hasn't been used before. Safe to call for anyone.
  useEffect(() => {
    if (!joinedWallet) return
    const SENT_KEY = 'nan_ref_qualify_sent'
    const check = () => {
      let sent: string[] = []
      try { sent = JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]') as string[] } catch { /* ignore */ }
      for (const a of useAppStore.getState().activity) {
        if (!a.txHash || a.sign !== '-' || a.amount < 100 || a.status !== 'confirmed' || sent.includes(a.txHash)) continue
        const hash = a.txHash
        void fetch('/api/referral/qualify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ wallet: joinedWallet, txHash: hash }),
        }).then(r => {
          // definitive answers (even "not referred") are remembered; 5xx/429 are retried later
          if (r.status < 500 && r.status !== 429) {
            try {
              const cur = JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]') as string[]
              if (!cur.includes(hash)) localStorage.setItem(SENT_KEY, JSON.stringify([...cur, hash].slice(-50)))
            } catch { /* ignore */ }
          }
        }).catch(() => { /* retry next time */ })
      }
    }
    check()
    return useAppStore.subscribe(check)
  }, [joinedWallet])

  useEffect(() => {
    if (!joinedWallet) return
    let ref: string | null = null
    try { ref = localStorage.getItem('nan_pending_ref') } catch { /* ignore */ }
    if (!ref) return
    void fetch('/api/referral/use', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: ref, wallet: joinedWallet }),
    }).finally(() => { try { localStorage.removeItem('nan_pending_ref') } catch { /* ignore */ } })
  }, [joinedWallet])

  useEffect(() => {
    // Sessions created by Google login before the fix stored the wallet id only as `walletId`;
    // every Circle transaction path reads `circleWalletId`, so copy it across once.
    const a0 = useAppStore.getState().auth
    if (a0?.userToken && !a0.isPasskeyUser && !a0.circleWalletId && a0.walletId) {
      useAppStore.getState().setAuth({ ...a0, circleWalletId: a0.walletId })
    }
    // Sessions saved before the wallet existed (first-time email login race) have no address —
    // fetch it now so the app doesn't ask the user to "connect a wallet".
    if (a0?.userToken && !a0.isPasskeyUser && !a0.circleWalletAddress) {
      void fetchPrimaryWallet(a0.userToken, { attempts: 4 }).then(w => {
        if (!w) return
        const cur = useAppStore.getState().auth
        if (!cur || cur.userToken !== a0.userToken) return
        useAppStore.getState().setAuth({ ...cur, email: cur.email ?? '', circleWalletAddress: w.address, walletAddress: w.address, circleWalletId: w.id, walletId: w.id })
      })
    }
    // The signed-in cookie is the only proof of a session. Ask the server who this is; it also hands back a fresh
    // Circle session (kept in memory only) so PIN approvals work after a reload.
    const returningFromGoogle = RETURNING_FROM_GOOGLE_WALLET
    void restoreSession().then(r => {
      const st = useAppStore.getState()
      if (r === 'signed-in' && (st.activeView === 'landing' || st.activeView === 'login') && !returningFromGoogle) st.setActiveView('home')
      if (r === 'needs-wallet' && st.activeView !== 'login') st.setActiveView('login')
      if (r === 'signed-out' && st.activeView !== 'landing' && st.activeView !== 'login' && st.activeView !== 'admin') st.setActiveView('login')
    })
    if (returningFromGoogle && useAppStore.getState().activeView === 'landing') useAppStore.getState().setActiveView('login')
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const a = useAppStore.getState().auth
      if (a?.circleWalletAddress && !a.isPasskeyUser && !getCircleCreds().encryptionKey) void useAppStore.getState().refreshCircleToken()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  const { activeView } = useAppStore()
  useActivityStream() // real-time SSE feed — connects when wallet is present
  usePresence() // registers the user + wallets for the admin dashboard

  // Keep signed-in users signed in: auth is persisted, but the current view is not,
  // so every reload used to start on the landing page. Restore the last page instead.
  useEffect(() => {
    const NO_RESTORE = new Set(['landing', 'login', 'onboarding', 'name', 'admin'])
    const st = useAppStore.getState()
    const a = st.auth
    if ((st.activeView === 'landing' || st.activeView === 'login') && (a?.walletAddress || a?.circleWalletAddress || a?.userToken || a?.sessionToken)) {
      let last = ''
      let namePromptShown = false
      try {
        last = localStorage.getItem('nan_last_view') ?? ''
        namePromptShown = localStorage.getItem('nan_name_prompt_shown') === '1'
      } catch { /* ignore */ }
      // Only redirect to the name page on the very first login (never seen it before
      // AND no display name set). Returning users always go to their last view or home.
      const needsName = !st.profile.displayName && !namePromptShown
      if (needsName) {
        try { localStorage.setItem('nan_name_prompt_shown', '1') } catch { /* ignore */ }
      }
      st.setActiveView(needsName ? 'name' : (last && !NO_RESTORE.has(last) ? last : 'home'))
    }
    // remember where the user is (only while signed in)
    return useAppStore.subscribe((s, prev) => {
      if (s.activeView === prev.activeView || !s.auth || NO_RESTORE.has(s.activeView)) return
      try { localStorage.setItem('nan_last_view', s.activeView) } catch { /* ignore */ }
    })
  }, [])
  // The landing page is for signed-out people. If an account is still saved on this phone (they did not log out), skip it: lock the app so the Welcome back
  // screen asks for the PIN, phone lock or passkey (or a sign-in when none is set), and open where they were. After a log out the account is gone and the landing shows.
  const savedAccount = useAppStore(s => hasSavedAccount(s.auth))
  useEffect(() => {
    const st = useAppStore.getState()
    // Read now, not from the render: the effect above may already have moved the person (for example to the name page on a first login).
    if (st.activeView !== 'landing' || !hasSavedAccount(st.auth)) return
    let last = ''
    try { last = localStorage.getItem('nan_last_view') ?? '' } catch { /* ignore */ }
    lockNow()
    st.setActiveView(viewAfterLanding(last))
  }, [activeView, savedAccount])
  const [splashDone, setSplashDone] = useState(() => {
    // only show splash on first ever visit per session
    if (sessionStorage.getItem('nan_splash_shown')) return true
    sessionStorage.setItem('nan_splash_shown', '1')
    return false
  })

  // Detect public pay links — ?nanpay=alice, ?pr=<id>, ?pay=<address>&amount=<n>, ?onramp=1
  // These must work for anyone (no NAN account), so intercept before auth/shell.
  const prParams = useMemo(() => {
    const p = new URLSearchParams(window.location.search)
    const nanpay   = p.get('nanpay') ?? ''
    const invoice  = p.get('invoice') ?? ''
    const pr       = p.get('pr') ?? ''
    const pay      = p.get('pay') ?? ''
    const split    = p.get('split') ?? ''
    const onramp   = p.get('onramp') ?? ''
    const send     = p.get('send') ?? ''
    const to       = p.get('to') ?? ''
    const amount   = parseFloat(p.get('amount') ?? '0')
    const note     = p.get('note') ?? ''
    const currency = (p.get('currency') ?? 'USDC') as 'USDC' | 'EURC'
    if (nanpay) return { nanpay, invoice: '', pr: '', pay: '', split: '', onramp: '', send: '', to: '', amount, note, currency }
    if (invoice) return { nanpay: '', invoice, pr: '', pay: '', split: '', onramp: '', send: '', to: '', amount, note, currency }
    if (split && to) return { nanpay: '', invoice: '', pr: '', pay: to, split, onramp: '', send: '', to, amount, note, currency }
    if (pr || (pay && amount > 0)) return { nanpay: '', invoice: '', pr, pay, split: '', onramp: '', send: '', to: '', amount, note, currency }
    if (onramp) return { nanpay: '', invoice: '', pr: '', pay: '', split: '', onramp, send: '', to, amount, note, currency }
    if (send && to) return { nanpay: '', invoice: '', pr: '', pay: '', split: '', onramp: '', send, to, amount, note, currency }
    const safe = p.get('safe') ?? ''
    if (safe) return { nanpay: '', invoice: '', pr: '', pay: '', split: '', onramp: '', send: '', to: '', amount: 0, note: '', currency: 'USDC' as const, safe }
    const shopParam = p.get('shop') ?? ''
    if (shopParam) return { nanpay: '', invoice: '', pr: '', pay: '', split: '', onramp: '', send: '', to: '', amount: 0, note: '', currency: 'USDC' as const, shop: shopParam }
    const safeOrder = p.get('order') ?? ''
    if (safeOrder) return { nanpay: '', invoice: '', pr: '', pay: '', split: '', onramp: '', send: '', to: '', amount: 0, note: '', currency: 'USDC' as const, safeOrder }
    const invoiceCheck = p.get('invoiceCheck') ?? ''
    if (invoiceCheck) return { nanpay: '', invoice: '', pr: '', pay: '', split: '', onramp: '', send: '', to: '', amount: 0, note: '', currency: 'USDC' as const, invoiceCheck }
    // Clean pay link: nanarc.xyz/@zara (only the "@name" form, so no existing path is affected)
    const pathHandle = window.location.pathname.match(/^\/@([a-z0-9][a-z0-9-]{1,30})\/?$/i)?.[1]
    if (pathHandle) return { nanpay: pathHandle.toLowerCase(), invoice: '', pr: '', pay: '', split: '', onramp: '', send: '', to: '', amount, note, currency }
    return null
  }, [])

  // Deep-link side-effects — run once on mount based on URL params.
  // Handles: ?invoiceCheck=, ?send=1, ?onramp=1
  // Must be declared BEFORE any conditional returns (Rules of Hooks).
  useEffect(() => {
    if (!prParams) return
    const p = prParams as Record<string, unknown>
    const { setActiveView, setOnrampPrefill } = useAppStore.getState()

    if (p.invoiceCheck) {
      setActiveView('invoices')
      try { window.history.replaceState({}, '', '/') } catch { /* ignore */ }
      return
    }

    // Safe-payment links (?safe= and ?order=) open as a public checkout page below, with the link kept in the address bar.
    if (p.safe || p.safeOrder || p.shop) return

    if (p.send && p.to) {
      try {
        localStorage.setItem('nan_send_prefill', JSON.stringify({
          to: p.to, amount: (p.amount as number) > 0 ? String(p.amount) : '',
          note: p.note, currency: p.currency,
        }))
      } catch { /* storage unavailable */ }
      setActiveView('send')
      try { window.history.replaceState({}, '', '/') } catch { /* ignore */ }
      return
    }

    if (p.onramp) {
      setOnrampPrefill({
        ...((p.amount as number) > 0 ? { amount: p.amount as number } : {}),
        ...(p.to ? { destinationAddress: p.to as string } : {}),
        ...(p.note ? { note: p.note as string } : {}),
      })
      setActiveView('onramp')
      try { window.history.replaceState({}, '', '/') } catch { /* ignore */ }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Public pay-link pages — no auth/shell needed, rendered before the main app
  const safeParams = prParams as { safe?: string; safeOrder?: string; shop?: string } | null
  if (safeParams?.shop) return <ShopPage shop={safeParams.shop} />
  if (safeParams?.safe || safeParams?.safeOrder) return <SafeCheckoutPage safe={safeParams.safe} order={safeParams.safeOrder} />
  if (prParams?.nanpay) return <PayByNamePage handle={prParams.nanpay} />
  if (prParams?.invoice) return <PayByInvoicePage invoiceId={prParams.invoice} />
  if (prParams && (prParams.pr || prParams.pay)) {
    // Quick requests (inv- prefix) use the unified invoice pay page with request styling
    if (prParams.pr?.startsWith('inv-')) {
      return <PayByInvoicePage invoiceId={prParams.pr} isRequest={true} />
    }
    // Legacy payment requests use the old PR pay page
    return (
      <>
        
        <PaymentRequestPayPage
          requestId={prParams.pr}
          payAddress={prParams.pay}
          amount={prParams.amount}
          note={prParams.note}
          currency={prParams.currency}
        />
      </>
    )
  }

  // Public legal pages (nanarc.xyz/terms and /privacy): readable without an account.
  const legalPath = window.location.pathname.replace(/\/+$/, '').toLowerCase()
  if (legalPath === '/terms' || legalPath === '/privacy') return <PublicLegalPage kind={legalPath === '/terms' ? 'terms' : 'privacy'} />

  if (!splashDone) return <SplashScreen onDone={() => setSplashDone(true)} />

  // Public pages — no shell
  if (activeView === 'landing') return savedAccount ? <div style={{ minHeight: '100dvh', background: 'var(--nan-bg, #fff)' }} /> : <LandingPage />
  if (activeView === 'login') return <LoginPage />
  if (activeView === 'onboarding') return <OnboardingPage />
  if (activeView === 'name') return <><WelcomeBalloon /><NamePage /></>
  if (activeView === 'admin') return <Suspense fallback={<PageLoading />}><AdminDashboard /></Suspense>
  if (activeView === 'setup') return <MainnetSetupPage />

  // App pages — inside the shell
  return (
    <>
    <WelcomeBalloon />
    <SeasonGreeting />
    <AppShell>
      <ErrorBoundary key={activeView}>
      <Suspense fallback={<PageLoading />}>
        <FramedView view={activeView}>
        {activeView === 'home' && <HomePage />}
        {activeView === 'dashboard' && <DashboardPage />}
        {activeView === 'wallet' && <WalletPage />}
        {activeView === 'send' && <WalletPage initialSubView="send" />}
        {activeView === 'split-bill' && <SplitBillPage />}
        {activeView === 'send-abroad' && <BusinessVerifyGate><SendAbroadPage /></BusinessVerifyGate>}
        {activeView === 'verify' && <VerifyIdentityPage />}
        {activeView === 'receive' && <WalletPage initialSubView="receive" />}
        {activeView === 'agent' && <AgentPage />}
        {activeView === 'agent-wallet' && <AgentWalletRoute />}
        {activeView === 'trade'  && <Suspense fallback={<PageLoading />}><TradePage /></Suspense>}
        {activeView === 'bridge' && <Suspense fallback={<PageLoading />}><TradePage initialTab="bridge" /></Suspense>}
        {activeView === 'swap'   && <Suspense fallback={<PageLoading />}><TradePage initialTab="swap" /></Suspense>}
        {activeView === 'withdraw-crypto' && <Suspense fallback={<PageLoading />}><WithdrawCryptoPage /></Suspense>}
        {activeView === 'onramp' && <OnrampPage />}
        {activeView === 'naira-in' && nairaRampVisible() && <NairaRampPage mode="in" />}
        {activeView === 'cards' && <BusinessVerifyGate><CardsPage /></BusinessVerifyGate>}
        {activeView === 'accounts' && <AccountsPage />}
        {activeView === 'converter' && <CurrencyConverterPage />}
        {activeView === 'rates' && <RatesPage />}
        {activeView === 'cashout' && nairaRampVisible() && <BusinessVerifyGate><NairaRampPage mode="out" /></BusinessVerifyGate>}
        {activeView === 'faucet' && <FaucetPage />}
        {activeView === 'activity' && <ActivityPage />}
        {activeView === 'settings' && <SettingsPage />}
        {activeView === 'help' && <SettingsPage />}
        {activeView === 'gateway' && <GatewayPage />}
        {activeView === 'recurring' && <RecurringPage />}
        {activeView === 'notifications' && <NotificationsPage />}
        {activeView === 'support' && <SupportPage />}
        {activeView === 'faq' && <FAQPage />}
        {activeView === 'about' && <AboutPage />}
        {activeView === 'feedback' && <FeedbackPage />}
        {activeView === 'suggestions' && <SuggestionsPage />}
        {activeView === 'profile' && <ProfilePage />}
        {activeView === 'search' && <SearchPage />}
        {activeView === 'favorites' && <FavoritesPage />}
        {activeView === 'exports' && <ExportsPage />}
        {activeView === 'payment-requests' && <PaymentRequestsRedirect />}
        {activeView === 'contacts' && <ContactsPage />}
        {activeView === 'nan-name' && <NanNamePage />}
        {activeView === 'referral' && <ReferralPage />}
        {activeView === 'invoices' && <InvoicePage />}
        {activeView === 'payroll' && <BatchPayrollPage />}
        {activeView === 'business-report' && <Suspense fallback={<PageLoading />}><BusinessReportPage /></Suspense>}
        {activeView === 'business-customers' && <BusinessCustomersPage />}
        {activeView === 'business-account' && <BusinessAccountPage />}
        {activeView === 'safe-sale' && <SafeSalePage />}
        {activeView === 'more' && <MorePage />}
        {activeView === 'terms' && <TermsPage />}
        {activeView === 'privacy' && <PrivacyPage />}
        </FramedView>
      </Suspense>
      </ErrorBoundary>
    </AppShell>
    </>
  )
}
