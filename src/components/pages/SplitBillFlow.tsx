/**
 * SplitBillFlow - the Split bill screens: first the total bill on a number pad, then who shares it and what each pays.
 * A change of look only. The page keeps the numbers, the people and the rules (equal or custom amounts, you in or out, the checks) and
 * ends in its own Create, so nothing about how a split is made or shared changes. It covers the whole screen, bottom bar included.
 */
import { useEffect, useState } from 'react'
import { CalendarDays, ChevronLeft, Delete, Plus, X } from 'lucide-react'
import { setBackOverride } from '../../lib/back-override'
import { useVisibleViewport } from './InvoiceStepFlow'
import { CurrencySheet, pressKey } from './RequestMoneyFlow'

const F = "var(--nan-font, 'DM Sans', -apple-system, sans-serif)"
const BLUE = '#2563EB'
const TEXT = '#0A0F24'
const MUTED = '#525C74'
const LINE = '#E3E8F4'
const PALE = '#F4F7FD'
const RED = '#DC2626'
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']

export interface SplitFlowProps {
  title: string; setTitle: (v: string) => void
  currency: string; setCurrency: (v: string) => void
  dueDate: string; setDueDate: (v: string) => void
  totalStr: string; setTotalStr: (v: string) => void
  total: number
  draft: string; setDraft: (v: string) => void
  people: { id: string; name: string }[]
  addPerson: () => void; removePerson: (id: string) => void
  mode: 'equal' | 'custom'; setMode: (m: 'equal' | 'custom') => void
  includeMe: boolean; setIncludeMe: (v: boolean) => void
  custom: Record<string, string>; setCustom: (fn: (c: Record<string, string>) => Record<string, string>) => void
  /** What a person pays, and what you pay yourself. */
  amountFor: (id: string, index: number) => number
  mine: number
  /** Custom mode: what is left of the total after the amounts typed (negative when over). */
  left: number
  ready: boolean
  /** The button's words while it cannot be pressed yet. */
  hint: string
  onCreate: () => void
  onBack: () => void
}

const shortName = (n: string) => (/^0x[0-9a-fA-F]{20,}$/.test(n) ? `${n.slice(0, 6)}…${n.slice(-4)}` : n)
const money = (n: number) => n.toFixed(2)
/** 2027-01-30 as 01/30/2027, the way the date field reads it. */
const shownDate = (ymd: string) => { const [y, m, d] = ymd.split('-'); return y && m && d ? `${m}/${d}/${y}` : ymd }

function Avatar({ name, dim }: { name: string; dim?: boolean }) {
  return <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, background: '#EEF4FF', color: BLUE, fontWeight: 600, fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, opacity: dim ? 0.5 : 1 }}>{(name[0] ?? '?').toUpperCase()}</span>
}

