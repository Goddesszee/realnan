/**
 * NetworksPage - deposit crypto. The person picks the network they are sending on and gets an address that lands in their NAN balance
 * (the one behind cards, bank deposits and payouts) as USDC on Arc. Only Arc is open for now; the other networks are marked Coming soon.
 */
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronRight, Copy, Loader2, TriangleAlert } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { callCustomer } from '../../lib/proxim-customer'
import { EVM_DEPOSIT_CHAINS, parseDepositInfo, type DepositInfo } from '../../lib/proxim-networks'
import { Btn, Card, Err, F, MONO, T2, T3, TEXT, BLUE, BDR, errText } from '../cards/ui'
import { NetworkLogo } from '../ui/NetworkLogo'
import { Setup } from '../cards/Setup'
import { Sheet } from '../cards/Sheet'
import { useCustomer } from '../cards/useCustomer'

export function NetworksPage() {
  const { address, state, arc, error: setupError, ready } = useCustomer()
  const [chooseOpen, setChooseOpen] = useState(true)
  const [info, setInfo] = useState<DepositInfo | null>(null)
  const [loadError, setLoadError] = useState('')
  /** The network the person is depositing on. Empty until they choose one. */
  const [depositNet, setDepositNet] = useState('')
  const [copied, setCopied] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    if (state !== 'ready') return
    let on = true
    callCustomer(address, 'net-deposit-info').then(r => { if (on) setInfo(parseDepositInfo(r)) }).catch(e => { if (on) { setInfo(parseDepositInfo(null)); setLoadError(errText(e)) } })
    return () => { on = false }
  }, [state, address])

  const isArc = depositNet === 'Arc'
  const isSolana = depositNet === 'Solana'
  const depositAddr = isArc ? arc : isSolana ? info?.solana : info?.evm
  const copy = () => {
    if (!depositAddr) return
    navigator.clipboard.writeText(depositAddr).then(() => { setCopied(true); clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), 2000) }).catch(() => toast.error('Could not copy'))
  }
  const check = async () => {
    setChecking(true); setError('')
    try { await callCustomer(address, 'net-sweep'); toast.success('Checked. New deposits show up in a few minutes.') } catch (e) { setError(errText(e)) }
    setChecking(false)
  }

  const proximGate = (() => {
    if (state === 'loading') return <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>
    if (state === 'off') return <div style={{ fontFamily: F, fontSize: 14, color: T2 }}>This is not available right now.</div>
    if (!address) return <Err text="Sign in to use other networks." />
    if (state === 'locked') return <Err text="This wallet was set up on another device. Open this page there." />
    if (state === 'setup') return <div style={{ fontFamily: F }}>{setupError && <Err text={setupError} />}<Setup address={address} onDone={a => ready(a)} /></div>
    return null
  })()

  const NETWORKS = [
    { id: 'Arc', note: 'Native USDC on Arc', color: '#1259F5', isNew: true },
    { id: 'Solana', note: 'Native USDC on Solana', color: '#14F195', isNew: false },
    ...EVM_DEPOSIT_CHAINS.map(c => ({ id: c, note: `Native USDC on ${c}`, color: '#627EEA', isNew: false })),
  ]
  const disc = (name: string, color: string) => (
    <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 600 }}>{name.charAt(0)}</span>
  )
  const picked = NETWORKS.find(n => n.id === depositNet)

  // ── Deposit crypto ────────────────────────────────────────────────────────
    const needsProxim = !!depositNet
    // Every network pays into the NAN account, so the account must be set up first.
    const gate = needsProxim ? proximGate : null
    return (
      <div style={{ fontFamily: F, color: TEXT }}>
        <button onClick={() => setChooseOpen(true)} className="nan-home-hit" aria-haspopup="dialog"
          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '10px 16px', marginBottom: 14, border: `1px solid ${BDR}`, borderRadius: 18, background: 'var(--nan-surface)', fontFamily: F, color: TEXT, textAlign: 'left', cursor: 'pointer' }}>
          {picked ? <NetworkLogo name={picked.id} size={40} /> : disc('?', '#8A94A6')}
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 12, color: T2 }}>Network</span>
            <span style={{ display: 'block', fontSize: 16, fontWeight: 600 }}>{picked ? picked.id : 'Choose the network'}</span>
          </span>
          <ChevronRight size={16} color={T3} />
        </button>

        {!depositNet && <div style={{ fontSize: 14, color: T2, textAlign: 'center', padding: '8px 0' }}>Choose a network.</div>}

        {gate}
        {needsProxim && !gate && loadError && <Err text={loadError} />}
        {needsProxim && !gate && info === null && <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}><Loader2 size={20} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>}
        {depositNet && !gate && (isArc || info !== null) && !depositAddr && <Card><div style={{ fontSize: 14, color: T2 }}>No deposit address yet. Try again.</div></Card>}

        {depositNet && !gate && depositAddr && (
          <Card>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
              <div style={{ background: '#fff', padding: 12, borderRadius: 16, lineHeight: 0 }}><QRCodeSVG value={depositAddr} size={160} level="M" role="img" aria-label="Deposit address QR code" /></div>
            </div>
            <div style={{ background: 'var(--nan-surface2)', borderRadius: 12, padding: '12px 14px', fontFamily: MONO, fontSize: 13, lineHeight: 1.5, wordBreak: 'break-all' }}>{depositAddr}</div>
            <div style={{ marginTop: 12 }}><Btn onClick={copy}>{copied ? <><Check size={18} /> Copied</> : <><Copy size={18} /> Copy address</>}</Btn></div>
            <p style={{ margin: '12px 0 0', fontSize: 12.5, lineHeight: 1.5, color: T2 }}>
              {isArc
                ? 'USDC sent here is added to your Nαn balance.'
                : isSolana
                  ? 'Added to your Nαn balance as USDC on Arc after a few minutes.'
                  : `Added to your Nαn balance as USDC on Arc after a few minutes. The same address works on ${info?.evmChains.join(', ')}.`}
            </p>
            {needsProxim && !isSolana && <div style={{ marginTop: 10 }}><Btn ghost onClick={() => void check()} disabled={checking}>{checking ? 'Checking…' : 'I sent it, check now'}</Btn></div>}
          </Card>
        )}
        {depositNet && (
          <div role="note" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12.5, lineHeight: 1.5, color: T3 }}>
            <TriangleAlert size={15} color="#F59E0B" style={{ flexShrink: 0, marginTop: 1 }} />
            <span>Only send USDC on this network.</span>
          </div>
        )}
        {error && <Err text={error} />}

        {chooseOpen && (
          <Sheet title="Choose the network" onClose={() => setChooseOpen(false)}>
            <div style={{ fontSize: 13, color: T2, margin: '-6px 0 10px' }}>The chain you are sending USDC on</div>
            {NETWORKS.map((n, i) => (
              <button key={n.id} disabled={n.id !== 'Arc'} onClick={() => { if (n.id !== 'Arc') return; setDepositNet(n.id); setChooseOpen(false); setError('') }}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, padding: '8px 0', border: 'none', borderTop: i ? `1px solid ${BDR}` : 'none', background: 'none', fontFamily: F, color: TEXT, textAlign: 'left', cursor: n.id === 'Arc' ? 'pointer' : 'not-allowed', opacity: n.id === 'Arc' ? 1 : 0.55 }}>
                <NetworkLogo name={n.id} size={40} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 600 }}>{n.id}{n.isNew && <span style={{ fontSize: 10.5, fontWeight: 600, color: BLUE, border: `1px solid ${BLUE}`, borderRadius: 8, padding: '1px 7px' }}>NEW</span>}{n.id !== 'Arc' && <span style={{ fontSize: 10.5, fontWeight: 600, color: T2, border: `1px solid ${BDR}`, borderRadius: 8, padding: '1px 7px' }}>Coming soon</span>}</span>
                  <span style={{ display: 'block', fontSize: 13, color: T2 }}>{n.note}</span>
                </span>
                {n.id === 'Arc' && <ChevronRight size={16} color={T3} />}
              </button>
            ))}
          </Sheet>
        )}
      </div>
    )
}

export const DepositCryptoPage = () => <NetworksPage />
