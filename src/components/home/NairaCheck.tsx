/** A plain report of where the person's naira is held and what each place says, so a missing balance can be traced. Reads only. */
import { useState } from 'react'
import { checkNaira } from '../../lib/proxim-customer'
import { Btn, Err, F, T2, T3, TEXT, errText } from '../cards/ui'

type R = Record<string, unknown>
const obj = (v: unknown): R | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as R : null)
const show = (v: unknown): string => (v === null || v === undefined || v === '' ? 'not reported' : typeof v === 'number' ? v.toLocaleString('en', { maximumFractionDigits: 2 }) : typeof v === 'string' ? v : typeof v === 'boolean' ? (v ? 'yes' : 'no') : JSON.stringify(v))

function Row({ k, v }: { k: string; v: unknown }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '5px 0', fontSize: 13 }}><span style={{ color: T2 }}>{k}</span><span style={{ color: TEXT, fontWeight: 600, textAlign: 'right', wordBreak: 'break-word' }}>{show(v)}</span></div>
}

export function NairaCheck({ address }: { address: string }) {
  const [report, setReport] = useState<R | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async () => { setBusy(true); setError(''); try { setReport(await checkNaira(address)) } catch (e) { setError(errText(e)) } setBusy(false) }
  const bal = obj(report?.balance), own = obj(report?.ownAccount), acct = obj(report?.nairaAccount)
  const pockets = Array.isArray(bal?.ngnPockets) ? bal.ngnPockets as R[] : []
  const globals = Array.isArray(report?.globalNgnAccounts) ? report.globalNgnAccounts as R[] : []
  const hist = Array.isArray(report?.recentNairaHistory) ? report.recentNairaHistory as R[] : []
  return (
    <div style={{ fontFamily: F, marginTop: 14 }}>
      {error && <Err text={error} />}
      {!report && <Btn ghost onClick={() => void run()} disabled={busy}>{busy ? 'Checking…' : 'Check where my naira is'}</Btn>}
      {report && (
        <div style={{ border: '1px solid var(--nan-bdr)', borderRadius: 16, padding: '10px 14px' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: TEXT, marginBottom: 4 }}>Naira check</div>
          <Row k="Balance read" v={report.balanceRead} />
          <Row k="Naira account held (₦)" v={bal?.nairaVaBalanceNgn} />
          <Row k="Total in naira (₦)" v={bal?.totalNgn} />
          <Row k="Naira pockets listed" v={pockets.length ? pockets.map(p => `${show(p.available)}`).join(', ') : 'none'} />
          <Row k="Naira account number" v={acct ? (acct.exists ? String(acct.number) : 'none yet') : 'not found'} />
          <Row k="Naira account balance (₦)" v={acct?.balanceNgn} />
          <Row k="Other naira accounts" v={globals.length ? globals.map(g => `${show(g.number)} (${show(g.balance)})`).join(', ') : 'none'} />
          {report.sameAccount === false && <Row k="Linked wallet balance (₦)" v={own ? Math.max(Number(own.nairaVaBalanceNgn ?? 0), ...((Array.isArray(own.ngnPockets) ? own.ngnPockets as R[] : []).map(p => Number(p.available ?? 0)))) : 'not read'} />}
          <Row k="Dollar balance ($)" v={bal?.onchainUsdc} />
          <div style={{ fontSize: 12.5, fontWeight: 700, color: TEXT, margin: '8px 0 2px' }}>Recent naira activity</div>
          {hist.length === 0 && <div style={{ fontSize: 12.5, color: T3 }}>None found</div>}
          {hist.map((h, i) => <Row key={i} k={`${show(h.at)} ${show(h.kind)}`} v={`₦${show(h.amount)} · ${show(h.status)}`} />)}
          <div style={{ marginTop: 8 }}><Btn ghost onClick={() => void run()} disabled={busy}>{busy ? 'Checking…' : 'Check again'}</Btn></div>
        </div>
      )}
    </div>
  )
}
