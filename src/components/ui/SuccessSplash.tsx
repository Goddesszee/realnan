/** SuccessSplash - a full-screen "it worked" moment, drawn as the Nαn success ticket. Pass `receipt` to add the QR code and Share, Download and Print. */
import { createPortal } from 'react-dom'
import { PaymentSuccess } from './PaymentSuccess'
import type { ReceiptData } from '../../lib/receipt'
import { useNanTheme } from '../../hooks/useNanTheme'

export function SuccessSplash({ title, amount, detail, rows, onDone, doneLabel = 'Done', secondary, receipt, to, toLabel }: {
  title: string; amount?: string; detail?: string; rows?: Array<[string, string]>; onDone: () => void; doneLabel?: string
  /** An optional button above Done, for example viewing a card. */
  secondary?: { label: string; onClick: () => void }
  /** The receipt for this payment. Without it the ticket has no QR code and cannot be shared. */
  receipt?: ReceiptData
  to?: string
  toLabel?: string
}) {
  const dark = useNanTheme().isDark
  const data: ReceiptData = receipt ?? { amount: amount ?? '', sign: '', token: '', status: 'completed', timestamp: new Date().toISOString() }
  // Drawn on the page itself: inside a bottom sheet (which is animated) a fixed screen would be cut to the sheet's size.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title}
      style={{ position: 'fixed', inset: 0, zIndex: 2000, overflowY: 'auto', WebkitOverflowScrolling: 'touch', background: dark ? '#000000' : '#F3F5F9', padding: 'max(16px, env(safe-area-inset-top)) 14px max(16px, env(safe-area-inset-bottom))', boxSizing: 'border-box' }}>
      <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <PaymentSuccess data={data} headline={title} subline={detail ?? ''} to={to} toLabel={toLabel} details={rows} plain={!receipt} secondary={secondary} onDone={onDone} doneLabel={doneLabel} />
      </div>
    </div>,
    document.body,
  )
}
