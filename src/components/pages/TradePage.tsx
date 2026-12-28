/**
 * TradePage: one clean page for Swap, Bridge and Convert. The big title is a drop-down that switches between them.
 */
import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRightLeft, ArrowUpDown, Check, ChevronDown, Landmark } from 'lucide-react'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { useAppStore } from '../../store/appStore'
import { ErrorBoundary } from '../ErrorBoundary'

// Lazy-load the heavy sub-pages so the page mounts instantly.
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

const OPTIONS: { key: Tab; title: string; line: string; hint: string; Icon: typeof ArrowUpDown }[] = [
  { key: 'swap', title: 'Swap', line: 'Enter the amount you want to swap', hint: 'One token for another', Icon: ArrowUpDown },
  { key: 'bridge', title: 'Bridge', line: 'Enter the amount you want to bridge', hint: 'Move USDC to another network', Icon: ArrowRightLeft },
  { key: 'convert', title: 'Convert', line: 'Enter the amount you want to convert', hint: 'Bank money into USDC', Icon: Landmark },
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

/** The page heading: a back arrow, the big title as a drop-down (Swap, Bridge or Convert) and one line saying what to do. */
function TradeHeader({ tab, setTab, c, options }: { tab: Tab; setTab: (t: Tab) => void; c: ReturnType<typeof useNanTheme>; options: typeof OPTIONS }) {
  const goBack = useGoBack('trade')
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  const current = options.find(o => o.key === tab) ?? options[0]
  const canSwitch = options.length > 1
  return (
    <header style={{ position: 'relative', zIndex: 20, margin: '0 0 18px' }}>
      <div ref={box} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 2 }}>
        <button onClick={goBack} aria-label="Back" style={{ width: 40, height: 40, margin: '0 2px 0 -8px', padding: 0, border: 'none', background: 'none', color: c.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
          <ArrowLeft size={24} strokeWidth={2} />
        </button>
        <button onClick={() => canSwitch && setOpen(o => !o)} aria-haspopup={canSwitch ? 'listbox' : undefined} aria-expanded={canSwitch ? open : undefined} aria-label={canSwitch ? `${current.title}. Choose Swap, Bridge or Convert` : current.title}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 4px', border: 'none', background: 'none', color: c.text, fontFamily: 'var(--nan-font)', cursor: canSwitch ? 'pointer' : 'default' }}>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1 }}>{current.title}</h1>
          {canSwitch && <ChevronDown size={22} strokeWidth={2.4} color={c.blue} aria-hidden style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s ease' }} />}
        </button>
        {open && (
          <div role="listbox" aria-label="Choose what to do" style={{ position: 'absolute', left: 30, top: 'calc(100% + 4px)', zIndex: 40, width: 'min(300px, calc(100vw - 48px))', padding: 6, borderRadius: 16, background: c.isDark ? c.surf3 : '#fff', border: `1px solid ${c.bdr2}`, boxShadow: '0 16px 40px rgba(10,20,50,0.18)' }}>
            {options.map(({ key, title, hint, Icon }) => (
              <button key={key} role="option" aria-selected={key === tab} onClick={() => { setTab(key); setOpen(false) }}
                style={{ width: '100%', minHeight: 56, padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 12, border: 'none', borderRadius: 12, background: key === tab ? c.blueDim : 'transparent', color: c.text, fontFamily: 'var(--nan-font)', cursor: 'pointer', textAlign: 'left' }}>
                <span style={{ width: 36, height: 36, borderRadius: 10, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: key === tab ? 'rgba(18,89,245,0.14)' : c.surf2, color: c.blue }}><Icon size={18} strokeWidth={2.2} aria-hidden /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15.5, fontWeight: 600, color: key === tab ? c.blue : c.text }}>{title}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: c.t2, marginTop: 1 }}>{hint}</span>
                </span>
                {key === tab && <Check size={18} color={c.blue} aria-hidden />}
              </button>
            ))}
          </div>
        )}
      </div>
      <p style={{ margin: '2px 0 0', fontSize: 14.5, lineHeight: 1.4, color: c.t2 }}>{current.line}</p>
    </header>
  )
}

interface TradePageProps {
  /** Optional initial tab — 'swap' (default) or 'bridge' */
  initialTab?: Tab
}

export function TradePage({ initialTab = 'swap' }: TradePageProps) {
  const c = useNanTheme()
  // Business exchanges only through the business wallet: it can swap and convert held money into the wallet. Bridging stays personal.
  const { business, wallet: bizWallet, bw } = useBusinessMode()
  const setActiveView = useAppStore(s => s.setActiveView)
  const [tab, setTab] = useState<Tab>(business ? 'swap' : initialTab)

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

  // Business swaps and converts through its own wallet; bridging stays personal.
  const options = business ? OPTIONS.filter(o => o.key !== 'bridge') : OPTIONS

  return (
    <div style={{ maxWidth: 560, margin: '0 auto', padding: '0 0 24px', fontFamily: 'var(--nan-font)' }}>
      <TradeHeader tab={tab} setTab={setTab} c={c} options={options} />

      <ErrorBoundary key={tab}>
        <Suspense fallback={<PageLoading />}>
          {tab === 'swap' ? <SwapInCard /> : tab === 'bridge' ? <BridgeInCard /> : <ConvertContent />}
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
