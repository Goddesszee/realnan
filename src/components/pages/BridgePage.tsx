/**
 * BridgePage — compact premium redesign.
 *
 * ALL transaction logic, adapters (wagmi, UCW, passkey), CCTP V2 step
 * tracking, live fee fetching, error handling, and activity recording
 * are preserved verbatim from the previous version.
 *
 * Layout changes only:
 * - Replaced hard-coded hex strings with useNanTheme() tokens so the
 *   page responds to dark/light mode identically to SwapPage.
 * - Combined From/To chain selectors into a single compact card.
 * - Amount + quick-chips tightened into the same card as the selectors.
 * - Fee summary collapsed into a compact 2-col grid instead of four
 *   full-width rows.
 * - Step tracker dots replaced with a slim numbered progress strip.
 * - "Bridge again" success state matches SwapPage success screen.
 * - inCard padding tokens brought in line with SwapPage (14 px side gutter).
 */
import React, { useState, useEffect, useCallback } from 'react'
import { W3SSdk } from '@circle-fin/w3s-pw-web-sdk'
import { useAccount, useChainId, useSwitchChain } from 'wagmi'
import { AppKit } from '@circle-fin/app-kit'
import { createViemAdapterFromProvider } from '@circle-fin/adapter-viem-v2'
import type { EIP1193Provider } from 'viem'
import {
  ArrowDownUp, CheckCircle, ExternalLink, AlertCircle,
  Info, X, ChevronDown, ChevronUp, Copy, Check, Loader2,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { ConnectKitButton } from 'connectkit'
import { safeJson } from '../../lib/safe-json'
import { bridgeCustomFee, feeCollectionActive } from '../../lib/fee-config'
import { useAppStore } from '../../store/appStore'
import { executeWithGuard, primeCircleSdk } from '../../lib/circle-execute'
import { getPasskeyAdapter } from '../CirclePasskeyLogin'
import { bridgeFee, BRIDGE_FEE_BPS, bpsToPercent } from '../../lib/fees'
import { getClientKey, ensureCircleCreds, SESSION_EXPIRED_MSG } from '../../lib/circle-session'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useMultiChainBalances } from '../../hooks/useMultiChainBalances'
import { NetworkLogo } from '../ui/NetworkLogo'

// ── Typed wrappers for App Kit bridge result ──────────────────────────────────
interface BridgeStep { name: string; state: string; txHash?: string; explorerUrl?: string; error?: string; message?: string; reason?: string }
interface BridgeResult { steps?: BridgeStep[]; state?: string }
type AppKitChain = Parameters<InstanceType<typeof AppKit>['bridge']>[0]['from']['chain']

// ── CCTP V2 live fee endpoint ─────────────────────────────────────────────────
const CCTP_FEE_API = 'https://iris-api.circle.com/v2/burn/USDC/fees'

interface BridgeChain {
  label: string
  kitName: string
  chainId: number
  cctpDomain: number
  explorer: string
  gasToken: string
  gasIsUsdc: boolean
  paymasterSupported: boolean
  paymasterNote?: string
  /** false = not in Circle's UCW supported-blockchain list; wagmi users can still bridge here */
  ucwSupported: boolean
}

// Circle blockchain ids for creating an email/Google (UCW) wallet on another chain.
/** Hide raw viem/RPC dumps from users: show one plain sentence instead. */
function cleanBridgeError(msg: string): string {
  if (/exceeds defined timeout|HTTP request failed|Raw Call Arguments|viem@|Read contract failed/i.test(msg))
    return 'The network was slow to respond. Nothing was sent. Please tap Bridge again.'
  return msg.length > 220 ? msg.slice(0, 220) + '…' : msg
}

const UCW_CHAIN_ENUM: Record<number, string> = { 1: 'ETH', 8453: 'BASE', 42161: 'ARB', 10: 'OP', 137: 'MATIC', 43114: 'AVAX', 130: 'UNI' }

// CCTP V2 supported mainnets.
// ucwSupported=false: chain is not in Circle's UCW supported-blockchain list
// (developers.circle.com/wallets/supported-blockchains) so email/Google users
// cannot have a managed wallet there. Wagmi users are unaffected.
const CHAINS: BridgeChain[] = [
  { label:'Arc',          kitName:'Arc',              chainId:5042,    cctpDomain:26, explorer:'https://explorer.arc.io/tx/',                        gasToken:'USDC', gasIsUsdc:true,  paymasterSupported:false, ucwSupported:true  },
  { label:'Ethereum',     kitName:'Ethereum',         chainId:1,       cctpDomain:0,  explorer:'https://etherscan.io/tx/',                           gasToken:'ETH',  gasIsUsdc:false, paymasterSupported:true,  paymasterNote:'Paymaster v0.8. Pay gas in USDC (ERC-4337 wallet required)',                       ucwSupported:true  },
  { label:'Base',         kitName:'Base',             chainId:8453,    cctpDomain:6,  explorer:'https://basescan.org/tx/',                           gasToken:'ETH',  gasIsUsdc:false, paymasterSupported:true,  paymasterNote:'Paymaster v0.7 + v0.8. Pay gas in USDC (10% surcharge, ERC-4337 required)',       ucwSupported:true  },
  { label:'Arbitrum One', kitName:'Arbitrum',         chainId:42161,   cctpDomain:3,  explorer:'https://arbiscan.io/tx/',                            gasToken:'ETH',  gasIsUsdc:false, paymasterSupported:true,  paymasterNote:'Paymaster v0.7 + v0.8. Pay gas in USDC (10% surcharge, ERC-4337 required)',       ucwSupported:true  },
  { label:'OP Mainnet',   kitName:'Optimism',         chainId:10,      cctpDomain:2,  explorer:'https://optimistic.etherscan.io/tx/',                gasToken:'ETH',  gasIsUsdc:false, paymasterSupported:true,  paymasterNote:'Paymaster v0.8. Pay gas in USDC (ERC-4337 wallet required)',                       ucwSupported:true  },
  { label:'Polygon',      kitName:'Polygon',          chainId:137,     cctpDomain:7,  explorer:'https://polygonscan.com/tx/',                        gasToken:'POL',  gasIsUsdc:false, paymasterSupported:true,  paymasterNote:'Paymaster v0.8. Pay gas in USDC (ERC-4337 wallet required)',                       ucwSupported:true  },
  { label:'Avalanche',    kitName:'Avalanche',        chainId:43114,   cctpDomain:1,  explorer:'https://snowtrace.io/tx/',                           gasToken:'AVAX', gasIsUsdc:false, paymasterSupported:true,  paymasterNote:'Paymaster v0.8. Pay gas in USDC (ERC-4337 wallet required)',                       ucwSupported:true  },
  { label:'Unichain',     kitName:'Unichain',         chainId:130,     cctpDomain:10, explorer:'https://uniscan.xyz/tx/',                            gasToken:'ETH',  gasIsUsdc:false, paymasterSupported:true,  paymasterNote:'Paymaster v0.8. Pay gas in USDC (ERC-4337 wallet required)',                       ucwSupported:true  },
  { label:'Linea',        kitName:'Linea',            chainId:59144,   cctpDomain:11, explorer:'https://lineascan.build/tx/',                        gasToken:'ETH',  gasIsUsdc:false, paymasterSupported:false,                                                                                                      ucwSupported:false },
  { label:'Sei',          kitName:'Sei',              chainId:1329,    cctpDomain:16, explorer:'https://seistream.app/tx/',                          gasToken:'SEI',  gasIsUsdc:false, paymasterSupported:false,                                                                                                      ucwSupported:false },
  { label:'World Chain',  kitName:'World_Chain',      chainId:480,     cctpDomain:14, explorer:'https://worldchain-mainnet.explorer.alchemy.com/tx/', gasToken:'ETH',  gasIsUsdc:false, paymasterSupported:false,                                                                                                      ucwSupported:false },
]

type StepName = 'approve' | 'burn' | 'fetchAttestation' | 'mint'
interface StepState { name: StepName; label: string; status: 'idle'|'active'|'done'|'error'; txHash?: string; explorerUrl?: string }

const INITIAL_STEPS: StepState[] = [
  { name:'approve',          label:'Approve USDC',         status:'idle' },
  { name:'burn',             label:'Burn on source',       status:'idle' },
  { name:'fetchAttestation', label:'Attestation',          status:'idle' },
  { name:'mint',             label:'Mint on dest',         status:'idle' },
]

interface LiveFee { bps: number; label: string; fetched: boolean }

// ── Fund Wallet Modal ─────────────────────────────────────────────────────────
// Shown after a UCW source-chain wallet is freshly created. Lets the user either
// fund it from their Arc wallet (intra-Circle transfer, no gas) or externally.
interface FundModalProps {
  chainLabel: string
  gasToken: string
  address: string
  amount: string           // the bridge amount the user entered
  arcWalletId: string
  userToken: string
  encryptionKey: string
  appId: string
  onFunded: () => void     // called after successful internal transfer → proceed to bridge
  onDismiss: () => void
  c: ReturnType<typeof useNanTheme>
}

