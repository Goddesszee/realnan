import { useEffect } from 'react'
import { toast } from 'sonner'
import { Copy, Download, ExternalLink, Printer, Share2 } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { ActivityItem } from '../../store/appStore'
import { downloadReceipt, printReceipt, shareReceipt, warmReceipt } from '../../lib/receipt'
import { convertedRows } from '../../lib/receipt-image'
import { AccountsSheet } from './AccountsSheet'
import { F, MONO, NUM, R, explorerTxUrl, shortName } from './shared'
import { formatAmount, payoutReceiver, txStatus, useCounterpartyLabel } from './TransactionRow'
import { label } from './RecentActivity'
import { TxBooks } from './TxBooks'
import { useIsBusiness } from '../../hooks/useIsBusiness'

function Line({ C, k, children }: { C: NanTheme; k: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '12px 0', borderTop: `1px solid ${C.bdr}`, fontSize: 14 }}>
      <span style={{ color: C.t2, flexShrink: 0 }}>{k}</span>
      <span style={{ color: C.text, fontWeight: 500, textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>{children}</span>
    </div>
  )
}

/** Details for one transaction, with the explorer link and receipt actions the activity page already offers. */
export function TxDetailSheet({ C, item, ownAddress, onClose, fmt, equiv }: { C: NanTheme; item: ActivityItem; ownAddress?: string; onClose: () => void; fmt?: (i: ActivityItem) => string; equiv?: (i: ActivityItem) => string | null }) {
  const st = txStatus(item)
  const statusText = st === 'done' ? 'Completed' : st === 'pending' ? 'Pending' : item.statusLabel ?? 'Failed'
  const statusColor = st === 'done' ? C.green : st === 'pending' ? C.gold : C.red
  const when = new Date(item.timestamp)
  const cp = item.counterparty?.trim()
  const incoming = item.sign === '+'
  const who = useCounterpartyLabel(item)
  const paidTo = payoutReceiver(item)
  const isBusiness = useIsBusiness()
  const equivText = equiv?.(item) ?? null
  const chain = item.chain ? item.chain.charAt(0).toUpperCase() + item.chain.slice(1) : 'Arc'

  const receipt = {
    amount: item.amount, sign: item.sign as '+' | '-' | '', description: item.description, status: item.status,
    timestamp: item.timestamp, chain: item.chain, counterparty: item.counterparty,
    sender: item.sign === '-' ? ownAddress : item.counterparty,
    // On a payment received, the person holding the receipt is the receiver.
    receiver: item.sign === '-' ? undefined : ownAddress, txHash: item.txHash, id: item.id, converted: item.converted,
  }
  const receiptKey = JSON.stringify(receipt)
  useEffect(() => { warmReceipt(JSON.parse(receiptKey) as typeof receipt) }, [receiptKey])
  const copy = (v: string, what: string) => {
    navigator.clipboard.writeText(v).then(() => toast.success(`${what} copied`)).catch(() => toast.error('Could not copy'))
  }
  const action = {
    flex: 1, height: 44, borderRadius: R.control, border: 'none', background: C.surf2, color: C.text, fontFamily: F, fontSize: 14, fontWeight: 600,
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none', cursor: 'pointer',
  } as const

  return (
    <AccountsSheet C={C} title="Transaction" onClose={onClose}>
      <div style={{ fontFamily: F, paddingBottom: 8 }}>
        <div style={{ textAlign: 'center', padding: '4px 0 16px' }}>
          <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em', color: incoming ? C.green : C.text, ...NUM }}>{(fmt ?? formatAmount)(item)}</div>
          {equivText && <div style={{ marginTop: 2, fontSize: 14, color: C.t2, ...NUM }}>{equivText}</div>}
          <div style={{ marginTop: 4, fontSize: 14, color: C.t2 }}>{label(item)}</div>
          <div style={{ marginTop: 10, display: 'inline-block', padding: '4px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, color: statusColor, background: C.surf2 }}>{statusText}</div>
        </div>

        <Line C={C} k="Date">{when.toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, {when.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}</Line>
        {(who || cp) && <Line C={C} k={incoming ? 'From' : 'To'}>{who || shortName(cp ?? '')}</Line>}
        {paidTo && cp && <Line C={C} k="Bank">{cp}</Line>}
        {item.description && item.description !== label(item) && <Line C={C} k="Note">{item.description}</Line>}
        {convertedRows(item.converted).map(r => <Line key={r.label} C={C} k={r.label}>{r.value}</Line>)}
        <Line C={C} k="Network">{chain}</Line>
        <Line C={C} k="Transaction hash">
          {item.txHash ? (
            <button onClick={() => copy(item.txHash as string, 'Hash')} aria-label="Copy transaction hash" style={{ background: 'none', border: 'none', padding: 0, color: C.text, fontFamily: MONO, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              {item.txHash.slice(0, 8)}…{item.txHash.slice(-6)} <Copy size={13} color={C.t3} />
            </button>
          ) : <span style={{ color: C.t3, fontWeight: 400 }}>Not available</span>}
        </Line>

        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          {item.txHash && (
            <a href={explorerTxUrl(item.txHash, item.chain)} target="_blank" rel="noopener noreferrer" style={{ ...action, background: C.blueDim, color: C.blue }}>
              <ExternalLink size={15} /> View on explorer
            </a>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button onClick={() => void downloadReceipt(receipt)} style={action}><Download size={15} /> Receipt</button>
          <button onClick={() => void shareReceipt(receipt)} style={action}><Share2 size={15} /> Share</button>
          <button onClick={() => void printReceipt(receipt)} style={action}><Printer size={15} /> Print</button>
        </div>
        {isBusiness && <TxBooks C={C} id={item.id} />}
      </div>
    </AccountsSheet>
  )
}
