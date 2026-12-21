import { useEffect, useRef, useState, type ElementType } from 'react'
import { toast } from 'sonner'
import { QRCodeSVG } from 'qrcode.react'
import { Check, ChevronDown, ChevronRight, Copy, CreditCard, Landmark, Network, QrCode } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, MONO, ellipsis } from './shared'

interface Props {
  C: NanTheme
  /** The wallet that receives funds. Empty when no wallet is connected yet. */
  address?: string
  /** True only when the Naira bank-transfer partner is switched on. */
  bankAvailable: boolean
  /** Navigate to another screen (the page closes first). */
  onGo: (view: string) => void
  /** Opens the bank transfer currency list. Without it the row goes straight to the Naira page. */
  onBank?: () => void
  /** Funding the Agent Wallet: no bank-transfer row, and the address belongs to the agent. */
  agent?: boolean
}

function Row({ C, Icon, title, sub, onClick, disabled, tag, expanded }: {
  C: NanTheme; Icon: ElementType; title: string; sub: string; onClick?: () => void
  disabled?: boolean; tag?: string; expanded?: boolean
}) {
  const isToggle = expanded !== undefined
  return (
    <button
      onClick={disabled ? undefined : onClick}
      aria-disabled={disabled || undefined}
      aria-expanded={isToggle ? expanded : undefined}
      className="nan-home-hit"
      style={{
        width: '100%', minHeight: 76, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px',
        background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16, textAlign: 'left', fontFamily: F,
        color: C.text, opacity: disabled ? 0.6 : 1, cursor: disabled ? 'default' : 'pointer',
      }}
    >
      <span style={{ width: 48, height: 48, borderRadius: 14, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={22} strokeWidth={1.9} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.3 }}>{title}</span>
        <span style={{ display: 'block', fontSize: 13, color: C.t2, lineHeight: 1.35, marginTop: 2 }}>{sub}</span>
      </span>
      {tag && <span style={{ fontSize: 12, fontWeight: 600, color: C.t2, background: C.surf2, borderRadius: 999, padding: '3px 10px', flexShrink: 0 }}>{tag}</span>}
      {!disabled && (isToggle
        ? <ChevronDown size={18} color={C.t3} style={{ flexShrink: 0, transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
        : <ChevronRight size={18} color={C.t3} style={{ flexShrink: 0 }} />)}
    </button>
  )
}

/** Every way to put money in, in one place: Nigerian bank transfer, card (Circle), or receive to your wallet address and QR. */
export function AddMoneyOptions({ C, address, bankAvailable, onGo, onBank, agent }: Props) {
  const [receiveOpen, setReceiveOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = () => {
    if (!address) return
    navigator.clipboard.writeText(address).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2200)
    }).catch(() => toast.error('Could not copy the address'))
  }

  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {!agent && <Row
        C={C} Icon={Landmark} disabled={!bankAvailable} tag={bankAvailable ? undefined : 'Soon'}
        title="Bank transfer" sub={onBank ? 'Pay in NGN, USD, EUR, GBP, CAD or AED' : bankAvailable ? 'Send naira from any Nigerian bank or OPay' : 'Nigerian bank transfer is launching soon'}
        onClick={() => (onBank ? onBank() : onGo('naira-in'))}
      />}
      <Row C={C} Icon={CreditCard} title="Buy with card" sub="Debit or credit card, powered by Circle" onClick={() => onGo('onramp')} />
      {!agent && <Row C={C} Icon={Network} title="Deposit crypto" sub="Choose a network, then send USDC to your address" onClick={() => onGo('deposit-crypto')} />}
      {agent && <Row
        C={C} Icon={QrCode} title="Receive crypto" sub={agent ? 'Your Agent Wallet address and QR code' : 'Your wallet address and QR code'}
        expanded={receiveOpen} onClick={() => setReceiveOpen(o => !o)}
      />}

      {receiveOpen && (
        <div style={{ padding: '16px', background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 16 }}>
          {address ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
                <div style={{ background: '#fff', padding: 12, borderRadius: 16, lineHeight: 0 }}>
                  <QRCodeSVG value={address} size={168} level="M" aria-label="Wallet address QR code" role="img" />
                </div>
              </div>

              <div style={{ fontSize: 12, fontWeight: 500, color: C.t2, marginBottom: 6 }}>Your wallet address (Arc network)</div>
              <div style={{ background: C.surf2, borderRadius: 12, padding: '12px 14px', fontFamily: MONO, fontSize: 13, lineHeight: 1.5, color: C.text, overflowWrap: 'anywhere' }}>
                {address}
              </div>

              <button
                onClick={copy}
                className="nan-home-hit"
                style={{
                  marginTop: 12, width: '100%', height: 46, borderRadius: 23, border: 'none', fontFamily: F, fontSize: 15, fontWeight: 600,
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                  background: copied ? C.green : C.blue, color: '#fff',
                }}
              >
                {copied ? <Check size={18} strokeWidth={2.4} /> : <Copy size={18} />}
                {copied ? 'Copied' : 'Copy address'}
              </button>

              <p style={{ margin: '12px 0 0', fontSize: 12, lineHeight: 1.5, color: C.t2 }}>
                Send only USDC or EURC on the Arc network to this address. Funds sent on another network will not arrive.
              </p>
              {!agent && <button
                onClick={() => onGo('receive')}
                className="nan-home-hit"
                style={{ marginTop: 6, padding: '10px 0', background: 'none', border: 'none', fontFamily: F, fontSize: 13, fontWeight: 600, color: C.blue, ...ellipsis }}
              >
                Open the full Receive page
              </button>}
            </>
          ) : (
            <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.5, padding: '8px 0' }}>Connect or create a wallet to get an address you can receive to.</div>
          )}
        </div>
      )}
    </div>
  )
}
