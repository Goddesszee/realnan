import React, { useState, useRef, useEffect, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Copy, ArrowUpRight, ArrowDownLeft, Check, ExternalLink,
  AlertCircle, X, ChevronRight, Wallet, Share2, Activity, Download,
  AtSign, CheckCircle2, ScanLine, Landmark,
} from 'lucide-react'
import { ConnectKitButton } from 'connectkit'
import { QRCodeSVG } from 'qrcode.react'
import { useWriteContract, useWaitForTransactionReceipt, useSwitchChain, useAccount, useReadContract } from 'wagmi'
import { erc20Abi, isAddress } from 'viem'
import { RecipientModeTabs, type RecipientMode } from '../ui/RecipientModeTabs'
import { SendAbroadPage } from './SendAbroadPage'
import { setBackOverride } from '../../lib/back-override'
import { toast } from 'sonner'
import { Card } from '../ui/Card'
import { BackButton } from '../ui/BackButton'
import { Textarea } from '../ui/Input'
import { Badge } from '../ui/Badge'
import { useAppStore, ActivityItem } from '../../store/appStore'
import { formatAddress, formatBalance, formatUSDC, parseOnchainError } from '../../utils/format'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import { sendFromPasskeyWallet } from '../CirclePasskeyLogin'
import { TokenLogo } from '../ui/TokenLogo'
import { RateNote } from '../ui/RateNote'
import { usePortfolioBalances } from '../../hooks/usePortfolioBalances'
import { getUsdc, requireChain } from '@/onchain-facts'
import { Amount, usdcDecimalsFor } from '@/onchain-money'
import { downloadReceipt, shareReceipt } from '../../lib/receipt'
import { TxReceiptCard } from '../ui/TxReceiptCard'
import { AnimatedNumber } from '../ui/AnimatedNumber'
import { haptic } from '../../hooks/useHaptics'
import { useNanName } from '../../hooks/useNanName'
import { getClientKey } from '../../lib/circle-session'

const ARC_ID = 5042
const SANS = 'DM Sans, -apple-system, sans-serif'

// ── Supported send tokens ─────────────────────────────────────────────────────
const SEND_TOKENS = [
  { symbol: 'USDC', label: 'USD Coin',  address: '0x3600000000000000000000000000000000000000' as `0x${string}`, decimals: 6, color: '#2775CA' },
  { symbol: 'EURC', label: 'Euro Coin', address: '0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1' as `0x${string}`, decimals: 6, color: '#0099CC' },
] as const
type SendToken = typeof SEND_TOKENS[number]

// ── "Transfer to" choices on the mobile Send screen ──────────────────────────
const SEND_TO_OPTIONS: { id: RecipientMode; title: string; Icon: typeof AtSign }[] = [
  { id: 'bank', title: 'Bank account', Icon: Landmark },
  { id: 'name', title: 'Nαn name', Icon: AtSign },
  { id: 'address', title: 'Crypto address', Icon: Wallet },
]

// ── QR Scanner Modal ──────────────────────────────────────────────────────────
/** Pull a recipient out of whatever the QR contains: 0x address, ethereum: URI, URL containing an address, or @handle. */
function parseScanned(raw: string): string {
  const text = raw.trim()
  const addr = text.match(/0x[0-9a-fA-F]{40}/)?.[0]
  if (addr) return addr
  const handle = text.match(/^@?([a-z0-9][a-z0-9-]{1,30})$/i)?.[1]
  return handle && /^@/.test(text) ? `@${handle.toLowerCase()}` : ''
}

export function QRScanModal({ onScan, onClose, embedded }: { onScan: (addr: string) => void; onClose: () => void; /** Only the camera view, to sit inside a card that has its own title and close button. */ embedded?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState('')
  const [hint, setHint] = useState('Point camera at a wallet QR code')
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number>(0)
  const doneRef = useRef(false)
  const onScanRef = useRef(onScan)
  // oxlint-disable-next-line react/refs -- intentional stable-ref sync pattern; assignment is outside JSX
  onScanRef.current = onScan

  const stopStream = useCallback(() => {
    cancelAnimationFrame(rafRef.current)
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
  }, [])

  const finish = useCallback((raw: string) => {
    if (doneRef.current) return
    const addr = parseScanned(raw)
    if (!addr) { setHint('That QR is not a wallet address. Try another'); return }
    doneRef.current = true
    stopStream()
    onScanRef.current(addr)
  }, [stopStream])

  useEffect(() => {
    let active = true
    if (!navigator.mediaDevices?.getUserMedia) {
      // oxlint-disable-next-line react/set-state-in-effect -- unavoidable: sets error before async camera setup
      setErr('Camera is not available in this browser. Paste the address instead.')
      return
    }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then(async stream => {
        if (!active) { stream.getTracks().forEach(t => t.stop()); return }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        try { await video.play() } catch { /* autoplay is allowed for muted inline video */ }

        type BD = { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> }
        const BDCtor = (window as unknown as { BarcodeDetector?: { new(o: object): BD } }).BarcodeDetector
        const detector = BDCtor ? new BDCtor({ formats: ['qr_code'] }) : null
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        const jsQR = detector ? null : (await import('jsqr')).default

        const tick = async () => {
          if (!active || doneRef.current) return
          try {
            if (video.readyState >= 2 && video.videoWidth) {
              if (detector) {
                const codes = await detector.detect(video)
                if (codes.length) finish(codes[0].rawValue)
              } else if (jsQR && ctx) {
                const w = 480, h = Math.round((video.videoHeight / video.videoWidth) * w)
                canvas.width = w; canvas.height = h
                ctx.drawImage(video, 0, 0, w, h)
                const img = ctx.getImageData(0, 0, w, h)
                const res = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' })
                if (res?.data) finish(res.data)
              }
            }
          } catch { /* keep scanning */ }
          if (active && !doneRef.current) rafRef.current = requestAnimationFrame(() => { void tick() })
        }
        rafRef.current = requestAnimationFrame(() => { void tick() })
      })
      .catch((e: unknown) => {
        if (!active) return
        const name = (e as { name?: string })?.name
        setErr(name === 'NotAllowedError' ? 'Camera permission denied. Allow camera access for this site in your browser settings, or paste the address.'
          : name === 'NotFoundError' ? 'No camera found on this device. Paste the address instead.'
          : 'Could not open the camera. Paste the address instead.')
      })
    return () => { active = false; stopStream() }
  }, [finish, stopStream])

  const scanner = err ? (
          <div style={{ color: '#F87171', fontSize: 13, textAlign: 'center', padding: '40px 0', lineHeight: 1.5 }}>{err}</div>
        ) : (
          <div style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', background: '#000', aspectRatio: '1' }}>
            <video ref={videoRef} playsInline muted autoPlay style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            {['tl','tr','bl','br'].map(pos => (
              <div key={pos} style={{
                position: 'absolute', width: 28, height: 28,
                top: pos.startsWith('t') ? 16 : undefined, bottom: pos.startsWith('b') ? 16 : undefined,
                left: pos.endsWith('l') ? 16 : undefined, right: pos.endsWith('r') ? 16 : undefined,
                borderTop: pos.startsWith('t') ? '3px solid #0B4FE0' : 'none', borderBottom: pos.startsWith('b') ? '3px solid #0B4FE0' : 'none',
                borderLeft: pos.endsWith('l') ? '3px solid #0B4FE0' : 'none', borderRight: pos.endsWith('r') ? '3px solid #0B4FE0' : 'none',
              }} />
            ))}
            <div style={{ position: 'absolute', bottom: 12, left: 0, right: 0, textAlign: 'center', color: 'rgba(255,255,255,0.8)', fontSize: 12 }}>{hint}</div>
          </div>
        )
  if (embedded) return <div>{scanner}</div>

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.92)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 360, padding: '0 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <span style={{ color: '#fff', fontSize: 16, fontWeight: 600 }}>Scan QR code</span>
          <button type="button" onClick={() => { stopStream(); onClose() }} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', padding: 8 }}><X size={22} /></button>
        </div>
        {scanner}
        <button type="button" onClick={() => { stopStream(); onClose() }} style={{ width: '100%', marginTop: 16, padding: '12px 0', borderRadius: 12, background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Cancel</button>
      </div>
    </div>
  )
}

function useTokenBalance(tokenAddress: `0x${string}`, decimals: number, address: string) {
  const { data: rawBalance, isLoading, refetch } = useReadContract({
    address: tokenAddress,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address as `0x${string}`] : undefined,
    chainId: ARC_ID,
    query: { enabled: !!address },
  })
  const rawNum = rawBalance !== undefined ? Number(rawBalance) / 10 ** decimals : 0
  const balance = rawBalance !== undefined ? (Number(rawBalance) / 10 ** decimals).toFixed(2) : null
  return { balance, rawNum, isLoading, refetch, loaded: rawBalance !== undefined }
}

