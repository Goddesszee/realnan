import { AtSign, Landmark, Wallet } from 'lucide-react'

export type RecipientMode = 'name' | 'address' | 'bank'

const MODES: { id: RecipientMode; label: string; Icon: typeof AtSign }[] = [
  { id: 'name', label: 'NAN name', Icon: AtSign },
  { id: 'address', label: 'Wallet address', Icon: Wallet },
  { id: 'bank', label: 'Bank account', Icon: Landmark },
]

/** Chooses how the recipient is entered on the Send screen. Uses the shared --nan-* theme variables. */
export function RecipientModeTabs({ mode, onChange }: { mode: RecipientMode; onChange: (m: RecipientMode) => void }) {
  return (
    <div role="tablist" aria-label="Send to" style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 12, background: 'var(--nan-surface2)', marginBottom: 14 }}>
      {MODES.map(({ id, label, Icon }) => {
        const active = mode === id
        return (
          <button
            key={id}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            style={{
              flex: 1, minWidth: 0, height: 38, minHeight: 38, borderRadius: 10, border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '0 4px',
              fontFamily: "'Inter', -apple-system, sans-serif", fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap',
              background: active ? 'var(--nan-surface)' : 'transparent',
              color: active ? 'var(--nan-blue)' : 'var(--nan-text3)',
              boxShadow: active ? '0 1px 2px rgba(16,24,40,0.10)' : 'none',
            }}
          >
            <Icon size={14} aria-hidden /> {label}
          </button>
        )
      })}
    </div>
  )
}

/** Shown instead of the recipient field when "Bank account" is chosen. */
export function BankTransferPanel({ available, onContinue, onOtherCurrency }: { available: boolean; onContinue: () => void; /** Opens the send-abroad page for every other currency. */ onOtherCurrency?: () => void }) {
  return (
    <div style={{ padding: '4px 2px 2px' }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)' }}>Send to a Nigerian bank account</div>
      <p style={{ fontSize: 13, color: 'var(--nan-text3)', lineHeight: 1.5, margin: '6px 0 14px' }}>
        {available
          ? 'Your USDC is converted to naira and paid out to the bank account you choose.'
          : 'Bank payouts are launching soon. Until then, send to a NAN name or a wallet address.'}
      </p>
      <button
        onClick={onContinue}
        disabled={!available}
        style={{
          width: '100%', height: 48, borderRadius: 12, border: 'none', fontSize: 15, fontWeight: 700,
          fontFamily: "'Inter', -apple-system, sans-serif",
          background: available ? 'var(--nan-blue)' : 'var(--nan-surface2)',
          color: available ? '#fff' : 'var(--nan-text3)', cursor: available ? 'pointer' : 'not-allowed',
        }}
      >
        {available ? 'Continue to bank transfer' : 'Coming soon'}
      </button>
      {onOtherCurrency && (
        <button
          onClick={onOtherCurrency}
          style={{
            width: '100%', height: 48, marginTop: 10, borderRadius: 12, fontSize: 15, fontWeight: 700,
            fontFamily: "'Inter', -apple-system, sans-serif", background: 'transparent', color: 'var(--nan-blue)',
            border: '1px solid var(--nan-bdr)', cursor: 'pointer',
          }}
        >
          Send in another currency
        </button>
      )}
    </div>
  )
}
