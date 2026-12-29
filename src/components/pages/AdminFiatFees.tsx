/**
 * AdminFiatFees - the Fees tab section for fiat, cards and international payments:
 * the rate for each, and what Nαn has collected today, over 7 days and over 30 days.
 */
import { useEffect, useState } from 'react'
import { adminFetch } from '../../lib/admin-api'
import { ALL_KINDS, FEE_CATEGORIES, FEE_GROUPS } from './admin-fees/categories'
import { FeeCategoryCard, PERIODS, money, sumTotals } from './admin-fees/FeeCategoryCard'

interface Totals { today: number; d7: number; d30: number; d90: number; d365: number; count30: number; count365: number; countToday?: number; daily?: number[] }
interface FeeEvent { at: number; kind: string; micro: number; ref?: string; ngn?: number; waived?: boolean; note?: string }
interface Row { id: string; group: string; label: string; rate: string; how: string }
interface Earnings { partnerSlow?: boolean; partnerFees?: { earnedUsd: number; withdrawnUsd: number; waitingUsd: number; withdrawableUsd: number }; otherUsd?: number | null; feeWallet: string; feeWalletUsdc: number | null; partnerUsdc: number | null; partnerHeld: Record<string, number>; canWithdraw: boolean; partnerId?: number | null; autoSweep?: boolean }
interface Billing { accounts: number; rows: Array<{ currency: string; accounts: number; proximUsd: number; nanUsd: number }>; proximUsd: number; nanUsd: number; recent: Array<{ at: string; text: string; amount: number }> }
interface Wallets { acctBilling?: Billing; earnings?: Earnings }
interface Data { ngnPerUsd?: number | null; totals: Record<string, Totals>; log?: FeeEvent[]; schedule: Row[]; markupRefusedToday: number; proximOwn: string }
type Range = 'today' | 'd7' | 'd30' | 'd90' | 'd365'
const RANGES = PERIODS

/** Naira: whole naira for bigger amounts, two decimals for small ones. */
const ngnText = (n: number) => `₦${n >= 100 ? Math.round(n).toLocaleString('en') : n.toFixed(2)}`

const S = 'var(--nan-surface)'
const B = 'var(--nan-bdr)'
/** Small fees matter (a ₦1,000 payout earns under half a cent), so they keep their digits instead of rounding to $0.00. */
const usd = (n: number) => `$${n === 0 ? '0.00' : n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n >= 0.01 ? n.toFixed(3) : n.toFixed(4)}`

export type FeesView = 'summary' | 'withdraw' | 'details'

