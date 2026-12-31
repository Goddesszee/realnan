/**
 * InvoiceStepFlow - the New invoice screen as three steps: who you bill, what it is for, check and send.
 * A change of look only. It edits the same form the page already keeps (so nothing typed is lost between steps) and ends in the page's own
 * Save draft and Create & send, which still do all the checking, totals and saving. It covers the whole screen, bottom bar included.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { ChevronLeft, Plus, X } from 'lucide-react'
import type { InvoiceLineItem } from '../../store/appStore'
import { NanDatePicker } from '../ui/NanSelect'
import { setBackOverride } from '../../lib/back-override'

const F = "var(--nan-font, 'DM Sans', -apple-system, sans-serif)"
const BLUE = '#2563EB'
const TEXT = '#0A0F24'
const MUTED = '#525C74'
const LINE = '#E3E8F4'
const RED = '#DC2626'

/** The part of the page's form this flow reads and writes. */
export interface FlowForm {
  businessName: string; businessEmail: string
  customerName: string; customerEmail: string
  issueDate: string; dueDate: string; currency: string
  notes: string; paymentInstructions: string
  payToAddress: string; payToNanHandle: string
  items: InvoiceLineItem[]
}

interface Props<T extends FlowForm> {
  form: T
  setForm: Dispatch<SetStateAction<T>>
  /** The invoice total in the invoice currency, worked out by the page. */
  total: number
  /** The invoice is being made in the business workspace: it is paid into the business account. */
  business: boolean
  bizArc: string
  onExit: () => void
  /** The page's own Save draft and Create & send. */
  onSaveDraft: () => void
  onCreate: () => void
}

type Errs = Partial<Record<'customerName' | 'businessName' | 'dueDate' | 'item' | 'price' | 'total', string>>

const money = (n: number) => n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** What is missing on each step. Pure, so it can be tested. */
export function stepErrors(step: 1 | 2, f: FlowForm, total: number): Errs {
  const e: Errs = {}
  if (step === 1) {
    if (!f.customerName.trim()) e.customerName = 'Enter your client\u2019s name'
    if (!f.businessName.trim()) e.businessName = 'Enter your name or company'
    return e
  }
  const rows = f.items.filter(i => i.name.trim() || i.unitPrice > 0)
  if (rows.length === 0) { e.item = 'Say what the invoice is for'; e.price = 'Enter a price above 0' }
  else {
    if (rows.some(i => !i.name.trim())) e.item = 'Say what this is for'
    if (rows.some(i => !(i.unitPrice > 0))) e.price = 'Enter a price above 0'
  }
  if (!f.dueDate) e.dueDate = 'Choose a due date'
  if (!e.item && !e.price && !(total > 0)) e.total = 'The total must be more than 0'
  return e
}

function Line({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 22 }}>
      <div style={{ fontSize: 13, color: MUTED, marginBottom: 2 }}>{label}</div>
      {children}
      {error && <div role="alert" style={{ fontSize: 12.5, color: RED, marginTop: 6 }}>{error}</div>}
    </div>
  )
}

/**
 * The underline is drawn by the box around the field, and the field itself is the app's "bare" kind (class nan-bare-input): the app's
 * global field styling gives every other input a grey fill and a rounded box, and only a bare field escapes it reliably.
 */
const bare: CSSProperties = { display: 'block', width: '100%', boxSizing: 'border-box', border: 'none', borderRadius: 0, outline: 'none', background: 'transparent', boxShadow: 'none', fontFamily: F, fontSize: 17, color: TEXT }