function useWalletBalance(address: string) {
  const usdcFact = getUsdc(ARC_ID)
  const { data: rawBalance, isLoading, refetch } = useReadContract({
    address: usdcFact?.address as `0x${string}`,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address as `0x${string}`] : undefined,
    chainId: ARC_ID,
    query: { enabled: !!address && !!usdcFact },
  })
  const rawNum = rawBalance !== undefined
    ? parseFloat(Amount.fromRaw(rawBalance, usdcDecimalsFor(ARC_ID)).toFixed(6))
    : 0
  const balance = rawBalance !== undefined
    ? Amount.fromRaw(rawBalance, usdcDecimalsFor(ARC_ID)).toFixed(2)
    : null
  return { balance, rawNum, isLoading, refetch }
}

// ── Live token list: USDC (passed in) + EURC (live read) ─────────────────────
const EURC_ADDRESS = '0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1' as `0x${string}`

function TokenList({ address, usdcBalance }: { address: string; usdcBalance: string }) {
  const { balance: eurcBalance, isLoading: eurcLoading } = useTokenBalance(EURC_ADDRESS, 6, address)
  const tokens = [
    { name: 'USD Coin',  symbol: 'USDC', balance: usdcBalance,          color: '#2775CA' },
    { name: 'Euro Coin', symbol: 'EURC', balance: eurcBalance ?? '0.00', color: '#0099CC', loading: eurcLoading },
  ]
  return (
    <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 16, overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px 8px', fontSize: 12, fontWeight: 600, color: 'var(--nan-text3)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
        Assets
      </div>
      {tokens.map((token, i) => (
        <div key={token.symbol} style={{
          display: 'flex', alignItems: 'center', gap: 12,
          padding: '12px 16px',
          borderTop: i === 0 ? 'none' : '1px solid var(--nan-bdr)',
        }}>
          <TokenLogo symbol={token.symbol} size={38} radius={12} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-text)', marginBottom: 2 }}>{token.name}</div>
            <div style={{ fontSize: 11, fontWeight: 600, color: token.color }}>{token.symbol}</div>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0 }}>
            {'loading' in token && token.loading
              ? <div style={{ width: 48, height: 14, borderRadius: 6, background: 'var(--nan-surface2)', animation: 'nan-pulse 1.2s ease-in-out infinite' }} />
              : <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-text)', fontFamily: 'JetBrains Mono, monospace' }}>{token.balance}</div>
            }
            <div style={{ fontSize: 11, color: 'var(--nan-text3)' }}>{token.symbol}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

type WalletSubView = 'main' | 'send' | 'send_confirm' | 'send_success' | 'receive'

export function WalletPage({ initialSubView = 'main' }: { initialSubView?: WalletSubView }) {
  const [subView, setSubView] = useState<WalletSubView>(initialSubView)
  const { agentPermissions, addActivity, activity, auth, setMainWalletBalance, setActiveView, touchContact } = useAppStore()
  // When opened directly as 'send' or 'receive' from another page (e.g. Home),
  // pressing Back should return to the previous page instead of the wallet main view.
  const launchedAsSendOrReceive = initialSubView === 'send' || initialSubView === 'receive'
  const handleBack = () => {
    if (launchedAsSendOrReceive) {
      setActiveView('home')
    } else {
      setSubView('main')
    }
  }
  const { address: wagmiAddress, chainId } = useAccount()
  // Circle wallet users don't connect via wagmi — fall back to circleWalletAddress
  const address = wagmiAddress ?? (auth?.circleWalletAddress as `0x${string}` | undefined)
  const isCircleUser = !wagmiAddress && !!auth?.circleWalletAddress
  const [copied, setCopied] = useState(false)
  // Hydration guard: wait one tick before deciding address is absent
  const [hydrated, setHydrated] = useState(false)
  /* eslint-disable react/set-state-in-effect */
  useEffect(() => { setHydrated(true) }, [])
  /* eslint-enable react/set-state-in-effect */

  const chain = requireChain(ARC_ID)
  const { balance, rawNum, isLoading, refetch } = useWalletBalance(address ?? '')

  // Keep global store in sync so Agent Chat always has the real main wallet balance
  useEffect(() => {
    if (balance !== null && address) {
      setMainWalletBalance(balance, address)
    }
  }, [balance, address, setMainWalletBalance])

  const handleCopy = () => {
    if (!address) return
    void navigator.clipboard.writeText(address)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    toast.success('Address copied')
  }

  // Don't flash "Connect wallet" before the store has rehydrated from localStorage
  if (!hydrated) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 240 }}>
        <div style={{ width: 32, height: 32, border: '3px solid rgba(11,79,224,0.2)', borderTopColor: 'var(--nan-blue)', borderRadius: '50%', animation: 'nan-spin 0.8s linear infinite' }} />
      </div>
    )
  }

  if (!address) {
    // Only show Connect Wallet if user is NOT logged in via Circle (no auth at all)
    const isLoggedInViaCircle = !!auth?.email
    if (isLoggedInViaCircle) {
      // Circle user logged in but wallet not yet loaded — show loading
      return (
        <div style={{ width: '100%', padding: '48px 24px', textAlign: 'center', fontFamily: SANS }}>
          <div style={{ width: 48, height: 48, border: '3px solid rgba(11,79,224,0.2)', borderTopColor: 'var(--nan-blue)', borderRadius: '50%', animation: 'nan-spin 0.8s linear infinite', margin: '0 auto 20px' }} />
          <p style={{ fontSize: 14, color: 'var(--nan-text2)' }}>Loading your wallet…</p>
        </div>
      )
    }
    return (
      <div style={{ width: '100%', padding: '48px 24px', textAlign: 'center', fontFamily: SANS }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
          <Wallet size={28} color="var(--nan-text3)" />
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 600, color: 'var(--nan-text)', marginBottom: 8, letterSpacing: '-0.02em' }}>
          Connect your wallet
        </h2>
        <p style={{ fontSize: 14, color: 'var(--nan-text2)', marginBottom: 28, lineHeight: 1.5 }}>
          Connect a wallet to view your balance, send and receive USDC.
        </p>
        <ConnectKitButton />
      </div>
    )
  }

  if (subView === 'send' || subView === 'send_confirm' || subView === 'send_success') {
    return (
      <SendFlow
        address={address}
        chainId={chainId}
        isCircleUser={isCircleUser}
        isPasskeyUser={!!auth?.isPasskeyUser}
        onBack={handleBack}
        onSuccess={() => { void refetch(); handleBack() }}
        addActivity={addActivity}
        touchContact={touchContact}
      />
    )
  }

  if (subView === 'receive') {
    return <ReceiveView address={address} onBack={handleBack} />
  }

  const agentReserved = agentPermissions.dailyLimit
  const available = Math.max(0, rawNum - agentReserved)

  return (
    <div className="max-w-lg mx-auto px-4 py-6 space-y-4 pb-28 lg:pb-8">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <BackButton from="wallet" />
          <h1 className="text-xl font-bold text-nan" style={{ fontFamily: SANS }}>Wallet</h1>
        </div>
        <Badge variant="default" size="sm">{chain.name}</Badge>
      </div>

      {/* Balance card */}
      <div style={{
        background: 'linear-gradient(145deg,var(--nan-surface) 0%,var(--nan-surface2) 50%,var(--nan-surface) 100%)',
        borderRadius: 16, padding: '20px 20px 16px',
        boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
      }}>
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.45)', letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 6, fontFamily: 'JetBrains Mono, Menlo, monospace' }}>
          Total Balance
        </div>
        {isLoading ? (
          <div style={{ height: 48, width: 160, background: 'rgba(255,255,255,0.08)', borderRadius: 10, marginBottom: 16 }} />
        ) : (
          <div style={{ fontSize: 40, fontWeight: 600, color: '#FFFFFF', letterSpacing: '-1.5px', fontFamily: 'JetBrains Mono, Menlo, monospace', marginBottom: 16 }}>
            <AnimatedNumber value={parseFloat(balance ?? '0')} decimals={2} duration={800} />{' '}
            <span style={{ fontSize: 18, color: 'rgba(255,255,255,0.5)' }}>USDC</span>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
          {[
            { label: 'Available', val: `${formatUSDC(available)} USDC` },
            { label: 'Agent reserved', val: `${formatUSDC(agentReserved)} USDC` },
          ].map(({ label, val }) => (
            <div key={label} style={{ background: 'rgba(255,255,255,0.07)', borderRadius: 10, padding: '10px 12px' }}>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)', marginBottom: 4 }}>{label}</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#fff', fontFamily: 'JetBrains Mono, Menlo, monospace' }}>{val}</div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            onClick={() => setSubView('send')}
            style={{
              flex: 1, padding: '12px', borderRadius: 10, background: 'var(--nan-blue)', color: '#ffffff',
              fontWeight: 600, fontSize: 14, border: 'none', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              fontFamily: SANS,
            }}
          >
            <ArrowUpRight size={16} /> Send
          </button>
          <button
            onClick={() => setSubView('receive')}
            style={{
              flex: 1, padding: '12px', borderRadius: 10, background: 'var(--nan-surface2)',
              color: '#fff', fontWeight: 600, fontSize: 14,
              border: '1px solid rgba(255,255,255,0.15)', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              fontFamily: SANS,
            }}
          >
            <ArrowDownLeft size={16} /> Receive
          </button>
        </div>
      </div>

      {/* Wallet address */}
      <Card padding="md">
        <div className="text-xs font-bold text-nan3 uppercase tracking-wider mb-3">Wallet address</div>
        <div className="flex items-center gap-2">
          <div className="flex-1 nan-surface-fix rounded-xl px-3 py-2.5 min-w-0">
            <div className="text-sm font-mono text-nan truncate">
              {address.slice(0,10)}...{address.slice(-8)}
            </div>
          </div>
          <button onClick={handleCopy} className="w-10 h-10 flex items-center justify-center rounded-xl nan-surface-fix hover:nan-surface2-fix text-nan transition-colors flex-shrink-0">
            {copied ? <Check size={16} className="text-nan" /> : <Copy size={16} />}
          </button>
          <button onClick={() => setSubView('receive')} className="w-10 h-10 flex items-center justify-center rounded-xl nan-surface-fix hover:nan-surface2-fix text-nan transition-colors flex-shrink-0">
            <Share2 size={16} />
          </button>
        </div>
        <div className="mt-3 flex items-center gap-2 text-xs text-nan2">
          <span className="w-1.5 h-1.5 rounded-full bg-[#0B4FE0]" />
          Connected to {chain.name}
          <a
            href={`${chain.explorerBase}/address/${address}`}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-auto flex items-center gap-1 font-semibold hover:opacity-70 transition-opacity"
          >
            Explorer <ExternalLink size={11} />
          </a>
        </div>
      </Card>

      {/* Token list */}
      <TokenList address={address} usdcBalance={balance ?? '0.00'} />

      {/* Recent transactions */}
      <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 16, overflow: 'hidden' }}>
        <div style={{ padding: '12px 16px 8px', fontSize: 12, fontWeight: 600, color: 'var(--nan-text3)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
          Recent Transactions
        </div>
        {activity.length === 0 ? (
          <div style={{ padding: '24px 16px', textAlign: 'center' }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--nan-surface2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 8px' }}>
              <Activity size={16} color="var(--nan-text3)" />
            </div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--nan-text)', marginBottom: 3 }}>No transactions yet</div>
            <div style={{ fontSize: 11, color: 'var(--nan-text3)' }}>Send or receive USDC to get started</div>
          </div>
        ) : (
          activity.slice(0, 5).map((item, i) => {
            const isIn = item.sign === '+'
            return (
              <div key={item.id} style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '12px 16px',
                borderTop: i === 0 ? 'none' : '1px solid var(--nan-bdr)',
              }}>
                <div style={{
                  width: 36, height: 36, borderRadius: 10, flexShrink: 0,
                  background: isIn ? 'rgba(16,185,129,0.10)' : 'rgba(239,68,68,0.10)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {isIn
                    ? <ArrowDownLeft size={15} color="#10B981" />
                    : <ArrowUpRight size={15} color="#EF4444" />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.description}</div>
                  <div style={{ fontSize: 11, color: 'var(--nan-text3)', marginTop: 1 }}>{item.counterparty || new Date(item.timestamp).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</div>
                </div>
                <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 13, fontWeight: 600, color: isIn ? '#10B981' : '#EF4444', flexShrink: 0 }}>
                  {item.sign}{item.amount}
                </span>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

// ─── Send Flow ────────────────────────────────────────────────────────────────

type SendStep = 'recipient' | 'amount' | 'note' | 'review' | 'submitting' | 'success' | 'error'

function useIsDesktop() {
  const mq = typeof window !== 'undefined' ? window.matchMedia('(min-width: 769px)') : null
  const [isDesktop, setIsDesktop] = React.useState(mq ? mq.matches : false)
  React.useEffect(() => {
    if (!mq) return
    const h = (e: MediaQueryListEvent) => setIsDesktop(e.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return isDesktop
}

type SendPrefill = { to: string; amount: string; note: string; currency: string }
let lastPrefill: { v: SendPrefill; at: number } | null = null
/**
 * The recipient typed or scanned on Home, handed over through storage. It is read once and removed, but kept in memory for a few
 * seconds so that if the Send screen is drawn a second time while opening, that draw still has the recipient and does not fall back
 * to the "Transfer to" picker.
 */
function takeSendPrefill(): SendPrefill | null {
  try {
    const raw = localStorage.getItem('nan_send_prefill')
    if (raw) {
      localStorage.removeItem('nan_send_prefill')
      const v = JSON.parse(raw) as SendPrefill
      if (v && typeof v.to === 'string' && v.to) lastPrefill = { v, at: Date.now() }
    }
  } catch { /* storage unavailable */ }
  if (lastPrefill && Date.now() - lastPrefill.at > 8000) lastPrefill = null
  return lastPrefill?.v ?? null
}

function SendFlow({
  address: _address,
  chainId,
  isCircleUser,
  isPasskeyUser,
  onBack,
  onSuccess,
  addActivity,
  touchContact,
}: {
  address: string
  chainId?: number
  isCircleUser?: boolean
  isPasskeyUser?: boolean
  onBack: () => void
  onSuccess: () => void
  addActivity: (item: Omit<ActivityItem, 'id' | 'timestamp'>) => void
  touchContact: (address: string, amount: number) => void
}) {
  const isDesktop = useIsDesktop()
  // Read send prefill written by App.tsx when the user arrives via the invoice ?send=1 deep-link
  const [initPrefill] = React.useState<SendPrefill | null>(takeSendPrefill)

  const [step, setStep] = useState<SendStep>(initPrefill?.to ? 'amount' : 'recipient')
  const [selectedToken, setSelectedToken] = useState<SendToken>(SEND_TOKENS[0])
  const [recipient, setRecipient] = useState(initPrefill?.to ?? '')
  const [amount, setAmount] = useState(initPrefill?.amount ?? '')
  const [note, setNote] = useState(initPrefill?.note ?? '')
  const [recipientError, setRecipientError] = useState('')
  const [amountError, setAmountError] = useState('')
  const [resolvedName, setResolvedName] = useState<string | null>(null)
  const [showQRScan, setShowQRScan] = useState(false)
  const [mode, setMode] = useState<RecipientMode>(() => (initPrefill?.to?.startsWith('0x') ? 'address' : 'name'))
  const { lookup, resolving: nameResolving } = useNanName()

  const onRecipientInput = (raw: string) => {
    // In NAN-name mode the @ is added for the user, so "zara" becomes "@zara".
    const v = mode === 'name' && raw.trim() && !raw.trim().startsWith('@') && !raw.trim().startsWith('0x') ? `@${raw.trim()}` : raw
    setRecipient(v); setRecipientError(''); setResolvedName(null)
  }
  const changeMode = (m: RecipientMode) => {
    if (m === mode) return
    setMode(m)
    // Clear a value that does not fit the newly chosen way of entering the recipient.
    if (m === 'bank' || (m === 'name' && recipient.startsWith('0x')) || (m === 'address' && recipient.startsWith('@'))) {
      setRecipient(''); setRecipientError(''); setResolvedName(null)
    }
  }
  // Mobile starts on a "Send to" picker; a prefilled recipient skips it.
  const [picked, setPicked] = useState<boolean>(Boolean(initPrefill?.to))
  const pickMode = (m: RecipientMode) => { changeMode(m); setPicked(true) }
  const scanned = (addr: string) => { setMode(addr.startsWith('@') ? 'name' : 'address'); setPicked(true) }
  const recipientRef = React.useRef(recipient)
  const amountRef = React.useRef(amount)
  const noteRef = React.useRef(note)
  React.useEffect(() => { recipientRef.current = recipient }, [recipient])
  React.useEffect(() => { amountRef.current = amount }, [amount])
  React.useEffect(() => { noteRef.current = note }, [note])

  const { switchChain } = useSwitchChain()
  const { rawNum, loaded: balanceLoaded, refetch: refetchBalance } = useTokenBalance(selectedToken.address, selectedToken.decimals, _address)
  // The Home total adds up every network, EURC and bank balances. Only the selected token on Arc can be sent here, so say so.
  const portfolio = usePortfolioBalances(_address)
  const otherUsd = Number(String(portfolio.nonArcTotalUsd).replace(/[^0-9.-]/g, ''))
  const otherHint = Number.isFinite(otherUsd) && otherUsd >= 0.01
    ? `You also hold about $${otherUsd.toFixed(2)} on other networks. Only ${selectedToken.symbol} on Arc can be sent from here. Move it to Arc first.`
    : `Only ${selectedToken.symbol} on Arc can be sent from here. Your Home total also counts other tokens, other networks and bank balances.`
  const { writeContract, data: txHash, isPending, error: writeError, reset } = useWriteContract()
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash: txHash, pollingInterval: 1000 })
  const isWrongChain = chainId !== undefined && chainId !== ARC_ID
  // Circle user-controlled wallet send path
  const circleTx = useCircleTransaction()
  const circleStatus  = circleTx.status
  const circleTxHash  = circleTx.txHash
  const circleError   = circleTx.error
  // Keep a ref so the .then()/.catch() closures always read the latest error
  const circleErrorRef = React.useRef<string | undefined>(undefined)
  React.useEffect(() => { circleErrorRef.current = circleError }, [circleError])

  React.useEffect(() => {
    if (isSuccess && txHash) {
      haptic('success')
      setStep('success')
      touchContact(recipientRef.current, parseFloat(amountRef.current))
      addActivity({
        type: 'sent',
        description: noteRef.current || `Sent ${selectedToken.symbol}`,
        token: selectedToken.symbol,
        amount: parseFloat(amountRef.current),
        sign: '-',
        status: 'confirmed',
        counterparty: formatAddress(recipientRef.current),
        txHash,
      })
      toast.success(`Sent ${amountRef.current} ${selectedToken.symbol} successfully`)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuccess, txHash])

  React.useEffect(() => {
    if (writeError) {
      const msg = parseOnchainError(writeError)
      if (!msg.includes('cancelled')) {
        setStep('error')
        toast.error(msg)
      } else {
        setStep('review')
        reset()
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [writeError])

  const isCirclePending = (isCircleUser || isPasskeyUser) && (circleStatus === 'creating' || circleStatus === 'approving' || circleStatus === 'polling')
  // If Circle hook hits error/failed while we think we're submitting, surface it
  React.useEffect(() => {
    if (step === 'submitting' && (isCircleUser || isPasskeyUser) && (circleStatus === 'error' || circleStatus === 'failed')) {
      setStep('error')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [circleStatus])
  const displayStep: SendStep = (isPending || isConfirming || isCirclePending) ? 'submitting' : step

  // The moment a send succeeds, every balance read starts again, so the new balance shows at once instead of on the next timer.
  const queryClient = useQueryClient()
  useEffect(() => {
    if (step !== 'success') return
    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['readContract'] }); void queryClient.invalidateQueries({ queryKey: ['readContracts'] }); void queryClient.invalidateQueries({ queryKey: ['balance'] }) }
    refresh()
    // Chain nodes can lag a block behind a confirmed send, so it reads once more shortly after.
    const t = setTimeout(refresh, 2_000)
    return () => clearTimeout(t)
  }, [step, queryClient])

  // The page header's back arrow steps back through the send steps, so there is only one back button.
  useEffect(() => {
    const nested = displayStep === 'recipient' ? picked : (displayStep === 'amount' || displayStep === 'note' || displayStep === 'review')
    if (!nested) return
    setBackOverride(() => {
      if (displayStep === 'recipient') setPicked(false)
      else setStep(displayStep === 'review' ? 'note' : displayStep === 'note' ? 'amount' : 'recipient')
      return true
    })
    return () => setBackOverride(null)
  }, [displayStep, picked])

  const [autoAdvance, setAutoAdvance] = useState(false)
  useEffect(() => {
    if (!autoAdvance) return
    setAutoAdvance(false)
    void (async () => { if (await validateRecipient()) setStep('amount') })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAdvance])

  const validateRecipient = async (): Promise<boolean> => {
    if (!recipient) { setRecipientError('Recipient address is required'); return false }
    // NAN handle resolution: @name → address
    if (recipient.trim().startsWith('@')) {
      const handle = `@${recipient.trim().replace(/^@/, '').replace(/\s+/g, '').toLowerCase()}`
      const { address: resolved, failed } = await lookup(handle)
      if (failed) { setRecipientError('Could not reach the Nαn registry. Check your connection and try again.'); return false }
      if (!resolved) { setRecipientError(`"${handle}" is not registered on Nαn`); return false }
      setRecipient(resolved); setResolvedName(handle)
      setRecipientError(''); return true
    }
    if (!isAddress(recipient)) { setRecipientError('Enter a valid 0x address or @nanname'); return false }
    setRecipientError('')
    return true
  }

  const validateAmount = () => {
    const n = parseFloat(amount)
    if (!amount || isNaN(n) || n <= 0) { setAmountError('Enter a valid amount'); return false }
    if (!balanceLoaded) { void refetchBalance(); setAmountError('Could not read your wallet balance. Check your connection and try again.'); return false }
    if (n > rawNum) { setAmountError(`Insufficient balance. You have ${formatBalance(rawNum)} ${selectedToken.symbol}`); return false }
    setAmountError('')
    return true
  }

  const handleSend = () => {
    if (isPasskeyUser) {
      // Circle Modular Wallet (passkey/WebAuthn) path — uses sendFromPasskeyWallet
      const clientKey = getClientKey()
      if (!clientKey) {
        setStep('error')
        toast.error('VITE_CLIENT_KEY is not set')
        return
      }
      const rawAmount = BigInt(Math.round(parseFloat(amount) * 10 ** selectedToken.decimals))
      setStep('submitting')
      void sendFromPasskeyWallet({
        clientKey,
        to: recipient as `0x${string}`,
        amount: rawAmount,
      }).then(hash => {
        haptic('success')
        setStep('success')
        addActivity({
          type: 'sent',
          description: noteRef.current || `Sent ${selectedToken.symbol}`,
        token: selectedToken.symbol,
          amount: parseFloat(amountRef.current),
          sign: '-',
          status: 'confirmed',
          counterparty: formatAddress(recipientRef.current),
          txHash: hash,
        })
        toast.success(`Sent ${amountRef.current} ${selectedToken.symbol} successfully`)
      }).catch(err => {
        haptic('error')
        setStep('error')
        toast.error(err instanceof Error ? err.message : 'Transaction failed')
      })
      return
    }
    if (isCircleUser) {
      // Circle user-controlled wallet path: create transfer challenge on backend,
      // execute via sdk.execute() popup, then poll until COMPLETE
      setStep('submitting')
      void circleTx.sendTransfer({
        destinationAddress: recipient,
        amount,
        tokenAddress: selectedToken.address,
        blockchain: 'ARC',
      }).then(hash => {
        if (hash) {
          haptic('success')
          setStep('success')
          addActivity({
            type: 'sent',
            description: noteRef.current || `Sent ${selectedToken.symbol}`,
        token: selectedToken.symbol,
            amount: parseFloat(amountRef.current),
            sign: '-',
            status: 'confirmed',
            counterparty: formatAddress(recipientRef.current),
            txHash: hash,
          })
          toast.success(`Sent ${amountRef.current} ${selectedToken.symbol} successfully`)
        } else {
          // Read latest error from ref (the hook state may not be in closure)
          const err = circleErrorRef.current ?? 'Transaction failed'
          setStep('error')
          toast.error(err)
        }
      }).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Transaction failed'
        setStep('error')
        toast.error(msg)
      })
      return
    }
    if (isWrongChain) { switchChain({ chainId: ARC_ID }); return }
    const rawAmount = BigInt(Math.round(parseFloat(amount) * 10 ** selectedToken.decimals))
    writeContract({
      address: selectedToken.address,
      abi: erc20Abi,
      functionName: 'transfer',
      args: [recipient as `0x${string}`, rawAmount],
      chainId: ARC_ID,
    })
  }

  // ── desktop numpad key handler ─────────────────────────────────────────────
  const handleKey = (key: string) => {
    setAmountError('')
    if (key === 'backspace') { setAmount(a => a.slice(0, -1)); return }
    if (key === '.' && amount.includes('.')) return
    if (key === '.' && amount === '') { setAmount('0.'); return }
    if (amount === '0' && key !== '.') { setAmount(key); return }
    if (amount.split('.')[1]?.length >= 6) return
    setAmount(a => a + key)
  }

  // ── success ────────────────────────────────────────────────────────────────
  if (displayStep === 'success') {
    const finalTxHash = txHash ?? circleTxHash ?? undefined
    const successReceiptData = {
      amount: formatUSDC(parseFloat(amount)),
      sign: '-' as const,
      token: selectedToken.symbol,
      description: note ? note : `Sent ${formatUSDC(parseFloat(amount))} ${selectedToken.symbol}`,
      status: 'confirmed',
      timestamp: new Date().toISOString(),
      chain: 'Arc',
      counterparty: recipient,   // receiver
      sender: _address,          // own wallet = sender
      txHash: finalTxHash,
    }
    return (
      <div style={{
        minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: SANS, padding: '32px 24px',
      }}>
        <div style={{ maxWidth: 420, width: '100%', textAlign: 'center' }}>
          <div style={{
            width: 72, height: 72, borderRadius: '50%',
            background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.25)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            margin: '0 auto 20px',
          }}>
            <Check size={32} color="#10B981" />
          </div>
          <h2 style={{ fontSize: 26, fontWeight: 600, color: 'var(--nan-text)', letterSpacing: '-0.03em', marginBottom: 6 }}>Sent!</h2>
          <p style={{ fontSize: 14, color: 'var(--nan-text2)', marginBottom: 20 }}>
            {formatUSDC(parseFloat(amount))} {selectedToken.symbol} sent to {formatAddress(recipient)}
          </p>

          {/* Receipt: details, short hash with Copy, Download and Share */}
          {finalTxHash ? (
            <div style={{ marginBottom: 16 }}>
              <TxReceiptCard compact amount={formatUSDC(parseFloat(amount))} token={selectedToken.symbol} to={recipient} from={_address}
                network="Arc" status="Confirmed" txHash={finalTxHash} note={note || undefined} />
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 10, marginBottom: 16 }}>
              <button onClick={() => { void downloadReceipt(successReceiptData) }} style={{ flex: 1, height: 48, borderRadius: 24, background: 'var(--nan-blue)', border: 'none', color: '#fff', fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: SANS, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}>
                <Download size={15} /> Download Receipt
              </button>
              <button onClick={() => { void shareReceipt(successReceiptData) }} style={{ flex: 1, height: 48, borderRadius: 24, background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', color: 'var(--nan-text)', fontWeight: 600, fontSize: 14, cursor: 'pointer', fontFamily: SANS, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}>
                <Share2 size={15} /> Share
              </button>
            </div>
          )}

          <button onClick={onSuccess} style={{
            width: '100%', height: 50, borderRadius: 12,
            background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)',
            color: 'var(--nan-text)', fontWeight: 600, fontSize: 15, cursor: 'pointer', fontFamily: SANS,
          }}>Back to Wallet</button>
        </div>
      </div>
    )
  }

  // ── submitting ─────────────────────────────────────────────────────────────
  if (displayStep === 'submitting') {
    return (
      <div style={{
        minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        flexDirection: 'column', gap: 16, fontFamily: SANS,
      }}>
        <div style={{
          width: 64, height: 64, borderRadius: '50%',
          background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{ width: 28, height: 28, border: '2px solid #0B4FE0', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 600, color: 'var(--nan-text)', margin: 0 }}>
          {isCircleUser
            ? circleStatus === 'approving' ? 'Approve in popup' : circleStatus === 'polling' ? 'Confirming…' : 'Preparing…'
            : isPending ? 'Confirm in wallet' : 'Confirming…'}
        </h2>
        <p style={{ fontSize: 14, color: 'var(--nan-text2)', margin: 0 }}>
          {isCircleUser
            ? circleStatus === 'approving' ? 'Approve the transaction in the Circle popup.' : 'Waiting for blockchain confirmation…'
            : isPending ? 'Approve the transaction in your wallet.' : 'Waiting for blockchain confirmation…'}
        </p>
      </div>
    )
  }

  // ── DESKTOP layout ─────────────────────────────────────────────────────────
  if (isDesktop) {
    const numVal = parseFloat(amount) || 0
    const canProceedAmount = amount !== '' && numVal > 0 && numVal <= rawNum
    const KEYS = ['1','2','3','4','5','6','7','8','9','.','0','backspace']

    return (
      <div style={{
        minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: SANS, padding: '24px',
        background: 'var(--nan-bg)',
      }}>
        <div style={{
          width: '100%', maxWidth: 900,
          display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24,
          alignItems: 'start',
        }}>

          {/* ── Left: amount entry + numpad ── */}
          <div style={{
            background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)',
            borderRadius: 24, padding: '32px 28px', display: 'flex', flexDirection: 'column', gap: 0,
          }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 32 }}>
              <h2 style={{ fontSize: 20, fontWeight: 600, color: 'var(--nan-text)', letterSpacing: '-0.03em', margin: 0 }}>Send</h2>
              <button onClick={onBack} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4 }}>
                <X size={20} color="var(--nan-text2)" />
              </button>
            </div>

            {/* Amount display */}
            <div style={{ textAlign: 'center', marginBottom: 8 }}>
              <div style={{ fontSize: 56, fontWeight: 600, color: amount ? 'var(--nan-text)' : 'rgba(255,255,255,0.2)', letterSpacing: '-0.04em', fontFamily: 'JetBrains Mono, monospace', lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <span>{amount || '0'}</span>
                <span style={{ fontSize: 28, color: 'rgba(255,255,255,0.3)', fontWeight: 600 }}>{selectedToken.symbol}</span>
              </div>
              <div style={{ marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--nan-surface2)', borderRadius: 100, padding: '5px 14px' }}>
                <span style={{ fontSize: 13, color: 'var(--nan-text2)' }}>$ {(numVal).toFixed(2)}</span>
              </div>
            </div>
            <div style={{ textAlign: 'center', fontSize: 13, color: 'var(--nan-text3)', marginBottom: 20 }}>
              {formatBalance(rawNum)} {selectedToken.symbol} available
              <div style={{ fontSize: 12, marginTop: 4, lineHeight: 1.4 }}>{otherHint}</div>
            </div>
            {amountError && <p style={{ fontSize: 12, color: '#EF4444', textAlign: 'center', marginBottom: 8 }}>{amountError}</p>}

            {/* Quick amounts */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 16 }}>
              {['25%', '50%', '75%', 'Max'].map((lbl) => (
                <button key={lbl} onClick={() => {
                  const pct = lbl === 'Max' ? 1 : parseFloat(lbl) / 100
                  setAmount((rawNum * pct).toFixed(6).replace(/\.?0+$/, ''))
                  setAmountError('')
                }} style={{
                  height: 44, borderRadius: 12,
                  background: 'var(--nan-surface2)', border: '1px solid var(--nan-bdr)',
                  color: 'var(--nan-text)', fontSize: 14, fontWeight: 600,
                  cursor: 'pointer', fontFamily: SANS,
                }}>{lbl}</button>
              ))}
            </div>

            {/* Numpad */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {KEYS.map((k) => (
                <button key={k} onClick={() => handleKey(k)} style={{
                  height: 60, borderRadius: 14,
                  background: k === 'backspace' ? 'transparent' : 'var(--nan-surface2)',
                  border: k === 'backspace' ? 'none' : '1px solid var(--nan-bdr)',
                  color: 'var(--nan-text)', fontSize: k === 'backspace' ? 18 : 22,
                  fontWeight: 600, cursor: 'pointer', fontFamily: SANS,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  transition: 'background 0.1s',
                }}>
                  {k === 'backspace' ? '⌫' : k}
                </button>
              ))}
            </div>
          </div>

          {/* ── Right: recipient + confirm ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Recipient input */}
            <div style={{
              background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)',
              borderRadius: 24, padding: '28px',
            }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--nan-text3)', letterSpacing: '0.1em', textTransform: 'uppercase', display: 'block', marginBottom: 12 }}>
                Recipient
              </label>
              <RecipientModeTabs mode={mode} onChange={changeMode} />
              {mode === 'bank' && <SendAbroadPage />}
              {showQRScan && (
                <QRScanModal
                  onScan={addr => { scanned(addr); setRecipient(addr); setResolvedName(null); setRecipientError(''); setShowQRScan(false); setAutoAdvance(true) }}
                  onClose={() => setShowQRScan(false)}
                />
              )}
              {mode !== 'bank' && (<>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  placeholder={mode === 'name' ? '@nanname' : '0x…'}
                  value={recipient}
                  onChange={e => onRecipientInput(e.target.value)}
                  style={{
                    width: '100%', padding: '14px 16px', borderRadius: 12,
                    background: 'var(--nan-surface2)',
                    border: `1px solid ${recipientError ? '#EF4444' : resolvedName ? 'rgba(16,185,129,0.5)' : recipient.startsWith('@') ? 'rgba(11,79,224,0.35)' : 'var(--nan-bdr)'}`,
                    color: 'var(--nan-text)', fontSize: 14, fontFamily: 'JetBrains Mono, monospace',
                    outline: 'none', boxSizing: 'border-box', transition: 'border-color 0.15s',
                  }}
                />
                {nameResolving && (
                  <div style={{ position: 'absolute', right: 50, top: '50%', transform: 'translateY(-50%)' }}>
                    <div style={{ width: 16, height: 16, border: '2px solid #0B4FE0', borderTopColor: 'transparent', borderRadius: '50%', animation: 'nan-spin 0.7s linear infinite' }} />
                  </div>
                )}
                {resolvedName && !nameResolving && (
                  <div style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)' }}>
                    <CheckCircle2 size={16} color="#10B981" />
                  </div>
                )}
              </div>
              {recipient.startsWith('@') && !nameResolving && !resolvedName && !recipientError && (
                <div style={{ fontSize: 12, color: 'var(--nan-blue)', marginTop: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <AtSign size={11} /> Nαn handle. Will be resolved onchain
                </div>
              )}
              {nameResolving && <p style={{ fontSize: 12, color: 'var(--nan-text3)', marginTop: 6 }}>Resolving {recipient}…</p>}
              {resolvedName && !recipientError && (
                <div style={{ fontSize: 12, color: '#10B981', marginTop: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <CheckCircle2 size={12} /> {resolvedName} resolved
                </div>
              )}
              {recipientError && <p style={{ fontSize: 12, color: '#EF4444', marginTop: 6 }}>{recipientError}</p>}
              </>)}
            </div>

            {/* Note (optional) */}
            <div style={{
              background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)',
              borderRadius: 24, padding: '28px',
            }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--nan-text3)', letterSpacing: '0.1em', textTransform: 'uppercase', display: 'block', marginBottom: 12 }}>
                Note (optional)
              </label>
              <input
                type="text"
                placeholder="What's this for?"
                value={note}
                onChange={e => setNote(e.target.value)}
                style={{
                  width: '100%', padding: '14px 16px', borderRadius: 12,
                  background: 'var(--nan-surface2)', border: '1px solid var(--nan-bdr)',
                  color: 'var(--nan-text)', fontSize: 14, fontFamily: SANS,
                  outline: 'none', boxSizing: 'border-box',
                }}
              />
            </div>

            {/* Summary */}
            {(amount || recipient) && (
              <div style={{
                background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)',
                borderRadius: 24, padding: '20px 24px',
              }}>
                {[
                  { label: 'Sending', value: amount ? `${formatUSDC(numVal)} ${selectedToken.symbol}` : '-' },
                  { label: 'To', value: recipient ? formatAddress(recipient) : '-' },
                  { label: 'Fee', value: '~0.00 USDC' },
                ].map(({ label, value }) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--nan-bdr)' }}>
                    <span style={{ fontSize: 13, color: 'var(--nan-text2)' }}>{label}</span>
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-text)', fontFamily: 'JetBrains Mono, monospace' }}>{value}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Wrong chain */}
            {isWrongChain && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 12, padding: '12px 16px' }}>
                <AlertCircle size={15} color="#EF4444" />
                <span style={{ fontSize: 13, color: '#EF4444', flex: 1 }}>Switch to Arc to send.</span>
                <button onClick={() => switchChain({ chainId: ARC_ID })} style={{ fontSize: 12, fontWeight: 600, color: '#EF4444', background: 'none', border: 'none', cursor: 'pointer' }}>Switch</button>
              </div>
            )}

            {/* Confirm button */}
            <button
              disabled={!canProceedAmount || !recipient}
              onClick={() => {
                void (async () => { if (!validateAmount() || !await validateRecipient()) return; handleSend() })()
              }}
              style={{
                width: '100%', height: 56, borderRadius: 16,
                background: canProceedAmount && recipient ? 'var(--nan-blue)' : 'var(--nan-surface2)',
                border: 'none', cursor: canProceedAmount && recipient ? 'pointer' : 'not-allowed',
                color: canProceedAmount && recipient ? '#fff' : 'var(--nan-text3)',
                fontSize: 16, fontWeight: 600, fontFamily: SANS,
                boxShadow: canProceedAmount && recipient ? '0 4px 20px rgba(11,79,224,0.30)' : 'none',
                transition: 'all 0.15s',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              }}
            >
              <ArrowUpRight size={18} />
              {isWrongChain ? 'Switch Network First' : 'Confirm & Send'}
            </button>

            {displayStep === 'error' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 12, padding: '12px 16px' }}>
                <AlertCircle size={15} color="#EF4444" />
                <span style={{ fontSize: 13, color: '#EF4444', flex: 1 }}>
                  {(isCircleUser || isPasskeyUser)
                    ? (circleError ?? 'Something went wrong. Please try again.')
                    : parseOnchainError(writeError)}
                </span>
                <button onClick={() => { reset(); circleTx.reset(); setStep('review') }} style={{ fontSize: 12, fontWeight: 600, color: '#EF4444', background: 'none', border: 'none', cursor: 'pointer', flexShrink: 0 }}>Retry</button>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ── MOBILE layout ─────────────────────────────────────────────────────────
  return (
    <div style={{ width: '100%', padding: displayStep === 'recipient' && !picked ? '0 0 16px' : '0 0 100px', fontFamily: SANS }}>

      {/* Header: the page header above already has the title and the back arrow. The picker has no header row, so its cards start at the top. */}
      {!(displayStep === 'recipient' && !picked) && (
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <div style={{ flex: 1 }}>
          <div className="nan-page-title" style={{ fontSize: 18, fontWeight: 600, color: 'var(--nan-text)', letterSpacing: '-0.02em' }}>
            Send {selectedToken.symbol}
          </div>
          <div style={{ fontSize: 12, color: 'var(--nan-text3)', marginTop: 1 }}>
            {displayStep === 'recipient' && (picked ? (mode === 'bank' ? 'Send to a bank account' : 'Step 1 of 4. Recipient') : 'Choose who to send to')}
            {displayStep === 'amount' && 'Step 2 of 4. Amount'}
            {displayStep === 'note' && 'Step 3 of 4. Note'}
            {displayStep === 'review' && 'Step 4 of 4. Review'}
            {displayStep === 'error' && 'Transaction failed'}
          </div>
        </div>
        {displayStep === 'recipient' && mode !== 'bank' && (
          <button
            type="button"
            onClick={() => setShowQRScan(true)}
            title="Scan QR code"
            style={{
              width: 36, height: 36, borderRadius: 10, flexShrink: 0,
              background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', WebkitTapHighlightColor: 'transparent',
            }}>
            <ScanLine size={20} color="var(--nan-text)" />
          </button>
        )}
      </div>
      )}

      {showQRScan && (
        <QRScanModal
          onScan={addr => { scanned(addr); setRecipient(addr); setResolvedName(null); setRecipientError(''); setShowQRScan(false); setAutoAdvance(true) }}
          onClose={() => setShowQRScan(false)}
        />
      )}

      {isWrongChain && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 12, padding: '10px 14px', marginBottom: 14 }}>
          <AlertCircle size={14} color="#EF4444" />
          <span style={{ fontSize: 13, color: '#EF4444', flex: 1 }}>Switch to Arc first.</span>
          <button onClick={() => switchChain({ chainId: ARC_ID })} style={{ fontSize: 12, fontWeight: 600, color: '#EF4444', background: 'none', border: 'none', cursor: 'pointer' }}>Switch</button>
        </div>
      )}

      {/* ── Step: choose how to send ── */}
      {displayStep === 'recipient' && !picked && (
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-text3)', margin: '0 2px 10px' }}>Transfer to</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {SEND_TO_OPTIONS.map(({ id, title, Icon }) => (
              <button
                key={id}
                onClick={() => pickMode(id)}
                style={{
                  width: '100%', minHeight: 60, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
                  textAlign: 'left', borderRadius: 14, background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)',
                  cursor: 'pointer', fontFamily: SANS, WebkitTapHighlightColor: 'transparent',
                }}
              >
                <span style={{ width: 40, height: 40, borderRadius: 12, flexShrink: 0, background: 'rgba(11,79,224,0.10)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon size={20} aria-hidden />
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 15.5, fontWeight: 600, color: 'var(--nan-text)', letterSpacing: '-0.01em' }}>{title}</span>
                </span>
                <ChevronRight size={18} color="var(--nan-text3)" aria-hidden />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Step: recipient ── */}
      {displayStep === 'recipient' && picked && (
        <div style={mode === 'bank' ? undefined : { background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 22, padding: 16 }}>
          {/* Token selector. Not shown for a bank transfer: the recipient gets money in their own currency, so there is no token to pick. */}
          {mode !== 'bank' && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Token</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {SEND_TOKENS.map(tok => (
                <button key={tok.symbol} onClick={() => setSelectedToken(tok)} style={{
                  flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  padding: '8px 12px', borderRadius: 12,
                  background: selectedToken.symbol === tok.symbol ? 'rgba(11,79,224,0.10)' : 'var(--nan-surface2)',
                  border: `1.5px solid ${selectedToken.symbol === tok.symbol ? 'rgba(11,79,224,0.35)' : 'var(--nan-bdr)'}`,
                  cursor: 'pointer', fontFamily: SANS,
                }}>
                  <TokenLogo symbol={tok.symbol} size={20} radius={6} />
                  <span style={{ fontSize: 14, fontWeight: 600, color: selectedToken.symbol === tok.symbol ? 'var(--nan-blue)' : 'var(--nan-text)' }}>{tok.symbol}</span>
                </button>
              ))}
            </div>
          </div>
          )}

          {/* Recipient */}
          {mode === 'bank' ? (
            <SendAbroadPage />
          ) : (<>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Recipient</div>
          <div style={{ position: 'relative' }}>
            <input
              type="text"
              placeholder={mode === 'name' ? '@nanname' : '0x…'}
              value={recipient}
              onChange={e => onRecipientInput(e.target.value)}
              autoFocus
              style={{
                width: '100%', padding: '14px 44px 14px 16px', borderRadius: 12, boxSizing: 'border-box',
                background: 'var(--nan-surface2)',
                border: `1.5px solid ${recipientError ? '#EF4444' : resolvedName ? 'rgba(16,185,129,0.5)' : recipient.startsWith('@') ? 'rgba(11,79,224,0.35)' : 'var(--nan-bdr)'}`,
                color: 'var(--nan-text)', fontSize: 14, fontFamily: 'JetBrains Mono, monospace', outline: 'none',
                transition: 'border-color 0.15s',
              }}
            />
            {nameResolving && (
              <div style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)' }}>
                <div style={{ width: 16, height: 16, border: '2px solid #0B4FE0', borderTopColor: 'transparent', borderRadius: '50%', animation: 'nan-spin 0.7s linear infinite' }} />
              </div>
            )}
            {resolvedName && !nameResolving && (
              <div style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)' }}>
                <CheckCircle2 size={16} color="#10B981" />
              </div>
            )}
          </div>
          {/* NAN name hint */}
          {recipient.startsWith('@') && !nameResolving && !resolvedName && !recipientError && (
            <div style={{ fontSize: 12, color: 'var(--nan-blue)', marginTop: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
              <AtSign size={11} /> Nαn handle. Will be resolved onchain
            </div>
          )}
          {nameResolving && (
            <p style={{ fontSize: 12, color: 'var(--nan-text3)', marginTop: 6 }}>Resolving {recipient}…</p>
          )}
          {resolvedName && !recipientError && (
            <div style={{ fontSize: 12, color: '#10B981', marginTop: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
              <CheckCircle2 size={12} /> {resolvedName} resolved
            </div>
          )}
          {recipientError && <p style={{ fontSize: 12, color: '#EF4444', marginTop: 6 }}>{recipientError}</p>}
          <button
            onClick={() => { void (async () => { if (await validateRecipient()) setStep('amount') })() }}
            style={{
              width: '100%', height: 50, borderRadius: 12, marginTop: 16,
              background: 'var(--nan-blue)', border: 'none', color: '#fff',
              fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: SANS,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            }}
          >Continue <ChevronRight size={16} /></button>
          </>)}
        </div>
      )}

      {/* ── Step: amount ── */}
      {displayStep === 'amount' && (
        <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 16, padding: '14px 16px' }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>Amount</div>
          <div style={{ position: 'relative' }}>
            <input
              type="number"
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={e => { setAmount(e.target.value); setAmountError('') }}
              autoFocus
              style={{
                width: '100%', padding: '14px 72px 14px 16px', borderRadius: 12, boxSizing: 'border-box',
                background: 'var(--nan-surface2)', border: `1.5px solid ${amountError ? '#EF4444' : 'var(--nan-bdr)'}`,
                color: 'var(--nan-text)', fontSize: 22, fontWeight: 600, fontFamily: 'JetBrains Mono, monospace', outline: 'none',
              }}
            />
            <span style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', fontSize: 13, fontWeight: 600, color: 'var(--nan-text3)' }}>
              {selectedToken.symbol}
            </span>
          </div>
          {amountError && <p style={{ fontSize: 12, color: '#EF4444', marginTop: 6 }}>{amountError}</p>}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, marginBottom: 12 }}>
            <span style={{ fontSize: 13, color: 'var(--nan-text3)' }}>
              Available: <strong style={{ color: 'var(--nan-text)' }}>{formatBalance(rawNum)} {selectedToken.symbol}</strong>
            </span>
            <button onClick={() => { setAmount(rawNum.toFixed(6)); setAmountError('') }}
              style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-blue)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: SANS }}>
              MAX
            </button>
          </div>

          <p style={{ fontSize: 12, color: 'var(--nan-text3)', lineHeight: 1.45, margin: '0 0 12px' }}>{otherHint}</p>
          <RateNote amount={parseFloat(amount)} symbol={selectedToken.symbol} />

          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            {['20%', '50%', '75%'].map(pct => (
              <button key={pct} onClick={() => {
                const p = parseFloat(pct) / 100
                setAmount((rawNum * p).toFixed(6).replace(/\.?0+$/, ''))
                setAmountError('')
              }} style={{
                flex: 1, height: 40, borderRadius: 10,
                background: 'var(--nan-surface2)', border: '1px solid var(--nan-bdr)',
                color: 'var(--nan-text)', fontSize: 13, fontWeight: 600,
                cursor: 'pointer', fontFamily: SANS,
              }}>{pct}</button>
            ))}
          </div>

          <button
            onClick={() => { if (validateAmount()) setStep('note') }}
            style={{
              width: '100%', height: 50, borderRadius: 12,
              background: 'var(--nan-blue)', border: 'none', color: '#fff',
              fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: SANS,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            }}
          >Continue <ChevronRight size={16} /></button>
        </div>
      )}

      {/* ── Step: note ── */}
      {displayStep === 'note' && (
        <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 16, padding: '14px 16px' }}>
          <Textarea label="Add a note (optional)" placeholder="What's this payment for?" value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
          <button onClick={() => setStep('review')} style={{
            width: '100%', height: 50, borderRadius: 12, marginTop: 16,
            background: 'var(--nan-blue)', border: 'none', color: '#fff',
            fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: SANS,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
          }}>Review <ChevronRight size={16} /></button>
        </div>
      )}

      {/* ── Step: review ── */}
      {displayStep === 'review' && (
        <div style={{ background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 16, padding: '14px 16px' }}>
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--nan-text)', marginBottom: 16 }}>Review transaction</div>
          {[
            { label: 'Token', value: selectedToken.symbol },
            { label: 'Recipient', value: formatAddress(recipient) },
            { label: 'Amount', value: `${formatUSDC(parseFloat(amount || '0'))} ${selectedToken.symbol}` },
            { label: 'Network', value: 'Arc' },
            ...(note ? [{ label: 'Note', value: note }] : []),
            { label: 'Fee', value: '~0.00 (gas-free)' },
          ].map(({ label, value }) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--nan-bdr)' }}>
              <span style={{ fontSize: 13, color: 'var(--nan-text2)' }}>{label}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-text)', fontFamily: label === 'Recipient' || label === 'Amount' ? 'JetBrains Mono, monospace' : SANS }}>{value}</span>
            </div>
          ))}
          <button
            onClick={handleSend}
            disabled={isPending || isConfirming || isWrongChain}
            style={{
              width: '100%', height: 50, borderRadius: 12, marginTop: 16,
              background: isPending || isConfirming ? 'var(--nan-surface2)' : 'var(--nan-blue)',
              border: 'none', color: isPending || isConfirming ? 'var(--nan-text3)' : '#fff',
              fontSize: 15, fontWeight: 600, cursor: isPending || isConfirming ? 'not-allowed' : 'pointer', fontFamily: SANS,
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}
          >
            {isPending ? 'Confirm in wallet…' : isConfirming ? 'Confirming…' : isWrongChain ? 'Switch Network First' : 'Confirm & Send'}
          </button>
        </div>
      )}

      {/* ── Step: error ── */}
      {displayStep === 'error' && (
        <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 16, padding: '16px 20px', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <AlertCircle size={16} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#EF4444', marginBottom: 4 }}>Transaction failed</div>
              <div style={{ fontSize: 12, color: '#EF4444' }}>
                {(isCircleUser || isPasskeyUser)
                  ? (circleError ?? 'Something went wrong. Please try again.')
                  : parseOnchainError(writeError)}
              </div>
              {(isCircleUser || isPasskeyUser) && circleError?.toLowerCase().includes('session expired') && (
                <div style={{ fontSize: 12, color: '#EF4444', marginTop: 6 }}>
                  Your Circle session has expired. Please log out and log in again.
                </div>
              )}
            </div>
          </div>
          <button onClick={() => { reset(); circleTx.reset(); setStep('review') }} style={{
            width: '100%', height: 44, borderRadius: 10, marginTop: 12,
            background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', color: 'var(--nan-text)',
            fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: SANS,
          }}>Try again</button>
        </div>
      )}
    </div>
  )
}

