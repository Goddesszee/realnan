/**
 * PaymentSuccess - the screen a person lands on after money has moved.
 * A confirmed seal, the amount, then a ticket: who was paid, when, on which network, and a QR code that opens the payment on the explorer.
 * Share, Download and Print use the same receipt picture as everywhere else in Nαn.
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { animate, motion, useReducedMotion } from 'framer-motion'
import { QRCodeSVG } from 'qrcode.react'
import { Check, Copy, Download, ExternalLink, Printer, Share2 } from 'lucide-react'
import { downloadReceipt, printReceipt, shareReceipt, warmReceipt, type ReceiptData } from '../../lib/receipt'
import { moneyText, receiptReference, TAGLINE } from '../../lib/receipt-image'
import { copyText, shortHash } from '../../lib/tx-confirmation'
import { buildTxExplorerUrl } from '@/onchain-facts'
import { SuccessConfetti } from './SuccessConfetti'

const F = "'DM Sans', -apple-system, sans-serif"
const BLUE = '#1259F5'
const DEEP = '#0B3CC1'
const INK = '#0B1B4D'
const MUTED = '#6B7DA8'

export interface PaymentSuccessProps {
  data: ReceiptData
  txHash?: string
  chainId?: number
  /** Big line under the seal. */
  headline?: string
  /** Small line under the headline. */
  subline?: string
  /** Who was paid: a name, @handle or short address. */
  to?: string
  /** Label above the name on the ticket. */
  toLabel?: string
  /** Rows shown instead of Date, Time, Network and Status (for example a bank transfer). A row named Status gets a dot. */
  details?: [string, string][]
  /** For a success with nothing to verify or share (a card created): no QR code and no Share, Download or Print. */
  plain?: boolean
  /** An optional button above Done. */
  secondary?: { label: string; onClick: () => void }
  /** Opens this payment on an explorer other than Arc's (a bridge from another network). */
  explorerUrl?: string
  onDone?: () => void
  doneLabel?: string
  /** Anything extra under the buttons (for example a copy-link button). */
  children?: ReactNode
}

const initialOf = (s: string) => (s.replace(/^[@0x]+/i, '')[0] ?? 'N').toUpperCase()
const shortAddress = (a: string) => (/^0x[0-9a-fA-F]{40}$/.test(a) ? `${a.slice(0, 6)}…${a.slice(-4)}` : a)

/** The 12-bump seal behind the check mark. */
const SEAL = (() => {
  const pt = (deg: number, r: number) => `${(50 + r * Math.cos((deg * Math.PI) / 180)).toFixed(2)} ${(50 + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`
  let d = `M${pt(0, 40)}`
  for (let k = 0; k < 12; k++) d += ` Q${pt(k * 30 + 15, 53)} ${pt((k + 1) * 30, 40)}`
  return d + 'Z'
})()

function Seal({ still }: { still: boolean }) {
  return (
    <motion.div initial={still ? false : { scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 15, delay: 0.1 }}
      style={{ position: 'relative', width: 104, height: 104, filter: 'drop-shadow(0 14px 22px rgba(18,89,245,0.42))' }}>
      <svg viewBox="0 0 100 100" width="104" height="104" aria-hidden="true">
        <defs>
          <radialGradient id="nan-seal" cx="35%" cy="28%" r="80%"><stop offset="0" stopColor="#7FA9FF" /><stop offset="0.55" stopColor="#1259F5" /><stop offset="1" stopColor="#0A38B0" /></radialGradient>
        </defs>
        <path d={SEAL} fill="url(#nan-seal)" />
        <path d={SEAL} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.2" transform="translate(50 50) scale(0.84) translate(-50 -50)" />
        <motion.path d="M34 51 L45 62 L67 38" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"
          initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.45, delay: 0.5, ease: 'easeOut' }} />
      </svg>
    </motion.div>
  )
}

/** Counts the amount up once, then shows the exact text. */
function Amount({ value, still }: { value: string | number; still: boolean }) {
  const exact = moneyText(value)
  const target = Number(String(value).replace(/,/g, ''))
  const decimals = (exact.split('.')[1] ?? '').length
  const [shown, setShown] = useState(still || !Number.isFinite(target) ? exact : (0).toFixed(decimals))
  useEffect(() => {
    if (still || !Number.isFinite(target)) return
    const c = animate(0, target, {
      duration: 0.9, delay: 0.35, ease: 'easeOut',
      onUpdate: v => setShown(v.toLocaleString('en', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })),
      onComplete: () => setShown(exact),
    })
    return () => c.stop()
  }, [target, decimals, exact, still])
  return <>{shown}</>
}

const notch = (edge: 'bottom' | 'top'): CSSProperties => {
  const y = edge === 'bottom' ? '100%' : '0'
  const m = `radial-gradient(circle 12px at 0 ${y}, #0000 97%, #000) 0 0 / 51% 100% no-repeat, radial-gradient(circle 12px at 100% ${y}, #0000 97%, #000) 100% 0 / 51% 100% no-repeat`
  return { WebkitMask: m, mask: m }
}