function FundWalletModal({ chainLabel, gasToken, address, amount, arcWalletId, userToken, encryptionKey, appId, onFunded, onDismiss, c }: FundModalProps) {
  const [copied, setCopied]     = useState(false)
  const [funding, setFunding]   = useState(false)
  const [fundErr, setFundErr]   = useState('')
  const [fundDone, setFundDone] = useState(false)
  const F = 'var(--nan-font)'
  const MONO = 'var(--nan-mono)'

  const copyAddr = () => {
    navigator.clipboard.writeText(address).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }).catch(() => {})
  }

  const fundFromArc = async () => {
    setFunding(true); setFundErr('')
    try {
      // Create an Arc → this wallet USDC transfer (token address empty = native USDC on Arc)
      const resp = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create-transfer',
          userToken,
          walletId: arcWalletId,
          destinationAddress: address,
          amount,
          tokenAddress: '',
          blockchain: 'ARC',
        }),
      })
      const data = await resp.json() as { challengeId?: string; error?: string }
      if (!resp.ok || !data.challengeId) throw new Error(data.error ?? 'Could not create transfer')

      const sdk = new W3SSdk({ appSettings: { appId } })
      await primeCircleSdk(sdk)
      sdk.setAuthentication({ userToken, encryptionKey })
      await new Promise<void>((resolve, reject) => {
        executeWithGuard(sdk, data.challengeId!, (err) => { if (err) { reject(new Error(err instanceof Error ? err.message : 'PIN failed')) } else { resolve() } })
      })
      setFundDone(true)
      // Brief pause so the user sees the success state, then hand back
      await new Promise(r => setTimeout(r, 1400))
      onFunded()
    } catch (e) {
      setFundErr(e instanceof Error ? e.message : 'Transfer failed')
    } finally {
      setFunding(false)
    }
  }

  return (
    <div style={{
      position: 'fixed' as const, inset: 0, zIndex: 9999,
      background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
    }}>
      <div style={{
        width: '100%', maxWidth: 480,
        background: c.surf, borderRadius: '20px 20px 0 0',
        padding: '20px 20px 32px', boxSizing: 'border-box' as const,
        fontFamily: F,
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 600, color: c.text, letterSpacing: '-0.02em' }}>
              Fund your {chainLabel} wallet
            </div>
            <div style={{ fontSize: 11, color: c.t3, marginTop: 2 }}>
              Send USDC + a little {gasToken} for gas to bridge from {chainLabel}
            </div>
          </div>
          <button onClick={onDismiss} style={{ background: 'none', border: 'none', cursor: 'pointer', color: c.t3, padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        {/* QR + address */}
        <div style={{ display: 'flex', flexDirection: 'column' as const, alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <div style={{ padding: 12, background: '#fff', borderRadius: 14, boxShadow: '0 2px 12px rgba(0,0,0,0.15)' }}>
            <QRCodeSVG value={address} size={140} />
          </div>
          <button
            onClick={copyAddr}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              background: c.surf2, border: `1px solid ${c.bdr2}`,
              borderRadius: 10, padding: '8px 14px', cursor: 'pointer',
              fontFamily: MONO, fontSize: 12, color: c.text, fontWeight: 600,
            }}
          >
            <span>{address.slice(0, 10)}…{address.slice(-8)}</span>
            {copied ? <Check size={13} color={c.green} /> : <Copy size={13} color={c.t3} />}
          </button>
          {copied && <span style={{ fontSize: 11, color: c.green, fontWeight: 600 }}>Copied!</span>}
        </div>

        {/* Internal fund option */}
        <div style={{ background: c.surf2, border: `1px solid ${c.bdr}`, borderRadius: 14, padding: '14px 16px', marginBottom: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: c.text, marginBottom: 4 }}>Fund from your Arc wallet</div>
          <div style={{ fontSize: 11, color: c.t3, marginBottom: 12, lineHeight: 1.5 }}>
            Send <strong style={{ color: c.text }}>{amount} USDC</strong> from your Arc wallet to this {chainLabel} wallet instantly. No gas needed on your end.
            Then tap Bridge and the bridge will proceed automatically.
          </div>

          {fundDone ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 14px', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.20)', borderRadius: 10 }}>
              <CheckCircle size={14} color={c.green} />
              <span style={{ fontSize: 12, fontWeight: 600, color: c.green }}>Sent! Proceeding to bridge…</span>
            </div>
          ) : (
            <>
              {fundErr && (
                <div style={{ fontSize: 11, color: '#EF4444', marginBottom: 8, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <AlertCircle size={12} color="#EF4444" />
                  {fundErr}
                </div>
              )}
              <button
                onClick={() => { void fundFromArc() }}
                disabled={funding}
                style={{
                  width: '100%', height: 42, borderRadius: 11,
                  background: funding ? c.surf : c.blue,
                  border: `1px solid ${c.blue}`,
                  color: '#fff', fontSize: 13, fontWeight: 600,
                  cursor: funding ? 'not-allowed' : 'pointer',
                  fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                }}
              >
                {funding
                  ? <><Loader2 size={14} style={{ animation: 'nan-spin 1s linear infinite' }} />Sending…</>
                  : `Send ${amount} USDC from Arc wallet →`}
              </button>
            </>
          )}
        </div>

        {/* External option */}
        <button
          onClick={onDismiss}
          style={{
            width: '100%', height: 40, borderRadius: 11,
            background: 'transparent', border: `1px solid ${c.bdr}`,
            color: c.t2, fontSize: 13, fontWeight: 600,
            cursor: 'pointer', fontFamily: F,
          }}
        >
          I'll fund it externally. Close
        </button>
      </div>
    </div>
  )
}

// ── Chain selector: a button that opens a bottom sheet, like the token picker ─
function ChainSelect({ value, onChange, exclude, label: fieldLabel, c, ucwOnly = false }: {
  value: number
  onChange: (i: number) => void
  exclude?: number
  label: string
  c: ReturnType<typeof useNanTheme>
  /** When true, chains with ucwSupported=false are disabled and labelled "(browser wallet only)" */
  ucwOnly?: boolean
}) {
  const [open, setOpen] = useState(false)
  const F = 'var(--nan-font)'

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const selected = CHAINS[value]
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 10, fontWeight: 600, color: c.t3, textTransform: 'uppercase' as const, letterSpacing: '0.08em', marginBottom: 5 }}>
        {fieldLabel}
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Select ${fieldLabel} chain`}
        aria-haspopup="dialog"
        style={{
          width: '100%', minHeight: 48, padding: '6px 10px', boxSizing: 'border-box',
          border: `1px solid ${c.bdr2}`, borderRadius: 14, background: c.surf,
          color: c.text, fontSize: 14, fontWeight: 600, fontFamily: F,
          cursor: 'pointer', outline: 'none', display: 'flex', alignItems: 'center', gap: 8,
          textAlign: 'left' as const, WebkitTapHighlightColor: 'transparent',
        }}
      >
        <NetworkLogo name={selected.label} size={26} />
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' as const }}>{selected.label}</span>
        <ChevronDown size={14} color={c.t3} style={{ flexShrink: 0 }} />
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label={`Select ${fieldLabel} chain`} onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
          <div onClick={e => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 480, maxHeight: '88vh', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', background: 'var(--nan-bg, var(--nan-surface))', color: c.text, borderRadius: '22px 22px 0 0', padding: '18px 18px 0', fontFamily: F, boxShadow: '0 -8px 30px rgba(0,0,0,0.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ fontSize: 18, fontWeight: 600 }}>Select network</div>
              <button onClick={() => setOpen(false)} aria-label="Close" style={{ width: 34, height: 34, borderRadius: 17, border: 'none', background: c.surf2, color: c.t2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><X size={17} /></button>
            </div>
            <div style={{ overflowY: 'auto', flex: 1, margin: '0 -18px', padding: '0 18px max(22px, env(safe-area-inset-bottom))' }}>
              <div style={{ background: c.surf, border: `1px solid ${c.bdr}`, borderRadius: 18, overflow: 'hidden' }}>
                {CHAINS.map((ch, i) => {
                  const ucwBlocked = ucwOnly && !ch.ucwSupported
                  const disabled = ch.cctpDomain < 0 || i === exclude || ucwBlocked
                  const isSelected = i === value
                  const note = ch.cctpDomain < 0 ? 'No CCTP' : ucwBlocked ? 'Browser wallet only' : i === exclude ? 'Already selected on the other side' : ''
                  return (
                    <button
                      key={ch.kitName}
                      type="button"
                      disabled={disabled}
                      onClick={() => { if (!disabled) { onChange(i); setOpen(false) } }}
                      style={{
                        width: '100%', minHeight: 64, boxSizing: 'border-box', padding: '10px 16px',
                        display: 'flex', alignItems: 'center', gap: 12,
                        background: isSelected ? c.blueDim : 'transparent', border: 'none', borderTop: i ? `1px solid ${c.bdr}` : 'none',
                        cursor: disabled ? 'not-allowed' : 'pointer', textAlign: 'left' as const, fontFamily: F, opacity: disabled ? 0.45 : 1,
                        WebkitTapHighlightColor: 'transparent',
                      }}
                    >
                      <NetworkLogo name={ch.label} size={40} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: 'block', fontSize: 16, fontWeight: 600, lineHeight: 1.3, color: isSelected ? c.blue : c.text }}>{ch.label}</span>
                        <span style={{ display: 'block', fontSize: 13, lineHeight: 1.3, color: c.t2 }}>{note || `Gas in ${ch.gasToken}`}</span>
                      </span>
                      {isSelected && <CheckCircle size={18} color={c.blue} style={{ flexShrink: 0 }} />}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Step progress strip ───────────────────────────────────────────────────────
function StepStrip({ steps, fromExplorer, toExplorer, c }: {
  steps: StepState[]
  fromExplorer: string
  toExplorer: string
  c: ReturnType<typeof useNanTheme>
}) {
  const F = 'var(--nan-font)'
  return (
    <div style={{
      background: c.surf2, border: `1px solid ${c.bdr}`, borderRadius: 12,
      padding: '10px 12px', display: 'flex', flexDirection: 'column' as const, gap: 0,
    }}>
      {steps.map((step, i) => {
        const isLast = i === steps.length - 1
        const dotColor =
          step.status === 'done'   ? c.green :
          step.status === 'error'  ? c.red   :
          step.status === 'active' ? c.blue  : c.t3

        const labelColor =
          step.status === 'done'   ? c.t2   :
          step.status === 'active' ? c.text :
          step.status === 'error'  ? c.red  : c.t3

        const explorerBase = step.name === 'mint' ? toExplorer : fromExplorer

        return (
          <div key={step.name}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
              {/* Step indicator */}
              <div style={{
                width: 22, height: 22, borderRadius: 7, flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background:
                  step.status === 'done'   ? 'rgba(16,185,129,0.12)' :
                  step.status === 'active' ? c.blueDim :
                  step.status === 'error'  ? 'rgba(239,68,68,0.10)' :
                  c.surf3,
                border: `1.5px solid ${
                  step.status === 'done'   ? 'rgba(16,185,129,0.30)' :
                  step.status === 'active' ? c.blueBd :
                  step.status === 'error'  ? 'rgba(239,68,68,0.35)' :
                  c.bdr
                }`,
              }}>
                {step.status === 'done'  && <CheckCircle size={11} color={dotColor} strokeWidth={2.5} />}
                {step.status === 'error' && <X size={11} color={dotColor} strokeWidth={2.5} />}
                {step.status === 'active' && (
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: c.blue, display: 'inline-block', animation: 'nan-pulse 1s ease-in-out infinite' }} />
                )}
                {step.status === 'idle' && (
                  <span style={{ fontSize: 10, fontWeight: 600, color: c.t3, fontFamily: F }}>{i + 1}</span>
                )}
              </div>

              {/* Step label + status text */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: step.status === 'active' ? 700 : 500, color: labelColor }}>
                    {step.label}
                  </span>
                  {step.status === 'active' && (
                    <span style={{ fontSize: 10, color: c.blue, fontWeight: 600 }}>In progress…</span>
                  )}
                  {step.status === 'done' && (
                    <span style={{ fontSize: 10, color: c.green, fontWeight: 600 }}>Done</span>
                  )}
                  {step.status === 'error' && (
                    <span style={{ fontSize: 10, color: c.red, fontWeight: 600 }}>Failed</span>
                  )}
                </div>
                {step.txHash && (
                  <a
                    href={`${explorerBase}${step.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: 10, color: c.blue, display: 'inline-flex', alignItems: 'center', gap: 3, marginTop: 1, textDecoration: 'none', fontFamily: 'var(--nan-mono)' }}
                  >
                    {step.txHash.slice(0, 10)}…{step.txHash.slice(-6)} <ExternalLink size={8} />
                  </a>
                )}
              </div>
            </div>

            {/* Connector line between steps */}
            {!isLast && (
              <div style={{ width: 1.5, height: 8, background: c.bdr, marginLeft: 10 }} />
            )}
          </div>
        )
      })}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────
