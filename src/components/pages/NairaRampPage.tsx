/**
 * Naira on-ramp (bank transfer, OPay) and off-ramp (cash out to a Nigerian bank account).
 * Both sit behind the naira flag and stay in "launching soon" mode until a licensed partner is
 * connected on the server. The screens show a live estimate; the partner confirms the final rate.
 */
import { useEffect, useState } from 'react'
import { Landmark, Smartphone } from 'lucide-react'
import { useFxRate } from '../../lib/display-currency'
import { fetchRampStatus } from '../../lib/naira-ramp'
import { fetchOnrampStatus, type ProximOnrampStatus } from '../../lib/proxim-onramp'
import { ProximAddMoney } from '../ramp/ProximAddMoney'
import { SendToBank } from '../ramp/SendToBank'
import { BackButton } from '../ui/BackButton'
import { useNanTheme } from '../../hooks/useNanTheme'
import { themeVars } from '../../lib/theme-vars'

const F     = "'Inter', -apple-system, sans-serif"
const SURF  = 'var(--nan-surface)'
const SURF2 = 'var(--nan-surface2)'
const BDR   = 'var(--nan-bdr)'
const BLUE  = 'var(--nan-blue)'
const TEXT  = 'var(--nan-text)'
const T2    = 'var(--nan-text2)'
const T3    = 'var(--nan-text3)'

const NGN_PRESETS  = [5000, 20000, 50000, 100000]
const USDC_PRESETS = [10, 25, 50, 100]

const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })

function Card({ children }: { children: React.ReactNode }) {
  return <div style={{ background: SURF, border: `1px solid ${BDR}`, borderRadius: 14, padding: 16, marginBottom: 14 }}>{children}</div>
}
const label: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: T3, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8 }
const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '12px 14px', minHeight: 46, borderRadius: 12, border: `1px solid ${BDR}`, background: SURF2, color: TEXT, fontFamily: F, fontSize: 15, outline: 'none' }

export function NairaRampPage({ mode, initialMethod = 'bank' }: { mode: 'in' | 'out'; initialMethod?: 'bank' | 'opay' }) {
  const C = useNanTheme()
  const rate = useFxRate('NGN') // naira per 1 USD (display estimate)
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [onramp, setOnramp] = useState<ProximOnrampStatus | null>(null)
  const [method, setMethod] = useState<'bank' | 'opay'>(initialMethod)
  const [amount, setAmount] = useState('')

  useEffect(() => { if (mode !== 'in') return; let live = true; void fetchOnrampStatus().then(s => { if (live) setOnramp(s) }); return () => { live = false } }, [mode])
  useEffect(() => { let live = true; void fetchRampStatus().then(s => { if (live) setConfigured(s.configured) }); return () => { live = false } }, [])

  const n = parseFloat(amount) || 0
  const estimate = rate && n > 0 ? (mode === 'in' ? n / rate : n * rate) : null
  const live = mode === 'out'
  const title = mode === 'in' ? 'Add money with naira' : live ? 'Send to a bank account' : 'Cash out to naira'
  const presets = mode === 'in' ? NGN_PRESETS : USDC_PRESETS

  if (mode === 'out') return <div style={{ ...themeVars(C), width: '100%', fontFamily: F, paddingBottom: 96, color: C.text }}><SendToBank /></div>

  return (
    <div style={{ ...themeVars(C), width: '100%', fontFamily: F, paddingBottom: 96, color: C.text }}>
      <BackButton from="home" />
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 18, fontWeight: 800, color: TEXT, letterSpacing: '-0.03em' }}>{title}</div>
      </div>

      {(<>
      {mode === 'in' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
          {([['bank', 'Bank transfer', Landmark], ['opay', 'OPay', Smartphone]] as const).map(([id, name, Icon]) => {
            const on = method === id
            return (
              <button key={id} onClick={() => setMethod(id)} aria-pressed={on}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 12, cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, border: `1px solid ${on ? BLUE : BDR}`, background: on ? 'rgba(22,119,255,0.10)' : SURF, color: on ? BLUE : T2 }}>
                <Icon size={16} /> {name}
              </button>
            )
          })}
        </div>
      )}

      <Card>
        <div style={label}>{mode === 'in' ? 'Amount in naira' : 'Amount in USDC'}</div>
        <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="0" aria-label="Amount"
          style={{ ...input, fontSize: 26, fontWeight: 700, minHeight: 56 }} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          {presets.map(p => (
            <button key={p} onClick={() => setAmount(String(p))}
              style={{ height: 34, padding: '0 12px', borderRadius: 999, border: `1px solid ${BDR}`, background: SURF2, color: T2, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
              {mode === 'in' ? `₦${fmt(p, 0)}` : `$${p}`}
            </button>
          ))}
        </div>
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${BDR}`, fontSize: 14, color: T2 }}>
          {mode === 'in' ? 'You get about ' : 'You receive about '}
          <b style={{ color: TEXT }}>{estimate === null ? '-' : mode === 'in' ? `${fmt(estimate)} USDC` : `₦${fmt(estimate, 0)}`}</b>
          {rate ? <div style={{ fontSize: 12, color: T3, marginTop: 4 }}>At today's rate: $1 ≈ ₦{fmt(rate, 0)}</div> : null}
        </div>
      </Card>

      {mode === 'in' && onramp?.configured
        ? <ProximAddMoney amountNgn={n} limits={onramp} />
        : (
        <button disabled
          style={{ width: '100%', height: 50, borderRadius: 14, border: 'none', background: BLUE, color: '#fff', fontSize: 15, fontWeight: 700, fontFamily: F, opacity: 0.45, cursor: 'not-allowed' }}>
          {configured === null ? 'Checking…' : 'Launching soon'}
        </button>
      )}
      </>)}
    </div>
  )
}
