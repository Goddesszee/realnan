/**
 * TradePage — unified Swap + Bridge card (compact premium redesign).
 *
 * Key changes vs. previous version:
 * - Page heading collapsed into card header (single compact row)
 * - Card top padding trimmed, bottom breathing room kept
 * - RecentActivity rows tighter with a real empty state
 * - Tab icons replaced with cleaner ArrowUpDown / ArrowRightLeft
 */
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { Suspense, lazy, useState } from 'react'
import { ArrowRightLeft, ArrowUpDown, Landmark } from 'lucide-react'
import { useAccount } from 'wagmi'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useAppStore } from '../../store/appStore'
import { ErrorBoundary } from '../ErrorBoundary'
import { useGoBack } from '../../hooks/useGoBack'
import { TradeHeading } from '../ui/TradeField'

// Lazy-load the heavy sub-pages so the card mounts instantly.
const SwapContent = lazy(() =>
  import('./SwapPage').then(m => ({ default: m.SwapPage }))
)
const BridgeContent = lazy(() =>
  import('./BridgePage').then(m => ({ default: m.BridgePage }))
)
const ConvertContent = lazy(() =>
  import('../home/FiatConvertTab').then(m => ({ default: m.FiatConvertTab }))
)

type Tab = 'swap' | 'bridge' | 'convert'

const HEADINGS: Record<Tab, { title: string; sub: string }> = {
  swap: { title: 'Swap', sub: 'Enter the amount you want to swap' },
  bridge: { title: 'Bridge', sub: 'Enter the amount you want to bridge to another network' },
  convert: { title: 'Convert', sub: 'Choose the money in your bank accounts to turn into USDC' },
}

function PageLoading() {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '36px 0', color: 'var(--nan-text2)', fontSize: 13,
    }}>
      <span className="nan-spinner" style={{ marginRight: 8 }} />Loading…
    </div>
  )
}

/** Two big pills to switch between Swap and Bridge, like the rest of the app's simple pages. */
function TradeTabs({ tab, setTab, c, bridgeAvailable, swapOnly }: {
  tab: Tab
  setTab: (t: Tab) => void
  c: ReturnType<typeof useNanTheme>
  bridgeAvailable: boolean
  /** Business: swap and convert, both made into and from the business wallet (no bridge). */
  swapOnly?: boolean
}) {
  const tabs = (['swap', 'bridge', 'convert'] as Tab[]).filter(t => swapOnly ? t !== 'bridge' : (t !== 'bridge' || bridgeAvailable))
  if (tabs.length < 2) return null
  return (
    <div role="tablist" aria-label="Trade" style={{ display: 'flex', gap: 6, padding: 4, borderRadius: 16, marginBottom: 22, background: c.isDark ? c.surf2 : 'rgba(18,89,245,0.06)' }}>
      {tabs.map(t => (
        <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
          style={{
            flex: 1, minHeight: 42, borderRadius: 12, border: 'none', cursor: 'pointer',
            background: tab === t ? c.surf : 'transparent', color: tab === t ? c.text : c.t2,
            fontSize: 14.5, fontWeight: tab === t ? 700 : 500, fontFamily: 'var(--nan-font)',
            boxShadow: tab === t ? '0 1px 6px rgba(0,0,0,0.10)' : 'none', transition: 'all 0.15s',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, WebkitTapHighlightColor: 'transparent',
          }}>
          {t === 'swap' ? <ArrowUpDown size={15} strokeWidth={2.4} /> : t === 'bridge' ? <ArrowRightLeft size={15} strokeWidth={2.4} /> : <Landmark size={15} strokeWidth={2.4} />}
          {t === 'swap' ? 'Swap' : t === 'bridge' ? 'Bridge' : 'Convert'}
        </button>
      ))}
    </div>
  )
}

