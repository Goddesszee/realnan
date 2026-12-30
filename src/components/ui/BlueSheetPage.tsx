import { useState, type ReactNode } from 'react'
import { Delete, Plus } from 'lucide-react'
import { NanMark } from '../NanMark'
import { SwipeToConfirm } from './SwipeToConfirm'

const SANS = "'DM Sans', -apple-system, sans-serif"
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '.', '9', '0', 'back'] as const
const group = (v: string) => (v || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')

export interface SheetFee { label: string; value: string; strong?: boolean }

export interface BlueSheetPageProps {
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
  /** The fee card: three short facts side by side. */
  fees?: SheetFee[]
  /** A small line under the fee card. */
  footnote?: string
  /** A message that replaces the fee card, red when `bad`. */
  message?: { text: string; bad?: boolean } | null
  /** Drawn between the fee card and the keys (a note field). */
  between?: ReactNode
  swipeLabel: string
  /** The handle is dimmed and a swipe shakes instead of going on. */
  blocked: boolean
  busy?: boolean
  onSwipe: () => void
  /** Replaces the whole white sheet content, for a finished state. */
  done?: ReactNode
}

/**
 * The Nαn money-entry page: a blue panel, a card under a white sheet for who or where, the wallet balance, the amount in big blue numbers,
 * a fee card, round keys and a slide-to-confirm button. Sized in screen height so it fits short and long phones alike.
 */
export function BlueSheetPage(p: BlueSheetPageProps) {
  const [shake, setShake] = useState(false)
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
  const swipe = () => {
    if (p.blocked) { setShake(true); setTimeout(() => setShake(false), 450); return }
    p.onSwipe()
  }
  const key = 'clamp(42px, 6.4dvh, 58px)'

  return (
    <div style={{ fontFamily: SANS, background: 'var(--nan-blue, #1259F5)', borderRadius: 30, padding: '12px 12px 12px', color: '#fff', minHeight: 'calc(100dvh - 150px - var(--nan-nav-h, 0px))', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
      <style>{`@keyframes nan-shake { 0%,100% { transform: translateX(0) } 25% { transform: translateX(-6px) } 75% { transform: translateX(6px) } } @media (prefers-reduced-motion: reduce) { .nan-shake { animation: none !important } }`}</style>

      <div style={{ background: 'rgba(255,255,255,0.16)', borderRadius: 22, padding: '12px 12px 34px' }}>{p.strip}</div>

      <div style={{ marginTop: -24, background: 'var(--nan-surface, #fff)', color: 'var(--nan-text)', borderRadius: 26, padding: '14px 14px 14px', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {p.done ?? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: 12.5, color: 'var(--nan-text3)' }}>{p.balanceLabel ?? 'Available balance'}</div>
                <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>{p.balance}</div>
              </div>
              {p.onAdd && <button onClick={p.onAdd} aria-label="Add money" style={{ width: 44, height: 44, borderRadius: 22, border: 'none', background: 'var(--nan-blue-dim)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><Plus size={21} /></button>}
            </div>
            <div aria-hidden style={{ height: 1, background: 'var(--nan-bdr)', margin: '10px 0 6px' }} />

            <div style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 12.5, color: 'var(--nan-text3)' }}>{p.amountLabel}</div>
              <div style={{ fontSize: 'clamp(36px, 6.4dvh, 46px)', fontWeight: 600, letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums', color: 'var(--nan-blue)', lineHeight: 1.15 }}>
                {p.prefix ?? ''}{group(int ?? '')}{hasDot && '.'}{typedDec}<span style={{ opacity: 0.3 }}>{mutedDec}</span>
              </div>
            </div>

            {/* The fee card. */}
            {p.message ? (
              <div role="status" style={{ margin: '6px 0 4px', padding: '10px 12px', borderRadius: 16, textAlign: 'center', fontSize: 13, lineHeight: 1.4, background: p.message.bad ? 'rgba(239,68,68,0.09)' : 'var(--nan-blue-dim)', color: p.message.bad ? '#EF4444' : 'var(--nan-text2)' }}>{p.message.text}</div>
            ) : p.fees && (
              <div style={{ margin: '6px 0 4px', borderRadius: 16, background: 'var(--nan-blue-dim)', padding: '8px 12px 10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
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
            {p.footnote && <div style={{ fontSize: 11.5, lineHeight: 1.4, color: 'var(--nan-text3)', textAlign: 'center', margin: '2px 4px 0' }}>{p.footnote}</div>}
            {p.between}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 'clamp(4px, 1dvh, 10px) 6px', justifyItems: 'center', margin: 'auto 0 clamp(8px, 1.6dvh, 14px)', paddingTop: 8 }}>
              {KEYS.map(k => (
                <button key={k} type="button" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
                  style={{ width: key, height: key, borderRadius: '50%', border: '1px solid var(--nan-bdr)', background: 'transparent', color: 'var(--nan-text)', fontFamily: SANS, fontSize: 21, fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', padding: 0 }}>
                  {k === 'back' ? <Delete size={19} strokeWidth={1.8} /> : k}
                </button>
              ))}
            </div>

            <div className={shake ? 'nan-shake' : undefined} style={shake ? { animation: 'nan-shake .4s' } : undefined}>
              <SwipeToConfirm label={p.swipeLabel} disabled={p.blocked} busy={p.busy} onConfirm={swipe} />
            </div>
          </>
        )}
      </div>
    </div>
  )
}
