/**
 * Live currency converter for every currency we have a rate for.
 * Estimate only: rates are mid-market and refresh about every minute while this screen is open.
 */
import { useMemo, useState } from 'react'
import { FlagBadge } from '../ui/FlagBadge'
import { ArrowUpDown, ChevronDown } from 'lucide-react'
import { useFxRates, currencyList, currencyFlag, type DisplayCurrency } from '../../lib/display-currency'
import { openCurrencyPicker } from '../../lib/currency-picker'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { PageShell, cardStyle } from '../ui/PageShell'
import { Flag } from '../ui/Flag'

const F     = "'DM Sans', -apple-system, sans-serif"
const BDR   = 'var(--nan-bdr)'
const TEXT  = 'var(--nan-text)'
const T2    = 'var(--nan-text2)'
const T3    = 'var(--nan-text3)'
const BLUE  = 'var(--nan-blue)'

const SAVED = 'nan_converter_pair'
const QUICK = ['NGN', 'GHS', 'KES', 'ZAR', 'GBP', 'EUR', 'CAD', 'INR']

function loadPair(): [string, string] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SAVED) || 'null')
    if (Array.isArray(v) && typeof v[0] === 'string' && typeof v[1] === 'string' && /^[A-Z]{3}$/.test(v[0]) && /^[A-Z]{3}$/.test(v[1])) return [v[0], v[1]]
  } catch { /* ignore */ }
  return ['USD', 'NGN']
}

function money(n: number): string {
  if (!Number.isFinite(n)) return '0'
  const abs = Math.abs(n)
  const d = abs >= 1000 ? 0 : abs >= 1 ? 2 : abs === 0 ? 0 : 6
  return n.toLocaleString('en', { maximumFractionDigits: d, minimumFractionDigits: abs >= 1 && abs < 1000 ? 2 : 0 })
}

export function CurrencyConverterPage() {
  const theme = useNanTheme()
  const goBack = useGoBack('converter')
  const card = cardStyle(theme)
  const fill = theme.isDark ? theme.surf2 : 'rgba(18,89,245,0.06)'
  const { rates, updatedAt, sourceAt } = useFxRates()
  const [[from, to], setPair] = useState<[string, string]>(loadPair)
  const [amount, setAmount] = useState('100')

  const list: DisplayCurrency[] = useMemo(
    () => currencyList(rates).map(c => c.code === 'USD' ? { code: 'USD', name: 'US dollar' } : c),
    [rates],
  )
  const nameOf = (c: string) => list.find(x => x.code === c)?.name ?? c
  const fxOf = (c: string) => (c === 'USD' ? 1 : rates?.[c])
  const value = parseFloat(amount.replace(/,/g, ''))

  // Units per 1 USD, from the market rates.
  const rateOf = (c: string) => fxOf(c)
  const rFrom = rateOf(from), rTo = rateOf(to)
  const ready = Boolean(rFrom && rTo)
  const result = ready && Number.isFinite(value) ? (value / rFrom!) * rTo! : null
  const unit = ready ? rTo! / rFrom! : null

  const save = (a: string, b: string) => {
    setPair([a, b])
    try { localStorage.setItem(SAVED, JSON.stringify([a, b])) } catch { /* ignore */ }
  }
  const pick = (which: 'from' | 'to') => openCurrencyPicker(list, which === 'from' ? from : to,
    c => (which === 'from' ? save(c, to) : save(from, c)), which === 'from' ? 'Convert from' : 'Convert to')

  const chip = (code: string, which: 'from' | 'to') => (
    <button onClick={() => pick(which)} aria-label={which === 'from' ? 'Choose currency to convert from' : 'Choose currency to convert to'}
      style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 48, padding: '0 14px', borderRadius: 24, border: 'none', background: fill, color: TEXT, cursor: 'pointer', fontFamily: F, flexShrink: 0 }}>
      <span aria-hidden style={{ fontSize: 20, lineHeight: 1 }}><Flag>{currencyFlag(code)}</Flag></span>
      <span style={{ fontSize: 15, fontWeight: 600 }}>{code}</span>
      <ChevronDown size={14} color={T3} />
    </button>
  )

  return (
    <PageShell title="Currency converter" subtitle="Live rates for every currency" onBack={goBack}>
      <div style={{ fontSize: 13, color: T2, margin: '0 4px 14px', lineHeight: 1.5 }}>Estimate only. Your balance and payments are not affected.</div>

      <div style={{ ...card, padding: 16, marginBottom: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 500, color: T2, marginBottom: 10 }}>You have</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {chip(from, 'from')}
          <input className="nan-bare-input" value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.,]/g, ''))} inputMode="decimal" aria-label="Amount"
            style={{ flex: 1, minWidth: 0, textAlign: 'right', background: 'transparent', border: 'none', outline: 'none', color: TEXT, fontFamily: F, fontSize: 26, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }} />
        </div>
        <div style={{ fontSize: 12, color: T3, marginTop: 6 }}>{nameOf(from)}</div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '14px 0' }}>
          <div style={{ flex: 1, height: 1, background: BDR }} />
          <button onClick={() => save(to, from)} aria-label="Swap currencies"
            style={{ width: 40, height: 40, borderRadius: 20, border: 'none', background: fill, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ArrowUpDown size={16} color={BLUE} />
          </button>
          <div style={{ flex: 1, height: 1, background: BDR }} />
        </div>

        <div style={{ fontSize: 13, fontWeight: 500, color: T2, marginBottom: 10 }}>They get</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {chip(to, 'to')}
          <div style={{ flex: 1, minWidth: 0, textAlign: 'right', fontSize: 26, fontWeight: 600, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }} aria-live="polite">
            {result !== null ? money(result) : (rates ? '-' : 'Loading…')}
          </div>
        </div>
        <div style={{ fontSize: 12, color: T3, marginTop: 6 }}>{nameOf(to)}</div>
      </div>

      <div style={{ fontSize: 13, color: T2, textAlign: 'center', marginBottom: 18 }}>
        {unit !== null ? <>1 {from} = <b style={{ color: TEXT }}>{money(unit)} {to}</b></> : (rates ? 'No rate for this pair' : 'Getting live rates…')}
        {unit !== null && (sourceAt || updatedAt) && <div style={{ fontSize: 11, color: T3, marginTop: 3 }}>
          {sourceAt
            ? <>Market rate set {sourceAt.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</>
            : <>Checked {updatedAt!.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</>}
          <div>Mid-market rate, not a bank or transfer rate</div>
        </div>}
      </div>

      {ready && Number.isFinite(value) && (
        <div style={{ ...card, padding: '6px 16px' }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: TEXT, padding: '12px 0 6px' }}>{money(value)} {from} in other currencies</div>
          {QUICK.filter(c => c !== from && rateOf(c)).map(c => (
            <button key={c} onClick={() => save(from, c)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '11px 0', background: 'none', border: 'none', borderTop: `1px solid ${BDR}`, color: TEXT, cursor: 'pointer', fontFamily: F, textAlign: 'left' }}>
              <FlagBadge code={c} size={32} />
              <span style={{ fontSize: 14, fontWeight: 600, width: 40 }}>{c}</span>
              <span style={{ flex: 1, textAlign: 'right', fontSize: 15, fontWeight: 600 }}>{money((value / rFrom!) * rateOf(c)!)}</span>
            </button>
          ))}
        </div>
      )}
    </PageShell>
  )
}