/** Compact recent-activity strip — last 4 swap/bridge entries */
function RecentActivity({ c }: { c: ReturnType<typeof useNanTheme> }) {
  const activity = useAppStore(s => s.activity)
  const setActiveView = useAppStore(s => s.setActiveView)

  const recent = activity
    .filter(a => a.type === 'swap' || a.type === 'bridge')
    .slice(0, 4)

  const statusColor = (s: string) =>
    s === 'confirmed' ? c.green : s === 'failed' ? c.red : c.gold

  return (
    <div style={{ marginTop: 34 }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        marginBottom: 10,
      }}>
        <span style={{ fontSize: 10, fontWeight: 600, color: c.t3, textTransform: 'uppercase' as const, letterSpacing: '0.07em' }}>
          Recent
        </span>
        <button
          onClick={() => setActiveView('activity')}
          style={{ fontSize: 11, color: c.blue, background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'var(--nan-font)', fontWeight: 600, padding: 0 }}
        >
          View all →
        </button>
      </div>

      {recent.length === 0 ? (
        <div style={{
          padding: '14px 0',
          textAlign: 'center' as const,
          fontSize: 12,
          color: c.t3,
        }}>
          No swap or bridge activity yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' as const, gap: 8 }}>
          {recent.map((a, i) => (
            <div key={i} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '12px 14px',
              background: c.surf,
              border: `1px solid ${c.bdr}`,
              borderRadius: 16,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{
                  width: 26, height: 26, borderRadius: 7, flexShrink: 0,
                  background: a.type === 'swap' ? `rgba(18,89,245,0.10)` : `rgba(16,185,129,0.10)`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {a.type === 'swap'
                    ? <ArrowUpDown size={11} color={c.blue} strokeWidth={2.5} />
                    : <ArrowRightLeft size={11} color={c.green} strokeWidth={2.5} />}
                </div>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: c.text, lineHeight: 1.2 }}>
                    {a.description ?? (a.type === 'swap' ? 'Swap' : 'Bridge')}
                  </div>
                  <div style={{ fontSize: 10, color: c.t3, marginTop: 1 }}>
                    {a.timestamp instanceof Date
                      ? a.timestamp.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                      : ''}
                  </div>
                </div>
              </div>
              <div style={{ textAlign: 'right' as const }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: c.text }}>
                  {a.sign === '-' ? '-' : '+'}{a.amount?.toFixed(2) ?? '-'}
                </div>
                <div style={{
                  fontSize: 10, fontWeight: 600, marginTop: 1,
                  textTransform: 'capitalize' as const,
                  color: statusColor(a.status ?? ''),
                }}>
                  {a.status ?? 'pending'}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

interface TradePageProps {
  /** Optional initial tab — 'swap' (default) or 'bridge' */
  initialTab?: Tab
}

export function TradePage({ initialTab = 'swap' }: TradePageProps) {
  const c = useNanTheme()
  const { address: wagmiAddress } = useAccount()
  const auth = useAppStore(s => s.auth)
  const isPasskeyUser = !wagmiAddress && !!auth?.isPasskeyUser
  // Browser-wallet and email/Google users can bridge. A passkey wallet cannot yet: USDC bridged out of Arc would land at an
  // address the app has no way to sign for on the other chain.
  const bridgeAvailable = !isPasskeyUser
  // Business exchanges only through the business wallet: it can swap and convert held money into the wallet. Bridging stays personal.
  const { business, wallet: bizWallet, bw } = useBusinessMode()
  const setActiveView = useAppStore(s => s.setActiveView)
  const goBack = useGoBack('trade')
  const [tab, setTab] = useState<Tab>(business ? 'swap' : initialTab === 'bridge' && !bridgeAvailable ? 'swap' : initialTab)

  if (business && !bizWallet) {
    return (
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 0 40px', fontFamily: 'var(--nan-font)' }}>
        <div style={{ background: c.surf, border: `1px solid ${c.bdr}`, borderRadius: 22, padding: 22 }}>
          <div style={{ fontSize: 17, fontWeight: 600, color: c.text, marginBottom: 6 }}>Exchange from your business wallet</div>
          <div style={{ fontSize: 14, color: c.t2, lineHeight: 1.5, marginBottom: 16 }}>
            {bw.canHaveWallet ? 'Create your business wallet first (Home, Accounts, Stablecoins).' : 'Sign in to your Nαn account to create a business wallet.'}
          </div>
          <button onClick={() => setActiveView('home')} style={{ width: '100%', height: 48, borderRadius: 24, border: 'none', background: c.blue, color: '#fff', fontSize: 14, fontWeight: 500, fontFamily: 'var(--nan-font)', cursor: 'pointer' }}>Go to Home</button>
        </div>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 0 40px', fontFamily: 'var(--nan-font)' }}>
      <TradeHeading title={HEADINGS[tab].title} sub={HEADINGS[tab].sub} onBack={goBack} />
      <TradeTabs tab={tab} setTab={setTab} c={c} bridgeAvailable={bridgeAvailable} swapOnly={business} />

      {/* No card: the fields sit straight on the page */}
      <ErrorBoundary key={tab}>
        <Suspense fallback={<PageLoading />}>
          {tab === 'swap' ? <SwapInCard /> : tab === 'bridge' ? <BridgeInCard /> : <ConvertContent />}
        </Suspense>
      </ErrorBoundary>

      {/* Recent activity: the personal wallet's, so not shown in business */}
      {!business && <RecentActivity c={c} />}
    </div>
  )
}

function SwapInCard() {
  return <SwapContent inCard />
}

function BridgeInCard() {
  return <BridgeContent inCard />
}
