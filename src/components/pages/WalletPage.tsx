import { BrandLockup } from '../BrandLockup'
import { onlyActivity } from '../../lib/scope'
import { useGoBack } from '../../hooks/useGoBack'
import React, { useState, useRef, useEffect, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Copy, ArrowUpRight, ArrowDownLeft, Check, ExternalLink,
  AlertCircle, X, ChevronRight, Wallet, Share2,
  AtSign, CheckCircle2, ScanLine, ArrowLeft, ChevronDown,
} from 'lucide-react'
import { ConnectKitButton } from 'connectkit'
import { QRCodeSVG } from 'qrcode.react'
import { useWriteContract, useWaitForTransactionReceipt, useSwitchChain, useAccount, useReadContract } from 'wagmi'
import { erc20Abi, isAddress } from 'viem'
import { RecipientModeTabs, type RecipientMode } from '../ui/RecipientModeTabs'
import { SendAbroadPage } from './SendAbroadPage'
import { setBackOverride } from '../../lib/back-override'
import { toast } from 'sonner'
import { Textarea } from '../ui/Input'
import { useAppStore, ActivityItem } from '../../store/appStore'
import { formatAddress, formatBalance, formatUSDC, parseOnchainError } from '../../utils/format'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import { sendFromPasskeyWallet } from '../CirclePasskeyLogin'
import { TokenLogo } from '../ui/TokenLogo'
import { RateNote } from '../ui/RateNote'
import { BlueSheetPage } from '../ui/BlueSheetPage'
import { NanMark } from '../NanMark'
import { usePortfolioBalances } from '../../hooks/usePortfolioBalances'
import { getUsdc, requireChain } from '@/onchain-facts'
import { Amount, usdcDecimalsFor } from '@/onchain-money'
import { ReceiptPanel } from '../ui/ReceiptPanel'
import { AnimatedNumber } from '../ui/AnimatedNumber'
import { haptic } from '../../hooks/useHaptics'
import { useNanName } from '../../hooks/useNanName'
import { getClientKey } from '../../lib/circle-session'
import { requestSendCard } from '../../lib/open-send-card'

const ARC_ID = 5042
const SANS = 'DM Sans, -apple-system, sans-serif'

// ── Supported send tokens ─────────────────────────────────────────────────────
const SEND_TOKENS = [
  { symbol: 'USDC', label: 'USD Coin',  address: '0x3600000000000000000000000000000000000000' as `0x${string}`, decimals: 6, color: '#2775CA' },
  { symbol: 'EURC', label: 'Euro Coin', address: '0xbEf5f6d51CB62b58e6A8f77868681825C6fe21c1' as `0x${string}`, decimals: 6, color: '#0099CC' },
] as const
type SendToken = typeof SEND_TOKENS[number]

// ── QR Scanner Modal ──────────────────────────────────────────────────────────
/** Pull a recipient out of whatever the QR contains: 0x address, ethereum: URI, URL containing an address, or @handle. */
export function parseScanned(raw: string): string {
  const text = raw.trim()
  const addr = text.match(/0x[0-9a-fA-F]{40}/)?.[0]
  if (addr) return addr
  // A Nαn pay link: nanarc.xyz/@name, or nanarc.xyz/?nanpay=name
  try {
    const u = new URL(text)
    if (/(^|\.)nanarc\.xyz$/i.test(u.hostname)) {
      const name = u.pathname.match(/^\/@([a-z0-9-]{2,32})\/?$/i)?.[1] ?? u.searchParams.get('nanpay')?.replace(/^@/, '')
      if (name && /^[a-z0-9-]{2,32}$/i.test(name)) return `@${name.toLowerCase()}`
    }
  } catch { /* not a link */ }
  const handle = text.match(/^@?([a-z0-9][a-z0-9-]{1,30})$/i)?.[1]
  return handle && /^@/.test(text) ? `@${handle.toLowerCase()}` : ''
}

