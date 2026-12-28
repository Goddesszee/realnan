import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { QRCodeSVG } from 'qrcode.react'
import { ArrowLeftRight, Check, Copy, CreditCard, Landmark, QrCode } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { F, MONO, ellipsis } from './shared'
import { Option } from './CenterCard'

interface Props {
  C: NanTheme
  /** The wallet that receives funds. Empty when no wallet is connected yet. */
  address?: string
  /** True only when the Naira bank-transfer partner is switched on. */
  bankAvailable: boolean
  /** Navigate to another screen (the page closes first). */
  onGo: (view: string) => void
  /** Open the receive-crypto card instead of the full Receive page. */
  onReceive?: () => void
  /** Opens the bank transfer currency list. Without it the row goes straight to the Naira page. */
  onBank?: () => void
  /** The business account is open: its own deposit address, no card purchase (that lands in the personal wallet), and a way to move money in from personal. */
  business?: boolean
  /** Opens the move-money step between the personal and business accounts. */
  onMove?: () => void
  /** Funding the Agent Wallet: no bank-transfer row, and the address belongs to the agent. */
  agent?: boolean
}

/** Every way to put money in, in one place: Nigerian bank transfer, card (Circle), or receive to your wallet address and QR. */
export function AddMoneyOptions({ C, address, onGo, onBank, onReceive, agent, business, onMove }: Props) {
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
      {/* Square tiles, two to a row, the same as Send money. */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {!agent && <Option C={C} Icon={Landmark} label="Bank transfer" sub={onBank ? 'Naira or other currencies' : 'From a Nigerian bank'} subColor={C.blue} onClick={() => (onBank ? onBank() : onGo('naira-in'))} />}
        {!agent && (business
          ? onMove && <Option C={C} Icon={ArrowLeftRight} label="Move from personal" sub="Your personal account" subColor={C.blue} onClick={onMove} />
          : <Option C={C} Icon={CreditCard} label="Buy with card" sub="Powered by Circle" subColor={C.blue} onClick={() => onGo('onramp')} />)}
        {!agent && <Option C={C} Icon={QrCode} label="Receive crypto" sub="Address and QR code" subColor={C.blue} onClick={() => (onReceive ? onReceive() : onGo('receive'))} />}
        {agent && <Option C={C} Icon={QrCode} label="Receive crypto" sub="Agent Wallet address" subColor={C.blue} onClick={() => setReceiveOpen(o => !o)} />}
      </div>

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
                Send only USDC or EURC on Arc.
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
            <div style={{ fontSize: 13, color: C.t2, lineHeight: 1.5, padding: '8px 0' }}>{business ? 'Create your business wallet first to get its address.' : 'Connect a wallet to receive.'}</div>
          )}
        </div>
      )}
    </div>
  )
}
