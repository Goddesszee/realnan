import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, Delete, Plus } from 'lucide-react'
import { NanMark } from '../NanMark'
import { SwipeToConfirm } from './SwipeToConfirm'

const SANS = "'DM Sans', -apple-system, sans-serif"
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '.', '9', '0', 'back'] as const
const group = (v: string) => (v || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')

export interface SheetFee { label: string; value: string; strong?: boolean }

export interface BlueSheetPageProps {
  /** The title in the blue bar, and what the back arrow does. */
  title: string
  onBack: () => void
  /** Drawn inside the blue card tucked under the white sheet: who or where the money goes. */
  strip: ReactNode
  balance: string
  balanceLabel?: string
  onAdd?: () => void
  amountLabel: string
  amount: string
  onAmount: (v: string) => void
  /** Shown before the number, like "$". */
  prefix?: string
  /** The fee card: a few short facts side by side. */
  fees?: SheetFee[]
  /** A small line under the fee card (hidden on short screens). */
  footnote?: string
  /** A message that replaces the fee card, red when `bad`. */
  message?: { text: string; bad?: boolean } | null
  /** Drawn between the fee card and the keys (a note field). */
  between?: ReactNode
  swipeLabel: string
  /** The handle is dimmed and does nothing. */
  blocked: boolean
  busy?: boolean
  onSwipe: () => void
  /** Replaces the whole white sheet content, for a finished state. */
  done?: ReactNode
}

/**
 * The Nαn money-entry page. It is a whole screen, edge to edge in Nαn blue, like the app's own pages: a bar with the back arrow and title, a card for who or
 * where the money goes tucked under a white sheet, then the balance, the amount in big blue numbers, a fee card, round keys and a slide-to-confirm button.
 * Everything is sized to the screen's height, so it fits short and tall phones without scrolling.
 */
export function BlueSheetPage(p: BlueSheetPageProps) {
  const [int, dec] = p.amount.split('.')
  const hasDot = p.amount.includes('.')
  const typedDec = dec ?? ''
  const mutedDec = hasDot ? '0'.repeat(Math.max(0, 2 - typedDec.length)) : '.00'

  const press = (k: string) => {
    const v = p.amount
    if (k === 'back') return p.onAmount(v.slice(0, -1))
    if (k === '.') return v.includes('.') ? undefined : p.onAmount(v === '' ? '0.' : `${v}.`)
    if ((v.split('.')[1]?.length ?? 0) >= 6 || v.replace('.', '').length >= 10) return
    p.onAmount(v === '0' ? k : `${v}${k}`)
  }

  // Drawn straight into the page body so no parent's animation or transform can shrink or move the full screen.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={p.title} className="nan-bsp"
      style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1300, background: 'var(--nan-blue, #1259F5)', color: '#fff', fontFamily: SANS, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <style>{`
        .nan-bsp input:-webkit-autofill { -webkit-text-fill-color: #fff; transition: background-color 600000s 0s; }
        .nan-bsp input::placeholder { color: rgba(255,255,255,0.65); }
        @media (max-height: 740px) { .nan-bsp-foot { display: none } }
      `}</style>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', padding: '0 10px max(10px, calc(env(safe-area-inset-bottom, 0px) - 24px))', boxSizing: 'border-box' }}>
        <div style={{ position: 'relative', height: 54, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <button onClick={p.onBack} aria-label="Back" style={{ position: 'absolute', left: 2, width: 34, height: 34, borderRadius: 17, border: 'none', background: 'rgba(255,255,255,0.18)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', paddingRight: 2 }}><ChevronLeft size={20} strokeWidth={2.4} /></button>
          <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>{p.title}</div>
          <NanMark height={15} color="#fff" style={{ position: 'absolute', right: 6, opacity: 0.9 }} />
        </div>

        {/* Like the reference: the card sits a little narrower than the sheet, so it reads as a card stacked behind it. */}
        <div style={{ background: 'rgba(255,255,255,0.18)', borderRadius: '24px 24px 0 0', margin: '0 18px', padding: '12px 12px 46px', flexShrink: 0 }}>{p.strip}</div>

        <div style={{ marginTop: -34, background: 'var(--nan-surface, #fff)', color: 'var(--nan-text)', borderRadius: 34, padding: '12px 14px 14px', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
          {p.done ?? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
                <div>
                  <div style={{ fontSize: 12.5, color: 'var(--nan-text3)' }}>{p.balanceLabel ?? 'Available balance'}</div>
                  <div style={{ fontSize: 23, fontWeight: 600, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>{p.balance}</div>
                </div>
                {p.onAdd && <button onClick={p.onAdd} aria-label="Add money" style={{ width: 42, height: 42, borderRadius: 21, border: 'none', background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><Plus size={20} /></button>}
              </div>
              <div aria-hidden style={{ height: 1, background: 'var(--nan-bdr)', margin: '8px 0 4px', flexShrink: 0 }} />

              <div style={{ textAlign: 'center', flexShrink: 0 }}>
                <div style={{ fontSize: 12.5, color: 'var(--nan-text3)' }}>{p.amountLabel}</div>
                <div style={{ fontSize: 'clamp(34px, 6dvh, 46px)', fontWeight: 600, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums', color: 'var(--nan-blue)', lineHeight: 1.15 }}>
                  {p.prefix ?? ''}{group(int ?? '')}{hasDot && '.'}{typedDec}<span style={{ opacity: 0.3 }}>{mutedDec}</span>
                </div>
              </div>

              {/* The fee card. */}
              {p.message ? (
                <div role="status" style={{ margin: '4px 0', padding: '9px 12px', borderRadius: 16, textAlign: 'center', fontSize: 13, lineHeight: 1.4, flexShrink: 0, background: p.message.bad ? 'rgba(239,68,68,0.09)' : 'var(--nan-blue-dim)', color: p.message.bad ? '#EF4444' : 'var(--nan-text2)' }}>{p.message.text}</div>
              ) : p.fees && (
                <div style={{ margin: '4px 0', borderRadius: 16, background: 'var(--nan-blue-dim)', padding: '7px 12px 9px', flexShrink: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    <NanMark height={11} bars={false} />
                    <span style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--nan-blue)' }}>Fees</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: `repeat(${p.fees.length}, minmax(0, 1fr))`, gap: 8 }}>
                    {p.fees.map((f, i) => (
                      <div key={f.label} style={{ minWidth: 0, paddingLeft: i ? 10 : 0, borderLeft: i ? '1px solid rgba(18,89,245,0.18)' : 'none' }}>
                        <div style={{ fontSize: 11.5, color: 'var(--nan-text2)' }}>{f.label}</div>
                        <div style={{ fontSize: 14.5, fontWeight: 600, color: f.strong ? 'var(--nan-blue)' : 'var(--nan-text)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.value}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {p.footnote && <div className="nan-bsp-foot" style={{ fontSize: 11.5, lineHeight: 1.35, color: 'var(--nan-text3)', textAlign: 'center', margin: '0 4px 2px', flexShrink: 0 }}>{p.footnote}</div>}
              {p.between}

              {/* The keys share whatever height is left, so the slide button is always on screen. */}
              <div style={{ flex: 1, minHeight: 132, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gridTemplateRows: 'repeat(3, minmax(0, 1fr))', gap: 4, justifyItems: 'center', alignItems: 'center', padding: '6px 0' }}>
                {KEYS.map(k => (
                  <button key={k} type="button" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
                    style={{ height: '100%', maxHeight: 58, aspectRatio: '1', borderRadius: '50%', border: '1px solid var(--nan-bdr)', background: 'transparent', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 21, fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', padding: 0 }}>
                    {k === 'back' ? <Delete size={19} strokeWidth={1.8} /> : k}
                  </button>
                ))}
              </div>

              <div style={{ flexShrink: 0 }}>
                <SwipeToConfirm label={p.swipeLabel} disabled={p.blocked} busy={p.busy} onConfirm={p.onSwipe} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