/** `view` picks what is shown: the numbers, the withdraw controls, or the rates and history. `onTotal` reports the fiat, card and international total for the page above. */
export function AdminFiatFees({ view, onTotal }: { view: FeesView; onTotal?: (usd: number) => void }) {
  const [d, setD] = useState<Data | null>(null)
  const [w, setW] = useState<Wallets | null>(null)
  const [wErr, setWErr] = useState('')
  const [err, setErr] = useState('')
  const [range, setRange] = useState<Range>('today')
  const [showAll, setShowAll] = useState(false)
  const [openCat, setOpenCat] = useState<string | null>(null)
  const [catFilter, setCatFilter] = useState('all')
  const [amount, setAmount] = useState('')
  const [pin, setPin] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [cpin, setCpin] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  /** Asks for a page of numbers, and gives up with a clear message after 25 seconds instead of showing "Loading…" forever. */
  const fetchJson = async <T,>(url: string, fail: string): Promise<(T & { success?: boolean; error?: string }) | { success: false; error: string }> => {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), 25_000)
    try { return await (await adminFetch(url, { signal: ctl.signal })).json() as T & { success?: boolean; error?: string } } catch { return { success: false, error: fail } } finally { clearTimeout(timer) }
  }
  const load = () => fetchJson<Data>('/api/admin/fees', 'The fees did not load. Tap Try again.').then(j => { if (j.success === false) setErr(j.error ?? 'Could not load the fees.'); else setD(j) })
  const loadWallets = () => fetchJson<Wallets>('/api/admin/fees/wallets', 'The balances did not load. Tap Try again.').then(j => { if (j.success === false) setWErr(j.error ?? 'Could not load the balances.'); else setW(j) })
  useEffect(() => { void load() }, [])
  // The fee totals refresh by themselves while this tab is open, so a new fee shows within seconds without a manual refresh.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') void load() }, 20_000)
    return () => clearInterval(t)
  }, [])
  // The balances are slower to read, so they load only when the withdraw or details view is opened.
  // eslint-disable-next-line react/set-state-in-effect
  useEffect(() => { if (view !== 'summary' && !w && !wErr) void loadWallets() }, [view, w, wErr])
  useEffect(() => { if (d && onTotal) onTotal(ALL_KINDS.reduce((a, k) => a + (d.totals?.[k]?.d365 ?? 0), 0)) }, [d, onTotal])

  type Reply = { success?: boolean; error?: string; counted?: number; checked?: number; amountUsdc?: number }
  const post = async (path: string, body: Record<string, unknown>): Promise<Reply> => {
    setBusy(true); setNote(null)
    try {
      const r = await adminFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      return await r.json() as Reply
    } catch { return { success: false, error: 'Could not reach the server.' } } finally { setBusy(false) }
  }
  const withdraw = async () => {
    const j = await post('/api/admin/fees/withdraw', { amountUsdc: Number(amount), pin })
    setPin('')
    if (j.success) { setNote({ ok: true, text: `Sent ${usd(Number(j.amountUsdc ?? amount))} USDC to the fee wallet. It can take a minute to arrive.` }); setAmount(''); void load(); void loadWallets() } else setNote({ ok: false, text: j.error ?? 'The withdrawal did not go through.' })
  }
  const saveOwnerId = async () => {
    const j = await post('/api/admin/fees/owner-id', { userId: ownerId })
    if (j.success) { setNote({ ok: true, text: 'Saved. You can now withdraw.' }); setOwnerId(''); void load(); void loadWallets() } else setNote({ ok: false, text: j.error ?? 'Could not save that id.' })
  }
  const convertHeld = async () => {
    const j = await post('/api/admin/fees/convert', { pin: cpin }) as Reply & { converted?: string[]; problems?: string[] }
    setCpin('')
    if (j.success) { setNote({ ok: true, text: `Converted to USDC: ${(j.converted ?? []).join(', ') || 'nothing'}.${(j.problems ?? []).length ? ` Not converted: ${(j.problems ?? []).join(' | ')}` : ''} It can take a minute to show.` }); void load(); void loadWallets() } else setNote({ ok: false, text: j.error ?? 'The conversion did not go through.' })
  }
  const backfill = async () => {
    const j = await post('/api/admin/fees/backfill', {})
    if (j.success) { setNote({ ok: true, text: `Counted ${j.counted ?? 0} past naira order(s) (${j.checked ?? 0} paid orders checked).` }); void load() } else setNote({ ok: false, text: j.error ?? 'Could not count past orders.' })
  }

  const sum = (k: Range) => ALL_KINDS.reduce((a, kind) => a + (d?.totals?.[kind]?.[k] ?? 0), 0)
  const label = (kind: string) => FEE_CATEGORIES.find(c => c.kinds.includes(kind))?.label ?? kind
  const allEvents = d?.log ?? []
  const events = catFilter === 'all' ? allEvents : allEvents.filter(e => FEE_CATEGORIES.find(c => c.id === catFilter)?.kinds.includes(e.kind))
  const rate = d?.ngnPerUsd ?? 0
  /** A fee in dollars and in naira (at today's rate, or the exact naira when the fee was charged in naira). */
  const both = (dollars: number, ngn?: number) => { const n = ngn ?? (rate > 0 ? dollars * rate : 0); return { usd: usd(dollars), ngn: n > 0 ? ngnText(n) : '' } }
  const groups = d ? [...new Set(d.schedule.map(r => r.group))] : []

  return (
    <div style={{ marginBottom: 28 }}>
      <div style={{ fontSize: 15, fontWeight: 600, letterSpacing: '-0.02em', marginBottom: 4 }}>{view === 'summary' ? 'Fiat, card and international fees' : view === 'withdraw' ? 'Withdraw your fees' : 'Rates, history and billing'}</div>
      <div style={{ fontSize: 12, color: 'var(--nan-text2)', marginBottom: 14, lineHeight: 1.5 }}>
        {view === 'summary' ? 'What Nαn has earned on naira, other currencies, cards and international payouts.' : view === 'withdraw' ? 'Fees are kept apart from any other money the partner account holds. Only fees can be withdrawn.' : 'The rate for each fee, every fee as it was taken, and what the partner bills each month.'}
      </div>
      {err && <div style={{ color: '#ef4444', fontSize: 13, marginBottom: 12 }}>{err} <button onClick={() => { setErr(''); void load() }} style={{ border: 'none', background: 'none', color: 'var(--nan-blue)', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>Try again</button></div>}
      {!d && !err && <div style={{ fontSize: 13, color: 'var(--nan-text2)' }}>Loading…</div>}
      {d && (
        <>
          {view === 'summary' && (
            <>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginBottom: 12, scrollbarWidth: 'none' }}>
            {RANGES.map(([id, text]) => (
              <button key={id} onClick={() => setRange(id)} style={{ flexShrink: 0, minHeight: 36, padding: '0 14px', borderRadius: 18, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: `1px solid ${range === id ? 'var(--nan-blue)' : B}`, background: range === id ? 'var(--nan-blue)' : S, color: range === id ? '#fff' : 'var(--nan-text2)', fontFamily: 'inherit' }}>{text}</button>
            ))}
          </div>
          <div style={{ background: S, border: `1px solid ${B}`, borderRadius: 16, padding: '16px 18px', marginBottom: 18 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>Fiat, card and account fees · {RANGES.find(r => r[0] === range)?.[1]}</div>
            <div style={{ fontSize: 28, fontWeight: 600, color: 'var(--nan-blue)', letterSpacing: '-0.03em', fontVariantNumeric: 'tabular-nums' }}>{usd(sum(range))}</div>
            {rate > 0 && <div style={{ fontSize: 14, fontWeight: 600, marginTop: 2 }}>{ngnText(sum(range) * rate)} <span style={{ fontSize: 11, color: 'var(--nan-text2)', fontWeight: 500 }}>at ₦{Math.round(rate).toLocaleString('en')} per $1</span></div>}
            <div style={{ fontSize: 11, color: 'var(--nan-text2)', marginTop: 8, lineHeight: 1.5 }}>Each fee below is counted on its own. Tap one to see its rate, where the money lands and its latest fees.</div>
          </div>

          {FEE_GROUPS.map(g => {
            const cats = FEE_CATEGORIES.filter(c => c.group === g).filter(c => !c.hideWhenEmpty || sumTotals(c.kinds.map(k => d.totals?.[k])).count365 > 0)
            if (!cats.length) return null
            const groupTotal = sumTotals(cats.flatMap(c => c.kinds.map(k => d.totals?.[k])))
            return (
              <div key={g} style={{ marginBottom: 18 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '0 4px 8px' }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>{g}</div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--nan-text2)', fontVariantNumeric: 'tabular-nums' }}>{money(groupTotal[range])}</div>
                </div>
                {cats.map(c => {
                  const row = d.schedule.find(r => r.id === c.scheduleId)
                  return (
                    <FeeCategoryCard key={c.id} cat={c} totals={sumTotals(c.kinds.map(k => d.totals?.[k]))} period={range} rate={rate}
                      events={allEvents.filter(e => c.kinds.includes(e.kind))} rateText={row?.rate} how={row?.how}
                      open={openCat === c.id} onToggle={() => setOpenCat(openCat === c.id ? null : c.id)} />
                  )
                })}
              </div>
            )
          })}
            </>
          )}
          {view === 'withdraw' && (
            <>
              {wErr && <div style={{ color: '#ef4444', fontSize: 13, marginBottom: 12 }}>{wErr} <button onClick={() => { setWErr(''); void loadWallets() }} style={{ border: 'none', background: 'none', color: 'var(--nan-blue)', fontWeight: 600, cursor: 'pointer', fontSize: 13 }}>Try again</button></div>}
              {!w && !wErr && <div style={{ fontSize: 13, color: 'var(--nan-text2)', marginBottom: 12 }}>Loading balances…</div>}
          {w?.earnings?.partnerSlow && (
            <div style={{ fontSize: 12, color: '#B45309', marginBottom: 10, lineHeight: 1.5 }}>The partner account was slow to answer, so its balance is unknown right now (it is not zero). <button onClick={() => { setW(null); setWErr(''); void loadWallets() }} style={{ border: 'none', background: 'none', color: 'var(--nan-blue)', fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Refresh</button></div>
          )}
          {w?.earnings && (
            <div style={{ background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '16px', marginBottom: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>Your fees · withdraw</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, marginBottom: 6 }}>
                <div><div style={{ fontWeight: 600 }}>Fees waiting at the partner</div><div style={{ fontSize: 11, color: 'var(--nan-text2)' }}>Naira, international and account fees. Withdrawn so far {usd(w?.earnings.partnerFees?.withdrawnUsd ?? 0)}. An estimate from the fee tally.</div></div>
                <div style={{ fontWeight: 600, textAlign: 'right', flexShrink: 0 }}>{usd(w?.earnings.partnerFees?.waitingUsd ?? 0)}{rate > 0 && (w?.earnings.partnerFees?.waitingUsd ?? 0) > 0 ? <div style={{ fontSize: 11, color: 'var(--nan-text2)', fontWeight: 500 }}>{ngnText((w?.earnings.partnerFees?.waitingUsd ?? 0) * rate)}</div> : null}</div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, padding: '8px 0', borderTop: `1px solid ${B}` }}>
                <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600 }}>Fee wallet (Arc)</div><div style={{ fontSize: 11, color: 'var(--nan-text2)', fontFamily: 'var(--nan-mono)', wordBreak: 'break-all' }}>{w?.earnings.feeWallet}</div><div style={{ fontSize: 11, color: 'var(--nan-text2)' }}>Card and buy-USDC fees are paid here</div></div>
                <div style={{ fontWeight: 600, textAlign: 'right', flexShrink: 0 }}>{w?.earnings.feeWalletUsdc === null ? 'Unavailable' : `${usd(w?.earnings.feeWalletUsdc)} USDC`}</div>
              </div>
              {!w?.earnings.canWithdraw && (
                <div style={{ borderTop: `1px solid ${B}`, paddingTop: 12, marginBottom: 8 }}>
                  <div style={{ fontSize: 12, color: 'var(--nan-text2)', marginBottom: 8, lineHeight: 1.5 }}>Proxim did not say which account owns this key, so withdrawing is off. Type that account's Proxim user id (the Proxim tab, Test key, shows the ids Proxim names) and save it.</div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input inputMode="numeric" placeholder="Partner account user id" value={ownerId} onChange={e => setOwnerId(e.target.value.replace(/[^\d.-]/g, ''))} style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: `1px solid ${B}`, background: 'var(--nan-surface2)', color: 'var(--nan-text)', padding: '0 12px', fontSize: 14 }} />
                    <button disabled={busy || !ownerId} onClick={() => { void saveOwnerId() }} style={{ minHeight: 42, padding: '0 14px', borderRadius: 12, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Save</button>
                  </div>
                </div>
              )}
              {w?.earnings.canWithdraw && Object.entries(w?.earnings.partnerHeld ?? {}).some(([, v]) => v > 0) && (
                <div style={{ borderTop: `1px solid ${B}`, paddingTop: 12, marginBottom: 12 }}>
                  <div style={{ fontSize: 12, color: 'var(--nan-text2)', marginBottom: 8, lineHeight: 1.5 }}>Naira (and other money) the partner holds for you is converted to USDC first, then withdrawn to the fee wallet below. Enter the partner account PIN to convert it all.</div>
                  <input type="password" inputMode="numeric" autoComplete="off" placeholder="Partner account PIN" value={cpin} onChange={e => setCpin(e.target.value.replace(/\D/g, '').slice(0, 8))} style={{ width: '100%', boxSizing: 'border-box', minHeight: 42, borderRadius: 12, border: `1px solid ${B}`, background: 'var(--nan-surface2)', color: 'var(--nan-text)', padding: '0 12px', fontSize: 14, marginBottom: 8 }} />
                  <button disabled={busy || cpin.length < 4} onClick={() => { void convertHeld() }} style={{ width: '100%', minHeight: 44, borderRadius: 22, border: `1px solid ${B}`, background: S, color: 'var(--nan-text)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>{busy ? 'Working…' : 'Convert held money to USDC'}</button>
                </div>
              )}
              <div style={{ fontSize: 11, color: 'var(--nan-text2)', marginBottom: 8, lineHeight: 1.5 }}>{w?.earnings.autoSweep ? 'Automatic: every night the fees waiting at the partner are converted to USDC and sent to the fee wallet (from $10). Other money there is left alone.' : 'Automatic withdrawal is off. Set FEES_SWEEP_PIN (the partner account PIN) on the server to send everything to the fee wallet every night.'}</div>
              {w?.earnings.canWithdraw && (
                <div style={{ borderTop: `1px solid ${B}`, paddingTop: 12 }}>
                  <div style={{ fontSize: 12, color: 'var(--nan-text2)', marginBottom: 8, lineHeight: 1.5 }}>Move your fees (USDC) from the partner account to the fee wallet above. Only fees can be withdrawn, never the other money in the partner account. It always goes to that wallet. You confirm with the partner account PIN.</div>
                  <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                    <input inputMode="decimal" placeholder="Amount (USDC)" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.]/g, ''))} style={{ flex: 1, minWidth: 0, minHeight: 42, borderRadius: 12, border: `1px solid ${B}`, background: 'var(--nan-surface2)', color: 'var(--nan-text)', padding: '0 12px', fontSize: 14 }} />
                    {(w?.earnings.partnerFees?.withdrawableUsd ?? 0) > 0 ? <button onClick={() => setAmount(String(w.earnings!.partnerFees!.withdrawableUsd))} style={{ minHeight: 42, padding: '0 12px', borderRadius: 12, border: `1px solid ${B}`, background: S, color: 'var(--nan-blue)', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}>Max</button> : null}
                  </div>
                  <input type="password" inputMode="numeric" autoComplete="off" placeholder="Partner account PIN" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} style={{ width: '100%', boxSizing: 'border-box', minHeight: 42, borderRadius: 12, border: `1px solid ${B}`, background: 'var(--nan-surface2)', color: 'var(--nan-text)', padding: '0 12px', fontSize: 14, marginBottom: 8 }} />
                  <button disabled={busy || !(Number(amount) >= 1) || pin.length < 4} onClick={() => { void withdraw() }} style={{ width: '100%', minHeight: 44, borderRadius: 22, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer', opacity: busy || !(Number(amount) >= 1) || pin.length < 4 ? 0.5 : 1 }}>{busy ? 'Working…' : 'Withdraw to fee wallet'}</button>
                </div>
              )}
              <div style={{ fontSize: 11, color: 'var(--nan-text2)', marginTop: 10, lineHeight: 1.5 }}>From the fee wallet on Arc you can send the USDC to your own wallet or exchange with any wallet app.</div>
            </div>
          )}
          {w?.earnings && (
            <div style={{ background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '16px', marginBottom: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>Other money in the partner account · not fees</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, marginBottom: 6 }}>
                <div><div style={{ fontWeight: 600 }}>Everything else held there</div><div style={{ fontSize: 11, color: 'var(--nan-text2)' }}>Withdraw and the nightly run never move this.</div></div>
                <div style={{ fontWeight: 600, textAlign: 'right', flexShrink: 0 }}>{w?.earnings.otherUsd == null ? 'Unavailable' : usd(w?.earnings.otherUsd)}</div>
              </div>
              <div style={{ fontSize: 11, color: 'var(--nan-text2)', lineHeight: 1.5 }}>
                The whole partner account holds {w?.earnings.partnerUsdc === null ? 'an unknown amount' : `${usd(w?.earnings.partnerUsdc)} USDC`}
                {Object.entries(w?.earnings.partnerHeld ?? {}).filter(([, v]) => v > 0).length > 0 ? `, plus ${Object.entries(w?.earnings.partnerHeld).filter(([, v]) => v > 0).map(([c, v]) => `${c} ${v.toLocaleString('en')}`).join(', ')}` : ''}.
                {' '}Fees earned before counting began are not in the fee figure above, so they show here until you count them (Count earlier naira payments).
              </div>
            </div>
          )}
            </>
          )}
          {note && <div style={{ fontSize: 13, marginBottom: 12, color: note.ok ? '#10B981' : '#ef4444', fontWeight: 600 }}>{note.text}</div>}

          {view === 'details' && (
            <>
              {!w && !wErr && <div style={{ fontSize: 13, color: 'var(--nan-text2)', marginBottom: 12 }}>Loading partner billing…</div>}
              <div style={{ background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '14px 16px', marginBottom: 14 }}>
                <div style={{ fontSize: 12, color: 'var(--nan-text2)', lineHeight: 1.5 }}>Counting started with the fee update. Naira orders paid before it can be added to the count.</div>
            <button disabled={busy} onClick={() => { void backfill() }} style={{ marginTop: 8, minHeight: 36, padding: '0 14px', borderRadius: 18, border: `1px solid ${B}`, background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>Count earlier naira payments</button>
              </div>
          {w?.acctBilling && (
            <div style={{ background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '16px', marginBottom: 14 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>Monthly account billing from Proxim</div>
              <div style={{ fontSize: 12, color: 'var(--nan-text2)', marginBottom: 10, lineHeight: 1.5 }}>Proxim bills the partner account every month for each non-naira account (its own rate for the currency). Each person pays that same amount plus $0.50 to Nαn, charged on the 1st. Counts accounts opened through Nαn since these fees began.</div>
              {w?.acctBilling.rows.length === 0 && <div style={{ fontSize: 13, color: 'var(--nan-text2)' }}>No accounts yet.</div>}
              {w?.acctBilling.rows.map(r => (
                <div key={r.currency} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, padding: '6px 0', borderTop: `1px solid ${B}` }}>
                  <div style={{ fontWeight: 600 }}>{r.currency} · {r.accounts} account{r.accounts === 1 ? '' : 's'}</div>
                  <div style={{ textAlign: 'right' }}>Proxim bills {usd(r.proximUsd)} · you collect {usd(r.nanUsd)}</div>
                </div>
              ))}
              {w?.acctBilling.rows.length > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, fontWeight: 600, padding: '8px 0 0', borderTop: `1px solid ${B}` }}>
                  <span>Each month: Proxim bills {usd(w?.acctBilling.proximUsd)}, you collect {usd(w?.acctBilling.nanUsd)}</span><span style={{ color: '#10B981' }}>+{usd(w?.acctBilling.nanUsd - w?.acctBilling.proximUsd)}</span>
                </div>
              )}
              {w?.acctBilling.recent.length > 0 && (
                <div style={{ marginTop: 10, fontSize: 12, color: 'var(--nan-text2)' }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Taken from the partner account by Proxim</div>
                  {w?.acctBilling.recent.map((x, i) => <div key={i}>{x.at ? new Date(x.at).toLocaleDateString('en-GB') : ''} · {x.text} · {usd(Math.abs(x.amount))}</div>)}
                </div>
              )}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', marginBottom: 10, scrollbarWidth: 'none' }}>
            {[{ id: 'all', label: 'All fees' }, ...FEE_CATEGORIES.filter(c => !c.hideWhenEmpty || allEvents.some(e => c.kinds.includes(e.kind)))].map(c => (
              <button key={c.id} onClick={() => { setCatFilter(c.id); setShowAll(false) }} style={{ flexShrink: 0, minHeight: 34, padding: '0 12px', borderRadius: 17, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: `1px solid ${catFilter === c.id ? 'var(--nan-blue)' : B}`, background: catFilter === c.id ? 'var(--nan-blue)' : S, color: catFilter === c.id ? '#fff' : 'var(--nan-text2)', fontFamily: 'inherit' }}>{c.label}</button>
            ))}
          </div>
          <div style={{ background: S, border: `1px solid ${B}`, borderRadius: 14, overflow: 'hidden', marginBottom: 14 }}>
            <div style={{ padding: '12px 16px', fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', borderBottom: events.length ? `1px solid ${B}` : 'none' }}>{catFilter === 'all' ? 'Recent fees' : `Recent: ${FEE_CATEGORIES.find(c => c.id === catFilter)?.label ?? ''}`}</div>
            {events.length === 0 && <div style={{ padding: '4px 16px 14px', fontSize: 12, color: 'var(--nan-text2)' }}>Nothing yet. Each fee appears here as it is taken.</div>}
            {(showAll ? events : events.slice(0, 8)).map((e, i) => (
              <div key={`${e.at}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 16px', fontSize: 12, borderBottom: `1px solid ${B}` }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{label(e.kind)}</div>
                  <div style={{ color: 'var(--nan-text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{new Date(e.at).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}{e.waived ? ` · ${e.note ?? 'No fee'}` : e.ref ? ` · ${e.ref.slice(0, 18)}` : ''}</div>
                </div>
                {e.waived ? <div style={{ flexShrink: 0, fontWeight: 600, color: 'var(--nan-text3)' }}>No fee</div> : (
                <div style={{ flexShrink: 0, textAlign: 'right', color: e.micro < 0 ? '#ef4444' : undefined }}>
                  <div style={{ fontWeight: 600 }}>{e.micro < 0 ? '-' : ''}{both(Math.abs(e.micro) / 1e6, e.ngn).usd}</div>
                  {both(Math.abs(e.micro) / 1e6, e.ngn).ngn && <div style={{ fontSize: 11, opacity: 0.75 }}>{both(Math.abs(e.micro) / 1e6, e.ngn).ngn}</div>}
                </div>)}
              </div>
            ))}
            {events.length > 8 && <button onClick={() => setShowAll(v => !v)} style={{ width: '100%', padding: '11px', background: 'none', border: 'none', color: 'var(--nan-blue)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>{showAll ? 'Show fewer' : `Show all ${events.length}`}</button>}
          </div>

          {groups.map(g => (
            <div key={g} style={{ background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '14px 16px', marginBottom: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8 }}>{g} rates</div>
              {d.schedule.filter(r => r.group === g).map(r => (
                <div key={r.id} style={{ padding: '8px 0', borderTop: `1px solid ${B}` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13 }}>
                    <span style={{ fontWeight: 600 }}>{r.label}</span><span style={{ color: 'var(--nan-blue)', fontWeight: 600, textAlign: 'right' }}>{r.rate}</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--nan-text2)', marginTop: 2, lineHeight: 1.5 }}>{r.how}</div>
                </div>
              ))}
            </div>
          ))}

          <div style={{ fontSize: 11, color: 'var(--nan-text2)', lineHeight: 1.6 }}>
            {d.proximOwn}
            {d.markupRefusedToday > 0 && <span style={{ color: '#ef4444', fontWeight: 600 }}> Proxim refused the fee on {d.markupRefusedToday} payment(s) today. Check the key's markup setting in the Proxim portal.</span>}
          </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