export function SplitBillFlow(p: SplitFlowProps) {
  const vp = useVisibleViewport()
  const [step, setStep] = useState<1 | 2>(1)
  const [pick, setPick] = useState(false)
  const [tried, setTried] = useState(false)
  const typing = !!vp && vp.full - vp.height > 140

  // One back arrow goes back one step; the phone's own back does the same.
  useEffect(() => {
    setBackOverride(() => { if (step === 2) { setStep(1); return true } return false })
    return () => setBackOverride(null)
  }, [step])
  const back = () => { if (step === 2) setStep(1); else p.onBack() }

  const [int = '', dec] = p.totalStr.split('.')
  const shown = p.totalStr === '' ? '0' : `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${p.totalStr.includes('.') ? '.' : ''}${dec ?? ''}`
  const size = shown.length <= 4 ? 96 : shown.length <= 7 ? 76 : shown.length <= 10 ? 58 : 44

  const count = p.people.length + (p.includeMe ? 1 : 0)
  const others = p.people.reduce((sum, x, i) => sum + p.amountFor(x.id, i), 0)
  const next = () => { if (!(p.total > 0)) { setTried(true); return } setTried(false); setStep(2) }

  const bareRow = { flex: 1, minWidth: 0, height: 48, padding: 0, border: 'none', outline: 'none', boxShadow: 'none', background: 'transparent', fontFamily: F, fontSize: 17, color: TEXT } as const

  return (
    <div style={{ position: 'fixed', left: 'var(--nan-desk-left, 0px)', right: 0, zIndex: 1400, background: '#FFFFFF', color: TEXT, fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center',
      top: vp ? `calc(var(--nan-desk-top, 0px) + ${vp.top}px)` : 'var(--nan-desk-top, 0px)',
      ...(vp ? { height: `calc(${vp.height}px - var(--nan-desk-top, 0px))` } : { bottom: 0 }) }}>
      <style>{`.nan-sp input::placeholder{color:#9AA3B8;opacity:1}`}</style>
      <div className="nan-sp" style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: '0 24px' }}>
        {/* Header: back, title, currency */}
        <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr 64px', alignItems: 'center', minHeight: 64, paddingTop: 'max(8px, env(safe-area-inset-top, 0px))', flexShrink: 0 }}>
          <button type="button" onClick={back} aria-label="Back" style={{ width: 44, height: 44, marginLeft: -12, padding: 0, border: 'none', background: 'none', color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <ChevronLeft size={26} strokeWidth={2.2} />
          </button>
          <div style={{ textAlign: 'center', fontSize: 18, fontWeight: 700, letterSpacing: '-0.01em' }}>Split bill</div>
          <button type="button" onClick={() => setPick(true)} aria-haspopup="listbox" style={{ justifySelf: 'end', minHeight: 44, padding: 0, border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 15, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            {p.currency} <span aria-hidden style={{ fontSize: 14 }}>{'\u25BE'}</span>
          </button>
        </div>

        {step === 1 ? (
          <>
            <div style={{ flex: '1 1 auto', minHeight: 150, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 'clamp(8px, 2.4dvh, 20px)', padding: '8px 0' }}>
              <div style={{ fontSize: 15, color: MUTED, marginBottom: -4 }}>Total bill</div>
              <div aria-live="polite" aria-label={`Total ${shown}`} style={{ maxWidth: '100%', fontSize: `min(${size}px, 10dvh)`, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: p.totalStr ? TEXT : '#B8C0D4', overflowWrap: 'anywhere' }}>{shown}</div>
              <div style={{ width: '64%', maxWidth: 300, minWidth: 200, height: 44, borderRadius: 22, background: '#EEF4FF', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 18px', boxSizing: 'border-box' }}>
                <input value={p.title} onChange={e => p.setTitle(e.target.value.slice(0, 60))} placeholder="What is it for? (optional)" aria-label="What is it for (optional)" autoComplete="off" className="nan-bare-input"
                  style={{ ...bareRow, height: 44, textAlign: 'center', color: '#1D4ED8', fontSize: 17 }} />
              </div>
              {tried && !(p.total > 0) && <div role="alert" style={{ fontSize: 13, color: RED }}>Enter the total bill</div>}
            </div>
            {!typing && (
              <div style={{ flex: '0 0 auto', height: 'clamp(188px, 31dvh, 264px)', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(4, 1fr)', margin: '8px 0 10px' }}>
                {KEYS.map(k => (
                  <button key={k} type="button" onClick={() => p.setTotalStr(pressKey(p.totalStr, k))} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
                    style={{ minHeight: 44, border: 'none', background: 'transparent', color: TEXT, fontFamily: F, fontSize: 30, fontWeight: 400, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
                    {k === 'back' ? <Delete size={28} strokeWidth={1.7} aria-hidden /> : k}
                  </button>
                ))}
              </div>
            )}
            <div style={{ flexShrink: 0, padding: '0 0 calc(20px + env(safe-area-inset-bottom, 0px))' }}>
              <button type="button" onClick={next} style={{ width: '100%', height: 57, borderRadius: 29, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 17, fontWeight: 600, cursor: 'pointer' }}>Continue</button>
            </div>
          </>
        ) : (
          <>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'none', paddingBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 14 }}>
                <span style={{ fontSize: 48, fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums' }}>{shown}</span>
                <span style={{ fontSize: 20, fontWeight: 600, color: MUTED }}>{p.currency}</span>
              </div>
              {p.title.trim() && <div style={{ fontSize: 17, color: MUTED, marginTop: 4 }}>{p.title.trim()}</div>}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 30, minHeight: 44 }}>
                <div style={{ fontSize: 17, fontWeight: 700 }}>Split between {Math.max(count, 1)}</div>
                <button type="button" onClick={() => p.setMode(p.mode === 'equal' ? 'custom' : 'equal')} style={{ minHeight: 44, padding: 0, border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}>
                  {p.mode === 'equal' ? 'Edit amounts' : 'Split equally'}
                </button>
              </div>

              {/* You */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 64, borderBottom: `1px solid ${LINE}` }}>
                <button type="button" onClick={() => p.setIncludeMe(!p.includeMe)} aria-pressed={p.includeMe} aria-label={p.includeMe ? 'You are in. Tap to leave yourself out' : 'You are out. Tap to include yourself'}
                  style={{ flex: 1, minWidth: 0, minHeight: 56, padding: 0, border: 'none', background: 'none', display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', cursor: 'pointer', fontFamily: F, color: TEXT }}>
                  <Avatar name="You" dim={!p.includeMe} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 17, opacity: p.includeMe ? 1 : 0.5 }}>You</span>
                    {!p.includeMe && <span style={{ display: 'block', fontSize: 13, color: MUTED }}>Not in this split</span>}
                  </span>
                </button>
                <span style={{ fontSize: 17, fontWeight: 700, fontVariantNumeric: 'tabular-nums', opacity: p.includeMe ? 1 : 0.4, paddingRight: 10 }}>{money(p.mine)}</span>
              </div>

              {/* The others */}
              {p.people.map((x, i) => (
                <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 64, borderBottom: `1px solid ${LINE}` }}>
                  <Avatar name={x.name} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 17, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shortName(x.name)}</span>
                  {p.mode === 'custom' ? (
                    <input inputMode="decimal" aria-label={`Amount for ${x.name}`} placeholder="0.00" value={p.custom[x.id] ?? ''} className="nan-bare-input"
                      onChange={e => { const v = e.target.value.replace(/[^0-9.]/g, ''); if (/^\d*\.?\d{0,2}$/.test(v)) p.setCustom(c => ({ ...c, [x.id]: v })) }}
                      style={{ ...bareRow, flex: 'none', width: 96, height: 44, textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', background: PALE, borderRadius: 12, padding: '0 12px' }} />
                  ) : (
                    <span style={{ fontSize: 17, fontWeight: 700, fontVariantNumeric: 'tabular-nums', paddingRight: 10 }}>{money(p.amountFor(x.id, i))}</span>
                  )}
                  {p.mode === 'custom' && <button type="button" onClick={() => p.removePerson(x.id)} aria-label={`Remove ${x.name}`} style={{ width: 44, height: 44, marginRight: -12, padding: 0, border: 'none', background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                    <X size={18} color={MUTED} />
                  </button>}
                </div>
              ))}

              {/* Add someone */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 64 }}>
                <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, border: `1.5px dashed ${BLUE}`, color: BLUE, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Plus size={18} /></span>
                <input value={p.draft} onChange={e => p.setDraft(e.target.value.trim().slice(0, 100))} onKeyDown={e => { if (e.key === 'Enter') p.addPerson() }}
                  placeholder="name.nan or wallet" aria-label="Add a person" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="nan-bare-input" style={bareRow} />
                <button type="button" onClick={p.addPerson} disabled={!p.draft.trim()} style={{ minWidth: 44, minHeight: 44, padding: 0, border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 16, fontWeight: 700, cursor: p.draft.trim() ? 'pointer' : 'default', opacity: p.draft.trim() ? 1 : 0.45 }}>Add</button>
              </div>

              {p.mode === 'custom' && p.total > 0 && (
                <div role="status" style={{ fontSize: 14, marginTop: 4, color: p.left < 0 ? RED : MUTED }}>
                  {p.left < 0 ? `${money(Math.abs(p.left))} over the total` : `${money(p.left)} left to give out`}
                </div>
              )}

              <div style={{ position: 'relative', background: PALE, borderRadius: 20, padding: '0 16px', minHeight: 56, marginTop: 22, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <span style={{ fontSize: 16, color: MUTED }}>Due date (optional)</span>
                <span aria-hidden style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 15, color: p.dueDate ? TEXT : MUTED, fontVariantNumeric: 'tabular-nums' }}>
                  {p.dueDate ? shownDate(p.dueDate) : 'mm/dd/yyyy'}
                  <CalendarDays size={18} color={TEXT} />
                </span>
                {/* The real date field covers the whole card, so a tap anywhere on it opens the phone's calendar. */}
                <input type="date" aria-label="Due date (optional)" value={p.dueDate} min={new Date().toISOString().slice(0, 10)} onChange={e => p.setDueDate(e.target.value)}
                  onClick={e => { try { e.currentTarget.showPicker?.() } catch { /* the browser opens it on its own */ } }} className="nan-bare-input"
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', minHeight: 56, opacity: 0, cursor: 'pointer', border: 'none', margin: 0, fontSize: 16 }} />
              </div>
            </div>

            <div style={{ flexShrink: 0, padding: '0 0 calc(20px + env(safe-area-inset-bottom, 0px))' }}>
              <button type="button" onClick={p.onCreate} disabled={!p.ready}
                style={{ width: '100%', height: 57, borderRadius: 29, border: 'none', background: p.ready ? BLUE : LINE, color: p.ready ? '#fff' : MUTED, fontFamily: F, fontSize: 17, fontWeight: 600, cursor: p.ready ? 'pointer' : 'default' }}>
                {p.ready ? `Request ${money(others)} ${p.currency}` : p.hint}
              </button>
            </div>
          </>
        )}
      </div>

      {pick && <CurrencySheet value={p.currency} onPick={c => { p.setCurrency(c); setPick(false) }} onClose={() => setPick(false)} />}
    </div>
  )
}