// ── RecoverBridge — re-mint stuck CCTP transfers ──────────────────────────────
const IRIS_API = 'https://iris-api.circle.com/v2'
// CCTP V2 MessageTransmitterV2 — Circle's contract-addresses reference lists the SAME address on every mainnet
// EVM chain (Ethereum, Arbitrum, OP, Base, Polygon, Avalanche, Unichain, Linea, Sei, World Chain, Arc).
const MESSAGE_TRANSMITTER_V2: `0x${string}` = '0x81D40F21F12A8F0E3252Bccb954D722d4c464B64'
const RECEIVE_ABI = [{
  name: 'receiveMessage',
  type: 'function',
  stateMutability: 'nonpayable',
  inputs: [{ name: 'message', type: 'bytes' }, { name: 'attestation', type: 'bytes' }],
  outputs: [{ name: 'success', type: 'bool' }],
}] as const

/**
 * Destination CCTP domain of a CCTP message. Iris V2 nests it under `decodedMessage` (as a string) —
 * reading `message.destinationDomain` gives undefined. If the API shape changes again, fall back to
 * decoding the message bytes: version(4) | sourceDomain(4) | destinationDomain(4) | nonce(32) | …
 */
export function destinationDomainOf(m: { message?: string; destinationDomain?: number | string; decodedMessage?: { destinationDomain?: number | string } }): number | undefined {
  const fromApi = m.decodedMessage?.destinationDomain ?? m.destinationDomain
  if (fromApi !== undefined && fromApi !== null && fromApi !== '' && Number.isFinite(Number(fromApi))) return Number(fromApi)
  const hex = (m.message ?? '').replace(/^0x/, '')
  if (hex.length >= 24) {
    const d = parseInt(hex.slice(16, 24), 16)
    if (Number.isFinite(d)) return d
  }
  return undefined
}

/**
 * Decode who receives the USDC, how much, and who is allowed to submit the mint, straight from a
 * CCTP V2 burn message (header 148 bytes, then BurnMessageV2). Lets the user see where the funds go
 * BEFORE sending the mint transaction.
 *   header: version4 | src4 | dst4 | nonce32 | sender32 | recipient32 | destinationCaller32 | minFinality4 | finalityExecuted4
 *   body:   version4 | burnToken32 | mintRecipient32 | amount32 | messageSender32 | …
 */
export function decodeBurnMessage(message: string): { mintRecipient?: string; amountUsdc?: number; destinationCaller?: string } {
  const hex = message.replace(/^0x/, '')
  if (hex.length < (148 + 4 + 32 * 3) * 2) return {}
  const at = (byte: number, len: number) => hex.slice(byte * 2, (byte + len) * 2)
  try {
    const caller = '0x' + at(108 + 12, 20)
    return {
      destinationCaller: /^0x0{40}$/.test(caller) ? undefined : caller,
      mintRecipient: '0x' + at(148 + 36 + 12, 20),
      amountUsdc: Number(BigInt('0x' + at(148 + 68, 32))) / 1e6,
    }
  } catch { return {} }
}

function RecoverBridge({ c }: { c: ReturnType<typeof useNanTheme> }) {
  const { address, isConnected, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const chainId = useChainId()
  const [open, setOpen]         = useState(false)
  const [txHash, setTxHash]     = useState('')
  const [srcIdx, setSrcIdx]     = useState(0)
  const [status, setStatus]     = useState<'idle'|'fetching'|'ready'|'minting'|'done'|'error'>('idle')
  const [msg, setMsg]           = useState<{ message: string; attestation: string; destDomain: number } | null>(null)
  const [errText, setErrText]   = useState('')
  const F = 'var(--nan-font)'

  const srcChain = CHAINS[srcIdx]

  const fetchAttestation = useCallback(async () => {
    const hash = txHash.trim()
    if (!hash.startsWith('0x')) { setErrText('Paste a valid 0x... transaction hash'); return }
    setStatus('fetching'); setErrText(''); setMsg(null)
    try {
      const url = `${IRIS_API}/messages/${srcChain.cctpDomain}?transactionHash=${hash}`
      const res = await fetch(url)
      if (!res.ok) throw new Error(`Iris API ${res.status}`)
      const data = await res.json() as { messages?: { message: string; attestation: string; eventNonce?: string; status: string; destinationDomain?: number | string; decodedMessage?: { destinationDomain?: number | string } }[] }
      const m = data.messages?.[0]
      if (!m) throw new Error('No messages found for this TX. Check the source chain and hash.')
      if (m.status !== 'complete') throw new Error(`Attestation not ready yet (status: ${m.status}). Wait a few minutes and try again.`)
      const destDomain = destinationDomainOf(m)
      if (destDomain === undefined) throw new Error('Could not read the destination chain from this transfer. Please contact support with your burn transaction hash.')
      setMsg({ message: m.message, attestation: m.attestation, destDomain })
      setStatus('ready')
    } catch (e) {
      setErrText(e instanceof Error ? e.message : 'Could not fetch attestation')
      setStatus('error')
    }
  }, [txHash, srcChain.cctpDomain])

  const submitMint = useCallback(async () => {
    if (!msg || !isConnected || !address) return
    // Find destination chain by CCTP domain
    const destChain = CHAINS.find(ch => ch.cctpDomain === msg.destDomain)
    if (!destChain) { setErrText('Unknown destination chain domain: ' + msg.destDomain); return }
    const transmitter = MESSAGE_TRANSMITTER_V2
    setStatus('minting'); setErrText('')
    try {
      // Switch to destination chain if needed
      if (chainId !== destChain.chainId) {
        await switchChainAsync({ chainId: destChain.chainId })
      }
      const { createWalletClient, custom, publicActions } = await import('viem')
      const chainModule = await import('viem/chains')
      const allChains = Object.values(chainModule) as { id?: number }[]
      const viemChain = allChains.find(ch => ch && typeof ch === 'object' && ch.id === destChain.chainId) as { id: number; name: string; rpcUrls: { default: { http: string[] } }; nativeCurrency: { name: string; symbol: string; decimals: number } } | undefined
      if (!viemChain) throw new Error('Could not find viem chain for ' + destChain.label)
      // Use the connected wallet's own provider (works for WalletConnect too), falling back to the injected one
      const provider = ((await connector?.getProvider?.()) as EIP1193Provider | undefined)
        ?? (window as unknown as { ethereum?: EIP1193Provider }).ethereum
      if (!provider) throw new Error('No wallet found. Please connect MetaMask or another browser wallet.')
      const client = createWalletClient({ account: address, chain: viemChain, transport: custom(provider) }).extend(publicActions)
      const hash = await client.writeContract({
        address: transmitter,
        abi: RECEIVE_ABI,
        functionName: 'receiveMessage',
        args: [msg.message as `0x${string}`, msg.attestation as `0x${string}`],
      })
      await client.waitForTransactionReceipt({ hash })
      setStatus('done')
    } catch (e) {
      const m = e instanceof Error ? e.message : 'Mint failed'
      setErrText(m.includes('already') || m.includes('Used nonce') ? 'This transfer was already minted. Check your destination wallet balance.' : m.slice(0, 200))
      setStatus('error')
    }
  }, [msg, isConnected, address, chainId, switchChainAsync, connector])

  if (!open) return (
    <button onClick={() => setOpen(true)}
      style={{ background: 'none', border: 'none', color: c.blue, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: F, padding: '6px 0', textDecoration: 'underline', width: '100%', textAlign: 'center' as const }}>
      Stuck USDC? Recover a failed bridge →
    </button>
  )

  return (
    <div style={{ background: c.surf2, border: `1px solid ${c.bdr}`, borderRadius: 14, padding: 16, marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 600, color: c.text, letterSpacing: '-0.02em' }}>Recover stuck USDC</div>
          <div style={{ fontSize: 11, color: c.t3, marginTop: 1 }}>Re-mint a USDC transfer that burned but never arrived</div>
        </div>
        <button onClick={() => setOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: c.t3, padding: 4 }}>
          <X size={16} />
        </button>
      </div>

      {status === 'done' ? (
        <div style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.2)', borderRadius: 12, padding: '16px', textAlign: 'center' as const }}>
          <CheckCircle size={28} color="#10B981" style={{ marginBottom: 8 }} />
          <div style={{ fontSize: 15, fontWeight: 600, color: '#10B981', marginBottom: 4 }}>USDC recovered!</div>
          <div style={{ fontSize: 12, color: c.t3 }}>Your USDC has been minted on the destination chain. Check your wallet.</div>
          <button onClick={() => { setStatus('idle'); setTxHash(''); setMsg(null) }}
            style={{ marginTop: 12, padding: '8px 20px', borderRadius: 10, background: '#10B981', color: '#fff', border: 'none', fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: F }}>
            Recover another
          </button>
        </div>
      ) : (
        <>
          {/* Source chain */}
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: c.t3, textTransform: 'uppercase' as const, letterSpacing: '0.08em', marginBottom: 5 }}>Source chain (where the USDC burned)</div>
            <ChainSelect value={srcIdx} onChange={setSrcIdx} label="Source chain" c={c} />
          </div>

          {/* TX hash input */}
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: c.t3, textTransform: 'uppercase' as const, letterSpacing: '0.08em', marginBottom: 5 }}>Burn transaction hash</div>
            <input
              value={txHash}
              onChange={e => { setTxHash(e.target.value); setStatus('idle'); setMsg(null); setErrText('') }}
              placeholder="0x..."
              style={{ width: '100%', padding: '10px 12px', borderRadius: 10, background: c.surf, border: `1px solid ${errText ? '#EF4444' : c.bdr2}`, color: c.text, fontSize: 13, fontFamily: "'JetBrains Mono', monospace", outline: 'none', boxSizing: 'border-box' as const }}
            />
          </div>

          {/* No TX hash help */}
          {!txHash.trim() && (
            <div style={{ background: c.surf, border: `1px solid ${c.bdr}`, borderRadius: 10, padding: '10px 12px', marginBottom: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: c.t2, marginBottom: 6 }}>Don't have the transaction hash?</div>
              <div style={{ fontSize: 11, color: c.t3, lineHeight: 1.6 }}>
                Find it on the source chain explorer in your wallet's transaction history. Look for a transaction to the CCTP TokenMessenger contract around the time you tried to bridge.
              </div>
              <a
                href={`${srcChain.explorer}`}
                target="_blank" rel="noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 8, fontSize: 11, color: c.blue, textDecoration: 'none', fontWeight: 600 }}>
                Open {srcChain.label} explorer <ExternalLink size={10} />
              </a>
            </div>
          )}

          {/* Error */}
          {errText && (
            <div style={{ background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 10, padding: '10px 12px', marginBottom: 12, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <AlertCircle size={14} color="#EF4444" style={{ flexShrink: 0, marginTop: 1 }} />
              <span style={{ fontSize: 12, color: '#EF4444', lineHeight: 1.5 }}>{errText}</span>
            </div>
          )}

          {/* Attestation ready info */}
          {msg && status === 'ready' && (
            <div style={{ background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.2)', borderRadius: 10, padding: '10px 12px', marginBottom: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
              <CheckCircle size={14} color="#10B981" style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 12, color: '#10B981', fontWeight: 600 }}>Attestation confirmed. Ready to mint on {CHAINS.find(ch => ch.cctpDomain === msg.destDomain)?.label ?? 'destination chain'}</span>
            </div>
          )}

          {msg && (status === 'ready' || status === 'minting') && (() => {
            const d = decodeBurnMessage(msg.message)
            if (!d.mintRecipient) return null
            const restricted = d.destinationCaller && address && d.destinationCaller.toLowerCase() !== address.toLowerCase()
            return (
              <div style={{ background: c.surf, border: `1px solid ${c.bdr}`, borderRadius: 10, padding: '10px 12px', marginBottom: 12, fontSize: 12, color: c.t2, lineHeight: 1.6 }}>
                <div>Amount: <b style={{ color: c.text }}>{d.amountUsdc?.toFixed(2)} USDC</b></div>
                <div style={{ wordBreak: 'break-all' }}>Will be minted to: <b style={{ color: c.text, fontFamily: 'var(--nan-mono)' }}>{d.mintRecipient}</b></div>
                <div style={{ color: c.t3, marginTop: 4 }}>Whichever wallet sends this transaction only pays the gas. The USDC always goes to the address above.</div>
                {restricted && (
                  <div style={{ color: '#EF4444', marginTop: 6, fontWeight: 600 }}>
                    Only {d.destinationCaller!.slice(0, 8)}…{d.destinationCaller!.slice(-6)} can complete this transfer. Connect that wallet.
                  </div>
                )}
              </div>
            )
          })()}

          {/* CTA */}
          {(status === 'idle' || status === 'fetching' || status === 'error') && (
            <button
              onClick={() => { void fetchAttestation() }}
              disabled={status === 'fetching' || !txHash.trim()}
              style={{ width: '100%', height: 44, borderRadius: 12, background: txHash.trim() ? c.blue : c.surf, border: `1px solid ${txHash.trim() ? c.blue : c.bdr}`, color: txHash.trim() ? '#fff' : c.t3, fontSize: 14, fontWeight: 600, cursor: txHash.trim() ? 'pointer' : 'not-allowed', fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              {status === 'fetching' ? <><span className="nan-spinner" />Fetching attestation…</> : 'Check transfer status'}
            </button>
          )}
          {(status === 'ready' || status === 'minting') && (
            <button
              onClick={() => { void submitMint() }}
              disabled={status === 'minting' || !isConnected}
              style={{ width: '100%', height: 44, borderRadius: 12, background: '#10B981', border: 'none', color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, boxShadow: '0 4px 18px rgba(16,185,129,0.3)' }}>
              {status === 'minting' ? <><span className="nan-spinner" />Minting USDC…</> : 'Recover USDC →'}
            </button>
          )}

          {!isConnected && (
            <div style={{ marginTop: 10, display: 'flex', justifyContent: 'center' }}>
              <ConnectKitButton />
            </div>
          )}
        </>
      )}
    </div>
  )
}

