/**
 * SendAbroadPage - pay a bank account (or mobile money) in any currency the payout partner supports.
 * Steps: pick the currency, enter the recipient and the amount they should get, see the exact cost,
 * confirm with your wallet PIN, then follow the payout until it is delivered.
 * The money leaves the person's payout wallet (the same wallet as their card wallet), which they can top up here.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowLeftRight, Check, ChevronDown, Delete, Loader2, Search } from 'lucide-react'
import { callCustomer, CustomerError } from '../../lib/proxim-customer'
import {
  corridorNotice, describeShape, isFinalPayout, normalizeCorridors, parseQuote, payoutPhase, payoutReference, phaseText, readCorridorStatus, type CorridorState,
  type PayoutCurrency, type PayoutPhase, type PayoutQuote, type PayoutRail,
} from '../../lib/proxim-payouts'
import { nairaRampVisible } from '../../lib/naira-ramp'
import { useAppStore } from '../../store/appStore'
import { useGoBack } from '../../hooks/useGoBack'
import { FullPage, PageButton } from '../ui/FullPage'
import { Card, Err, F, GREEN, Line, RED, T3, TEXT, BLUE, errText } from '../cards/ui'
import { PinInput } from '../cards/PinInput'
import { PickerField } from '../cards/PickerField'
import { FundSheet } from '../cards/WalletSheets'
import { Setup } from '../cards/Setup'
import { Sheet } from '../cards/Sheet'
import { GlobalAccounts } from '../cards/GlobalAccounts'
import { useCustomer } from '../cards/useCustomer'
import { useWalletFunding } from '../cards/useWalletFunding'
import { UnlockDevice } from '../cards/UnlockDevice'
import { CurrencyPill, currencySymbol, groupTyped } from '../ui/CurrencyPill'
import { FlagBadge } from '../ui/FlagBadge'
import { SendingScreen } from '../ui/SendingScreen'
import { amountRuleError, recipientRuleError } from '../../lib/payout-rules'
import { needsIdentity, readIdentity, type IdentityReply } from '../../lib/identity-status'

type Stage = 'pick' | 'rail' | 'amount' | 'form' | 'review' | 'status'
const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
const newAttempt = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random().toString(36).slice(2)}`).replace(/-/g, '').padEnd(16, '0')
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del']
const SOFT = 'rgba(127,137,165,0.11)'
const press = (a: string, k: string) => {
  if (k === 'del') return a.slice(0, -1)
  const next = k === '.' ? `${a || '0'}.` : a === '0' ? k : a + k
  return /^\d{1,9}(\.\d{0,2})?$/.test(next) ? next : a
}
const POPULAR = ['USD', 'GBP', 'EUR', 'CAD', 'NGN', 'GHS', 'KES', 'AED', 'AUD']

export function SendAbroadPage({ onClose }: { onClose?: () => void } = {}) {
  const goBackView = useGoBack('send-abroad')
  const close = onClose ?? goBackView
  const { address, state, arc, error: setupError, ready, reload } = useCustomer()
  const setActiveView = useAppStore(s => s.setActiveView)
  // A payout is paid from your own wallet: the shortfall is sent to the payout wallet just before the payout, never held there in advance.
  const ensureFunded = useWalletFunding(address, arc)
  const [progress, setProgress] = useState('')
  const [list, setList] = useState<PayoutCurrency[] | null>(null)
  const [corridors, setCorridors] = useState<Record<string, CorridorState>>({})
  const [loadError, setLoadError] = useState('')
  const [balance, setBalance] = useState<number | null>(null)
  const [stage, setStage] = useState<Stage>('pick')
  const [search, setSearch] = useState('')
  const [cur, setCur] = useState<PayoutCurrency | null>(null)
  const [railKey, setRailKey] = useState('')
  const [amount, setAmount] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})
  const [narration, setNarration] = useState('')
  const [quote, setQuote] = useState<PayoutQuote | null>(null)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fundOpen, setFundOpen] = useState(false)
  /** Identity check for global accounts and payouts: null until known. */
  const [verified, setVerified] = useState<boolean | null>(null)
  const [verifyOpen, setVerifyOpen] = useState(false)
  const [reference, setReference] = useState('')
  const [phase, setPhase] = useState<PayoutPhase>('sending')
  const attempt = useRef(newAttempt())
  /** A price shown while typing. Review always asks for a fresh one. */
  const [live, setLive] = useState<{ key: string; quote: PayoutQuote } | null>(null)
  // The recipient card grows from the amount screen into the review screen.
  const card = useRef<HTMLDivElement>(null)
  const last = useRef<{ stage: Stage; rect: DOMRect | null }>({ stage: 'pick', rect: null })
  useLayoutEffect(() => {
    const el = card.current, prev = last.current
    const b = el?.getBoundingClientRect() ?? null
    last.current = { stage, rect: b }
    const a = prev.rect
    if (prev.stage === stage || !a || !el || !b || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const opts = { duration: 500, easing: 'cubic-bezier(.65,0,.35,1)' }
    el.animate([{ transform: `translateY(${a.top - b.top}px)`, height: `${a.height}px` }, { transform: 'none', height: `${b.height}px` }], opts)
    document.querySelectorAll('[data-fade]').forEach(n => n.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }], opts))
  })

  const rail: PayoutRail | undefined = cur?.rails.find(r => r.railKey === railKey) ?? cur?.rails[0]

  const refreshBalance = useCallback(() => {
    if (!address) return
    callCustomer<{ arcUsdc: number; portfolio?: { totalUsd?: number } }>(address, 'balance').then(r => setBalance(Number.isFinite(Number(r.portfolio?.totalUsd)) ? Number(r.portfolio?.totalUsd) : r.arcUsdc)).catch(() => setBalance(null))
  }, [address])

  useEffect(() => {
    if (state !== 'ready') return
    let on = true
    callCustomer(address, 'payout-corridors')
      .then(r => { if (!on) return; const l = normalizeCorridors(r); setList(l); if (!l.length) setLoadError(`We could not load the list of currencies. Please try again later. (${describeShape(r).slice(0, 180)})`) })
      .catch(e => {
        if (!on) return
        setList([])
        // A refusal of the list itself is about our payment account, not about this person's identity: say so plainly, without the partner's wording.
        setLoadError(e instanceof CustomerError && e.code === 'forbidden' ? 'Sending money abroad is not available right now. Your account is fine. Please try again later.' : errText(e))
      })
    // Whether the banking partner is taking payouts in each currency right now. A reply that cannot be read blocks nothing.
    callCustomer(address, 'payout-corridor-status').then(r => { if (on) setCorridors(readCorridorStatus(r)) }).catch(() => undefined)
    // A check that could not be read right now stays unknown (null): it never turns a verified person into "not verified".
    callCustomer<IdentityReply>(address, 'global-status')
      .then(g => { if (on) { const r = readIdentity(g); setVerified(r === 'verified' ? true : r === 'unknown' ? null : false) } })
      .catch(() => undefined)
    const t = setTimeout(refreshBalance, 0)
    return () => { on = false; clearTimeout(t) }
  }, [state, address, refreshBalance])

  // Follow the payout until it reaches a final state.
  useEffect(() => {
    if (stage !== 'status' || !reference || isFinalPayout(phase)) return
    let on = true, tries = 0
    const tick = async () => {
      tries += 1
      try {
        const r = await callCustomer(address, 'payout-status', { reference })
        if (on) setPhase(payoutPhase(r))
      } catch { /* keep trying */ }
      if (on && tries < 60) timer = setTimeout(() => { void tick() }, 5000)
    }
    let timer = setTimeout(() => { void tick() }, 3000)
    return () => { on = false; clearTimeout(timer) }
  }, [stage, reference, phase, address])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const all = (list ?? []).filter(c => !q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
    const rank = (c: PayoutCurrency) => { const i = POPULAR.indexOf(c.code); return i === -1 ? 99 : i }
    return q ? all : [...all].sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code))
  }, [list, search])

  const choose = (c: PayoutCurrency) => {
    // Naira has its own bank picker (type the account number and the name is found), so it opens there.
    if (c.code === 'NGN' && nairaRampVisible()) { setActiveView('cashout'); return }
    setCur(c); setRailKey(c.rails[0]?.railKey ?? ''); setValues({}); setQuote(null); setError(''); setSearch(''); setStage('rail')
  }
  // Rules Proxim publishes for some rails (whole shillings for KES and TZS, the Zelle range, the Alipay minimum and phone format), told on the form.
  const ruleProblem = cur && rail ? amountRuleError(cur.code, rail.railKey, Number(amount)) : ''
  const amountOk = /^\d{1,9}(\.\d{1,2})?$/.test(amount) && Number(amount) > 0 && !ruleProblem
  const missing = (rail?.fields ?? []).some(f => f.required && !values[f.key]?.trim())
  // What leaves the account: the payout and its fees, plus NAN's fee (taken first, before the payout is sent).
  const total = quote ? quote.totalDebitUsd + quote.nanFeeUsd : 0
  const short = balance !== null && quote !== null && balance < total

  const liveKey = cur && rail ? `${cur.code}|${rail.railKey}|${amount}` : ''
  useEffect(() => {
    if (stage !== 'amount' || !amountOk || !cur || !rail) return
    let on = true
    const t = setTimeout(() => {
      callCustomer(address, 'payout-quote', { railKey: rail.railKey, targetCurrency: cur.code, targetAmountMajor: amount })
        .then(r => { const q = parseQuote(r); if (on && q) setLive({ key: liveKey, quote: q }) })
        .catch(() => undefined)
    }, 700)
    return () => { on = false; clearTimeout(t) }
  }, [stage, amountOk, liveKey, address])

  useEffect(() => {
    if (stage !== 'amount' || busy || verifyOpen) return
    const onKey = (e: KeyboardEvent) => {
      const k = e.key === 'Backspace' ? 'del' : e.key
      if (KEYS.includes(k) && !e.ctrlKey && !e.metaKey) setAmount(a => press(a, k))
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [stage, busy, verifyOpen])

  const getQuote = async () => {
    if (!cur || !rail) return
    const recipientProblem = recipientRuleError(rail.railKey, values)
    if (recipientProblem) { setError(recipientProblem); return }
    setBusy(true); setError('')
    try {
      const r = await callCustomer(address, 'payout-quote', { railKey: rail.railKey, targetCurrency: cur.code, targetAmountMajor: amount })
      const q = parseQuote(r)
      if (!q) throw new Error('We could not price that payment. Check the amount and try again.')
      setQuote(q); setPin(''); attempt.current = newAttempt(); refreshBalance(); setStage('review')
    } catch (e) { fail(e) }
    setBusy(false)
  }

  const send = async () => {
    if (!cur || !rail) return
    setBusy(true); setError('')
    try {
      if (short) {
        setProgress('Adding the amount from your wallet…')
        await ensureFunded(total - (balance ?? 0), m => setProgress(m), { extra: true })
      }
      setProgress('')
      const r = await callCustomer(address, 'payout-send', {
        railKey: rail.railKey, targetCurrency: cur.code, targetAmountMajor: amount, recipientDetails: values, narration, pin, attemptId: attempt.current,
      })
      setReference(payoutReference(r)); setPhase(payoutPhase(r)); setPin(''); refreshBalance(); setStage('status')
    } catch (e) {
      // A wrong PIN never moves money, so a fresh attempt is safe. Any other failure keeps the same attempt so a retry cannot pay twice.
      if (e instanceof CustomerError && e.code === 'wrong_pin') attempt.current = newAttempt()
      setProgress('')
      fail(e)
    }
    setBusy(false)
  }

  const reset = () => { setStage('pick'); setCur(null); setAmount(''); setValues({}); setNarration(''); setQuote(null); setReference(''); setPhase('sending'); setError(''); attempt.current = newAttempt() }

  // Only the partner's own "identity check needed" answer counts, and the check is read again before anyone is asked to verify:
  // a verified person who hit some other problem keeps the form and just sees the message.
  const fail = (e: unknown) => {
    setError(errText(e))
    if (!needsIdentity(e instanceof CustomerError ? { code: e.code, message: e.message } : null)) return
    callCustomer<IdentityReply>(address, 'global-status')
      .then(g => { const r = readIdentity(g); if (r === 'none' || r === 'pending') { setVerified(false); setVerifyOpen(true) } })
      .catch(() => undefined)
  }

  const MUTED = '#525C74', LINE = '#E3E8F4'
  const page = (title: string, body: ReactNode, opts: { back?: () => void; footer?: ReactNode } = {}) => (
    <FullPage title={title} onBack={opts.back ?? close} footer={opts.footer}>{body}</FullPage>
  )

  if (state === 'loading') return page('Send abroad', <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>)
  if (state === 'off') return page('Send abroad', <div style={{ fontFamily: F, fontSize: 16, color: MUTED }}>Sending abroad is not available right now.</div>)
  if (!address) return page('Send abroad', <Err text="Sign in to send money abroad." />)
  if (state === 'locked') return page('Send abroad', <UnlockDevice onDone={reload} />)
  if (state === 'setup') return page('Send abroad', <div style={{ fontFamily: F }}>{setupError && <Err text={setupError} />}<Setup address={address} onDone={a => ready(a)} /></div>)

  const verifySheet = verifyOpen && (
    <Sheet title="Verify your identity" full onClose={() => { setVerifyOpen(false); setError('') }}>
      <GlobalAccounts address={address} onChanged={() => {
        // Only an approved check clears the banner; a check that is still under review keeps it.
        callCustomer<IdentityReply>(address, 'global-status')
          .then(g => { const r = readIdentity(g); if (r === 'verified') setVerified(true) })
          .catch(() => undefined)
      }} />
    </Sheet>
  )

  // Not verified yet: ask for the identity check first, instead of letting the person fill in a payment and then meet an error.
  if (verified === false && stage !== 'status') {
    return (
      <>
        {page('Send abroad',
          <div style={{ fontFamily: F, color: TEXT, paddingTop: 8 }}>
            <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>Verify your identity first</div>
            <div style={{ marginTop: 8, fontSize: 17, lineHeight: 1.5, color: MUTED }}>Verify once to send money abroad.</div>
          </div>,
          { footer: <PageButton onClick={() => setVerifyOpen(true)}>Verify now</PageButton> })}
        {verifySheet}
      </>
    )
  }

  const chosenTag = cur ? (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 18px 0 8px', borderRadius: 22, background: '#EEF4FF', color: '#1D4ED8', fontSize: 17, fontWeight: 700 }}>
      <FlagBadge code={cur.code} size={28} />{cur.code} · {cur.name}
    </div>
  ) : null

  const detail = (want: RegExp, skip?: RegExp) => (rail?.fields ?? [])
    .filter(f => want.test(`${f.key} ${f.label}`) && !skip?.test(`${f.key} ${f.label}`))
    .map(f => values[f.key]?.trim()).filter(Boolean)
  const who = detail(/name|holder|beneficiary/i, /bank|branch|user.?name/i).join(' ') || 'Recipient'
  const bankName = detail(/bank.?name/i)[0]
  const acct = detail(/account.?(number|no)|iban|phone|mobile|wallet|email/i, /type/i)[0]
  const where = [bankName || rail?.label, acct ? `•• ${acct.slice(-4)}` : ''].filter(Boolean).join(' ')
  const avatar = (size: number) => (
    <span aria-hidden style={{ width: size, height: size, borderRadius: size, flexShrink: 0, background: '#2563EB', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.42, fontWeight: 700, transition: 'none' }}>{who[0]?.toUpperCase()}</span>
  )

  // Step 1: always ask which currency they get. Nine popular ones fill the screen; everything else is found by search.
  if (stage === 'pick') {
    const query = search.trim()
    const grid = query ? shown.slice(0, 12) : shown.filter(c => POPULAR.includes(c.code)).slice(0, 9)
    const nameOf = (c: PayoutCurrency) => {
      if (c.name && c.name.trim().toUpperCase() !== c.code) return c.name
      try { return new Intl.DisplayNames(['en'], { type: 'currency' }).of(c.code) ?? c.code } catch { return c.code }
    }
    return page('Which currency do they get?',
      <div style={{ fontFamily: F, color: TEXT, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {/* The pill draws the fill; the field inside stays bare. */}
        <label style={{ margin: '6px 0 clamp(12px, 2.4dvh, 20px)', flexShrink: 0, height: 52, borderRadius: 26, background: '#EDF0F8', display: 'flex', alignItems: 'center', gap: 12, padding: '0 20px' }}>
          <Search size={22} color="#525C74" aria-hidden style={{ flexShrink: 0 }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search currency or code" aria-label="Search currency or code" autoComplete="off" className="nan-bare-input"
            style={{ flex: 1, minWidth: 0, height: 44, border: 'none', outline: 'none', background: 'transparent', padding: 0, fontFamily: F, fontSize: 18, color: '#0A0F24' }} />
        </label>
        {list === null && <div style={{ display: 'flex', justifyContent: 'center', padding: 30 }}><Loader2 size={20} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>}
        {loadError && <Err text={loadError} />}
        {list !== null && grid.length === 0 && !loadError && <div style={{ padding: '8px 0', fontSize: 16, color: MUTED }}>No currency matches that search.</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gridAutoRows: 'minmax(0, 1fr)', gap: 10, flex: 1, minHeight: 0, maxHeight: query ? undefined : 'min(100%, 420px)', paddingBottom: 12 }}>
          {grid.map(c => (
            <button key={c.code} type="button" onClick={() => choose(c)} aria-label={`${c.code}, ${nameOf(c)}`}
              style={{ minWidth: 0, minHeight: 0, padding: '6px 4px', borderRadius: 28, border: '1.5px solid #E6E8F7', background: 'transparent', fontFamily: F, color: TEXT, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, overflow: 'hidden' }}>
              <FlagBadge code={c.code} size={44} />
              <span style={{ fontSize: 'clamp(18px, 2.9dvh, 22px)', fontWeight: 700, letterSpacing: '-0.01em', marginTop: 2 }}>{c.code}</span>
              <span style={{ maxWidth: '100%', fontSize: 12.5, lineHeight: 1.2, color: MUTED, textAlign: 'center', padding: '0 4px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{nameOf(c)}</span>
            </button>
          ))}
        </div>
      </div>)
  }

  // Step 2: how it should arrive, for every currency. One screen, no scrolling.
  if (stage === 'rail' && cur) {
    const rails = cur.rails
    return page('Send abroad',
      <div style={{ fontFamily: F, color: TEXT, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div>{chosenTag}</div>
        <div style={{ margin: 'clamp(14px, 3dvh, 28px) 0 4px', fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>How should it arrive?</div>
        <div role="radiogroup" aria-label="How should it arrive?" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          {rails.map(r => {
            const on = r.railKey === rail?.railKey
            return (
              <button key={r.railKey} type="button" role="radio" aria-checked={on} onClick={() => { setRailKey(r.railKey); setValues({}) }}
                style={{ flex: '1 1 0', minHeight: 44, maxHeight: 68, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 0, border: 'none', borderBottom: `1px solid ${LINE}`, background: 'none', fontFamily: F, fontSize: 18, color: TEXT, textAlign: 'left', cursor: 'pointer' }}>
                <span>{r.label}</span>
                <span aria-hidden style={{ width: 28, height: 28, borderRadius: 14, boxSizing: 'border-box', flexShrink: 0, border: on ? 'none' : '2px solid #C9D1E3', background: on ? '#2563EB' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {on && <span style={{ width: 9, height: 9, borderRadius: 5, background: '#fff' }} />}
                </span>
              </button>
            )
          })}
        </div>
      </div>,
      { back: () => { setStage('pick'); setSearch('') }, footer: <PageButton disabled={!rail} onClick={() => { setError(''); setStage('form') }}>Continue</PageButton> })
  }

  // Step 4: how much they get, on a keypad, with what it costs underneath.
  if (stage === 'amount' && cur && rail) {
    const price = live?.key === liveKey && amountOk ? live.quote : null
    const box = { background: SOFT, borderRadius: 22, padding: '10px 18px', marginTop: 6 } as const
    const sym = currencySymbol(cur.code)
    const big = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, fontSize: 28, fontWeight: 700, fontVariantNumeric: 'tabular-nums' } as const
    return (
      <>
        {page('Send money',
          <div style={{ fontFamily: F, color: TEXT, flex: 1, display: 'flex', flexDirection: 'column' }}>
            <div ref={card} style={{ flexShrink: 0, overflow: 'hidden' }}>
              <button type="button" onClick={() => { setError(''); setStage('form') }} aria-label="Edit recipient" style={{ ...box, marginTop: 0, width: '100%', border: 'none', display: 'flex', alignItems: 'center', gap: 12, fontFamily: F, color: TEXT, textAlign: 'left', cursor: 'pointer' }}>
                {avatar(38)}
                <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontSize: 16 }}>{who}</b><span style={{ fontSize: 13, color: MUTED }}>{where}</span></span>
                <ChevronDown size={18} aria-hidden />
              </button>
            </div>
            <div data-fade style={box}>
              <div style={{ fontSize: 13, color: MUTED }}>You pay</div>
              <div style={big}><output>{price ? `$${fmt(price.totalDebitUsd + price.nanFeeUsd)}` : '$–'}</output><CurrencyPill code="USD" /></div>
            </div>
            <div data-fade style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 16px 0', fontSize: 13, color: MUTED }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><ArrowLeftRight size={14} aria-hidden />{price && price.transferAmountUsd > 0 ? `1 USD = ${fmt(Number(amount) / price.transferAmountUsd, 4)} ${cur.code}` : amountOk ? 'Getting the rate…' : 'Enter an amount'}</span>
              <span>{price ? `Includes $${fmt(price.transferFeeUsd + price.nanFeeUsd)} in fees` : ''}</span>
            </div>
            <div data-fade style={box}>
              <div style={{ fontSize: 13, color: MUTED }}>Recipient gets</div>
              <div style={big}><output style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{sym}{groupTyped(amount || '0')}</output><CurrencyPill code={cur.code} /></div>
            </div>
            {ruleProblem && amount && <div role="alert" style={{ marginTop: 8, fontSize: 14, color: RED }}>{ruleProblem}</div>}
            {corridorNotice(cur.code, corridors[cur.code]) && <div role="alert" style={{ marginTop: 8, fontSize: 14, color: RED }}>{corridorNotice(cur.code, corridors[cur.code])}</div>}
            {error && <div style={{ marginTop: 8 }}><Err text={error} /></div>}
            <div data-fade style={{ marginTop: 'auto', paddingTop: 10, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {KEYS.map(k => (
                <button key={k} type="button" aria-label={k === 'del' ? 'Delete' : k} onClick={() => { setError(''); setAmount(a => press(a, k)) }}
                  style={{ height: 'clamp(38px, 6.4dvh, 56px)', border: 'none', borderRadius: 20, background: SOFT, color: TEXT, fontFamily: F, fontSize: 24, fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation' }}>{k === 'del' ? <Delete size={22} aria-hidden /> : k}</button>
              ))}
            </div>
          </div>,
          { back: () => { setError(''); setStage('form') }, footer: <PageButton disabled={busy || !amountOk || !!corridorNotice(cur.code, corridors[cur.code])} onClick={() => void getQuote()}>{busy ? 'Getting the price…' : 'Review transfer →'}</PageButton> })}
        {verifySheet}
      </>
    )
  }

  // Who gets it: their account and their bank, one plain field after another.
  if (stage === 'form' && cur && rail) {
    const ACCOUNT_WORDS = /holder|routing|account|iban|sort|swift|bic|phone|mobile|email|wallet|beneficiary|recipient|id number/i
    const PLACE = /\b(city|town|state|province|region|postal|post ?code|zip)\b/i
    const SHORT = /routing|account number|sort|swift|bic|iban|city|town|state|province|region|postal|post ?code|zip|country|code$/i
    const bankish = (f: { label: string }) => PLACE.test(f.label) || (/bank|branch/i.test(f.label) && !ACCOUNT_WORDS.test(f.label))
    const accountFields = rail.fields.filter(f => !bankish(f))
    const bankFields = rail.fields.filter(bankish)
    const bare = { width: '100%', boxSizing: 'border-box', height: 22, border: 'none', outline: 'none', background: 'transparent', padding: 0, fontFamily: F, fontSize: 17, color: '#0A0F24' } as const
    // Inside "Their bank" the heading already says whose address it is, so the labels stay short enough to read.
    const short = (label: string) => {
      const t = label.replace(/^bank address\s*/i, '').replace(/^line ?1$/i, 'Street address').replace(/^line ?2$/i, 'Address line 2')
      return t ? t[0].toUpperCase() + t.slice(1) : label
    }
    const fieldBox = { background: SOFT, borderRadius: 14, padding: '5px 12px' } as const
    const fieldRow = (f: (typeof rail.fields)[number]) => (
      <div key={f.key} style={{ ...fieldBox, flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13.5, color: MUTED, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.required ? short(f.label) : `${short(f.label)} (optional)`}</div>
        {f.options
          ? <div style={{ marginTop: 3, marginBottom: 3 }}><PickerField title={f.label} placeholder="Choose" value={values[f.key] ?? ''} onChange={v => setValues(p => ({ ...p, [f.key]: v }))} options={(f.options ?? []).map(o => ({ value: o.value, label: o.label }))} /></div>
          : <input value={values[f.key] ?? ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value.slice(0, 140) }))} aria-label={f.label} autoComplete="off" className="nan-bare-input" style={bare} />}
      </div>
    )
    // Short details sit side by side (routing and account number; city, state and postal code), so the whole form stays on one screen.
    const renderGroup = (fields: typeof rail.fields) => {
      const out: ReactNode[] = []
      for (let i = 0; i < fields.length; i++) {
        const f = fields[i]
        if (SHORT.test(f.label) && !f.options) {
          const max = PLACE.test(f.label) ? 3 : 2
          const run = [f]
          while (fields[i + 1] && SHORT.test(fields[i + 1].label) && !fields[i + 1].options && run.length < max && (PLACE.test(fields[i + 1].label) === PLACE.test(f.label))) { i++; run.push(fields[i]) }
          out.push(<div key={`row-${run[0].key}`} style={{ display: 'flex', gap: 6, marginTop: 6 }}>{run.map(fieldRow)}</div>)
        } else out.push(<div key={f.key} style={{ display: 'flex', marginTop: 6 }}>{fieldRow(f)}</div>)
      }
      return out
    }
    const head = (t: string) => <div style={{ margin: '8px 0 0', fontSize: 16, fontWeight: 700, letterSpacing: '-0.02em' }}>{t}</div>
    const noteRow = (
      <div style={{ ...fieldBox, marginTop: 6 }}>
        <div style={{ fontSize: 13.5, color: MUTED }}>Note (optional)</div>
        <input value={narration} onChange={e => setNarration(e.target.value.slice(0, 80))} aria-label="Note" autoComplete="off" className="nan-bare-input" style={bare} />
      </div>
    )
    return (
      <>
        {page('Send money',
          <div style={{ fontFamily: F, color: TEXT, paddingBottom: 4 }}>
            <div style={{ ...fieldBox, display: 'flex', alignItems: 'center', gap: 12, padding: '6px 12px' }}>
              <FlagBadge code={cur.code} size={38} />
              <span><b style={{ display: 'block', fontSize: 16 }}>{cur.code} · {cur.name}</b><span style={{ fontSize: 13, color: MUTED }}>by {rail.label}</span></span>
            </div>
            {rail.fields.length === 0 && <div style={{ marginTop: 16, fontSize: 16, color: MUTED }}>The partner needs no extra details for this currency.</div>}
            {accountFields.length > 0 && <>{head(bankFields.length ? 'Their account' : 'Their details')}{renderGroup(accountFields)}</>}
            {bankFields.length > 0 && <>{head('Their bank')}{renderGroup(bankFields)}</>}
            {noteRow}
            {error && <div style={{ marginTop: 14 }}><Err text={error} /></div>}
          </div>,
          { back: () => { setStage('rail'); setError('') }, footer: <PageButton disabled={missing} onClick={() => { const problem = recipientRuleError(rail.railKey, values); setError(problem ?? ''); if (!problem) setStage('amount') }}>{missing ? 'Fill in their details' : 'Continue →'}</PageButton> })}
        {verifySheet}
      </>
    )
  }

  if (stage === 'review' && cur && quote) {
    return (
      <>
        {page('Review transfer',
          <div style={{ fontFamily: F, color: TEXT, paddingBottom: 4 }}>
            <div ref={card} style={{ background: SOFT, borderRadius: 20, padding: '10px 14px', marginBottom: 8, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', overflow: 'hidden' }}>
              {avatar(40)}
              <div style={{ marginTop: 4, fontSize: 13 }}>{who} receives</div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, fontSize: 28, fontWeight: 700, letterSpacing: '-0.03em' }}><FlagBadge code={cur.code} size={30} />{cur.code} {fmt(Number(amount))}</div>
              <div style={{ fontSize: 13, color: MUTED }}>{where}</div>
            </div>
            <div data-fade>
            <Card style={{ padding: '2px 14px', marginBottom: 8 }}>
              <Line k="Amount" v={`$${fmt(quote.transferAmountUsd)}`} />
              <Line k="Transfer fee" v={`$${fmt(quote.transferFeeUsd)}`} />
              {quote.nanFeeUsd > 0 ? <Line k="Nαn fee (3%)" v={`$${fmt(quote.nanFeeUsd)}`} /> : null}
              <Line k="You pay" v={`$${fmt(total)}`} />
              {/* The exchange rate alone: what the recipient gets for the amount, before any fee. */}
              {quote.transferAmountUsd > 0 && Number(amount) > 0 ? <Line k="Rate" v={`1 USD = ${fmt(Number(amount) / quote.transferAmountUsd, 4)} ${cur.code}`} /> : null}
              <Line k="Available to send" v={balance === null ? '-' : `$${fmt(balance)}`} />
            </Card>
            </div>
            {(short || quote.transferFeeUsd > quote.transferAmountUsd * 0.1) && (
              <div style={{ marginBottom: 8, fontSize: 13, lineHeight: 1.4, color: MUTED }}>
                {short ? `$${fmt(total - (balance ?? 0))} comes from your wallet when you send. ` : ''}
                {quote.transferFeeUsd > quote.transferAmountUsd * 0.1 ? 'This route has a fixed fee, so small amounts cost more.' : ''}
              </div>
            )}
            <PinInput value={pin} onChange={setPin} label="Payments PIN" />
            {error && <Err text={error} />}
            {busy && <SendingScreen detail={`${cur.code} ${fmt(Number(amount))}`} note={progress} />}
          </div>,
          { back: () => { setStage('amount'); setError('') }, footer: <PageButton disabled={busy || !/^\d{4,6}$/.test(pin)} onClick={() => void send()}>{busy ? (progress || 'Sending…') : `Send ${cur.code} ${fmt(Number(amount))}`}</PageButton> })}
        {verifySheet}
      </>
    )
  }

  if (stage === 'status' && cur) {
    return page('Payment',
      <div style={{ fontFamily: F, color: TEXT, textAlign: 'center', paddingTop: 'min(40px, 5dvh)' }}>
        <div style={{ width: 64, height: 64, borderRadius: 32, margin: '0 auto 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: phase === 'done' ? 'rgba(16,185,129,0.12)' : phase === 'failed' || phase === 'refunded' ? 'rgba(239,68,68,0.12)' : 'rgba(37,99,235,0.12)' }}>
          {phase === 'done' ? <Check size={30} color={GREEN} /> : phase === 'failed' || phase === 'refunded' || phase === 'cancelled' ? <AlertTriangle size={28} color={RED} /> : <Loader2 size={28} color={BLUE} style={{ animation: 'spin 1s linear infinite' }} />}
        </div>
        <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: '-0.03em' }}>{cur.code} {fmt(Number(amount))}</div>
        <div style={{ marginTop: 6, fontSize: 17, color: MUTED }}>{phaseText[phase]}</div>
        {reference && <div style={{ marginTop: 24, textAlign: 'left' }}><Line k="Reference" v={reference} mono copy /></div>}
      </div>,
      { footer: <PageButton onClick={reset}>{isFinalPayout(phase) ? 'Send another' : 'Send another payment'}</PageButton> })
  }

  return (
    <>
      {page('Send abroad', <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>)}
      {fundOpen && (
        <Sheet title="Add USDC to payout wallet" full onClose={() => setFundOpen(false)}>
          <FundSheet arc={arc} onDone={() => { setFundOpen(false); setTimeout(refreshBalance, 4000) }} />
        </Sheet>
      )}
    </>
  )
}
