/**
 * TradePage: one clean page for Swap and Bridge. The big title is a drop-down that switches between them.
 */
import { Suspense, useState } from 'react'
import { lazyWithReload } from '../../lib/lazy-reload'
import { ChevronLeft, ArrowRightLeft, ArrowUpDown } from 'lucide-react'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { useAppStore } from '../../store/appStore'
import { ErrorBoundary } from '../ErrorBoundary'

// Lazy-load the heavy sub-pages so the page mounts instantly.
const SwapContent = lazyWithReload('swapContent', () =>
  import('./SwapPage').then(m => ({ default: m.SwapPage }))
)
const BridgeContent = lazyWithReload('bridgeContent', () =>
  import('./BridgePage').then(m => ({ default: m.BridgePage }))
)

type Tab = 'swap' | 'bridge'

const OPTIONS: { key: Tab; title: string; line: string; hint: string; Icon: typeof ArrowUpDown }[] = [
  { key: 'swap', title: 'Swap', line: 'Enter the amount you want to swap', hint: 'One token for another', Icon: ArrowUpDown },
  { key: 'bridge', title: 'Bridge', line: 'Enter the amount you want to bridge', hint: 'Move USDC to another network', Icon: ArrowRightLeft },
]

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

/** Desktop: one card with the title, a Swap and Bridge switch right under it, and the form below. The sidebar follows the switch. */
function DesktopTradeHeader({ tab, c, options }: { tab: Tab; c: ReturnType<typeof useNanTheme>; options: typeof OPTIONS }) {
  const current = options.find(o => o.key === tab) ?? options[0]
  const pick = (key: Tab) => { if (key !== tab) useAppStore.setState({ activeView: key === 'bridge' ? 'bridge' : 'trade' }) }
  return (
    <header style={{ margin: '0 0 20px' }}>
      <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.1, color: c.text }}>Trade</h1>
      <p style={{ margin: '4px 0 14px', fontSize: 14.5, lineHeight: 1.4, color: c.t2 }}>{current.line}</p>
      {options.length > 1 && (
        <div role="tablist" aria-label="Trade" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 14, background: c.surf2, border: `1px solid ${c.bdr}` }}>
          {options.map(({ key, title, Icon }) => (
            <button key={key} role="tab" aria-selected={key === tab} onClick={() => pick(key)}
              style={{ flex: 1, height: 42, minHeight: 0, borderRadius: 10, border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontFamily: 'var(--nan-font)', fontSize: 14, fontWeight: 600, cursor: 'pointer', background: key === tab ? c.blue : 'transparent', color: key === tab ? '#fff' : c.t2 }}>
              <Icon size={16} aria-hidden />{title}
            </button>
          ))}
        </div>
      )}
    </header>
  )
}

/** Phone heading: a round back button and a Swap | Bridge switch, so both are one tap away and nobody has to find a drop-down. */
function TradeHeader({ tab, setTab, c, options }: { tab: Tab; setTab: (t: Tab) => void; c: ReturnType<typeof useNanTheme>; options: typeof OPTIONS }) {
  const goBack = useGoBack('trade')
  return (
    <header style={{ display: 'flex', alignItems: 'center', gap: 10, height: 52, flexShrink: 0 }}>
      <button onClick={goBack} aria-label="Back" style={{ width: 34, height: 34, padding: '0 2px 0 0', border: 'none', borderRadius: 17, background: c.surf2, color: c.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
        <ChevronLeft size={20} strokeWidth={2.4} />
      </button>
      {options.length > 1 ? (
        <div role="tablist" aria-label="Swap or Bridge" style={{ flex: 1, display: 'flex', gap: 4, padding: 4, borderRadius: 24, background: c.surf2 }}>
          {options.map(({ key, title, Icon }) => (
            <button key={key} role="tab" aria-selected={key === tab} onClick={() => setTab(key)}
              style={{ flex: 1, height: 40, borderRadius: 20, border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, fontFamily: 'var(--nan-font)', fontSize: 15, fontWeight: 600, cursor: 'pointer', background: key === tab ? c.blue : 'transparent', color: key === tab ? '#fff' : c.t2, WebkitTapHighlightColor: 'transparent' }}>
              <Icon size={16} aria-hidden />{title}
            </button>
          ))}
        </div>
      ) : (
        <h1 style={{ flex: 1, margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', color: c.text }}>{options[0].title}</h1>
      )}
    </header>
  )
}

interface TradePageProps {
  /** Optional initial tab — 'swap' (default) or 'bridge' */
  initialTab?: Tab
}

export function TradePage({ initialTab = 'swap' }: TradePageProps) {
  const c = useNanTheme()
  // Business exchanges only through the business wallet: it can swap. Bridging stays personal.
  const { business, wallet: bizWallet, bw } = useBusinessMode()
  const setActiveView = useAppStore(s => s.setActiveView)
  const desktop = useIsDesktop()
  const [tab, setTab] = useState<Tab>(business ? 'swap' : initialTab)

  if (business && !bizWallet) {
    return (
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 0 40px', fontFamily: 'var(--nan-font)' }}>
        <div style={{ background: c.surf, border: `1px solid ${c.bdr}`, borderRadius: 22, padding: 22 }}>
          <div style={{ fontSize: 17, fontWeight: 600, color: c.text, marginBottom: 6 }}>Trade from your business wallet</div>
          <div style={{ fontSize: 14, color: c.t2, lineHeight: 1.5, marginBottom: 16 }}>
            {bw.canHaveWallet ? 'Create your business wallet first (Home, Accounts, Stablecoins).' : 'Sign in to your Nαn account to create a business wallet.'}
          </div>
          <button onClick={() => setActiveView('home')} style={{ width: '100%', height: 48, borderRadius: 24, border: 'none', background: c.blue, color: '#fff', fontSize: 14, fontWeight: 500, fontFamily: 'var(--nan-font)', cursor: 'pointer' }}>Go to Home</button>
        </div>
      </div>
    )
  }

  // Business swaps through its own wallet; bridging stays personal.
  const options = business ? OPTIONS.filter(o => o.key !== 'bridge') : OPTIONS

  const body = (
    <ErrorBoundary key={tab}>
      <Suspense fallback={<PageLoading />}>
        {tab === 'swap' ? <SwapInCard /> : <BridgeInCard />}
      </Suspense>
    </ErrorBoundary>
  )

  if (desktop) {
    return (
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 0 24px', fontFamily: 'var(--nan-font)' }}>
        <DesktopTradeHeader tab={tab} c={c} options={options} />
        {body}
      </div>
    )
  }

  // Phone: a whole screen of its own, sized to the height, so the fields, keys and button fit without scrolling.
  return (
    <div className="nan-trade-screen" style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, zIndex: 1250, background: 'var(--nan-bg, #fff)', color: c.text, fontFamily: 'var(--nan-font)', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '0 14px max(10px, env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box' }}>
        <TradeHeader tab={tab} setTab={setTab} c={c} options={options} />
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', overflowX: 'hidden', scrollbarWidth: 'none' }}>{body}</div>
      </div>
    </div>
  )
}

function SwapInCard() {
  return <SwapContent inCard />
}

function BridgeInCard() {
  return <BridgeContent inCard />
}
