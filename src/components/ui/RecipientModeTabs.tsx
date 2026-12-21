import { AtSign, Landmark, Network, Wallet } from 'lucide-react'

export type RecipientMode = 'name' | 'address' | 'bank' | 'crypto'

const MODES: { id: RecipientMode; label: string; Icon: typeof AtSign }[] = [
  { id: 'name', label: 'Nan name', Icon: AtSign },
  { id: 'address', label: 'Address', Icon: Wallet },
  { id: 'bank', label: 'Bank', Icon: Landmark },
  { id: 'crypto', label: 'Crypto', Icon: Network },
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

/** Shown instead of the recipient field when "Bank account" is chosen. Every currency starts from the same place. */
export function BankTransferPanel({ onContinue }: { onContinue: () => void }) {
  return (
    <div style={{ padding: '4px 2px 2px' }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)' }}>Send to a bank account</div>
      <p style={{ fontSize: 13, color: 'var(--nan-text3)', lineHeight: 1.5, margin: '6px 0 14px' }}>
        Pay a bank account in any supported currency. Your USDC is converted and paid out for you.
      </p>
      <button
        onClick={onContinue}
        style={{
          width: '100%', height: 48, borderRadius: 12, border: 'none', fontSize: 15, fontWeight: 700,
          fontFamily: "'Inter', -apple-system, sans-serif", background: 'var(--nan-blue)', color: '#fff', cursor: 'pointer',
        }}
      >
        Choose currency
      </button>
    </div>
  )
}

/** Shown instead of the recipient field when "Crypto" is chosen: withdraw USDC to another network. */
export function CryptoTransferPanel({ onContinue }: { onContinue: () => void }) {
  return (
    <div style={{ padding: '4px 2px 2px' }}>
      <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)' }}>Send to another network</div>
      <p style={{ fontSize: 13, color: 'var(--nan-text3)', lineHeight: 1.5, margin: '6px 0 14px' }}>
        Withdraw USDC to a wallet on Base, Arbitrum, Ethereum, Solana and more. You choose the network next.
      </p>
      <button
        onClick={onContinue}
        style={{
          width: '100%', height: 48, borderRadius: 12, border: 'none', fontSize: 15, fontWeight: 700,
          fontFamily: "'Inter', -apple-system, sans-serif", background: 'var(--nan-blue)', color: '#fff', cursor: 'pointer',
        }}
      >
        Choose network
      </button>
    </div>
  )
}
