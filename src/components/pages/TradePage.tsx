/**
 * TradePage: one clean page for Swap and Bridge. The big title is a drop-down that switches between them.
 */
import { Suspense, useEffect, useState } from 'react'
import { lazyWithReload } from '../../lib/lazy-reload'
import { ArrowLeft, ArrowRightLeft, ArrowUpDown, Check, ChevronDown, X } from 'lucide-react'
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

/** The page heading: a back arrow, the big title as a drop-down (Swap or Bridge) and one line saying what to do. */
function TradeHeader({ tab, setTab, c, options }: { tab: Tab; setTab: (t: Tab) => void; c: ReturnType<typeof useNanTheme>; options: typeof OPTIONS }) {
  const goBack = useGoBack('trade')
  const desktop = useIsDesktop()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [open])
  const current = options.find(o => o.key === tab) ?? options[0]
  const canSwitch = options.length > 1
  return (
    <header style={{ margin: '0 0 16px' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 48 }}>
        {!desktop && <button onClick={goBack} aria-label="Back" style={{ position: 'absolute', left: 0, width: 44, height: 44, padding: 0, border: `1px solid ${c.bdr}`, borderRadius: 22, background: c.surf, color: c.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
          <ArrowLeft size={20} strokeWidth={2} />
        </button>}
        <button onClick={() => canSwitch && setOpen(o => !o)} aria-haspopup={canSwitch ? 'listbox' : undefined} aria-expanded={canSwitch ? open : undefined} aria-label={canSwitch ? `${current.title}. Choose Swap or Bridge` : current.title}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 4px', border: 'none', background: 'none', color: c.text, fontFamily: 'var(--nan-font)', cursor: canSwitch ? 'pointer' : 'default' }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1 }}>{current.title}</h1>
          {canSwitch && <ChevronDown size={20} strokeWidth={2.4} color={c.blue} aria-hidden style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s ease' }} />}
        </button>
      </div>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Choose what to do" onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 480, boxSizing: 'border-box', background: 'var(--nan-bg, var(--nan-surface))', color: c.text, borderRadius: '22px 22px 0 0', padding: '18px 18px max(22px, env(safe-area-inset-bottom))', fontFamily: 'var(--nan-font)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ fontSize: 18, fontWeight: 600 }}>What do you want to do?</div>
              <button onClick={() => setOpen(false)} aria-label="Close" style={{ width: 34, height: 34, borderRadius: 17, border: 'none', background: c.surf2, color: c.t2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={16} /></button>
            </div>
            <div style={{ background: c.surf, border: `1px solid ${c.bdr}`, borderRadius: 18, overflow: 'hidden' }}>
              {options.map(({ key, title, hint, Icon }, i) => (
                <button key={key} role="option" aria-selected={key === tab} onClick={() => { setTab(key); setOpen(false) }}
                  style={{ width: '100%', minHeight: 64, boxSizing: 'border-box', padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 12, border: 'none', borderTop: i ? `1px solid ${c.bdr}` : 'none', background: key === tab ? c.blueDim : 'transparent', color: c.text, fontFamily: 'var(--nan-font)', cursor: 'pointer', textAlign: 'left' }}>
                  <span style={{ width: 40, height: 40, borderRadius: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: key === tab ? 'rgba(18,89,245,0.14)' : c.surf2, color: c.blue }}><Icon size={19} strokeWidth={2.2} aria-hidden /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 16, fontWeight: 600, color: key === tab ? c.blue : c.text }}>{title}</span>
                    <span style={{ display: 'block', fontSize: 13, color: c.t2, marginTop: 1 }}>{hint}</span>
                  </span>
                  {key === tab && <Check size={19} color={c.blue} aria-hidden />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <p style={{ margin: '2px 0 0', fontSize: 14, lineHeight: 1.4, color: c.t2, textAlign: 'center' }}>{current.line}</p>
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

  return (
    <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 0 24px', fontFamily: 'var(--nan-font)' }}>
      {desktop
        ? <DesktopTradeHeader tab={tab} c={c} options={options} />
        : <TradeHeader tab={tab} setTab={setTab} c={c} options={options} />}

      <ErrorBoundary key={tab}>
        <Suspense fallback={<PageLoading />}>
          {tab === 'swap' ? <SwapInCard /> : <BridgeInCard />}
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}

function SwapInCard() {
  return <SwapContent inCard />
}

function BridgeInCard() {
  return <BridgeContent inCard />
}
