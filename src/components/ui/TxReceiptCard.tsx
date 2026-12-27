import { useEffect, useState } from 'react'
import { Check, Copy, Download, ExternalLink, Printer, Share2 } from 'lucide-react'
import { downloadReceipt, printReceipt, shareReceipt, warmReceipt, type ReceiptData } from '../../lib/receipt'
import { copyText, shortHash } from '../../lib/tx-confirmation'
import { buildTxExplorerUrl } from '@/onchain-facts'
import { ReceiptBrand } from './ReceiptBrand'

const F = "'DM Sans', -apple-system, sans-serif"
const ARC = 5042

export interface TxReceiptProps {
  amount: string
  token?: string
  to: string
  from?: string
  source?: string
  network?: string
  status?: string
  timestamp?: Date | string
  txHash: string
  note?: string
  /** Hide the big green header when the page already shows one. */
  compact?: boolean
}

const shortAddr = (a: string) => (a.startsWith('0x') && a.length > 20 ? `${a.slice(0, 8)}…${a.slice(-6)}` : a)

/** The receipt shown after a USDC send: amount, details, the transaction hash (short, with Copy), Download and Share. */
export function TxReceiptCard(p: TxReceiptProps) {
  const [copied, setCopied] = useState(false)
  const token = p.token ?? 'USDC'
  // Fixed once, so the receipt is the same picture each time it is drawn and can be made ahead of the Share tap.
  const [when] = useState(() => (p.timestamp ? new Date(p.timestamp) : new Date()))
  const data: ReceiptData = {
    amount: p.amount, sign: '-', token, description: p.note || `Sent ${p.amount} ${token}`,
    status: (p.status ?? 'confirmed').toLowerCase(), timestamp: when.toISOString(), chain: p.network ?? 'Arc',
    counterparty: p.to, sender: p.from, txHash: p.txHash,
  }
  const dataKey = JSON.stringify(data)
  useEffect(() => { warmReceipt(JSON.parse(dataKey) as ReceiptData) }, [dataKey])
  const copy = async () => {
    if (await copyText(p.txHash, 'Transaction hash copied')) { setCopied(true); setTimeout(() => setCopied(false), 2000) }
  }
  const rows: [string, string][] = [
    ['Status', p.status ?? 'Confirmed'],
    ['To', shortAddr(p.to)],
    ...(p.source ? [['From', p.source] as [string, string]] : p.from ? [['From', shortAddr(p.from)] as [string, string]] : []),
    ['Network', p.network ?? 'Arc'],
    ['Date', when.toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })],
  ]
  const btn = (primary: boolean): React.CSSProperties => ({
    flex: 1, minHeight: 48, borderRadius: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600,
    border: primary ? 'none' : '1px solid var(--nan-bdr)', background: primary ? 'var(--nan-blue)' : 'var(--nan-surface)', color: primary ? '#fff' : 'var(--nan-text)',
    boxShadow: primary ? '0 8px 20px rgba(18,89,245,0.28)' : 'none',
  })

  return (
    <div style={{ fontFamily: F, background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 20, padding: 18, textAlign: 'left', boxSizing: 'border-box', maxWidth: '100%' }}>
      <ReceiptBrand label="Receipt" />
      {!p.compact && (
        <div style={{ textAlign: 'center', marginBottom: 14 }}>
          <div style={{ width: 52, height: 52, borderRadius: 26, background: 'rgba(16,185,129,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px' }}>
            <Check size={26} color="#10B981" />
          </div>
          <div style={{ fontSize: 14, color: 'var(--nan-text2)' }}>Payment sent</div>
          <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: '-0.03em', color: 'var(--nan-text)', fontVariantNumeric: 'tabular-nums' }}>
            {p.amount} <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text2)' }}>{token}</span>
          </div>
        </div>
      )}

      {rows.map(([label, value]) => (
        <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderTop: '1px solid var(--nan-bdr)' }}>
          <span style={{ fontSize: 14, color: 'var(--nan-text2)' }}>{label}</span>
          <span style={{ fontSize: 14, fontWeight: 600, color: label === 'Status' ? '#10B981' : 'var(--nan-text)', textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>{value}</span>
        </div>
      ))}

      {/* Transaction hash: short on screen, full on copy */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 0', borderTop: '1px solid var(--nan-bdr)' }}>
        <span style={{ fontSize: 14, color: 'var(--nan-text2)', flexShrink: 0 }}>Transaction</span>
        <button onClick={() => { void copy() }} aria-label="Copy transaction hash"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 36, padding: '0 12px', borderRadius: 18, border: 'none', cursor: 'pointer', background: 'rgba(18,89,245,0.08)', color: 'var(--nan-blue)', fontFamily: 'var(--nan-mono)', fontSize: 13, fontWeight: 600, minWidth: 0 }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shortHash(p.txHash)}</span>
          {copied ? <Check size={15} /> : <Copy size={15} />}
        </button>
      </div>
      <a href={buildTxExplorerUrl(ARC, p.txHash)} target="_blank" rel="noopener noreferrer"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40, fontSize: 14, fontWeight: 600, color: 'var(--nan-blue)', textDecoration: 'none' }}>
        <ExternalLink size={15} /> View on explorer
      </a>

      <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
        <button onClick={() => { void downloadReceipt(data) }} style={btn(true)}><Download size={16} /> Download</button>
        <button onClick={() => { void shareReceipt(data) }} style={btn(false)}><Share2 size={16} /> Share</button>
        <button onClick={() => { void printReceipt(data) }} style={btn(false)}><Printer size={16} /> Print</button>
      </div>
    </div>
  )
}
