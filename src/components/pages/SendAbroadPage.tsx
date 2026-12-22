/**
 * SendAbroadPage - pay a bank account (or mobile money) in any currency the payout partner supports.
 * Steps: pick the currency, enter the recipient and the amount they should get, see the exact cost,
 * confirm with your wallet PIN, then follow the payout until it is delivered.
 * The money leaves the person's payout wallet (the same wallet as their card wallet), which they can top up here.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, ChevronRight, Loader2, Search } from 'lucide-react'
import { callCustomer, CustomerError } from '../../lib/proxim-customer'
import {
  describeShape, isFinalPayout, normalizeCorridors, parseQuote, payoutPhase, payoutReference, phaseText,
  type PayoutCurrency, type PayoutPhase, type PayoutQuote, type PayoutRail,
} from '../../lib/proxim-payouts'
import { currencyFlag } from '../../lib/display-currency'
import { nairaRampVisible } from '../../lib/naira-ramp'
import { useAppStore } from '../../store/appStore'
import { Btn, Card, Err, F, GREEN, Line, RED, T2, T3, TEXT, BLUE, BDR, errText, field, label } from '../cards/ui'
import { PinInput } from '../cards/PinInput'
import { PickerField } from '../cards/PickerField'
import { FundSheet } from '../cards/WalletSheets'
import { Setup } from '../cards/Setup'
import { Sheet } from '../cards/Sheet'
import { GlobalAccounts } from '../cards/GlobalAccounts'
import { useCustomer } from '../cards/useCustomer'
import { AccountSwitch } from '../cards/AccountSwitch'

type Stage = 'pick' | 'form' | 'review' | 'status'
const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
const newAttempt = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random().toString(36).slice(2)}`).replace(/-/g, '').padEnd(16, '0')
const POPULAR = ['USD', 'GBP', 'EUR', 'CAD', 'NGN', 'GHS', 'KES', 'AED']

export function SendAbroadPage() {
  const { address, kind, setKind, state, arc, error: setupError, ready } = useCustomer()
  const setActiveView = useAppStore(s => s.setActiveView)
  const [list, setList] = useState<PayoutCurrency[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [test, setTest] = useState(false)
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

  const rail: PayoutRail | undefined = cur?.rails.find(r => r.railKey === railKey) ?? cur?.rails[0]

  const refreshBalance = useCallback(() => {
    if (!address) return
    callCustomer<{ arcUsdc: number }>(address, 'balance').then(r => setBalance(r.arcUsdc)).catch(() => setBalance(null))
  }, [address])

  useEffect(() => {
    if (state !== 'ready') return
    let on = true
    callCustomer(address, 'payout-corridors')
      .then(r => { if (!on) return; const l = normalizeCorridors(r); setList(l); if (!l.length) setLoadError(`We could not load the list of currencies. Please try again later. (${describeShape(r).slice(0, 180)})`) })
      .catch(e => { if (on) { setList([]); setLoadError(errText(e)) } })
    callCustomer<{ kyc?: { status?: string }; accounts?: unknown[] }>(address, 'global-status')
      .then(g => { if (on) setVerified(/approved|verified|active/i.test(String(g.kyc?.status ?? '')) || (g.accounts ?? []).length > 0) })
      .catch(() => undefined)
    callCustomer<{ environment?: string }>(address, 'me').then(me => { if (on) setTest(me.environment === 'test') }).catch(() => undefined)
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
    setCur(c); setRailKey(c.rails[0]?.railKey ?? ''); setValues({}); setQuote(null); setError(''); setStage('form')
  }
  const amountOk = /^\d{1,9}(\.\d{1,2})?$/.test(amount) && Number(amount) > 0
  const missing = (rail?.fields ?? []).some(f => f.required && !values[f.key]?.trim())
  const total = quote?.totalDebitUsd ?? 0
  // In test mode nothing real moves, so an empty test wallet must not block a trial payment.
  const short = !test && balance !== null && quote !== null && balance < total

  const getQuote = async () => {
    if (!cur || !rail) return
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
      const r = await callCustomer(address, 'payout-send', {
        railKey: rail.railKey, targetCurrency: cur.code, targetAmountMajor: amount, recipientDetails: values, narration, pin, attemptId: attempt.current,
      })
      setReference(payoutReference(r)); setPhase(payoutPhase(r)); setPin(''); refreshBalance(); setStage('status')
    } catch (e) {
      // A wrong PIN never moves money, so a fresh attempt is safe. Any other failure keeps the same attempt so a retry cannot pay twice.
      if (e instanceof CustomerError && e.code === 'wrong_pin') attempt.current = newAttempt()
      fail(e)
    }
    setBusy(false)
  }

  const reset = () => { setStage('pick'); setCur(null); setAmount(''); setValues({}); setNarration(''); setQuote(null); setReference(''); setPhase('sending'); setError(''); attempt.current = newAttempt() }

  const needsVerify = (e: unknown) => /kyc|verif|compliance/i.test(`${e instanceof CustomerError ? e.code ?? '' : ''} ${e instanceof Error ? e.message : ''}`)
  const fail = (e: unknown) => { setError(errText(e)); if (needsVerify(e)) { setVerified(false); setVerifyOpen(true) } }

  const link = (text: string, onClick: () => void) => (
    <button onClick={onClick} style={{ border: 'none', background: 'none', padding: '8px 0', fontFamily: F, fontSize: 14, fontWeight: 600, color: BLUE, cursor: 'pointer' }}>{text}</button>
  )

  if (state === 'loading') return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>
  if (state === 'off') return <div style={{ fontFamily: F, fontSize: 14, color: T2 }}>Sending abroad is launching soon.</div>
  if (!address) return <Err text="Sign in to send money abroad." />
  if (state === 'locked') return <Err text="This wallet was set up on another device. Open this page there." />
  if (state === 'setup') return <div style={{ fontFamily: F }}>{setupError && <Err text={setupError} />}<Setup address={address} onDone={a => ready(a)} /></div>
  if (state === 'business-setup') return <div style={{ fontFamily: F }}><AccountSwitch kind={kind} onChange={setKind} /><Setup address={address} kind="business" onDone={a => ready(a)} /></div>

  return (
    <div style={{ fontFamily: F, color: TEXT }}>
      <AccountSwitch kind={kind} onChange={setKind} />
      {test && (
        <div role="status" style={{ marginBottom: 12, padding: '10px 12px', borderRadius: 12, background: 'rgba(245,158,11,0.12)', color: T2, fontSize: 13, lineHeight: 1.45 }}>
          Test mode: payments here are simulated. No real money moves.
        </div>
      )}
      {verified === false && stage !== 'status' && (
        <div role="status" style={{ marginBottom: 12, padding: '12px 14px', borderRadius: 14, background: 'rgba(22,119,255,0.08)', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.4, color: T2 }}>Verify your identity once to send money abroad.</span>
          <button onClick={() => setVerifyOpen(true)} style={{ height: 36, padding: '0 14px', borderRadius: 18, border: 'none', background: BLUE, color: '#fff', fontFamily: F, fontSize: 13, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}>Verify now</button>
        </div>
      )}
      {stage === 'pick' && (
        <>
          <div style={{ fontSize: 14, color: T2, marginBottom: 12 }}>Choose the currency your recipient should get.</div>
          <div style={{ position: 'relative', marginBottom: 10 }}>
            <Search size={16} color={T3} style={{ position: 'absolute', left: 14, top: 15 }} />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search currency" aria-label="Search currency" style={{ ...field, paddingLeft: 40, marginBottom: 0 }} />
          </div>
          {list === null && <div style={{ display: 'flex', justifyContent: 'center', padding: 30 }}><Loader2 size={20} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>}
          {loadError && <Err text={loadError} />}
          {list !== null && list.length > 0 && (
            <div style={{ background: 'var(--nan-surface)', border: `1px solid ${BDR}`, borderRadius: 18, overflow: 'hidden' }}>
              {shown.length === 0 && <div style={{ padding: 16, fontSize: 14, color: T2 }}>No currency matches that search.</div>}
              {shown.map((c, i) => (
                <button key={c.code} onClick={() => choose(c)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, padding: '10px 16px', border: 'none', borderTop: i ? `1px solid ${BDR}` : 'none', background: 'none', textAlign: 'left', fontFamily: F, color: TEXT, cursor: 'pointer' }}>
                  <span style={{ fontSize: 24, width: 32, textAlign: 'center' }}>{currencyFlag(c.code)}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{c.code}</span>
                    <span style={{ display: 'block', fontSize: 13, color: T2 }}>{c.name}</span>
                  </span>
                  <ChevronRight size={16} color={T3} />
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {stage === 'form' && cur && rail && (
        <>
          <Card>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 24 }}>{currencyFlag(cur.code)}</span>
              <span style={{ flex: 1, fontSize: 15, fontWeight: 700 }}>{cur.code} · {cur.name}</span>
              {link('Change', () => { setStage('pick'); setError('') })}
            </div>
            {cur.rails.length > 1 && (
              <div style={{ marginTop: 8 }}>
                <div style={label}>How it is paid</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {cur.rails.map(r => (
                    <button key={r.railKey} onClick={() => { setRailKey(r.railKey); setValues({}) }} aria-pressed={rail.railKey === r.railKey}
                      style={{ minHeight: 38, padding: '0 14px', borderRadius: 12, fontFamily: F, fontSize: 13, fontWeight: 600, cursor: 'pointer', border: `1px solid ${rail.railKey === r.railKey ? BLUE : BDR}`, background: rail.railKey === r.railKey ? 'rgba(22,119,255,0.10)' : 'transparent', color: rail.railKey === r.railKey ? BLUE : T2 }}>{r.label}</button>
                  ))}
                </div>
              </div>
            )}
          </Card>

          <Card>
            <div style={label}>Recipient gets ({cur.code})</div>
            <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, '').slice(0, 12))} inputMode="decimal" placeholder="0.00" aria-label={`Amount in ${cur.code}`} style={{ ...field, fontSize: 22, fontWeight: 700 }} />
            <div style={label}>Recipient details</div>
            {rail.fields.length === 0 && <div style={{ fontSize: 13, color: T2, marginBottom: 10 }}>The partner needs no extra details for this currency.</div>}
            {rail.fields.map(f => f.options ? (
              <div key={f.key} style={{ marginBottom: 10 }}><PickerField title={f.label} placeholder={f.label} value={values[f.key] ?? ''} onChange={v => setValues(p => ({ ...p, [f.key]: v }))} options={(f.options ?? []).map(o => ({ value: o.value, label: o.label }))} /></div>
            ) : (
              <input key={f.key} value={values[f.key] ?? ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value.slice(0, 140) }))} placeholder={f.required ? f.label : `${f.label} (optional)`} aria-label={f.label} autoComplete="off" style={field} />
            ))}
            <input value={narration} onChange={e => setNarration(e.target.value.slice(0, 80))} placeholder="Note (optional)" aria-label="Note" style={field} />
          </Card>

          {error && <Err text={error} />}
          <Btn onClick={() => void getQuote()} disabled={busy || !amountOk || missing}>{busy ? 'Getting the price…' : 'See the cost'}</Btn>
        </>
      )}

      {stage === 'review' && cur && quote && (
        <>
          <Card>
            <div style={{ textAlign: 'center', padding: '4px 0 12px' }}>
              <div style={{ fontSize: 13, color: T2 }}>Recipient gets</div>
              <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.03em' }}>{currencyFlag(cur.code)} {cur.code} {fmt(Number(amount))}</div>
            </div>
            <Line k="Sent to" v={Object.values(values).filter(Boolean).slice(0, 2).join(' · ')} />
            <Line k="Amount" v={`$${fmt(quote.transferAmountUsd)}`} />
            <Line k="Fee" v={`$${fmt(quote.transferFeeUsd)}`} />
            <Line k="You pay" v={`$${fmt(quote.totalDebitUsd)}`} />
            {quote.effectiveRate ? <Line k="Rate" v={`1 USD = ${fmt(1 / quote.effectiveRate, 4)} ${cur.code}`} /> : null}
            <Line k="Payout wallet balance" v={balance === null ? '-' : `$${fmt(balance)}`} />
          </Card>

          {short && (
            <Card>
              <div style={{ fontSize: 14, color: T2, marginBottom: 10 }}>Your payout wallet needs ${fmt(total - (balance ?? 0))} more for this payment.</div>
              <Btn ghost onClick={() => setFundOpen(true)}>Add USDC to payout wallet</Btn>
            </Card>
          )}

          <PinInput value={pin} onChange={setPin} label="Payments PIN" />
          {error && <Err text={error} />}
          <Btn onClick={() => void send()} disabled={busy || short || !/^\d{6}$/.test(pin)}>{busy ? 'Sending…' : `Send ${cur.code} ${fmt(Number(amount))}`}</Btn>
          <div style={{ textAlign: 'center' }}>{link('Edit details', () => { setStage('form'); setError('') })}</div>
        </>
      )}

      {stage === 'status' && cur && (
        <Card>
          <div style={{ textAlign: 'center', padding: '8px 0 12px' }}>
            <div style={{ width: 56, height: 56, borderRadius: 28, margin: '0 auto 12px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: phase === 'done' ? 'rgba(16,185,129,0.12)' : phase === 'failed' || phase === 'refunded' ? 'rgba(239,68,68,0.12)' : 'rgba(22,119,255,0.12)' }}>
              {phase === 'done' ? <Check size={28} color={GREEN} /> : phase === 'failed' || phase === 'refunded' ? <AlertTriangle size={26} color={RED} /> : <Loader2 size={26} color={BLUE} style={{ animation: 'spin 1s linear infinite' }} />}
            </div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{cur.code} {fmt(Number(amount))}</div>
            <div style={{ fontSize: 14, color: T2, marginTop: 4 }}>{phaseText[phase]}</div>
          </div>
          {reference && <Line k="Reference" v={reference} mono copy />}
          <div style={{ marginTop: 12 }}><Btn onClick={reset}>{isFinalPayout(phase) ? 'Send another' : 'Send another payment'}</Btn></div>
        </Card>
      )}

      {verifyOpen && (
        <Sheet title="Verify your identity" onClose={() => { setVerifyOpen(false); setError('') }}>
          <GlobalAccounts address={address} onChanged={() => {
            // Only an approved check clears the banner; a check that is still under review keeps it.
            callCustomer<{ kyc?: { status?: string }; accounts?: unknown[] }>(address, 'global-status')
              .then(g => setVerified(/approved|verified|active/i.test(String(g.kyc?.status ?? '')) || (g.accounts ?? []).length > 0))
              .catch(() => undefined)
          }} />
        </Sheet>
      )}

      {fundOpen && (
        <Sheet title="Add USDC to payout wallet" onClose={() => setFundOpen(false)}>
          <FundSheet arc={arc} test={test} onDone={() => { setFundOpen(false); setTimeout(refreshBalance, 4000) }} />
        </Sheet>
      )}
    </div>
  )
}