function ReceiveView({ address, onBack }: { address: string; onBack: () => void }) {
  const [copied, setCopied] = useState(false)
  const qrRef = useRef<HTMLDivElement>(null)
  const shortAddr = `${address.slice(0, 8)}...${address.slice(-6)}`
  // Detect light/dark mode for QR code colours
  const isDark = typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches

  const copyAddress = () => {
    void navigator.clipboard.writeText(address)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    toast.success('Address copied')
  }

  const nativeShare = () => {
    void navigator.share?.({
      title: 'My Nαn Wallet',
      text: `Send me USDC on Arc: ${address}`,
      url: window.location.href,
    })
  }

  return (
    <div style={{
      minHeight: 'calc(100dvh - 60px)',
      display: 'flex', flexDirection: 'column',
      width: '100%',
      padding: '20px 20px 32px',
      fontFamily: SANS,
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 32 }}>
        <button onClick={onBack} style={{
          background: 'none', border: 'none', cursor: 'pointer',
          padding: 4, WebkitTapHighlightColor: 'transparent',
        }}>
          <X size={22} color="var(--nan-text)" />
        </button>
        <h1 style={{ fontSize: 24, fontWeight: 600, color: 'var(--nan-text)', marginLeft: 12, letterSpacing: '-0.03em' }}>
          Receive
        </h1>
      </div>

      {/* QR code — large, centered */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div ref={qrRef} style={{
          width: 260, height: 260,
          background: '#ffffff',
          borderRadius: 24,
          padding: 20,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: isDark ? '0 8px 40px rgba(0,0,0,0.5)' : '0 4px 24px rgba(0,0,0,0.12)',
        }}>
          <QRCodeSVG
            value={address}
            size={220}
            bgColor="#ffffff"
            fgColor="#111111"
            level="M"
          />
        </div>

        {/* Network + address */}
        <div style={{ marginTop: 28, textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--nan-text)' }}>Arc</span>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--nan-text3)', display: 'inline-block' }} />
            <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--nan-text3)', fontFamily: 'JetBrains Mono, monospace' }}>{shortAddr}</span>
          </div>
          <p style={{ fontSize: 12, color: 'var(--nan-text3)' }}>Only send USDC on Arc to this address</p>
        </div>
      </div>

      {/* Bottom buttons */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 32 }}>
        <button
          onClick={copyAddress}
          style={{
            width: '100%', height: 54, borderRadius: 100,
            background: copied ? '#10B981' : 'var(--nan-blue)',
            border: 'none', cursor: 'pointer',
            fontSize: 16, fontWeight: 600, color: '#fff',
            fontFamily: SANS, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            transition: 'background 0.2s',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          {copied ? <Check size={18} /> : <Copy size={18} />}
          {copied ? 'Copied!' : 'Copy Address'}
        </button>
        <button
          onClick={nativeShare}
          style={{
            width: '100%', height: 54, borderRadius: 100,
            background: 'var(--nan-surface)',
            border: '1px solid var(--nan-bdr)',
            cursor: 'pointer',
            fontSize: 16, fontWeight: 600, color: 'var(--nan-text)',
            fontFamily: SANS, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          <Share2 size={18} />
          Share
        </button>
      </div>
    </div>
  )
}