export function QRScanModal({ onScan, onClose, embedded }: { onScan: (addr: string) => void; onClose: () => void; /** Only the camera view, to sit inside a card that has its own title and close button. */ embedded?: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState('')
  const [hint, setHint] = useState('Point your camera at a Nαn or wallet QR code')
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
    if (!addr) { setHint('That QR is not a Nαn or wallet code. Try another'); return }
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
                borderTop: pos.startsWith('t') ? '3px solid #1259F5' : 'none', borderBottom: pos.startsWith('b') ? '3px solid #1259F5' : 'none',
                borderLeft: pos.endsWith('l') ? '3px solid #1259F5' : 'none', borderRight: pos.endsWith('r') ? '3px solid #1259F5' : 'none',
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

export function useWalletBalance(address: string) {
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
              : <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-text)', fontFamily: 'var(--nan-mono)' }}>{token.balance}</div>
            }
            <div style={{ fontSize: 11, color: 'var(--nan-text3)' }}>{token.symbol}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

/** Hands the "who do you want to pay" step to Home's Send card, so there is one Send screen and not two. */
function OpenSendCard() {
  const setActiveView = useAppStore(s => s.setActiveView)
  useEffect(() => {
    requestSendCard()
    setActiveView('home')
  }, [setActiveView])
  return null
}

type WalletSubView = 'main' | 'send' | 'send_confirm' | 'send_success' | 'receive'

export function WalletPage({ initialSubView = 'main' }: { initialSubView?: WalletSubView }) {
  const [subView, setSubView] = useState<WalletSubView>(initialSubView)
  const goBackPage = useGoBack('wallet')
  // Desktop: the top bar names the page and the sidebar is the way back, so the page has no blue header of its own.
  const desktop = useIsDesktop()
  const { addActivity, activity, auth, setMainWalletBalance, setActiveView, touchContact } = useAppStore()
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
        <div style={{ width: 32, height: 32, border: '3px solid rgba(18,89,245,0.2)', borderTopColor: 'var(--nan-blue)', borderRadius: '50%', animation: 'nan-spin 0.8s linear infinite' }} />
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
          <div style={{ width: 48, height: 48, border: '3px solid rgba(18,89,245,0.2)', borderTopColor: 'var(--nan-blue)', borderRadius: '50%', animation: 'nan-spin 0.8s linear infinite', margin: '0 auto 20px' }} />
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

  // The wallet's own balance. The Agent Wallet is a separate space and keeps nothing back from it.
  const available = Math.max(0, rawNum)
  const glass = 'rgba(255,255,255,0.18)'
  const mine = onlyActivity(activity, 'personal')
  const round = (Icon: React.ElementType, label: string, onClick: () => void) => (
    <button key={label} onClick={onClick} aria-label={label}
      style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: 0, background: 'none', border: 'none', cursor: 'pointer', fontFamily: SANS, color: '#fff', WebkitTapHighlightColor: 'transparent' }}>
      <span aria-hidden style={{ width: 52, height: 52, borderRadius: 26, background: glass, border: '1px solid rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={22} strokeWidth={1.9} /></span>
      <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span>
    </button>
  )
  const card = { background: 'var(--nan-surface)', border: '1px solid var(--nan-bdr)', borderRadius: 20 } as const

  return (
    <div style={{ fontFamily: SANS, margin: desktop ? 0 : '-12px -16px -20px', boxSizing: 'border-box', background: 'var(--nan-bg)' }}>
      {desktop ? (
        <div style={{ ...card, maxWidth: 520, margin: '0 auto 12px', padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, color: 'var(--nan-text2)' }}>Total balance on {chain.name}</div>
            {isLoading ? (
              <div style={{ height: 38, width: 150, marginTop: 6, background: 'var(--nan-surface2)', borderRadius: 10 }} />
            ) : (
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                <span style={{ fontSize: 34, fontWeight: 600, letterSpacing: '-0.035em', lineHeight: 1.1, color: 'var(--nan-text)' }}><AnimatedNumber value={parseFloat(balance ?? '0')} decimals={2} duration={800} /></span>
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--nan-text2)' }}>USDC</span>
              </div>
            )}
            <div style={{ marginTop: 4, fontSize: 13, color: 'var(--nan-text2)' }}>{formatUSDC(available)} available</div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setSubView('send')} style={{ height: 44, padding: '0 20px', borderRadius: 22, border: 'none', background: 'var(--nan-blue)', color: '#fff', fontSize: 14.5, fontWeight: 600, fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><ArrowUpRight size={17} /> Send</button>
            <button onClick={() => setSubView('receive')} style={{ height: 44, padding: '0 20px', borderRadius: 22, border: '1px solid var(--nan-bdr)', background: 'var(--nan-surface2)', color: 'var(--nan-text)', fontSize: 14.5, fontWeight: 600, fontFamily: SANS, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><ArrowDownLeft size={17} /> Receive</button>
          </div>
        </div>
      ) : (
      <div style={{ position: 'relative', overflow: 'hidden', padding: '12px 16px 52px', color: '#fff', background: '#1259F5' }}>
        <span aria-hidden style={{ position: 'absolute', top: -90, right: -70, width: 300, height: 300, background: 'rgba(255,255,255,0.05)', transform: 'rotate(45deg)', borderRadius: 24 }} />
        <div style={{ position: 'relative', maxWidth: 520, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button onClick={goBackPage} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, background: glass, border: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}>
              <ArrowLeft size={18} />
            </button>
            <h1 style={{ flex: 1, margin: 0, fontSize: 22, fontWeight: 600, letterSpacing: '-0.03em' }}>Wallet</h1>
            <span style={{ fontSize: 12.5, fontWeight: 600, padding: '5px 12px', borderRadius: 14, background: glass }}>{chain.name}</span>
          </div>

          <div style={{ marginTop: 18, textAlign: 'center' }}>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)' }}>Total balance</div>
            {isLoading ? (
              <div style={{ height: 44, width: 170, margin: '8px auto 0', background: 'rgba(255,255,255,0.2)', borderRadius: 12 }} />
            ) : (
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8, marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                <span style={{ fontSize: 'clamp(36px, 11vw, 44px)', fontWeight: 600, letterSpacing: '-0.035em', lineHeight: 1.1 }}><AnimatedNumber value={parseFloat(balance ?? '0')} decimals={2} duration={800} /></span>
                <span style={{ fontSize: 15, fontWeight: 600, color: 'rgba(255,255,255,0.85)' }}>USDC</span>
              </div>
            )}
            <div style={{ marginTop: 6, fontSize: 13, color: 'rgba(255,255,255,0.8)' }}>
              {formatUSDC(available)} available
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, margin: '20px auto 0', maxWidth: 260 }}>
            {round(ArrowUpRight, 'Send', () => setSubView('send'))}
            {round(ArrowDownLeft, 'Receive', () => setSubView('receive'))}
          </div>
        </div>
      </div>
      )}

      {/* White sheet */}
      <div style={{ position: 'relative', marginTop: desktop ? 0 : -28, padding: desktop ? '0 0 28px' : '18px 16px 28px', background: 'var(--nan-bg)', borderRadius: desktop ? 0 : '30px 30px 0 0' }}>
        <div style={{ maxWidth: 520, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Wallet address */}
          <div style={{ ...card, padding: '14px 16px' }}>
            <div style={{ fontSize: 14.5, fontWeight: 600, letterSpacing: '-0.01em', color: 'var(--nan-text)', marginBottom: 10 }}>Wallet address</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0, background: 'var(--nan-surface2)', borderRadius: 14, padding: '12px 14px', fontFamily: 'var(--nan-mono)', fontSize: 13.5, color: 'var(--nan-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {address.slice(0, 10)}…{address.slice(-8)}
              </div>
              <button onClick={handleCopy} aria-label="Copy address" style={{ width: 44, height: 44, borderRadius: 14, border: 'none', background: 'rgba(18,89,245,0.10)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}>
                {copied ? <Check size={18} /> : <Copy size={18} />}
              </button>
              <button onClick={() => setSubView('receive')} aria-label="Share address" style={{ width: 44, height: 44, borderRadius: 14, border: 'none', background: 'rgba(18,89,245,0.10)', color: 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}>
                <Share2 size={18} />
              </button>
            </div>
            <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--nan-text2)' }}>
              <span style={{ width: 6, height: 6, borderRadius: 3, background: '#10B981' }} />
              Connected to {chain.name}
              <a href={`${chain.explorerBase}/address/${address}`} target="_blank" rel="noopener noreferrer"
                style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600, color: 'var(--nan-blue)', textDecoration: 'none' }}>
                Explorer <ExternalLink size={12} />
              </a>
            </div>
          </div>

          {/* Token list */}
          <TokenList address={address} usdcBalance={balance ?? '0.00'} />

          {/* Recent transactions */}
          <div style={{ ...card, overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px 6px', fontSize: 16, fontWeight: 600, letterSpacing: '-0.015em', color: 'var(--nan-text)' }}>Recent transactions</div>
            {mine.length === 0 ? (
              <div style={{ padding: '22px 16px 26px', textAlign: 'center' }}>
                <div style={{ marginBottom: 12 }}><BrandLockup color="var(--nan-blue, #1259F5)" size={32} /></div>
                <div style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--nan-text)', marginBottom: 3 }}>No transactions yet</div>
                <div style={{ fontSize: 13, color: 'var(--nan-text3)' }}>Send or receive USDC to get started</div>
              </div>
            ) : (
              mine.slice(0, 5).map((item, i) => {
                const isIn = item.sign === '+'
                return (
                  <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', minHeight: 62, borderTop: i === 0 ? 'none' : '1px solid var(--nan-bdr)' }}>
                    <div style={{ width: 42, height: 42, borderRadius: 14, flexShrink: 0, background: isIn ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {isIn ? <ArrowDownLeft size={18} color="#10B981" /> : <ArrowUpRight size={18} color="#EF4444" />}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 15, fontWeight: 600, letterSpacing: '-0.01em', color: 'var(--nan-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.description}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--nan-text3)', marginTop: 1 }}>{item.counterparty || new Date(item.timestamp).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</div>
                    </div>
                    <span style={{ fontSize: 15, fontWeight: 600, color: isIn ? '#10B981' : 'var(--nan-text)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                      {item.sign}{item.amount}
                    </span>
                  </div>
                )
              })
            )}
          </div>
        </div>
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

type SendPrefill = { to: string; amount: string; note: string; currency: string; /** Open the amount page with the recipient still to type. */ blank?: boolean }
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
      if (v && typeof v.to === 'string' && (v.to || v.blank)) lastPrefill = { v, at: Date.now() }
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

  const [step, setStep] = useState<SendStep>(initPrefill?.to || initPrefill?.blank ? 'amount' : 'recipient')
  const [selectedToken, setSelectedToken] = useState<SendToken>(() => SEND_TOKENS.find(t => t.symbol === initPrefill?.currency) ?? SEND_TOKENS[0])
  const [recipient, setRecipient] = useState(initPrefill?.to ?? '')
  const [amount, setAmount] = useState(initPrefill?.amount ?? '')
  const [note, setNote] = useState(initPrefill?.note ?? '')
  const knownContacts = useAppStore(st => st.contacts)
  const [recipientError, setRecipientError] = useState('')
  const [amountError, setAmountError] = useState('')
  /** A calculation on the keypad is waiting for its second number: Continue waits until it is worked out. */
  const setActiveView = useAppStore(st => st.setActiveView)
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
  const recipientName = knownContacts.find(c => c.address.toLowerCase() === recipient.toLowerCase())?.name ?? (recipient.startsWith('@') ? recipient : 'New recipient')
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
        minHeight: '100%', display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        fontFamily: SANS, padding: '8px 20px 16px',
      }}>
        <div style={{ maxWidth: 420, width: '100%', textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', marginBottom: 12 }}>
            <div style={{
              width: 44, height: 44, borderRadius: '50%', flexShrink: 0,
              background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.25)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Check size={24} color="#10B981" />
            </div>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ fontSize: 20, fontWeight: 600, color: 'var(--nan-text)', letterSpacing: '-0.02em', margin: 0 }}>Sent!</h2>
              <p style={{ fontSize: 13, color: 'var(--nan-text2)', margin: '2px 0 0' }}>
                {formatUSDC(parseFloat(amount))} {selectedToken.symbol} sent to {formatAddress(recipient)}
              </p>
            </div>
          </div>

          {/* The receipt itself, with Download, Share and Print. Sized to fit the screen; tap it to see it full size. */}
          <div style={{ marginBottom: 10, textAlign: 'left' }}>
            <ReceiptPanel data={successReceiptData} txHash={finalTxHash} compact />
          </div>

          <button onClick={onSuccess} style={{
            width: '100%', height: 46, borderRadius: 12,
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
          <div style={{ width: 28, height: 28, border: '2px solid #1259F5', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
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
              <div style={{ fontSize: 56, fontWeight: 600, color: amount ? 'var(--nan-text)' : 'rgba(255,255,255,0.2)', letterSpacing: '-0.04em', fontFamily: 'var(--nan-mono)', lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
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
                    border: `1px solid ${recipientError ? '#EF4444' : resolvedName ? 'rgba(16,185,129,0.5)' : recipient.startsWith('@') ? 'rgba(18,89,245,0.35)' : 'var(--nan-bdr)'}`,
                    color: 'var(--nan-text)', fontSize: 14, fontFamily: 'var(--nan-mono)',
                    outline: 'none', boxSizing: 'border-box', transition: 'border-color 0.15s',
                  }}
                />
                {nameResolving && (
                  <div style={{ position: 'absolute', right: 50, top: '50%', transform: 'translateY(-50%)' }}>
                    <div style={{ width: 16, height: 16, border: '2px solid #1259F5', borderTopColor: 'transparent', borderRadius: '50%', animation: 'nan-spin 0.7s linear infinite' }} />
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
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-text)', fontFamily: 'var(--nan-mono)' }}>{value}</span>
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
                boxShadow: canProceedAmount && recipient ? '0 4px 20px rgba(18,89,245,0.30)' : 'none',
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
      {!(displayStep === 'recipient' && !picked) && displayStep !== 'amount' && (
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <div style={{ flex: 1 }}>
          <div className="nan-page-title" style={{ fontSize: 18, fontWeight: 600, color: 'var(--nan-text)', letterSpacing: '-0.02em' }}>
            Send {selectedToken.symbol}
          </div>
          <div style={{ fontSize: 12, color: 'var(--nan-text3)', marginTop: 1 }}>
            {displayStep === 'recipient' && (picked ? (mode === 'bank' ? 'Send to a bank account' : 'Step 1 of 4. Recipient') : 'Choose who to send to')}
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

      {/* ── Step: choose how to send: Home's Send card is the one place to pick (Nαn name, address, scan, abroad, bank) ── */}
      {displayStep === 'recipient' && !picked && <OpenSendCard />}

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
                  background: selectedToken.symbol === tok.symbol ? 'rgba(18,89,245,0.10)' : 'var(--nan-surface2)',
                  border: `1.5px solid ${selectedToken.symbol === tok.symbol ? 'var(--nan-blue)' : 'var(--nan-bdr)'}`,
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
                border: `1.5px solid ${recipientError ? '#EF4444' : resolvedName ? 'rgba(16,185,129,0.5)' : recipient.startsWith('@') ? 'rgba(18,89,245,0.35)' : 'var(--nan-bdr)'}`,
                color: 'var(--nan-text)', fontSize: 14, fontFamily: 'var(--nan-mono)', outline: 'none',
                transition: 'border-color 0.15s',
              }}
            />
            {nameResolving && (
              <div style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)' }}>
                <div style={{ width: 16, height: 16, border: '2px solid #1259F5', borderTopColor: 'transparent', borderRadius: '50%', animation: 'nan-spin 0.7s linear infinite' }} />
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

      {/* ── Step: amount ── the Nαn money page: who, balance, amount, fees, keys, one slide. */}
      {displayStep === 'amount' && (
        <BlueSheetPage title="Send money" onBack={() => setStep('recipient')}
          strip={(
            <>
              <div style={{ fontSize: 12.5, fontWeight: 500, opacity: 0.85, marginBottom: 8 }}>Send to</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 46, padding: '0 6px 0 6px', borderRadius: 14, background: 'rgba(255,255,255,0.2)', border: `1.5px solid ${recipientError ? '#FFB4B4' : 'transparent'}` }}>
                <span aria-hidden style={{ width: 34, height: 34, borderRadius: 17, background: '#fff', color: '#1259F5', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 14, fontWeight: 600 }}>
                  {recipient.startsWith('@') || resolvedName ? <NanMark height={13} bars={false} /> : (recipientName[0] ?? '?').toUpperCase()}
                </span>
                <input value={resolvedName ?? recipient} onChange={e => { const raw = e.target.value.trim().slice(0, 100); setRecipient(raw === '@' ? '' : raw && !raw.startsWith('@') && !/^0x/i.test(raw) ? `@${raw}` : raw); setResolvedName(null); setRecipientError('') }} placeholder="@name or wallet address" aria-label="Nαn name or wallet address"
                  autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                  style={{ flex: 1, minWidth: 0, height: 42, border: 'none', outline: 'none', background: 'transparent', color: '#fff', fontFamily: /^0x/i.test(recipient) ? 'var(--nan-mono)' : SANS, fontSize: 15, fontWeight: 500, textOverflow: 'ellipsis' }} />
              </div>
            </>
          )}
          balance={`${selectedToken.symbol === 'EURC' ? '€' : '$'}${formatBalance(rawNum)}`} onAdd={() => setActiveView('onramp')}
          amountLabel="Send amount" amount={amount} onAmount={v => { setAmount(v); setAmountError('') }} prefix={selectedToken.symbol === 'EURC' ? '€' : '$'}
          message={recipientError ? { text: recipientError, bad: true } : amountError ? { text: amountError, bad: true } : nameResolving ? { text: 'Finding that Nαn name…' } : null}
          fees={[{ label: 'Nαn fee', value: 'None', strong: true }, { label: 'Network', value: 'Arc' }, { label: 'Arrives', value: 'Seconds' }]}
          footnote={otherHint || undefined}
          between={(
            <div style={{ margin: '8px 0 0' }}>
              <RateNote amount={parseFloat(amount)} symbol={selectedToken.symbol} />
              <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={() => { const i = SEND_TOKENS.findIndex(t => t.symbol === selectedToken.symbol); setSelectedToken(SEND_TOKENS[(i + 1) % SEND_TOKENS.length]); setAmountError('') }} aria-label={`Coin: ${selectedToken.symbol}. Tap to change`}
                style={{ flexShrink: 0, height: 44, padding: '0 10px 0 8px', borderRadius: 14, border: 'none', background: 'var(--nan-surface2)', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontFamily: SANS }}>
                <TokenLogo symbol={selectedToken.symbol} size={22} radius={11} />
                <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--nan-text)' }}>{selectedToken.symbol}</span>
                <ChevronDown size={15} color="var(--nan-text3)" />
              </button>
              <label style={{ flex: 1, minWidth: 0, height: 44, padding: '0 12px', borderRadius: 14, background: 'var(--nan-surface2)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <input value={note} maxLength={100} onChange={e => setNote(e.target.value)} placeholder="What's this for?" aria-label="Note"
                  style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', background: 'transparent', fontSize: 14.5, color: 'var(--nan-text)', fontFamily: SANS }} />
                <span style={{ fontSize: 11.5, color: 'var(--nan-text3)', fontVariantNumeric: 'tabular-nums' }}>{note.length}/100</span>
              </label>
              </div>
            </div>
          )}
          swipeLabel="Swipe to continue" blocked={!(parseFloat(amount) > 0) || !recipient.trim()}
          onSwipe={() => { void (async () => { if (!validateAmount() || !await validateRecipient()) return; setStep('review') })() }}
        />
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
              <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--nan-text)', fontFamily: label === 'Recipient' || label === 'Amount' ? "'JetBrains Mono', 'SF Mono', Menlo, monospace" : SANS }}>{value}</span>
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
                  Please sign in again to continue. Your money is safe.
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
  const desktop = useIsDesktop()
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
    <div className="nan-fill-wallet" style={{
      display: 'flex', flexDirection: 'column',
      width: '100%',
      // Desktop: everything fits on one screen (no scrolling) and there is no header: the top bar already says "Receive".
      ...(desktop ? { maxWidth: 420, margin: '0 auto', padding: '4px 20px 16px' } : { padding: '20px 20px 32px' }),
      fontFamily: SANS,
    }}>
      {/* Header */}
      {!desktop && <div style={{ display: 'flex', alignItems: 'center', marginBottom: 32 }}>
        <button onClick={onBack} style={{
          background: 'none', border: 'none', cursor: 'pointer',
          padding: 4, WebkitTapHighlightColor: 'transparent',
        }}>
          <X size={22} color="var(--nan-text)" />
        </button>
        <h1 style={{ fontSize: 24, fontWeight: 600, color: 'var(--nan-text)', marginLeft: 12, letterSpacing: '-0.03em' }}>
          Receive
        </h1>
      </div>}

      {/* QR code — large, centered */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div ref={qrRef} style={{
          width: desktop ? 'min(240px, 34dvh)' : 260, height: desktop ? 'min(240px, 34dvh)' : 260,
          background: '#ffffff',
          borderRadius: 24,
          padding: desktop ? 14 : 20, boxSizing: 'border-box',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: isDark ? '0 8px 40px rgba(0,0,0,0.5)' : '0 4px 24px rgba(0,0,0,0.12)',
        }}>
          <QRCodeSVG
            value={address}
            size={220}
            bgColor="#ffffff"
            fgColor="#111111"
            level="M"
            style={{ width: '100%', height: '100%' }}
          />
        </div>

        {/* Network + address */}
        <div style={{ marginTop: desktop ? 14 : 28, textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--nan-text)' }}>Arc</span>
            <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--nan-text3)', display: 'inline-block' }} />
            <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--nan-text3)', fontFamily: 'var(--nan-mono)' }}>{shortAddr}</span>
          </div>
          <p style={{ fontSize: 12, color: 'var(--nan-text3)' }}>Only send USDC on Arc to this address</p>
        </div>
      </div>

      {/* Bottom buttons */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: desktop ? 16 : 32 }}>
        <button
          onClick={copyAddress}
          style={{
            width: '100%', height: desktop ? 48 : 54, borderRadius: 100,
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
            width: '100%', height: desktop ? 48 : 54, borderRadius: 100,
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