const label: CSSProperties = { fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: MUTED, marginBottom: 4 }
const value: CSSProperties = { fontSize: 15, fontWeight: 600, color: INK, letterSpacing: '-0.01em' }

export function PaymentSuccess({ data, txHash, chainId = 5042, headline = 'Payment sent!', subline = 'Settled instantly on Arc', to, toLabel = 'Paid to', details, plain = false, secondary, explorerUrl, onDone, doneLabel = 'Done', children }: PaymentSuccessProps) {
  const still = !!useReducedMotion()
  const [stamp] = useState(() => data.timestamp)
  const shown = useMemo<ReceiptData>(() => ({ ...data, txHash: txHash ?? data.txHash, timestamp: stamp }), [data, txHash, stamp])
  const key = JSON.stringify(shown)
  const [copied, setCopied] = useState(false)

  useEffect(() => { if (!plain) warmReceipt(JSON.parse(key) as ReceiptData) }, [key, plain])
  useEffect(() => { try { navigator.vibrate?.(18) } catch { /* not supported */ } }, [])

  const when = new Date(stamp)
  const ref = receiptReference(shown)
  const hash = shown.txHash
  const explorer = useMemo(() => { try { return explorerUrl || (hash ? buildTxExplorerUrl(chainId, hash) : '') } catch { return '' } }, [hash, chainId, explorerUrl])
  const name = to || (shown.counterparty ? shortAddress(shown.counterparty) : '')
  const token = shown.token ?? 'USDC'
  const ok = ['confirmed', 'completed'].includes(shown.status)

  const cells: [string, string][] = details ?? [
    ['Date', when.toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })],
    ['Time', when.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })],
    ['Network', shown.chain ?? 'Arc'],
    ['Status', ok ? 'Confirmed' : shown.status.charAt(0).toUpperCase() + shown.status.slice(1)],
  ]

  const pill = (primary: boolean): CSSProperties => ({
    minHeight: primary ? 56 : 48, borderRadius: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontFamily: F, fontSize: primary ? 16 : 14.5, fontWeight: 600, cursor: 'pointer', width: '100%',
    border: primary ? 'none' : '1px solid rgba(18,89,245,0.2)', background: primary ? BLUE : 'rgba(255,255,255,0.75)', color: primary ? '#fff' : DEEP,
    boxShadow: primary ? '0 12px 26px rgba(18,89,245,0.34)' : 'none',
  })

  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderRadius: 32, padding: '34px 16px 18px', fontFamily: F, color: INK, background: 'linear-gradient(180deg,#D3E3FF 0%,#E4EDFF 34%,#F5F8FF 100%)', width: '100%', maxWidth: 420, margin: '0 auto', textAlign: 'center' }}>
      <div aria-hidden="true" style={{ position: 'absolute', top: -90, left: '50%', width: 380, height: 380, marginLeft: -190, borderRadius: '50%', background: 'radial-gradient(circle, rgba(18,89,245,0.30), rgba(18,89,245,0) 68%)' }} />
      {!still && (
        <motion.div aria-hidden="true" animate={{ rotate: 360 }} transition={{ duration: 70, ease: 'linear', repeat: Infinity }}
          style={{ position: 'absolute', top: -120, left: '50%', width: 440, height: 440, marginLeft: -220, background: 'repeating-conic-gradient(rgba(18,89,245,0.13) 0 5deg, rgba(18,89,245,0) 5deg 12deg)', WebkitMask: 'radial-gradient(circle, #000 14%, transparent 66%)', mask: 'radial-gradient(circle, #000 14%, transparent 66%)' }} />
      )}

      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ position: 'relative' }}>
          <Seal still={still} />
          {!still && <SuccessConfetti />}
        </div>
        <motion.h2 initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }} style={{ fontSize: 26, fontWeight: 700, letterSpacing: '-0.03em', margin: '20px 0 4px', color: '#0B2A7A' }}>{headline}</motion.h2>
        <motion.p initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.45 }} style={{ fontSize: 14, color: MUTED, margin: '0 0 22px' }}>{subline ?? ''}</motion.p>

        {/* Ticket */}
        <motion.div initial={still ? false : { opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 20, delay: 0.5 }}
          style={{ width: '100%', textAlign: 'left', filter: 'drop-shadow(0 18px 22px rgba(18,89,245,0.18))' }}>
          <div style={{ ...notch('bottom'), borderRadius: '24px 24px 0 0', padding: '18px 20px 24px', background: `linear-gradient(135deg, ${BLUE} 0%, ${DEEP} 100%)`, color: '#fff' }}>
            {name && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 20, background: '#fff', color: BLUE, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 700, flexShrink: 0 }}>{initialOf(name)}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ ...label, marginBottom: 2, color: 'rgba(255,255,255,0.72)' }}>{toLabel}</div>
                  <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.02em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
                </div>
              </div>
            )}
            {String(shown.amount) !== '' && <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '2px 8px', marginTop: name ? 16 : 2, fontVariantNumeric: 'tabular-nums' }}>
              <span style={{ fontSize: 'clamp(34px, 11vw, 44px)', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1 }}><Amount value={shown.amount} still={still} /></span>
              <span style={{ fontSize: 17, fontWeight: 600, color: 'rgba(255,255,255,0.72)' }}>{token}</span>
            </div>}
          </div>

          <div style={{ ...notch('top'), position: 'relative', borderRadius: '0 0 24px 24px', padding: '22px 18px 14px', background: 'rgba(255,255,255,0.97)' }}>
            <div aria-hidden="true" style={{ position: 'absolute', top: -1, left: 20, right: 20, height: 0, borderTop: '2px dashed rgba(18,89,245,0.22)' }} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 12px' }}>
              {cells.map(([k, v]) => (
                <div key={k} style={{ minWidth: 0 }}>
                  <div style={label}>{k}</div>
                  {k === 'Status'
                    ? <div style={{ ...value, display: 'flex', alignItems: 'center', gap: 6, color: /confirm|complete|paid/i.test(v) ? '#15803D' : INK }}><span style={{ width: 8, height: 8, borderRadius: 4, background: /confirm|complete|paid/i.test(v) ? '#22C55E' : '#F59E0B' }} />{v}</div>
                    : <div style={{ ...value, wordBreak: 'break-word' }}>{v}</div>}
                </div>
              ))}
            </div>
            {shown.description && !/^(sent|payment to)\b/i.test(shown.description) && (
              <div style={{ marginTop: 14 }}><div style={label}>Note</div><div style={{ ...value, fontWeight: 500 }}>{shown.description}</div></div>
            )}

            {!plain && <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 18, padding: 12, borderRadius: 20, background: '#F1F5FF' }}>
              <div style={{ padding: 8, background: '#fff', borderRadius: 14, border: '1px solid rgba(18,89,245,0.12)', lineHeight: 0, flexShrink: 0 }}>
                <QRCodeSVG value={explorer || ref} size={104} level="M" fgColor={INK} bgColor="#FFFFFF" title="Scan to verify this payment" />
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={label}>{explorer ? 'Scan to verify' : 'Receipt code'}</div>
                <div style={{ fontFamily: "'JetBrains Mono', Menlo, monospace", fontSize: 13, fontWeight: 600, letterSpacing: '0.02em', wordBreak: 'break-all' }}>{ref}</div>
                <div style={{ fontSize: 12, color: MUTED, lineHeight: 1.45, marginTop: 6 }}>{explorer ? 'Anyone can check this payment onchain.' : 'Quote this code if you need help.'}</div>
                {hash && (
                  <div style={{ display: 'flex', gap: 14, marginTop: 8, flexWrap: 'wrap' }}>
                    <button onClick={() => { void copyText(hash, 'Transaction hash copied').then(c => { if (c) { setCopied(true); setTimeout(() => setCopied(false), 2000) } }) }} aria-label="Copy transaction hash"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 32, border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: F, fontSize: 12.5, fontWeight: 600, color: BLUE }}>
                      {copied ? <Check size={14} /> : <Copy size={14} />} {shortHash(hash, 6, 4)}
                    </button>
                    {explorer && <a href={explorer} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 32, fontSize: 12.5, fontWeight: 600, color: BLUE, textDecoration: 'none' }}><ExternalLink size={14} /> Explorer</a>}
                  </div>
                )}
              </div>
            </div>}
            <div style={{ textAlign: 'center', fontSize: 11, color: '#9AA9CC', marginTop: 12, letterSpacing: '0.04em' }}>{TAGLINE} · Powered by Nαn</div>
          </div>
        </motion.div>

        <motion.div initial={still ? false : { opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8 }} style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10, marginTop: 20 }}>
          {!plain && (
            <>
              <button onClick={() => { void shareReceipt(shown) }} style={pill(true)}><Share2 size={18} /> Share receipt</button>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => { void downloadReceipt(shown) }} style={pill(false)}><Download size={16} /> Download</button>
                <button onClick={() => { void printReceipt(shown) }} style={pill(false)}><Printer size={16} /> Print</button>
              </div>
            </>
          )}
          {secondary && <button onClick={secondary.onClick} style={pill(false)}>{secondary.label}</button>}
          {children}
          {onDone && <button onClick={onDone} style={plain ? { ...pill(true), marginTop: 2 } : { minHeight: 46, border: 'none', background: 'none', cursor: 'pointer', fontFamily: F, fontSize: 15, fontWeight: 600, color: DEEP }}>{doneLabel}</button>}
        </motion.div>
      </div>
    </div>
  )
}