export function BridgePage({ inCard = false }: { inCard?: boolean }) {
  const c = useNanTheme()
  const F = 'var(--nan-font)'
  const MONO = 'var(--nan-mono)'

  const { connector, isConnected, address: wagmiAddress } = useAccount()
  const auth = useAppStore(s => s.auth)
  const isPasskeyUser = !wagmiAddress && !!auth?.isPasskeyUser
  const isCircleUser  = !wagmiAddress && !!auth?.circleWalletAddress && !isPasskeyUser
  const chainId = useChainId()
  const { switchChainAsync } = useSwitchChain()
  const addActivity = useAppStore(s => s.addActivity)

  const [appKit] = useState<AppKit>(() => new AppKit())

  const bridgePrefill    = useAppStore(s => s.bridgePrefill)
  const setBridgePrefill = useAppStore(s => s.setBridgePrefill)

  const [fromIdx, setFromIdx] = useState(0)
  const [toIdx,   setToIdx]   = useState(1)
  const [amount,  setAmount]  = useState('')

  // ── Source-chain USDC balance ─────────────────────────────────────────────
  const walletAddress = wagmiAddress ?? auth?.circleWalletAddress ?? auth?.walletAddress
  const { byName: balByName, isLoading: balLoading } = useMultiChainBalances(walletAddress)
  const fromChainBalance = balByName[CHAINS[fromIdx]?.label] ?? '0.00'

  useEffect(() => {
    if (!bridgePrefill) return
    if (bridgePrefill.amount) setAmount(bridgePrefill.amount)
    if (bridgePrefill.toChain) {
      const want = bridgePrefill.toChain.toLowerCase()
      const idx  = CHAINS.findIndex(ch => ch.label.toLowerCase() === want)
      if (idx > 0) setToIdx(idx)
    }
    setBridgePrefill(null)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [steps,       setSteps]       = useState<StepState[]>(INITIAL_STEPS)
  const [status,      setStatus]      = useState<'idle'|'bridging'|'done'|'error'>('idle')
  const [errMsg,      setErrMsg]      = useState('')
  const [liveFee,     setLiveFee]     = useState<LiveFee>({ bps: 0, label: '-', fetched: false })
  const [feeLoading,  setFeeLoading]  = useState(false)
  const [showDetails, setShowDetails] = useState(false)

  // ── Fund wallet modal state ───────────────────────────────────────────────
  interface FundModalState { address: string; walletId: string; arcWalletId: string; userToken: string; encryptionKey: string }
  const [fundModal, setFundModal] = useState<FundModalState | null>(null)

  const fromChain = CHAINS[fromIdx]
  const toChain   = CHAINS[toIdx]

  // ── Live CCTP fee fetch ───────────────────────────────────────────────────
  const fetchLiveFee = useCallback(async () => {
    const src = fromChain.cctpDomain
    const dst = toChain.cctpDomain
    if (src < 0 || dst < 0 || src === dst) {
      setLiveFee({ bps: 0, label: 'Standard (free)', fetched: true })
      return
    }
    setFeeLoading(true)
    try {
      const res = await fetch(`${CCTP_FEE_API}/${src}/${dst}`)
      if (!res.ok) throw new Error('fee API error')
      type FeeEntry = { finalityThreshold?: number; transferType?: string; minimumFee?: number }
      const data = await res.json() as FeeEntry[]
      const fast = Array.isArray(data) ? data.find(f => f.finalityThreshold === 1000 || f.transferType === 'fast') : null
      if (fast && typeof fast.minimumFee === 'number') {
        const bps = fast.minimumFee
        setLiveFee({ bps, label: `${bps} bps (${(bps / 100).toFixed(3)}%)`, fetched: true })
      } else {
        setLiveFee({ bps: 0, label: 'Standard (free)', fetched: true })
      }
    } catch {
      setLiveFee({ bps: 0, label: 'Unable to fetch', fetched: false })
    } finally {
      setFeeLoading(false)
    }
  }, [fromChain.cctpDomain, toChain.cctpDomain])

  // eslint-disable-next-line react/set-state-in-effect
  useEffect(() => { void fetchLiveFee() }, [fetchLiveFee])

  // Circle's Forwarding Service fee — only applies to UCW/passkey users who use useForwarder:true.
  // Wagmi users sign the mint themselves on the destination chain; no forwarding fee applies.
  const [fwdFee, setFwdFee] = useState(0)
  useEffect(() => {
    const usesForwarder = isCircleUser || isPasskeyUser
    const src = fromChain.cctpDomain, dst = toChain.cctpDomain
    if (!usesForwarder || src < 0 || dst < 0 || src === dst) { setFwdFee(0); return }
    let alive = true
    void (async () => {
      try {
        const r = await fetch(`${CCTP_FEE_API}/${src}/${dst}?forward=true`)
        if (!r.ok) throw new Error('fee API error')
        const data = await r.json() as { finalityThreshold?: number; forwardFee?: { high?: number | string } }[]
        const tier = Array.isArray(data) ? (data.find(t => t.finalityThreshold === 1000) ?? data[0]) : undefined
        const minor = Number(tier?.forwardFee?.high)
        if (alive) setFwdFee(Number.isFinite(minor) && minor > 0 ? minor / 1e6 : 0)
      } catch { if (alive) setFwdFee(0) }
    })()
    return () => { alive = false }
  }, [fromChain.cctpDomain, toChain.cctpDomain, isCircleUser, isPasskeyUser])

  const updateStep = (name: StepName, patch: Partial<StepState>) =>
    setSteps(prev => prev.map(s => s.name === name ? { ...s, ...patch } : s))

  // ── Computed fee values ───────────────────────────────────────────────────
  const gross          = parseFloat(amount) || 0
  // Only shown when a fee wallet is configured (otherwise nothing is charged)
  const platformFee    = gross > 0 && feeCollectionActive() ? bridgeFee(gross) : 0
  const cctpProtocolFee = gross > 0 && liveFee.bps > 0
    ? parseFloat((gross * liveFee.bps / 10000).toFixed(6))
    : 0
  const maxFeeUsdc = gross > 0 && liveFee.bps > 0
    ? parseFloat((cctpProtocolFee * 1.2).toFixed(6))
    : 0
  // The platform fee is added ON TOP of the amount (wallet pays amount + fee); only the CCTP protocol
  // fee comes out of the amount being bridged.
  const netReceived = Math.max(0, gross - cctpProtocolFee - (gross > 0 ? fwdFee : 0))
  const totalFromWallet = gross + platformFee

  // ── Bridge handler — ALL original logic preserved exactly ─────────────────
  const handleBridge = async () => {
    if (!amount) return
    setStatus('bridging')
    setErrMsg('')
    setSteps(INITIAL_STEPS)

    // Circle UCW (email / Google) path
    if (isCircleUser && wagmiAddress === undefined) {
      const authState = useAppStore.getState().auth
      if (!authState?.userToken) { setErrMsg('Session expired. Please log in again.'); setStatus('error'); return }

      let resolvedWalletId  = authState.circleWalletId
      let resolvedAddress   = authState.circleWalletAddress
      if (!resolvedWalletId || !resolvedAddress) {
        try {
          const wr = await fetch('/api/wallet', { headers: { 'x-user-token': authState.userToken } })
          const wd = await safeJson<{ wallets?: { id: string; address: string }[]; error?: string }>(wr)
          const w  = wd.wallets?.[0]
          resolvedWalletId = w?.id
          resolvedAddress  = w?.address
          if (resolvedWalletId && resolvedAddress) {
            useAppStore.getState().setAuth({ ...authState, circleWalletId: resolvedWalletId, circleWalletAddress: resolvedAddress, walletAddress: resolvedAddress, walletId: resolvedWalletId })
          }
        } catch { /* ignore */ }
      }
      let userAddress = resolvedAddress
      let walletId    = resolvedWalletId
      const arcAddress = resolvedAddress
      let srcAccountType: 'EOA' | 'SCA' = 'SCA'
      if (!userAddress || !walletId) { setErrMsg('Could not load Circle wallet. Please log out and log in again.'); setStatus('error'); return }

      // Bridging FROM another chain: the email wallet needs its own wallet on that chain (Circle creates one per
      // blockchain). Create it on demand (PIN), then the user funds it and taps Bridge again.
      if (fromChain.chainId !== 5042) {
        const bc = UCW_CHAIN_ENUM[fromChain.chainId]
        if (!bc) { setErrMsg(`Bridging from ${fromChain.label} with an email wallet isn't supported yet. Connect MetaMask or another browser wallet instead.`); setStatus('error'); return }
        try {
          const creds = await ensureCircleCreds()
          const tok = creds.userToken ?? authState.userToken
          const list = async () => {
            const r = await fetch('/api/wallet', { headers: { 'x-user-token': tok } })
            const d = await safeJson<{ wallets?: { id: string; address: string; blockchain?: string; accountType?: string }[]; error?: string }>(r)
            return d.wallets ?? []
          }
          const pick = async () => { const l = (await list()).filter(x => x.blockchain === bc); return l.find(x => x.accountType === 'EOA') ?? l[0] }
          let w = await pick()
          if (!w) {
            if (!creds.encryptionKey) throw new Error(SESSION_EXPIRED_MSG)
            const cr = await fetch('/api/wallet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ucw-create-wallet', userToken: tok, blockchain: bc }) })
            const cd = await safeJson<{ challengeId?: string; error?: string }>(cr)
            if (!cr.ok || cd.error || !cd.challengeId) throw new Error(cd.error ?? 'Could not start wallet creation')
            const sdk0 = new W3SSdk({ appSettings: { appId: (import.meta.env.VITE_CIRCLE_APP_ID as string | undefined) ?? '' } })
            await primeCircleSdk(sdk0)
            sdk0.setAuthentication({ userToken: tok, encryptionKey: creds.encryptionKey })
            await new Promise<void>((resolve, reject) => {
              executeWithGuard(sdk0, cd.challengeId!, (err) => { if (err) { reject(new Error(err instanceof Error ? err.message : 'PIN approval failed')) } else { resolve() } })
            })
            for (let i = 0; i < 8 && !w; i++) { await new Promise(r => setTimeout(r, 1500)); w = await pick() }
            if (!w) throw new Error('Your wallet is being created. Wait a few seconds and tap Bridge again.')
            // Wallet just created — show the funding modal instead of a plain error string
            setStatus('idle')
            setFundModal({
              address: w.address,
              walletId: w.id,
              arcWalletId: resolvedWalletId ?? '',
              userToken: creds.userToken ?? authState.userToken,
              encryptionKey: creds.encryptionKey,
            })
            return
          }
          walletId = w.id; userAddress = w.address; srcAccountType = w.accountType === 'EOA' ? 'EOA' : 'SCA'
        } catch (e) {
          setErrMsg(e instanceof Error ? e.message : 'Could not prepare your wallet.'); setStatus('error'); return
        }
      }

      // Bridging TO another chain: Circle's forwarder mints to a wallet the user controls on that chain, so
      // make sure they have one there (created on demand, PIN once; no funding or gas needed).
      let recipient = arcAddress
      if (fromChain.chainId === 5042 && toChain.chainId !== 5042) {
        const dbc = UCW_CHAIN_ENUM[toChain.chainId]
        // Linea (59144), Sei (1329), World Chain (480) are not in UCW_CHAIN_ENUM — Circle UCW does not
        // support wallet creation on those chains for email/Google users yet.
        if (!dbc) { setErrMsg(`Email wallets can't bridge to ${toChain.label} yet. Connect MetaMask or another browser wallet instead.`); setStatus('error'); return }
        try {
          const creds = await ensureCircleCreds()
          const tok = creds.userToken ?? authState.userToken
          const listD = async () => {
            const r = await fetch('/api/wallet', { headers: { 'x-user-token': tok } })
            const d = await safeJson<{ wallets?: { id: string; address: string; blockchain?: string; accountType?: string }[]; error?: string }>(r)
            return (d.wallets ?? []).filter(x => x.blockchain === dbc)
          }
          let dw = (await listD())[0]
          if (!dw) {
            if (!creds.encryptionKey) throw new Error(SESSION_EXPIRED_MSG)
            const cr = await fetch('/api/wallet', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ucw-create-wallet', userToken: tok, blockchain: dbc }) })
            const cd = await safeJson<{ challengeId?: string; error?: string }>(cr)
            if (!cr.ok || cd.error || !cd.challengeId) throw new Error(cd.error ?? 'Could not start wallet creation')
            const sdkD = new W3SSdk({ appSettings: { appId: (import.meta.env.VITE_CIRCLE_APP_ID as string | undefined) ?? '' } })
            await primeCircleSdk(sdkD)
            sdkD.setAuthentication({ userToken: tok, encryptionKey: creds.encryptionKey })
            await new Promise<void>((resolve, reject) => {
              executeWithGuard(sdkD, cd.challengeId!, (err) => { if (err) { reject(new Error(err instanceof Error ? err.message : 'PIN approval failed')) } else { resolve() } })
            })
            for (let i = 0; i < 8 && !dw; i++) { await new Promise(r => setTimeout(r, 1500)); dw = (await listD())[0] }
            if (!dw) throw new Error(`Your ${toChain.label} wallet is being created. Wait a few seconds and tap Bridge again.`)
          }
          recipient = dw.address
        } catch (e) {
          setErrMsg(e instanceof Error ? e.message : `Could not prepare your ${toChain.label} wallet.`); setStatus('error'); return
        }
      }

      try {
        // ── Streaming NDJSON bridge ──────────────────────────────────────────
        // The server runs kit.bridge() and streams one JSON line per event:
        //   {"type":"challenge","challengeId":"...","step":"approve"|"burn"}
        //   {"type":"done","txHash":"...","steps":[...]}
        //   {"type":"error","message":"..."}
        // We read the stream line-by-line, show the Circle PIN popup for each
        // challenge, and wait for the next event.

        const creds = await ensureCircleCreds()
        if (!creds.encryptionKey) throw new Error(SESSION_EXPIRED_MSG)

        const appId = (import.meta.env.VITE_CIRCLE_APP_ID as string | undefined) ?? ''
        const sdk = new W3SSdk({ appSettings: { appId } })
        await primeCircleSdk(sdk)
        sdk.setAuthentication({ userToken: creds.userToken ?? authState.userToken, encryptionKey: creds.encryptionKey })

        updateStep('approve', { status: 'active' })

        const streamResp = await fetch('/api/wallet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'ucw-bridge-stream',
            userToken: authState.userToken,
            walletAddress: userAddress,
            walletId,
            fromChain: fromChain.kitName,
            destChain: toChain.kitName,
            amount,
            recipientAddress: recipient,
            accountType: srcAccountType,
          }),
        })
        if (!streamResp.ok || !streamResp.body) {
          const errData = await safeJson<{ error?: string }>(streamResp)
          throw new Error(errData.error ?? `Bridge failed (HTTP ${streamResp.status})`)
        }

        const reader = streamResp.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let lastTxHash = ''
        let gotDone = false
        let mintOk = false

        const STEP_UI: Record<string, { active: StepName; done?: StepName }> = {
          approve: { active: 'approve' },
          burn:    { active: 'burn', done: 'approve' },
        }

        outer: while (true) {
          const { value, done } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() ?? ''
          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed) continue
            let evt: { type: string; challengeId?: string; step?: string; txHash?: string; message?: string; steps?: { name: string; state: string; txHash?: string }[] }
            try { evt = JSON.parse(trimmed) as typeof evt } catch { continue }

            if (evt.type === 'challenge' && evt.challengeId) {
              const ui = STEP_UI[evt.step ?? '']
              if (ui?.done) updateStep(ui.done, { status: 'done' })
              if (ui?.active) updateStep(ui.active, { status: 'active' })

              // Show Circle PIN popup for this challenge
              await new Promise<void>((resolve, reject) => {
                executeWithGuard(sdk, evt.challengeId!, (cbErr) => {
                  if (cbErr) { reject(new Error(cbErr instanceof Error ? cbErr.message : 'PIN approval failed')); return }
                  resolve()
                })
              })

              // Mark the step done and advance progress
              const stepName = evt.step as StepName | undefined
              if (stepName) updateStep(stepName, { status: 'done' })
              if (stepName === 'approve') updateStep('burn', { status: 'active' })
              if (stepName === 'burn') updateStep('fetchAttestation', { status: 'active' })

            } else if (evt.type === 'done') {
              const doneSteps = evt.steps ?? []
              for (const s of doneSteps) {
                updateStep(s.name as StepName, {
                  status: s.state === 'success' ? 'done' : s.state === 'error' ? 'error' : 'idle',
                  txHash: s.txHash,
                })
              }
              lastTxHash = evt.txHash ?? ''
              gotDone = true
              mintOk = doneSteps.some(s => s.name === 'mint' && s.state === 'success')
              if (mintOk) {
                updateStep('fetchAttestation', { status: 'done' })
                updateStep('mint', { status: 'done', txHash: lastTxHash })
              }
              break outer
            } else if (evt.type === 'error') {
              throw new Error(evt.message ?? 'Bridge failed')
            }
          }
        }

        if (!gotDone) throw new Error('The connection ended before the bridge finished, so it is not confirmed. Check your balance and the explorer before trying again.')
        if (!mintOk) throw new Error(`Your USDC was sent but has not arrived on ${toChain.label} yet, so this is not confirmed. Check your ${toChain.label} balance in a few minutes before bridging again.`)
        setStatus('done')
        addActivity({ type: 'bridge', description: `Bridge to ${toChain.label}`, amount: gross, sign: '-', status: 'confirmed', counterparty: toChain.label, txHash: lastTxHash })
      } catch (e: unknown) {
        setStatus('error')
        setErrMsg(cleanBridgeError(e instanceof Error ? e.message : 'Bridge failed.'))
        setSteps(prev => prev.map(s => s.status === 'active' ? { ...s, status: 'error' } : s))
      }
      return
    }

    // Passkey (MSCA) path — only supports FROM Arc; uses Forwarding Service for the destination
    const clientKey = getClientKey()
    if (isPasskeyUser) {
      if (!clientKey) { setErrMsg('Modular Wallets not configured (VITE_CLIENT_KEY missing)'); setStatus('error'); return }
      if (fromChain.chainId !== 5042) { setErrMsg('Passkey wallet bridge is only supported from Arc. Please select Arc as the source chain.'); setStatus('error'); return }
      const passkeyAddress = useAppStore.getState().auth?.walletAddress
      try {
        updateStep('approve', { status: 'active' })
        const adapter = await getPasskeyAdapter({ clientKey })

        // The passkey MSCA adapter only supports Arc. For any non-Arc destination we use
        // the Circle Forwarding Service (useForwarder: true + recipientAddress) so the
        // SDK handles attestation fetching and mint without needing an adapter on the
        // destination chain. Funds land at the user's Arc wallet address on the dest chain.
        let result: BridgeResult
        if (toChain.chainId === 5042) {
          result = await appKit.bridge({
            from: { adapter, chain: fromChain.kitName as AppKitChain },
            to:   { adapter, chain: toChain.kitName as AppKitChain },
            amount,
            config: { ...bridgeCustomFee(parseFloat(amount)) },
          }) as BridgeResult
        } else if (passkeyAddress) {
          result = await appKit.bridge({
            from: { adapter, chain: fromChain.kitName as AppKitChain },
            to:   { chain: toChain.kitName as AppKitChain, useForwarder: true, recipientAddress: passkeyAddress },
            amount,
            config: { ...bridgeCustomFee(parseFloat(amount)) },
          }) as BridgeResult
        } else {
          result = await appKit.bridge({
            from: { adapter, chain: fromChain.kitName as AppKitChain },
            to:   { adapter, chain: toChain.kitName as AppKitChain, useForwarder: true },
            amount,
            config: { ...bridgeCustomFee(parseFloat(amount)) },
          }) as BridgeResult
        }

        for (const step of result.steps ?? []) {
          updateStep(step.name as StepName, {
            status: step.state === 'success' ? 'done' : step.state === 'error' ? 'error' : 'idle',
            txHash: step.txHash,
          })
          if (step.state === 'error') setErrMsg(String(step.error ?? step.message ?? step.name + ' failed').slice(0, 300))
        }
        const topState     = result.state
        const allStepsDone = (result.steps ?? []).filter(s => s.name !== 'mint').every(s => s.state === 'success')
        if (topState === 'success' || topState === 'pending' || allStepsDone) {
          setStatus('done')
          addActivity({ type: 'bridge', description: `Bridge to ${toChain.label}`, amount: gross, sign: '-', status: 'confirmed', counterparty: toChain.label })
        } else {
          setStatus('error')
          const failedStep = result.steps?.find(s => s.state === 'error')
          const detail = failedStep
            ? String(failedStep.error ?? failedStep.message ?? failedStep.reason ?? failedStep.name + ' step failed').slice(0, 300)
            : `Bridge state: ${String(result.state ?? 'unknown')}. Check your passkey wallet has enough USDC and gas.`
          setErrMsg(detail)
        }
      } catch (e: unknown) {
        setStatus('error')
        setErrMsg(cleanBridgeError(e instanceof Error ? e.message : 'Bridge failed.'))
        setSteps(prev => prev.map(s => s.status === 'active' ? { ...s, status: 'error' } : s))
      }
      return
    }

    // Wagmi browser wallet path
    if (!connector || !isConnected) return
    try {
      // Switch to the source chain BEFORE getting the provider — the provider
      // reflects the currently connected chain and must match fromChain.
      if (chainId !== fromChain.chainId) {
        try {
          await switchChainAsync({ chainId: fromChain.chainId })
          // Brief settle so the provider reflects the new chain
          await new Promise(r => setTimeout(r, 400))
        } catch {
          setErrMsg(`Please switch your wallet to ${fromChain.label} and try again.`)
          setStatus('error')
          return
        }
      }

      // Get the provider AFTER the chain switch
      const provider = (await connector.getProvider()) as EIP1193Provider
      // A single viem adapter covers all EVM chains — App Kit uses the chain
      // name string to know which chain each side of the bridge operates on,
      // not the currently connected network.
      const adapter = await createViemAdapterFromProvider({ provider })

      // Live step events — update progress strip in real time.
      // Listeners are removed immediately after bridge() resolves to avoid
      // accumulation across multiple bridge attempts.
      const onApprove          = () => { updateStep('approve',          { status: 'active' }) }
      const onBurn             = () => { updateStep('approve', { status: 'done' }); updateStep('burn', { status: 'active' }) }
      const onFetchAttestation = () => { updateStep('burn', { status: 'done' }); updateStep('fetchAttestation', { status: 'active' }) }
      const onMint             = () => { updateStep('fetchAttestation', { status: 'done' }); updateStep('mint', { status: 'active' }) }
      appKit.on('bridge.approve',          onApprove)
      appKit.on('bridge.burn',             onBurn)
      appKit.on('bridge.fetchAttestation', onFetchAttestation)
      appKit.on('bridge.mint',             onMint)

      updateStep('approve', { status: 'active' })

      let result: BridgeResult
      try {
        result = await appKit.bridge({
          from: { adapter, chain: fromChain.kitName as AppKitChain },
          // Circle's Forwarding Service submits the mint on the destination chain and takes its fee in USDC,
          // so the user never needs ETH (or any gas token) there — gas is effectively paid in USDC.
          to:   wagmiAddress && fromChain.chainId !== toChain.chainId
            ? { chain: toChain.kitName as AppKitChain, recipientAddress: wagmiAddress, useForwarder: true }
            : { adapter, chain: toChain.kitName as AppKitChain },
          amount,
          config: { ...bridgeCustomFee(parseFloat(amount)) },
        } as never) as BridgeResult
      } finally {
        // Always remove listeners — prevents accumulation on retry
        appKit.off('bridge.approve',          onApprove)
        appKit.off('bridge.burn',             onBurn)
        appKit.off('bridge.fetchAttestation', onFetchAttestation)
        appKit.off('bridge.mint',             onMint)
      }

      for (const step of result.steps ?? []) {
        const name      = step.name as StepName
        const errDetail = step.error ?? step.message ?? step.reason
        updateStep(name, {
          status:      step.state === 'success' ? 'done' : step.state === 'error' ? 'error' : 'idle',
          txHash:      step.txHash,
          explorerUrl: step.explorerUrl,
        })
        if (step.state === 'error' && errDetail) setErrMsg(String(errDetail).slice(0, 200))
      }

      const topState     = result.state
      const allStepsDone = (result.steps ?? []).filter(s => s.name !== 'mint').every(s => s.state === 'success')
      if (topState === 'success' || allStepsDone) {
        setStatus('done')
        const mintHash = result.steps?.find(s => s.name === 'mint')?.txHash
        addActivity({ type:'bridge', description:`Bridge to ${toChain.label}`, amount:gross, sign:'-', status:'confirmed', counterparty:toChain.label, txHash:mintHash })
      } else if (topState === 'pending') {
        setStatus('done')
        addActivity({ type:'bridge', description:`Bridge to ${toChain.label}`, amount:gross, sign:'-', status:'confirmed', counterparty:toChain.label })
      } else {
        const failedStep = result.steps?.find(s => s.state === 'error')
        const stepErr    = failedStep ? (failedStep.error ?? failedStep.message ?? failedStep.name + ' step failed') : 'Bridge returned non-success state.'
        setStatus('error')
        setErrMsg(String(stepErr).slice(0, 200))
      }
    } catch (e: unknown) {
      setStatus('error')
      setErrMsg(cleanBridgeError(e instanceof Error ? e.message : 'Bridge failed.'))
      setSteps(prev => prev.map(s => s.status === 'active' ? { ...s, status: 'error' } : s))
    }
  }

  const reset    = () => { setStatus('idle'); setSteps(INITIAL_STEPS); setAmount('') }
  const feeExceedsAmount = gross > 0 && fwdFee > 0 && gross <= fwdFee + cctpProtocolFee
  const isSameChain = fromIdx === toIdx
  const canBridge = !!amount && parseFloat(amount) > 0 && status !== 'bridging' && !feeExceedsAmount && !isSameChain

  // ── Not connected ─────────────────────────────────────────────────────────
  if (!isConnected && !isCircleUser && !isPasskeyUser) return (
    <div style={{ padding: '48px 20px', textAlign: 'center' as const, fontFamily: F }}>
      <div style={{ width: 52, height: 52, borderRadius: 16, background: c.surf2, border: `1px solid ${c.bdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
        <ArrowDownUp size={22} color={c.t2} />
      </div>
      <div style={{ fontSize: 18, fontWeight: 600, color: c.text, marginBottom: 6, letterSpacing: '-0.02em' }}>Connect your wallet</div>
      <div style={{ fontSize: 12, color: c.t2, marginBottom: 24, lineHeight: 1.65, maxWidth: 280, margin: '0 auto 24px' }}>
        Connect a browser wallet or log in with your Nαn account to bridge USDC across chains via CCTP V2.
      </div>
      <ConnectKitButton />
    </div>
  )

  // ── Success screen ────────────────────────────────────────────────────────
  if (status === 'done') {
    const mintStep   = steps.find(s => s.name === 'mint')
    const burnStep   = steps.find(s => s.name === 'burn')
    const mintTxHash = mintStep?.txHash
    const burnTxHash = burnStep?.txHash
    return (
      <div style={{ padding: inCard ? '20px 16px 24px' : '0 16px 80px', fontFamily: F }}>
        <div style={{ textAlign: 'center' as const, padding: '20px 0 12px' }}>
          <div style={{ width: 52, height: 52, borderRadius: 16, background: 'rgba(16,185,129,0.10)', border: '1.5px solid rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px' }}>
            <CheckCircle size={22} color={c.green} strokeWidth={1.6} />
          </div>
          <div style={{ fontSize: 18, fontWeight: 600, color: c.text, letterSpacing: '-0.03em', marginBottom: 4 }}>Bridge submitted</div>
          <div style={{ fontSize: 12, color: c.t2, marginBottom: 16, lineHeight: 1.6 }}>
            USDC is being minted on <strong style={{ color: c.text }}>{toChain.label}</strong> via CCTP V2.
          </div>

          {/* Tx links */}
          {(burnTxHash || mintTxHash) && (
            <div style={{ display: 'flex', flexDirection: 'column' as const, gap: 6, marginBottom: 16 }}>
              {burnTxHash && (
                <a href={`${fromChain.explorer}${burnTxHash}`} target="_blank" rel="noreferrer"
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, fontSize: 11, color: c.blue, textDecoration: 'none', background: c.blueDim, border: `1px solid ${c.blueBd}`, borderRadius: 8, padding: '5px 12px', fontFamily: MONO }}>
                  Burn: {burnTxHash.slice(0, 12)}… <ExternalLink size={9} />
                </a>
              )}
              {mintTxHash && (
                <a href={`${toChain.explorer}${mintTxHash}`} target="_blank" rel="noreferrer"
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, fontSize: 11, color: c.green, textDecoration: 'none', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.20)', borderRadius: 8, padding: '5px 12px', fontFamily: MONO }}>
                  Mint: {mintTxHash.slice(0, 12)}… <ExternalLink size={9} />
                </a>
              )}
            </div>
          )}

          <button
            onClick={reset}
            style={{ width: '100%', height: 46, background: c.surf, border: `1px solid ${c.bdr2}`, borderRadius: 13, fontSize: 14, fontWeight: 600, color: c.text, cursor: 'pointer', fontFamily: F }}>
            Bridge again
          </button>
        </div>
      </div>
    )
  }

  // ── Main bridge UI ────────────────────────────────────────────────────────
  // ── Passkey gate ──────────────────────────────────────────────────────────
  // Browser wallets and email/Google wallets can bridge. A passkey wallet cannot yet: bridged USDC would arrive at an address
  // this app cannot sign for on the destination chain, so passkey users are pointed to a browser wallet instead.
  if (isPasskeyUser) {
    return (
      <div style={{ fontFamily: F, padding: inCard ? '0 0 2px' : '0 16px 80px' }}>
        {!inCard && (
          <div style={{ padding: '14px 0 12px' }}>
            <div style={{ fontSize: 18, fontWeight: 600, color: c.text, letterSpacing: '-0.03em' }}>Bridge</div>
          </div>
        )}
        <div style={{
          marginTop: 24, padding: '28px 20px', borderRadius: 18,
          background: c.surf, border: `1px solid ${c.bdr}`,
          display: 'flex', flexDirection: 'column' as const, alignItems: 'center', gap: 14, textAlign: 'center' as const,
        }}>
          <div style={{ fontSize: 32 }}>🌉</div>
          <div style={{ fontSize: 15, fontWeight: 600, color: c.text, letterSpacing: '-0.02em' }}>
            Bridging is not available for passkey wallets yet
          </div>
          <div style={{ fontSize: 13, color: c.t2, lineHeight: 1.6, maxWidth: 280 }}>
            To keep your money safe, passkey wallets cannot bridge out of Arc yet. You can still send and swap on Arc.
            To bridge now, connect a browser wallet (MetaMask, Coinbase Wallet, etc.) below.
          </div>
          <ConnectKitButton />
        </div>
      </div>
    )
  }

  return (
    <div style={{ fontFamily: F, padding: inCard ? '0 0 2px' : '0 16px 80px' }}>

      {/* ── Fund wallet modal (shown after UCW wallet creation) ── */}
      {fundModal && (
        <FundWalletModal
          chainLabel={fromChain.label}
          gasToken={fromChain.gasToken}
          address={fundModal.address}
          amount={amount || '0'}
          arcWalletId={fundModal.arcWalletId}
          userToken={fundModal.userToken}
          encryptionKey={fundModal.encryptionKey}
          appId={(import.meta.env.VITE_CIRCLE_APP_ID as string | undefined) ?? ''}
          onFunded={() => {
            // Close modal and re-trigger bridge (wallet now exists and is funded)
            setFundModal(null)
            void handleBridge()
          }}
          onDismiss={() => setFundModal(null)}
          c={c}
        />
      )}

      {/* Standalone header */}
      {!inCard && (
        <div style={{ padding: '14px 0 12px' }}>
          <div style={{ fontSize: 18, fontWeight: 600, color: c.text, letterSpacing: '-0.03em' }}>Bridge</div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════
          NETWORK + AMOUNT CARD
          From / To selectors + amount input all in one surface
          so they read as a single cohesive form.
      ═══════════════════════════════════════════════════════ */}
      <div style={{
        background: 'transparent', border: 'none',
        borderRadius: 0,
        margin: inCard ? '6px 4px 0' : '0 0 10px',
        overflow: 'hidden',
      }}>
        {/* From / Swap arrow / To — one compact row */}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, padding: '12px 12px 10px' }}>
          <ChainSelect
            value={fromIdx}
            onChange={v => { setFromIdx(v); if (v === toIdx) setToIdx(v === 0 ? 1 : 0) }}
            label="From"
            c={c}
            ucwOnly={isCircleUser || isPasskeyUser}
          />

          {/* Swap chains button */}
          <button
            onClick={() => { const f = fromIdx, t = toIdx; setFromIdx(t); setToIdx(f) }}
            aria-label="Swap source and destination chains"
            style={{
              width: 40, height: 40, borderRadius: 20, flexShrink: 0,
              background: c.isDark ? c.surf2 : 'rgba(11,79,224,0.06)', border: 'none',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', WebkitTapHighlightColor: 'transparent',
              boxShadow: 'none',
              marginBottom: 0, alignSelf: 'flex-end',
              transition: 'border-color 0.15s',
            }}>
            <ArrowDownUp size={14} color={c.blue} strokeWidth={2.5} />
          </button>

          <ChainSelect
            value={toIdx}
            onChange={v => { setToIdx(v); if (v === fromIdx) setFromIdx(v === 0 ? 1 : 0) }}
            label="To"
            c={c}
            ucwOnly={isCircleUser || isPasskeyUser}
          />
        </div>

        {/* UCW hint — shown when email user picks non-Arc source */}
        {isCircleUser && fromChain.chainId !== 5042 && (
          <div style={{ margin: '0 12px 8px', padding: '8px 10px', background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: 8, fontSize: 11, color: '#F59E0B', lineHeight: 1.5 }}>
            {UCW_CHAIN_ENUM[fromChain.chainId]
              ? `To bridge from ${fromChain.label}, Nαn creates a ${fromChain.label} wallet for you (one PIN approval), then you send USDC to it and bridge. Gas on ${fromChain.label} is needed.`
              : `Email wallets can't bridge from ${fromChain.label} yet. Connect MetaMask or a browser wallet instead.`}
          </div>
        )}

        {/* Divider */}
        <div style={{ height: 1, background: c.bdr, margin: '0 12px' }} />

        {/* Amount input */}
        <div style={{ padding: '10px 12px 12px' }}>
          {/* Label row with live balance */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 }}>
            <div style={{ fontSize: 10, fontWeight: 600, color: c.t3, textTransform: 'uppercase' as const, letterSpacing: '0.08em' }}>
              Amount (USDC)
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 11, color: c.t3 }}>
                Balance: <span style={{ color: c.t2, fontWeight: 600 }}>
                  {balLoading ? '…' : `${fromChainBalance} USDC`}
                </span>
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={amount}
              aria-label="USDC amount to bridge"
              onChange={e => setAmount(e.target.value)}
              disabled={status === 'bridging'}
              style={{
                flex: 1, border: 'none', background: 'transparent',
                color: c.text, fontSize: 26, fontWeight: 600,
                fontFamily: F, outline: 'none', textAlign: 'right' as const,
                letterSpacing: '-0.01em', minWidth: 0,
                fontVariantNumeric: 'tabular-nums',
              }}
            />
            <span style={{ fontSize: 13, fontWeight: 600, color: c.t2, flexShrink: 0 }}>USDC</span>
          </div>

          {/* Quick-fill chips: 25% 50% Max */}
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            {[
              { label: '25%', value: () => (Math.floor(parseFloat(fromChainBalance) * 0.25 * 100) / 100).toFixed(2) },
              { label: '50%', value: () => (Math.floor(parseFloat(fromChainBalance) * 0.50 * 100) / 100).toFixed(2) },
              { label: 'Max', value: () => fromChainBalance },
            ].map(({ label, value }) => (
              <button
                key={label}
                onClick={() => { const v = value(); if (parseFloat(v) > 0) setAmount(v) }}
                aria-label={`Set amount to ${label}`}
                style={{
                  flex: 1, height: 34, padding: 0,
                  border: 'none',
                  borderRadius: 17,
                  background: c.isDark ? c.surf2 : 'rgba(11,79,224,0.06)',
                  color: label === 'Max' ? c.blue : c.t2,
                  fontSize: 13, fontWeight: 600, cursor: 'pointer',
                  fontFamily: F, transition: 'all 0.12s',
                  WebkitTapHighlightColor: 'transparent',
                }}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════
          FEE SUMMARY
      ═══════════════════════════════════════════════════════ */}
      <div style={{
        background: c.surf2, border: `1px solid ${c.bdr}`, borderRadius: 12,
        margin: inCard ? '8px 14px 0' : '0 0 8px',
        padding: '10px 13px',
      }}>
        {/* Main fee rows */}
        {[
          { label: 'You send',                                               value: `${amount || '0.00'} USDC`,                                          highlight: false },
          { label: `CCTP fee${feeLoading ? ' …' : ''}`,                     value: cctpProtocolFee > 0 ? `${cctpProtocolFee.toFixed(4)} USDC` : (liveFee.label === '-' ? '0 bps (0.000%)' : liveFee.label), highlight: false },
          { label: `Platform fee (${bpsToPercent(BRIDGE_FEE_BPS)}, added)`, value: platformFee > 0 ? `${platformFee.toFixed(4)} USDC` : '-',            highlight: false },
          ...(fwdFee > 0 ? [{ label: 'Forwarding fee (pays destination gas)', value: `${fwdFee.toFixed(4)} USDC`, highlight: false }] : []),
          { label: 'You receive (est.)',                                     value: netReceived > 0 ? `${netReceived.toFixed(4)} USDC` : '0.0000 USDC',  highlight: true },
        ].map(({ label, value, highlight }, i, arr) => (
          <div key={label} style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '5px 0',
            borderBottom: i < arr.length - 1 ? `1px solid ${c.bdr}` : 'none',
          }}>
            <span style={{ fontSize: 11, color: c.t3 }}>{label}</span>
            <span style={{ fontSize: 11, fontWeight: highlight ? 700 : 600, color: highlight ? c.text : c.t2 }}>{value}</span>
          </div>
        ))}

        {platformFee > 0 && (
          <div style={{ fontSize: 11, color: c.t2, marginTop: 7, paddingTop: 6, borderTop: `1px solid ${c.bdr}`, fontWeight: 600 }}>
            Total from your wallet: {totalFromWallet.toFixed(4)} USDC
          </div>
        )}

        {/* Collapsible Details */}
        <button
          onClick={() => setShowDetails(v => !v)}
          style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 8, background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: F, WebkitTapHighlightColor: 'transparent' }}>
          <span style={{ fontSize: 11, color: c.t3, fontWeight: 600 }}>Details</span>
          {showDetails ? <ChevronUp size={11} color={c.t3} /> : <ChevronDown size={11} color={c.t3} />}
        </button>

        {showDetails && (
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${c.bdr}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
              <span style={{ fontSize: 10, color: c.t3 }}>Protocol</span>
              <span style={{ fontSize: 10, color: c.t2, fontWeight: 600 }}>Circle CCTP V2 · ~8–20s</span>
            </div>
            {maxFeeUsdc > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                <span style={{ fontSize: 10, color: c.t3 }}>Max protocol fee</span>
                <span style={{ fontSize: 10, color: c.t2, fontWeight: 600 }}>{maxFeeUsdc.toFixed(4)} USDC</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 10, color: c.t3 }}>Transactions are irreversible</span>
              <span style={{ fontSize: 10, color: c.t2, fontWeight: 600 }}>CCTP V2</span>
            </div>
          </div>
        )}
      </div>

      {/* ── Gas token notice ── */}
      {!fromChain.gasIsUsdc && (
        <div style={{
          display: 'flex', gap: 8, alignItems: 'flex-start',
          background: c.surf2, border: `1px solid ${c.bdr}`, borderRadius: 11,
          padding: '9px 11px',
          margin: inCard ? '8px 14px 0' : '0 0 7px',
          fontSize: 11, color: c.t2, lineHeight: 1.55,
        }}>
          <Info size={12} color={c.t2} style={{ flexShrink: 0, marginTop: 1 }} />
          {toChain.gasIsUsdc ? (
            <span>
              The burn on <strong style={{ color: c.text }}>{fromChain.label}</strong> requires a small amount of{' '}
              <strong style={{ color: c.text }}>{fromChain.gasToken}</strong> for gas.
              The mint on <strong style={{ color: c.text }}>{toChain.label}</strong> costs nothing. Arc gas is paid in USDC.
            </span>
          ) : (
            <span>
              Bridging from <strong style={{ color: c.text }}>{fromChain.label}</strong> requires{' '}
              <strong style={{ color: c.text }}>{fromChain.gasToken}</strong> for gas on the source chain.
            </span>
          )}
        </div>
      )}

      {/* ── Paymaster notice ── */}
      {false && !fromChain.gasIsUsdc && fromChain.paymasterSupported && (
        <div style={{
          display: 'flex', gap: 8, alignItems: 'flex-start',
          background: c.blueDim, border: `1px solid ${c.blueBd}`, borderRadius: 11,
          padding: '9px 11px',
          margin: inCard ? '6px 14px 0' : '0 0 7px',
          fontSize: 11, color: c.t2, lineHeight: 1.55,
        }}>
          <Info size={12} color={c.blue} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            <strong style={{ color: c.text }}>Circle Paymaster available</strong>. Pay gas in USDC with an ERC-4337 wallet.{' '}
            <a href="https://developers.circle.com/paymaster" target="_blank" rel="noreferrer" style={{ color: c.blue, fontWeight: 600, textDecoration: 'none' }}>Learn more</a>
          </span>
        </div>
      )}

      {/* ── Step progress strip (active / post-submit only) ── */}
      {status === 'bridging' && (
        <div style={{ margin: inCard ? '8px 14px 0' : '0 0 8px' }}>
          <StepStrip steps={steps} fromExplorer={fromChain.explorer} toExplorer={toChain.explorer} c={c} />
        </div>
      )}

      {/* ── Error ── */}
      {status === 'error' && errMsg && (
        errMsg === 'SESSION_EXPIRED' ? (
          <div style={{ padding: '10px 12px', background: 'rgba(245,158,11,0.07)', border: '1px solid rgba(245,158,11,0.22)', borderRadius: 11, margin: inCard ? '8px 14px 0' : '0 0 8px' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: c.text, marginBottom: 3 }}>PIN required</div>
            <div style={{ fontSize: 11, color: c.t2, marginBottom: 8, lineHeight: 1.5 }}>Enter your amount again and confirm with your Circle PIN.</div>
            <button
              onClick={() => { setStatus('idle'); setErrMsg(''); setSteps(INITIAL_STEPS) }}
              style={{ padding: '6px 14px', background: c.blue, border: 'none', borderRadius: 8, color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>
              Try again
            </button>
          </div>
        ) : (
          <div style={{
            display: 'flex', gap: 7, alignItems: 'flex-start',
            padding: '9px 11px', background: 'rgba(245,158,11,0.07)', border: '1px solid rgba(245,158,11,0.22)', borderRadius: 11,
            margin: inCard ? '8px 14px 0' : '0 0 8px',
            fontSize: 11, color: c.t2, lineHeight: 1.5,
          }}>
            <AlertCircle size={12} color={c.gold} style={{ flexShrink: 0, marginTop: 1 }} />
            <span><strong style={{ color: c.text }}>Something went wrong:</strong> {errMsg}</span>
          </div>
        )
      )}

      {/* ── Primary CTA ── */}
      <div style={{ margin: inCard ? '10px 14px 14px' : '10px 0 0' }}>
        <button
          onClick={() => void handleBridge()}
          disabled={!canBridge}
          aria-label={`Bridge ${amount || '0'} USDC from ${fromChain.label} to ${toChain.label}`}
          style={{
            width: '100%', height: 52,
            background: canBridge ? c.blue : c.surf2,
            border: `1px solid ${canBridge ? c.blue : c.bdr}`,
            borderRadius: 26,
            fontSize: 15, fontWeight: 600,
            color: canBridge ? '#fff' : c.t3,
            cursor: canBridge ? 'pointer' : 'not-allowed',
            fontFamily: F,
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            transition: 'all 0.15s',
            boxShadow: canBridge ? '0 4px 20px rgba(11,79,224,0.25)' : 'none',
            WebkitTapHighlightColor: 'transparent',
          }}>
          {status === 'bridging'
            ? <><span className="nan-spinner" />Bridging…</>
            : isSameChain ? 'Select a different destination chain'
            : !amount || parseFloat(amount) === 0 ? 'Enter an amount'
            : feeExceedsAmount ? `Amount too small. Fees are about ${(fwdFee + cctpProtocolFee).toFixed(2)} USDC`
            : 'Review bridge'}
        </button>
      </div>

      {/* Recovery tool */}
      <div style={{ margin: inCard ? '10px 14px 0' : '10px 0 0' }}>
        <RecoverBridge c={c} />
      </div>

      {/* Footer */}
      <div style={{ fontSize: 10, color: c.t3, textAlign: 'center' as const, padding: inCard ? '0 14px 10px' : '6px 0 0' }}>
        Circle CCTP V2
      </div>
    </div>
  )
}
