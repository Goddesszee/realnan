import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { QRCodeSVG } from 'qrcode.react'
import { ArrowLeftRight, AtSign, Check, ChevronRight, Copy, CreditCard, Landmark, QrCode } from 'lucide-react'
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
  /** The person's Nαn name, shown above the tiles so others know what to type. Leave out on a business. */
  nanHandle?: string
  /** Shown instead of the name when there is none yet: opens the page to claim one. */
  onClaim?: () => void
}

/** Every way to put money in, in one place: Nigerian bank transfer, card (Circle), or receive to your wallet address and QR. */
export function AddMoneyOptions({ C, address, onGo, onBank, onReceive, agent, business, onMove, nanHandle, onClaim }: Props) {
  const [receiveOpen, setReceiveOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [nameCopied, setNameCopied] = useState(false)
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

  const copyName = () => {
    if (!nanHandle) return
    navigator.clipboard.writeText(`@${nanHandle.replace(/^@/, '')}`).then(() => {
      setNameCopied(true)
      setTimeout(() => setNameCopied(false), 2000)
    }).catch(() => toast.error('Could not copy the name'))
  }

  return (
    <div style={{ fontFamily: F, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* On a full page the name and the tiles sit together in the middle, not at the top. */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, ...(agent ? {} : { justifyContent: 'center', minHeight: 'calc(100dvh - 240px)' }) }}>
        {!agent && !business && (nanHandle || onClaim) && (
          <button onClick={nanHandle ? copyName : onClaim} className="nan-home-hit" aria-label={nanHandle ? 'Copy your Nαn name' : 'Claim your Nαn name'}
            style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', boxSizing: 'border-box', padding: '12px 14px', border: 'none', borderRadius: 22, background: C.blue, color: '#fff', fontFamily: F, textAlign: 'left', cursor: 'pointer' }}>
            <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: '#fff', color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><AtSign size={20} strokeWidth={2.2} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 12, color: 'rgba(255,255,255,0.8)' }}>{nanHandle ? 'Your Nαn name' : 'No Nαn name yet'}</span>
              <span style={{ display: 'block', fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em', ...ellipsis }}>{nanHandle ? `@${nanHandle.replace(/^@/, '')}` : 'Claim yours'}</span>
            </span>
            {nanHandle ? (nameCopied ? <Check size={18} /> : <Copy size={18} />) : <ChevronRight size={18} />}
          </button>
        )}
        {/* Square tiles, two to a row, the same as Send money. */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          {!agent && <Option C={C} Icon={Landmark} label="Bank transfer" onClick={() => (onBank ? onBank() : onGo('naira-in'))} />}
          {!agent && (business
            ? onMove && <Option C={C} Icon={ArrowLeftRight} label="Move from personal" onClick={onMove} />
            : <Option C={C} Icon={CreditCard} label="Buy with card" onClick={() => onGo('onramp')} />)}
          {!agent && <Option C={C} Icon={QrCode} label="Receive crypto" onClick={() => (onReceive ? onReceive() : onGo('receive'))} />}
          {agent && <Option C={C} Icon={QrCode} label="Receive crypto" onClick={() => setReceiveOpen(o => !o)} />}
        </div>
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