function Input({ error, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { error?: string }) {
  return <div className={`nan-ul${error ? ' nan-ul-err' : ''}`}><input {...p} className="nan-bare-input" style={{ ...bare, height: 48 }} /></div>
}

function Area({ error, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: string }) {
  return <div className={`nan-ul${error ? ' nan-ul-err' : ''}`}><textarea {...p} className="nan-bare-input" style={{ ...bare, resize: 'none', lineHeight: 1.5, minHeight: 72, padding: '10px 0' }} /></div>
}

const linkBtn: CSSProperties = { minHeight: 44, padding: 0, border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }

/** The visible part of the screen: when the keyboard opens, the button stays above it. */
export function useVisibleViewport() {
  // `full` is the tallest the visible screen has been, so a screen much shorter than that means the phone's keyboard is up.
  const [vp, setVp] = useState<{ top: number; height: number; full: number } | null>(null)
  useLayoutEffect(() => {
    const v = window.visualViewport
    if (!v) return
    let full = 0
    const sync = () => { full = Math.max(full, v.height, window.innerHeight); setVp({ top: v.offsetTop, height: v.height, full }) }
    sync()
    v.addEventListener('resize', sync); v.addEventListener('scroll', sync)
    return () => { v.removeEventListener('resize', sync); v.removeEventListener('scroll', sync) }
  }, [])
  return vp
}

export function InvoiceStepFlow<T extends FlowForm>({ form, setForm, total, business, bizArc, onExit, onSaveDraft, onCreate }: Props<T>) {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [errs, setErrs] = useState<Errs>({})
  const [editBiz, setEditBiz] = useState(() => !form.businessName.trim())
  const [moreTax, setMoreTax] = useState(() => form.items.some(i => (i.discount ?? 0) > 0 || (i.tax ?? 0) > 0))
  const [moreDates, setMoreDates] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const vp = useVisibleViewport()
  const scroller = useRef<HTMLDivElement>(null)

  const set = (patch: Partial<FlowForm>) => setForm(f => ({ ...f, ...patch }))
  const setItem = (id: string, patch: Partial<InvoiceLineItem>) => setForm(f => ({ ...f, items: f.items.map(i => (i.id === id ? { ...i, ...patch } : i)) }))
  const addItem = () => setForm(f => ({ ...f, items: [...f.items, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name: '', quantity: 1, unitPrice: 0 }] }))
  const removeItem = (id: string) => setForm(f => ({ ...f, items: f.items.filter(i => i.id !== id) }))

  const toTop = () => scroller.current?.scrollTo({ top: 0 })
  const go = (s: 1 | 2 | 3) => { setStep(s); setErrs({}); toTop() }
  const back = () => { if (step === 1) onExit(); else go((step - 1) as 1 | 2) }

  // The phone's own back gesture or the app's back arrow also goes back one step.
  const backRef = useRef(back)
  useEffect(() => { backRef.current = back })
  useEffect(() => {
    setBackOverride(() => { if (step > 1) { backRef.current(); return true } return false })
    return () => setBackOverride(null)
  }, [step])

  /** Checks a step. On a problem, shows it under the field and stays. */
  const check = (s: 1 | 2): boolean => {
    const e = stepErrors(s, form, total)
    setErrs(e)
    if (e.businessName) setEditBiz(true)
    return Object.keys(e).length === 0
  }
  const next = () => { if (step === 1 && check(1)) go(2); else if (step === 2 && check(2)) go(3) }

  /** Save draft from any step: if something required is missing, go to the step that needs it. */
  const saveDraft = () => {
    for (const s of [1, 2] as const) {
      const e = stepErrors(s, form, total)
      if (Object.keys(e).length) { setStep(s); setErrs(e); if (e.businessName) setEditBiz(true); toTop(); return }
    }
    onSaveDraft()
  }
  const create = () => {
    if (submitting) return
    setSubmitting(true)
    try { onCreate() } finally { window.setTimeout(() => setSubmitting(false), 1500) }
  }

  const client = form.customerName.trim() || 'Your client'
  const from = form.businessName.trim() || 'Your business'
  const named = form.items.filter(i => i.name.trim())
  const itemLine = named.length > 1 ? `${named.length} items` : `${named[0]?.name.trim() || 'Item'} \u00d7 ${named[0]?.quantity ?? 1}`
  const cur = form.currency

  const titles = ['Who are you billing?', 'What is it for?', 'Check and send']

  return (
    <div
      style={{ position: 'fixed', left: 'var(--nan-desk-left, 0px)', right: 0, zIndex: 1400, background: '#FFFFFF', color: TEXT, fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center',
        top: vp ? `calc(var(--nan-desk-top, 0px) + ${vp.top}px)` : 'var(--nan-desk-top, 0px)',
        ...(vp ? { height: `calc(${vp.height}px - var(--nan-desk-top, 0px))` } : { bottom: 0 }) }}>
      <style>{`.nan-ul{border-bottom:1px solid ${LINE}}.nan-ul:focus-within{border-bottom:2px solid ${BLUE}}.nan-ul.nan-ul-err{border-bottom:2px solid ${RED}}`}</style>
      <div style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
        {/* Header: back, title, Save draft */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', minHeight: 56, padding: 'max(0px, env(safe-area-inset-top, 0px)) 12px 0 8px', flexShrink: 0 }}>
          <button type="button" onClick={back} aria-label={step === 1 ? 'Close' : 'Previous step'}
            style={{ width: 44, height: 44, padding: 0, border: 'none', background: 'none', color: TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <ChevronLeft size={26} strokeWidth={2.2} />
          </button>
          <div style={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em' }}>New invoice</div>
          <button type="button" onClick={saveDraft}
            style={{ justifySelf: 'end', minWidth: 44, minHeight: 44, padding: '0 4px', border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
            Save draft
          </button>
        </div>
        {/* Progress */}
        <div role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} aria-label={`Step ${step} of 3`} style={{ display: 'flex', gap: 8, padding: '4px 24px 0', flexShrink: 0 }}>
          {[1, 2, 3].map(n => <span key={n} style={{ flex: 1, height: 4, borderRadius: 2, background: n <= step ? BLUE : LINE, transition: 'background 0.2s' }} />)}
        </div>

        <div ref={scroller} style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '24px 24px 16px', WebkitOverflowScrolling: 'touch' }}>
          <h1 style={{ margin: '0 0 24px', fontSize: 28, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.15, color: TEXT }}>{titles[step - 1]}</h1>

          {step === 1 && (
            <>
              <Line label="Client name" error={errs.customerName}>
                <Input value={form.customerName} onChange={e => set({ customerName: e.target.value })} placeholder="Person or company" error={errs.customerName} autoComplete="off" aria-label="Client name" />
              </Line>
              <Line label="Email (optional)">
                <Input type="email" inputMode="email" value={form.customerEmail} onChange={e => set({ customerEmail: e.target.value })} placeholder="client@email.com" autoComplete="off" aria-label="Client email" />
              </Line>

              <div style={{ background: '#F4F7FD', borderRadius: 16, padding: '4px 16px', marginTop: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 52 }}>
                  <div style={{ flex: 1, minWidth: 0, fontSize: 15, color: MUTED, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>From <b style={{ color: TEXT, fontWeight: 600 }}>{from}</b></div>
                  <button type="button" onClick={() => setEditBiz(v => !v)} aria-expanded={editBiz} style={{ ...linkBtn, minWidth: 44, justifyContent: 'flex-end' }}>{editBiz ? 'Done' : 'Edit'}</button>
                </div>
                {editBiz && (
                  <div style={{ padding: '4px 0 12px' }}>
                    <Line label="Business name" error={errs.businessName}>
                      <Input value={form.businessName} onChange={e => set({ businessName: e.target.value })} placeholder="Your name or company" error={errs.businessName} aria-label="Business name" />
                    </Line>
                    <Line label="Email">
                      <Input type="email" inputMode="email" value={form.businessEmail} onChange={e => set({ businessEmail: e.target.value })} placeholder="you@email.com" aria-label="Business email" />
                    </Line>
                    {business ? (
                      <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.5 }}>Payers send USDC on Arc to your business account{bizArc ? `: ${bizArc.slice(0, 8)}\u2026${bizArc.slice(-6)}` : '. Create your business wallet first to get its address'}.</div>
                    ) : (
                      <>
                        <Line label="Nαn handle (optional)">
                          <Input value={form.payToNanHandle} onChange={e => set({ payToNanHandle: e.target.value })} placeholder="@yourname" autoCapitalize="none" aria-label="Nan handle" />
                        </Line>
                        <Line label="Wallet address (optional)">
                          <Input value={form.payToAddress} onChange={e => set({ payToAddress: e.target.value })} placeholder="0x…" autoCapitalize="none" spellCheck={false} aria-label="Wallet address" />
                        </Line>
                        <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.5 }}>Payers can use either your Nαn handle or wallet address.</div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {step === 2 && (
            <>
              {form.items.map((item, idx) => (
                <div key={item.id} style={{ marginBottom: idx < form.items.length - 1 ? 8 : 0 }}>
                  {form.items.length > 1 && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: 13, color: MUTED }}>Item {idx + 1}</span>
                      <button type="button" onClick={() => removeItem(item.id)} aria-label={`Remove item ${idx + 1}`} style={{ width: 44, height: 44, border: 'none', background: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={18} color={MUTED} /></button>
                    </div>
                  )}
                  <Line label="Item description" error={idx === 0 ? errs.item : undefined}>
                    <Input value={item.name} onChange={e => setItem(item.id, { name: e.target.value })} placeholder="Logo design" error={idx === 0 ? errs.item : undefined} aria-label="Item description" />
                  </Line>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 20 }}>
                    <Line label="Qty">
                      <Input type="number" inputMode="numeric" min="1" value={item.quantity} onChange={e => setItem(item.id, { quantity: Math.max(1, parseFloat(e.target.value) || 1) })} aria-label="Quantity" />
                    </Line>
                    <Line label={`Unit price (${cur})`} error={idx === 0 ? errs.price : undefined}>
                      <Input type="number" inputMode="decimal" min="0" step="0.01" value={item.unitPrice || ''} onChange={e => setItem(item.id, { unitPrice: parseFloat(e.target.value) || 0 })} placeholder="0.00" error={idx === 0 ? errs.price : undefined} aria-label="Unit price" />
                    </Line>
                  </div>
                  {moreTax && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                      <Line label="Discount %">
                        <Input type="number" inputMode="decimal" min="0" max="100" value={item.discount ?? ''} onChange={e => setItem(item.id, { discount: parseFloat(e.target.value) || 0 })} placeholder="0" aria-label="Discount percent" />
                      </Line>
                      <Line label="Tax %">
                        <Input type="number" inputMode="decimal" min="0" max="100" value={item.tax ?? ''} onChange={e => setItem(item.id, { tax: parseFloat(e.target.value) || 0 })} placeholder="0" aria-label="Tax percent" />
                      </Line>
                    </div>
                  )}
                </div>
              ))}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 24px', marginBottom: 8 }}>
                {!moreTax && <button type="button" onClick={() => setMoreTax(true)} style={linkBtn}>Add discount or tax</button>}
                <button type="button" onClick={addItem} style={linkBtn}><Plus size={15} /> Add another item</button>
              </div>

              <Line label="Due date" error={errs.dueDate}>
                <div style={{ paddingTop: 6 }}><NanDatePicker value={form.dueDate} onChange={v => set({ dueDate: v })} placeholder="Select date" /></div>
              </Line>
              {!moreDates
                ? <button type="button" onClick={() => setMoreDates(true)} style={{ ...linkBtn, marginTop: -10 }}>Issue date and currency</button>
                : (
                  <>
                    <Line label="Issue date"><div style={{ paddingTop: 6 }}><NanDatePicker value={form.issueDate} onChange={v => set({ issueDate: v })} placeholder="Select date" /></div></Line>
                    <Line label="Currency">
                      <div role="group" aria-label="Currency" style={{ display: 'flex', gap: 8, paddingTop: 6 }}>
                        {['USDC', 'EURC'].map(c => (
                          <button key={c} type="button" aria-pressed={cur === c} onClick={() => set({ currency: c })}
                            style={{ flex: 1, minHeight: 44, borderRadius: 12, border: `1px solid ${cur === c ? BLUE : LINE}`, background: cur === c ? '#EEF4FF' : '#fff', color: cur === c ? BLUE : TEXT, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>{c}</button>
                        ))}
                      </div>
                    </Line>
                  </>
                )}

              <div style={{ borderTop: `1px solid ${LINE}`, marginTop: 14, paddingTop: 14 }}>
                <div style={{ fontSize: 13, color: MUTED }}>Total</div>
                <div aria-live="polite" style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 'clamp(36px, 11vw, 46px)', fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{money(total)}</span>
                  <span style={{ fontSize: 18, fontWeight: 600, color: MUTED }}>{cur}</span>
                </div>
                {errs.total && <div role="alert" style={{ fontSize: 12.5, color: RED, marginTop: 6 }}>{errs.total}</div>}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div style={{ background: '#EEF4FF', borderRadius: 24, padding: '20px 20px 16px', marginBottom: 28 }}>
                <div style={{ fontSize: 14, color: MUTED }}>{client} owes you</div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 'clamp(38px, 12vw, 48px)', fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, color: BLUE, fontVariantNumeric: 'tabular-nums' }}>{money(total)}</span>
                  <span style={{ fontSize: 16, fontWeight: 600, color: BLUE }}>{cur}</span>
                </div>
                <div style={{ borderTop: `1px solid ${LINE}`, marginTop: 16, paddingTop: 12, display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, color: MUTED }}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{itemLine}</span>
                  <span style={{ flexShrink: 0, maxWidth: '55%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>from {from}</span>
                </div>
              </div>
              <Line label="Note to client">
                <Area value={form.notes} onChange={e => set({ notes: e.target.value })} placeholder="Thank you for your business!" rows={2} aria-label="Note to client" />
              </Line>
              <Line label="Payment instructions">
                <Area value={form.paymentInstructions} onChange={e => set({ paymentInstructions: e.target.value })} placeholder="Pay via the link below, or send USDC directly to the address above." rows={3} aria-label="Payment instructions" />
              </Line>
            </>
          )}
        </div>

        <div style={{ padding: '12px 24px calc(16px + env(safe-area-inset-bottom, 0px))', flexShrink: 0, background: '#FFFFFF' }}>
          {step < 3
            ? <button type="button" onClick={next} style={{ width: '100%', height: 56, borderRadius: 16, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 17, fontWeight: 600, cursor: 'pointer' }}>Continue</button>
            : <button type="button" onClick={create} disabled={submitting} style={{ width: '100%', height: 56, borderRadius: 16, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 17, fontWeight: 600, cursor: submitting ? 'default' : 'pointer', opacity: submitting ? 0.6 : 1 }}>{submitting ? 'Creating\u2026' : 'Create and send'}</button>}
        </div>
      </div>
    </div>
  )
}
