/**
 * AdminFundsCheck - one tap checks the money-in and money-out path (naira on-ramp, bank payouts, live rate, bank list, customer wallets)
 * and lists the open audit findings. Nothing here moves money.
 */
import { useState } from 'react'
import { AlertTriangle, Check, Loader2, X } from 'lucide-react'

const SANS = "'DM Sans', -apple-system, sans-serif"
const S = 'var(--nan-surface)', B = 'var(--nan-bdr)'
const OK = '#10B981', WARN = '#F59E0B', BAD = '#EF4444'
const card: React.CSSProperties = { background: S, border: `1px solid ${B}`, borderRadius: 14, padding: '16px 18px', marginBottom: 12, fontFamily: SANS }
const btn: React.CSSProperties = { padding: '8px 14px', borderRadius: 9, border: `1px solid ${B}`, background: S, color: 'var(--nan-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: SANS }
const muted: React.CSSProperties = { fontSize: 12, color: 'var(--nan-text3)' }

type Level = 'pass' | 'warn' | 'fail'
interface Row { name: string; level: Level; note: string }

async function get(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  try {
    const r = await fetch(url, init)
    const body = await r.json().catch(() => ({})) as Record<string, unknown>
    return { ok: r.ok && body.success !== false, status: r.status, body }
  } catch { return { ok: false, status: 0, body: {} } }
}
const text = (v: unknown, fallback: string) => (typeof v === 'string' && v ? v : fallback)
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const fmt = (n: number) => n.toLocaleString('en', { maximumFractionDigits: 2 })

/** Runs every check and returns a row for each. Sends no payment. */
export async function runFundsChecks(): Promise<Row[]> {
  const rows: Row[] = []
  const add = (name: string, level: Level, note: string) => rows.push({ name, level, note })

  const off = await get('/api/naira-ramp?action=status')
  const env = text(off.body.environment, 'none')
  if (!off.ok) add('Bank payouts (off-ramp)', 'fail', `The payout service did not answer (HTTP ${off.status}).`)
  else if (off.body.configured !== true) add('Bank payouts (off-ramp)', 'fail', 'PROXIM_API_KEY is not set on the server, so bank payouts are off.')
  else add('Bank payouts (off-ramp)', env === 'live' ? 'pass' : 'warn', env === 'live' ? `Live. Minimum ₦${fmt(num(off.body.minNgn))}, up to ${fmt(num(off.body.maxUsdc))} USDC each.` : 'Sandbox key: no real money moves. Use a prx_live_ key to go live.')

  const on = await get('/api/proxim-onramp?action=status')
  if (!on.ok) add('Add money with naira (on-ramp)', 'fail', `The on-ramp did not answer (HTTP ${on.status}).`)
  else if (on.body.configured !== true) add('Add money with naira (on-ramp)', 'fail', 'Not connected: PROXIM_API_KEY is not set.')
  else add('Add money with naira (on-ramp)', on.body.rate ? 'pass' : 'warn', `Limits ₦${fmt(num(on.body.minNgn))} to ₦${fmt(num(on.body.maxNgn))}. ${on.body.rate ? `Rate ₦${fmt(num(on.body.rate))} per USDC.` : 'No live rate from the partner.'}`)

  const q = await get('/api/naira-ramp?action=quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ amountUsdc: 10 }) })
  if (!q.ok) add('Payout rate', 'fail', text(q.body.error, 'No rate available.'))
  else add('Payout rate', q.body.source === 'partner' ? 'pass' : 'warn', q.body.source === 'partner' ? `₦${fmt(num(q.body.rate))} per USDC from the partner.` : `Using the market rate (₦${fmt(num(q.body.rate))}). The partner gave no rate, so a payout may differ.`)

  if (off.body.configured === true) {
    const b = await get('/api/naira-ramp?action=banks')
    const n = Array.isArray(b.body.banks) ? b.body.banks.length : 0
    add('Nigerian bank list', b.ok && n > 0 ? 'pass' : 'fail', b.ok && n > 0 ? `${n} banks loaded.` : text(b.body.error, 'The bank list did not load.'))
  }

  const cu = await get('/api/proxim-customer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'status' }) })
  add('Customer wallets, cards and balances', cu.ok && cu.body.configured === true ? 'pass' : 'fail', cu.ok && cu.body.configured === true ? `Connected (${text(cu.body.environment, 'unknown')}).` : 'Not connected.')

  const rateA = num(q.body.rate), rateB = num(on.body.rate)
  if (rateA > 0 && rateB > 0) {
    const gap = Math.abs(rateA - rateB) / Math.max(rateA, rateB) * 100
    add('Buy and sell rates', gap > 6 ? 'warn' : 'pass', `Payout ₦${fmt(rateA)} and deposit ₦${fmt(rateB)} per USDC (${gap.toFixed(1)}% apart).`)
  }
  return rows
}

const FINDINGS: Array<{ level: Level; title: string; detail: string }> = [
  { level: 'warn', title: 'Fixed contracts are not deployed yet', detail: 'The escrow bridge call, name commitments, dispute timing, merchant payouts and expired names are fixed in the source and tested. The live contracts still run the old code until a new deployment.' },
  { level: 'warn', title: 'Business account used as a customer wallet', detail: 'Cards and payouts then need the business account\'s own Proxim PIN. Unlink it in Proxim admin to use a normal Nαn wallet.' },
  { level: 'warn', title: 'Naira held as "naira only" cannot become USDC', detail: 'Proxim only turns naira into USDC when the deposit came from the account holder\'s own name (the balance shows eligibleOnrampNgn 0 and nairaOnlyNgn above 0). That naira stays as naira: it counts in the Unified balance and can be paid to a bank account in the holder\'s own name, but it will not move to a wallet as USDC.' },
  { level: 'warn', title: 'Provider: naira transfer completed but not credited', detail: 'A Proxim internal transfer shows completed while the receiving account reports zero. Ask Proxim to trace it.' },
  { level: 'warn', title: 'Provider: payout rejected with "customerId should not exist"', detail: 'Proxim\'s own validator refuses the request. Nαn does not send that field.' },
]

const icon = (l: Level) => l === 'pass' ? <Check size={16} color={OK} /> : l === 'warn' ? <AlertTriangle size={16} color={WARN} /> : <X size={16} color={BAD} />

export function AdminFundsCheck() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async () => { setBusy(true); setRows(await runFundsChecks()); setBusy(false) }
  const bad = rows?.filter(r => r.level === 'fail').length ?? 0
  const warn = rows?.filter(r => r.level === 'warn').length ?? 0

  return (
    <div style={{ fontFamily: SANS }}>
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: rows ? 10 : 0 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--nan-text)' }}>Money in and out check</div>
            <div style={muted}>{rows ? (bad ? `${bad} failing, ${warn} to look at.` : warn ? `Working, ${warn} to look at.` : 'Everything answered.') : 'Checks deposits, payouts, rates and the bank list. Sends no money.'}</div>
          </div>
          <button style={btn} disabled={busy} onClick={() => void run()}>{busy ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : rows ? 'Run again' : 'Run check'}</button>
        </div>
        {rows?.map(r => (
          <div key={r.name} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 0', borderTop: `1px solid ${B}`, fontSize: 13 }}>
            <span style={{ marginTop: 2 }}>{icon(r.level)}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 600, color: 'var(--nan-text)' }}>{r.name}</span>
              <span style={{ display: 'block', color: 'var(--nan-text2)' }}>{r.note}</span>
            </span>
          </div>
        ))}
      </div>

      <div style={card}>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--nan-text)', marginBottom: 4 }}>Open findings</div>
        <div style={{ ...muted, marginBottom: 6 }}>From the latest review. The full report is in docs/funds-audit.md.</div>
        {FINDINGS.map(f => (
          <div key={f.title} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 0', borderTop: `1px solid ${B}`, fontSize: 13 }}>
            <span style={{ marginTop: 2 }}>{icon(f.level)}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 600, color: 'var(--nan-text)' }}>{f.title}</span>
              <span style={{ display: 'block', color: 'var(--nan-text2)' }}>{f.detail}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
