import { isGenericInternalRpcError } from '../CirclePasskeyLogin'
import React, { useState, useEffect } from 'react'
import { ChevronLeft, RefreshCw, ArrowDownToLine, ArrowLeftRight, AlertCircle } from 'lucide-react'
import { useAccount, useWriteContract, useWaitForTransactionReceipt, useReadContract } from 'wagmi'
import { erc20Abi, parseUnits, formatUnits, zeroAddress } from 'viem'
import { toast } from 'sonner'
import { getUsdc, getProtocolContractByName, ONCHAIN_CHAINS } from '@/onchain-facts'
import { useAppStore } from '../../store/appStore'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import { getClientKey } from '../../lib/circle-session'
import { useGoBack } from '../../hooks/useGoBack'
import { useIsDesktop } from '../../hooks/useIsDesktop'
import { SendingScreen } from '../ui/SendingScreen'

const F    = "'DM Sans', -apple-system, sans-serif"
const SURF = 'var(--nan-surface)'
const BDR  = 'var(--nan-bdr)'
const BLUE = 'var(--nan-blue)'
const BLUE_DIM = 'rgba(18,89,245,0.10)'
const BLUE_BD  = 'rgba(18,89,245,0.18)'
const TEXT = 'var(--nan-text)'
const T2   = 'var(--nan-text2)'
const T3   = 'var(--nan-text3)'
const ARC  = 5042

// ── Gateway addresses from onchain-facts ─────────────────────────────────────
const GATEWAY_WALLET = getProtocolContractByName('GatewayWallet', 'mainnet')!.address as `0x${string}`
const GATEWAY_MINTER = getProtocolContractByName('GatewayMinter', 'mainnet')!.address as `0x${string}`

// ── Gateway REST API ──────────────────────────────────────────────────────────
const GATEWAY_API = 'https://gateway-api.circle.com/v1'

// ── Correct Gateway ABIs ──────────────────────────────────────────────────────
// deposit(address token, uint256 value) — credits the caller's unified balance
const GATEWAY_WALLET_ABI = [
  {
    type: 'function',
    name: 'deposit',
    inputs: [
      { name: 'token',  type: 'address' },
      { name: 'value',  type: 'uint256' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const

// gatewayMint(bytes attestationPayload, bytes signature) — mints on destination
const _GATEWAY_MINTER_ABI = [
  {
    type: 'function',
    name: 'gatewayMint',
    inputs: [
      { name: 'attestationPayload', type: 'bytes' },
      { name: 'signature',          type: 'bytes' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const

// EIP-712 typed data for Gateway BurnIntent — MUST match exactly
const BURN_INTENT_TYPED_DATA = {
  domain: { name: 'GatewayWallet', version: '1' } as const,
  types: {
    EIP712Domain: [
      { name: 'name',    type: 'string' },
      { name: 'version', type: 'string' },
    ],
    TransferSpec: [
      { name: 'version',              type: 'uint32'  },
      { name: 'sourceDomain',         type: 'uint32'  },
      { name: 'destinationDomain',    type: 'uint32'  },
      { name: 'sourceContract',       type: 'bytes32' },
      { name: 'destinationContract',  type: 'bytes32' },
      { name: 'sourceToken',          type: 'bytes32' },
      { name: 'destinationToken',     type: 'bytes32' },
      { name: 'sourceDepositor',      type: 'bytes32' },
      { name: 'destinationRecipient', type: 'bytes32' },
      { name: 'sourceSigner',         type: 'bytes32' },
      { name: 'destinationCaller',    type: 'bytes32' },
      { name: 'value',                type: 'uint256' },
      { name: 'salt',                 type: 'bytes32' },
      { name: 'hookData',             type: 'bytes'   },
    ],
    BurnIntent: [
      { name: 'maxBlockHeight', type: 'uint256' },
      { name: 'maxFee',         type: 'uint256' },
      { name: 'spec',           type: 'TransferSpec' },
    ],
  } as const,
  primaryType: 'BurnIntent' as const,
}

function toBytes32(addr: `0x${string}`): `0x${string}` {
  return `0x${addr.toLowerCase().replace(/^0x/, '').padStart(64, '0')}`
}

function randomHex32(): `0x${string}` {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return `0x${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}`
}

const PASSKEY_TRANSFER_NOTE = 'Passkey wallets cannot send Gateway transfers yet. Connect a browser wallet or sign in with email.'

// Chains with Gateway mainnet support
const GATEWAY_CHAINS = ONCHAIN_CHAINS.filter(c =>
  !c.isTestnet && c.usdc && [5042, 1, 8453, 42161, 43114, 137, 10, 130].includes(c.chainId)
)

// Domain IDs for mainnet — must match Circle's CCTP domain registry exactly.
const DOMAIN_MAP: Record<number, number> = {
  1:      0,  // Ethereum
  43114:  1,  // Avalanche
  10:     2,  // OP Mainnet
  42161:  3,  // Arbitrum One
  8453:   6,  // Base
  137:    7,  // Polygon
  130:    10, // Unichain
  5042:   26, // Arc
}

// ── Gateway REST API helpers ──────────────────────────────────────────────────
// Circle Gateway balance API: POST /v1/balances
// Omitting `domain` from each source returns balances across ALL domains for
// that depositor in a single round-trip — no need to fan out per domain.
// Returns { available, pending } where pending = unfinalized deposits.
async function fetchGatewayBalance(address: string): Promise<{ available: string; pending: string; arc: string }> {
  const res = await fetch(`${GATEWAY_API}/balances`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'USDC', sources: [{ depositor: address }] }),
  })
  if (!res.ok) throw new Error('Gateway balance unavailable')
  const json = await res.json() as {
    balances?: { domain?: number; balance?: string; pendingBatch?: string }[]
  }
  let available = 0
  let pending = 0
  let arc = 0
  for (const b of json.balances ?? []) {
    available += parseFloat(b.balance ?? '0')
    pending   += parseFloat(b.pendingBatch ?? '0')
    if (b.domain === DOMAIN_MAP[ARC]) arc += parseFloat(b.balance ?? '0')
  }
  return { available: available.toFixed(6), pending: pending.toFixed(6), arc: arc.toFixed(6) }
}


/**
 * Submit a burn intent to the Gateway API and return attestation + signature.
 * Body is an array of { burnIntent, signature, contractSigner? } per the Circle reference.
 * Pass contractSigner=true for SCA/ERC-1271 signers (passkey, modular wallets).
 * bigints are serialised as decimal strings via the JSON replacer.
 */
async function submitBurnIntent(
  burnIntent: unknown,
  signature: string,
  contractSigner = false,
  enableForwarder = false,
): Promise<{ attestation: `0x${string}` | null; signature: `0x${string}` | null; transferId?: string }> {
  const item: Record<string, unknown> = { burnIntent, signature }
  if (contractSigner) item.contractSigner = true

  const url = enableForwarder ? `${GATEWAY_API}/transfer?enableForwarder=true` : `${GATEWAY_API}/transfer`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      [item],
      (_k, v: unknown) => typeof v === 'bigint' ? (v).toString() : v,
    ),
  })
  if (!res.ok) throw new Error(`Gateway transfer API: ${res.status} ${await res.text()}`)
  const json = await res.json() as {
    attestation?: `0x${string}`
    signature?: `0x${string}`
    transferId?: string
  }

  // Inline response (non-forwarded): attestation + signature at top level
  if (json.attestation && json.signature) {
    return { attestation: json.attestation, signature: json.signature, transferId: json.transferId }
  }

  // Forwarding Service or async response — poll GET /v1/transfer/{id}.
  // When enableForwarder=true Circle mints on the destination chain; the caller
  // should treat attestation=null as "forwarded, no manual mint needed".
  const transferId = json.transferId
  if (!transferId) throw new Error('Gateway API returned no attestation and no transferId')

  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 2500))
    try {
      const poll = await fetch(`${GATEWAY_API}/transfer/${transferId}`)
      if (!poll.ok) continue
      const record = await poll.json() as {
        status?: string
        message?: string
        attestation?: { payload?: `0x${string}`; signature?: `0x${string}` }
      }
      // Terminal failure — surface immediately
      if (record.status === 'failed') {
        throw new Error(`Gateway transfer failed: ${record.message ?? 'unknown reason'}`)
      }
      // Forwarded: 'confirmed' or 'finalized' means the forwarder minted on dest
      if (enableForwarder && (record.status === 'confirmed' || record.status === 'finalized')) {
        return { attestation: null, signature: null, transferId }
      }
      // Non-forwarded async: attestation arrives in the record once confirmed
      const att = record.attestation
      if (att?.payload && att?.signature) {
        return { attestation: att.payload, signature: att.signature, transferId }
      }
    } catch (e) {
      if ((e as Error)?.message?.startsWith('Gateway transfer failed')) throw e
      // network blip — keep polling
    }
  }
  throw new Error('Timed out waiting for Gateway attestation. Your funds are safe. Check your balance in a few minutes.')
}

/** Asks Gateway what a forwarded transfer costs. Circle's docs: sign with the maxFee and maxBlockHeight it returns, never a guess. */
async function estimateTransfer(spec: unknown): Promise<{ maxFee: bigint; maxBlockHeight: bigint }> {
  const res = await fetch(`${GATEWAY_API}/estimate?enableForwarder=true`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([{ spec }], (_k, v: unknown) => typeof v === 'bigint' ? v.toString() : v),
  })
  if (!res.ok) throw new Error('Could not get the transfer fee. Please try again.')
  const json = await res.json() as { body?: { burnIntent?: { maxFee?: string; maxBlockHeight?: string } }[] }
  const est = json.body?.[0]?.burnIntent
  if (!est?.maxFee || !est.maxBlockHeight) throw new Error('Could not get the transfer fee. Please try again.')
  return { maxFee: BigInt(est.maxFee), maxBlockHeight: BigInt(est.maxBlockHeight) }
}

/** The fee ceiling in USDC for sending from Arc to `destChainId`, or null while unknown. */
function useTransferFee(address: string | undefined, destChainId: number): number | null {
  const [fee, setFee] = useState<{ key: string; usdc: number } | null>(null)
  const key = `${address}|${destChainId}`
  useEffect(() => {
    const src = GATEWAY_CHAINS.find(c => c.chainId === ARC)?.usdc
    const dst = GATEWAY_CHAINS.find(c => c.chainId === destChainId)?.usdc
    if (!address || !src || !dst) return
    let live = true
    const me = toBytes32(address as `0x${string}`)
    void estimateTransfer({
      version: 1, sourceDomain: DOMAIN_MAP[ARC], destinationDomain: DOMAIN_MAP[destChainId],
      sourceContract: toBytes32(GATEWAY_WALLET), destinationContract: toBytes32(GATEWAY_MINTER),
      sourceToken: toBytes32(src.address as `0x${string}`), destinationToken: toBytes32(dst.address as `0x${string}`),
      sourceDepositor: me, destinationRecipient: me, sourceSigner: me, destinationCaller: toBytes32(zeroAddress),
      value: 1_000000n, salt: randomHex32(), hookData: '0x',
    }).then(e => { if (live) setFee({ key, usdc: Number(formatUnits(e.maxFee, 6)) }) }).catch(() => undefined)
    return () => { live = false }
  }, [address, destChainId, key])
  return fee?.key === key ? fee.usdc : null
}

function GwAmount({ value, onChange, disabled, available, max, note }: { value: string; onChange: (v: string) => void; disabled: boolean; available: string; max?: number; note?: string }) {
  return (
    <div>
      <div style={{ display:'flex', alignItems:'center', gap:10, background:SURF, borderRadius:18, padding:'8px 16px' }}>
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ fontSize:13, color:T2 }}>Amount · {available} USDC available</div>
          <input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" aria-label="Amount" value={value} onChange={e => onChange(e.target.value)} disabled={disabled}
            className="nan-bare-input" style={{ width:'100%', border:'none', outline:'none', background:'transparent', padding:0, color:TEXT, fontSize:28, fontWeight:700, fontFamily:F, fontVariantNumeric:'tabular-nums' }} />
        </div>
        {max !== undefined && max > 0 && <button type="button" onClick={() => onChange(String(Math.floor(max * 1e6) / 1e6))} disabled={disabled} style={{ border:'none', background:'none', color:BLUE, fontWeight:600, fontSize:14, fontFamily:F, cursor:'pointer' }}>Max</button>}
      </div>
      {note && <div style={{ fontSize:13, color:T2, padding:'6px 4px 0' }}>{note}</div>}
    </div>
  )
}

type Tab = 'balance' | 'deposit' | 'transfer'

/**
 * Applies an amount / destination chain requested by the NAN Agent ("deposit 20 USDC to Gateway",
 * "transfer 5 USDC to Base") when a tab mounts, then clears it. The user still confirms with the
 * button — nothing is sent without their approval.
 */
function useGatewayPrefill(
  mode: 'deposit' | 'transfer',
  setAmount: (v: string) => void,
  setDestChainId?: (id: number) => void,
) {
  useEffect(() => {
    const gp = useAppStore.getState().gatewayPrefill
    if (!gp || gp.mode !== mode) return
    if (gp.amount) setAmount(gp.amount)
    if (gp.toChain && setDestChainId) {
      const q = gp.toChain.toLowerCase().replace(/[^a-z ]/g, ' ').trim()
      const hit = GATEWAY_CHAINS.find(c => c.chainId !== ARC && q && (
        c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase().split(' ')[0])))
      if (hit) setDestChainId(hit.chainId)
    }
    useAppStore.getState().setGatewayPrefill(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

export function GatewayPage() {
  const goBack = useGoBack('gateway')
  // Desktop: the top bar names the page and the sidebar is the way back, so there is no blue header here.
  const desktop = useIsDesktop()
  const [tab, setTab] = useState<Tab>(() => useAppStore.getState().gatewayPrefill?.mode ?? 'balance')
  const { address: wagmiAddress } = useAccount()
  const { auth } = useAppStore()

  const isCircleUser = !!(
    auth?.isPasskeyUser ||
    auth?.userToken ||
    auth?.circleWalletAddress ||
    auth?.circleWalletId
  )
  const address = isCircleUser
    ? (auth?.circleWalletAddress as `0x${string}` | undefined)
    : wagmiAddress
  const usdcFact = getUsdc(ARC)

  const [gatewayBalance, setGatewayBalance] = useState<{ available: string; pending: string; arc: string } | null>(null)
  const [balanceLoading, setBalanceLoading] = useState(false)

  const { data: rawWalletBalance, isLoading: walletLoading, refetch: refetchWallet } = useReadContract({
    address: usdcFact?.address as `0x${string}`,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: ARC,
    query: { enabled: !!address && !!usdcFact },
  })
  const walletBalance = rawWalletBalance !== undefined
    ? formatUnits(rawWalletBalance, usdcFact?.decimals ?? 6)
    : null

  const doFetchBalance = async (addr: string) => {
    setBalanceLoading(true)
    try {
      const bal = await fetchGatewayBalance(addr)
      setGatewayBalance(bal) // eslint-disable-line react/set-state-in-effect
    } catch {
      setGatewayBalance(null) // eslint-disable-line react/set-state-in-effect
    } finally {
      setBalanceLoading(false) // eslint-disable-line react/set-state-in-effect
    }
  }

  // eslint-disable-next-line react/set-state-in-effect
  useEffect(() => { if (address) { void doFetchBalance(address) } }, [address]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadGatewayBalance = () => { if (address) void doFetchBalance(address) }
  const refetchAll = () => { void refetchWallet(); loadGatewayBalance() }
  const isLoading = walletLoading || balanceLoading

  const gwAvail   = gatewayBalance?.available ?? null
  const gwPending = gatewayBalance?.pending   ?? null
  const display   = gwAvail   ? parseFloat(gwAvail).toFixed(2)   : '–'
  const pending   = gwPending ? parseFloat(gwPending).toFixed(2) : '0.00'
  const hasPending = parseFloat(pending) > 0
  const handleBack = () => { refetchAll(); setTab('balance') }

  const round: React.CSSProperties = { width:44, height:44, padding:0, border:'none', background:'none', color:TEXT, display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer' }
  const seg = (id: Tab, label: string, Icon: React.ElementType) => (
    <button type="button" aria-pressed={tab === id} onClick={() => setTab(tab === id ? 'balance' : id)}
      style={{ flex:1, height:44, display:'flex', alignItems:'center', justifyContent:'center', gap:8, border:'none', borderRadius:22, background: tab === id ? '#2563EB' : 'transparent', color: tab === id ? '#fff' : TEXT, fontSize:15, fontWeight:600, cursor:'pointer', fontFamily:F }}>
      <Icon size={17} />{label}
    </button>
  )
  return (
    <div style={{ fontFamily:F, color:TEXT, width:'100%', maxWidth:520, margin:'0 auto', paddingBottom:12 }}>
      <style>{`.gw-cta{width:100%;height:54px;border:0;border-radius:27px;background:#2563EB;color:#fff;font:600 16px ${F};cursor:pointer}.gw-cta:disabled{background:var(--nan-surface);color:var(--nan-text2);cursor:default}`}</style>

      <div style={{ display:'flex', alignItems:'center', gap:8, minHeight:52 }}>
        {!desktop && <button type="button" onClick={goBack} aria-label="Back" style={{ ...round, marginLeft:-12 }}><ChevronLeft size={26} /></button>}
        <h1 style={{ margin:0, flex:1, fontSize:22, fontWeight:700, letterSpacing:'-0.02em' }}>Gateway</h1>
        <button type="button" onClick={refetchAll} aria-label="Refresh balance" style={{ ...round, marginRight:-12 }}><RefreshCw size={18} /></button>
      </div>

      <div style={{ background:SURF, borderRadius:20, padding:'16px', textAlign:'center', marginBottom:10 }}>
        <div style={{ fontSize:13, color:T2 }}>Gateway balance</div>
        <div style={{ fontSize:36, fontWeight:700, letterSpacing:'-0.03em', fontVariantNumeric:'tabular-nums' }}>{isLoading ? '…' : address ? display : '–'} <span style={{ fontSize:15, color:T2, letterSpacing:0 }}>USDC</span></div>
        <div style={{ fontSize:13, color:T2 }}>{!address ? 'Connect your wallet to see it' : hasPending ? `${pending} USDC pending` : `Wallet: ${walletBalance ? parseFloat(walletBalance).toFixed(2) : '0.00'} USDC`}</div>
      </div>

      <div style={{ display:'flex', gap:4, background:SURF, borderRadius:26, padding:4, marginBottom:12 }}>
        {seg('deposit', 'Deposit', ArrowDownToLine)}
        {seg('transfer', 'Transfer', ArrowLeftRight)}
      </div>

      {/* ── Action panels ── */}
      {tab === 'deposit' && (!isCircleUser && wagmiAddress
        ? <DepositTab address={address} walletBalance={walletBalance} usdcFact={usdcFact} onSuccess={handleBack} />
        : <CircleDepositTab address={address} walletBalance={walletBalance} usdcFact={usdcFact} onSuccess={handleBack} />)}
      {tab === 'transfer' && (!isCircleUser && wagmiAddress
        ? <TransferTab address={wagmiAddress} gatewayBalance={gatewayBalance?.arc ?? null} onSuccess={handleBack} />
        : <CircleTransferTab address={address} gatewayBalance={gatewayBalance?.arc ?? null} onSuccess={handleBack} />)}

      {tab === 'balance' && (
        <div style={{ fontSize:14, color:T2, textAlign:'center', lineHeight:1.5, padding:'8px 12px' }}>
          Deposit USDC once on Arc, then send it to Ethereum, Base, Arbitrum, Polygon, OP, Avalanche or Unichain.
        </div>
      )}
    </div>
  )
}

// ── Deposit tab (wagmi wallet) ─────────────────────────────────────────────────
function DepositTab({ address, walletBalance, usdcFact, onSuccess }: {
  address?: string; walletBalance: string|null
  usdcFact: { address: string; decimals: number; symbol: string } | undefined
  onSuccess: () => void
}) {
  const { chainId } = useAccount()
  const [amount, setAmount] = useState('')
  useGatewayPrefill('deposit', setAmount)
  const [phase, setPhase] = useState<'idle'|'approving'|'depositing'|'done'|'error'>('idle')
  const [errMsg, setErrMsg] = useState('')
  const decimals = usdcFact?.decimals ?? 6
  const parsed = amount && parseFloat(amount) > 0 ? parseUnits(amount, decimals) : 0n

  // Step 1: approve USDC to GatewayWallet
  const { writeContract: approve, data: approveTxHash, reset: resetApprove } = useWriteContract()
  const { isSuccess: approveSuccess, isError: approveError } = useWaitForTransactionReceipt({ hash: approveTxHash })

  // Step 2: deposit(token, amount) — correct Circle Gateway ABI
  const { writeContract: deposit, data: depositTxHash, reset: resetDeposit } = useWriteContract()
  const { isSuccess: depositSuccess, isError: depositError } = useWaitForTransactionReceipt({ hash: depositTxHash })

  useEffect(() => {
    if (approveSuccess && parsed > 0n && usdcFact && address) {
      setPhase('depositing') // eslint-disable-line react/set-state-in-effect
      deposit({
        address: GATEWAY_WALLET,
        abi: GATEWAY_WALLET_ABI,
        functionName: 'deposit',
        // deposit(token address, amount) — NOT depositFor(account, amount)
        args: [usdcFact.address as `0x${string}`, parsed],
        chainId: ARC,
      })
    }
  }, [approveSuccess]) // eslint-disable-line

  useEffect(() => {
    if (depositSuccess) {
      setPhase('done') // eslint-disable-line react/set-state-in-effect
      toast.success(`Deposited ${amount} USDC into Gateway`)
      setTimeout(onSuccess, 1500)
    }
  }, [depositSuccess]) // eslint-disable-line

  useEffect(() => {
    if (approveError || depositError) {
      setPhase('error') // eslint-disable-line react/set-state-in-effect
      setErrMsg('Transaction rejected or failed.') // eslint-disable-line react/set-state-in-effect
    }
  }, [approveError, depositError]) // eslint-disable-line

  const handleDeposit = async () => {
    if (!address || !usdcFact || !amount || parseFloat(amount) <= 0) return
    setErrMsg('')
    try {
      if (chainId !== ARC) {
        const arcChainInfo = ONCHAIN_CHAINS.find(c => c.chainId === ARC)!
        // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call
        await (window as any).ethereum?.request({ method: 'wallet_addEthereumChain', params: [{ chainId: `0x${ARC.toString(16)}`, chainName: arcChainInfo.name, nativeCurrency: arcChainInfo.nativeCurrency, rpcUrls: arcChainInfo.rpcUrls, blockExplorerUrls: [arcChainInfo.explorerBase] }] })
      }
      setPhase('approving')
      approve({
        address: usdcFact.address as `0x${string}`,
        abi: erc20Abi,
        functionName: 'approve',
        args: [GATEWAY_WALLET, parsed],
        chainId: ARC,
      })
    } catch (e: unknown) {
      setPhase('error')
      setErrMsg(e instanceof Error ? e.message : 'Failed to deposit.')
    }
  }

  const reset = () => { setPhase('idle'); setAmount(''); setErrMsg(''); resetApprove(); resetDeposit() }

  if (!address) return (
    <div style={{ textAlign:'center', padding:'40px 0', color:T3 }}>
      <div style={{ fontSize:14, fontWeight:600, color:TEXT }}>Connect your wallet to deposit</div>
    </div>
  )

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>

      <GwAmount value={amount} onChange={setAmount} disabled={phase !== 'idle'} available={walletBalance ? parseFloat(walletBalance).toFixed(2) : '–'} />

      {(phase as string) in GW_PCT && <SendingScreen title="Depositing" detail="Depositing USDC to Gateway" percent={GW_PCT[phase as string]} />}

      {phase === 'error' && (
        <div style={{ background:'rgba(239,68,68,0.08)', border:'1px solid rgba(239,68,68,0.22)', borderRadius:10, padding:'10px 14px', display:'flex', gap:8 }}>
          <AlertCircle size={14} color="#EF4444" style={{ flexShrink:0, marginTop:1 }} />
          <span style={{ fontSize:12, color:'#EF4444' }}>{errMsg}</span>
        </div>
      )}

      {phase === 'done' ? (
        <button onClick={reset} className="gw-cta">Deposit again</button>
      ) : (
        <button onClick={() => void handleDeposit()} disabled={!amount || parseFloat(amount)<=0 || phase!=='idle'}
          className="gw-cta">
          {phase==='approving' ? 'Approving…' : phase==='depositing' ? 'Depositing…' : `Deposit ${amount||'0.00'} USDC`}
        </button>
      )}
    </div>
  )
}

// ── Circle wallet deposit tab ─────────────────────────────────────────────────
// Passkey users (isPasskeyUser=true) are Circle Modular Wallet / ERC-4337 smart
// accounts. They sign via the bundler (sendUserOperation), NOT the W3S SDK
// PIN/email flow. useCircleTransaction requires userToken + encryptionKey which
// passkey users never have — routing them there produces "Circle session expired".
// This component detects the user type and picks the right signing path.
function CircleDepositTab({ address, walletBalance, usdcFact, onSuccess }: {
  address?: string; walletBalance: string|null
  usdcFact: { address: string } | undefined; onSuccess: () => void
}) {
  const { auth } = useAppStore()
  const isPasskey = !!auth?.isPasskeyUser

  if (isPasskey) {
    return (
      <PasskeyDepositTab
        address={address}
        walletBalance={walletBalance}
        usdcFact={usdcFact}
        onSuccess={onSuccess}
      />
    )
  }
  return (
    <W3SDepositTab
      address={address}
      walletBalance={walletBalance}
      usdcFact={usdcFact}
      onSuccess={onSuccess}
    />
  )
}

// Passkey (Modular Wallet / ERC-4337) deposit — uses bundler sendUserOperation
// Batches approve + deposit into a single user op so the user only signs once.
function PasskeyDepositTab({ address, walletBalance, usdcFact, onSuccess }: {
  address?: string; walletBalance: string|null
  usdcFact: { address: string } | undefined; onSuccess: () => void
}) {
  const [amount, setAmount] = useState('')
  useGatewayPrefill('deposit', setAmount)
  const [phase, setPhase] = useState<'idle'|'busy'|'done'|'error'>('idle')
  const [errMsg, setErrMsg] = useState('')

  const handleDeposit = async () => {
    if (!address || !amount || parseFloat(amount) <= 0 || !usdcFact) return
    setErrMsg('')
    setPhase('busy')
    try {
      const clientKey = getClientKey()
      if (!clientKey) throw new Error('VITE_CLIENT_KEY not set. Passkey transactions require a Circle Client Key.')

      const { encodeFunctionData, erc20Abi: abi, parseUnits: pu } = await import('viem')
      const parsed = pu(amount, 6)

      // Build calldata for approve + deposit
      const approveData = encodeFunctionData({ abi, functionName: 'approve', args: [GATEWAY_WALLET, parsed] })
      const depositData = encodeFunctionData({
        abi: GATEWAY_WALLET_ABI,
        functionName: 'deposit',
        args: [usdcFact.address as `0x${string}`, parsed],
      })

      // Build bundler client from stored passkey credential
      const { toWebAuthnAccount, createBundlerClient } = await import('viem/account-abstraction')
      const { toCircleSmartAccount, toModularTransport, toWebAuthnCredential, WebAuthnMode } = await import('@circle-fin/modular-wallets-core')
      const { createPublicClient } = await import('viem')
      const { arc } = await import('viem/chains')

      const MODULAR_URL = 'https://modular-sdk.circle.com/v1/rpc/w3s/buidl'
      const modularTransport = toModularTransport(`${MODULAR_URL}/arc`, clientKey)
      const publicClient = createPublicClient({ chain: arc, transport: modularTransport })

      // Re-authenticate passkey to get a fresh credential for signing
      const passkeyTransport = (await import('@circle-fin/modular-wallets-core')).toPasskeyTransport(MODULAR_URL, clientKey)
      const credential = await toWebAuthnCredential({ transport: passkeyTransport, mode: WebAuthnMode.Login })

      const account = await toCircleSmartAccount({
        client: publicClient,
        owner: toWebAuthnAccount({ credential }),
      })
      // The passkey chosen must belong to the wallet that is signed in, or the deposit would come from a different wallet.
      {
        const signedIn = (useAppStore.getState().auth?.circleWalletAddress ?? useAppStore.getState().auth?.walletAddress ?? '').toLowerCase()
        if (signedIn && signedIn !== account.address.toLowerCase()) throw new Error('That passkey belongs to another account.')
      }

      const bundlerClient = createBundlerClient({
        account,
        chain: arc,
        transport: modularTransport,
      })

      // Batch approve + deposit as a single user operation (one passkey prompt).
      // Try Circle gas sponsorship first; if the paymaster returns an internal error
      // (-32603 / InternalRpcError) retry once unsponsored — on Arc, gas is USDC so
      // the smart account can pay for itself.
      let userOpHash: `0x${string}`
      try {
        userOpHash = await bundlerClient.sendUserOperation({
          account,
          calls: [
            { to: usdcFact.address as `0x${string}`, data: approveData, value: 0n },
            { to: GATEWAY_WALLET, data: depositData, value: 0n },
          ],
          paymaster: true,
        })
      } catch (paymasterErr: unknown) {
        if (!isGenericInternalRpcError(paymasterErr)) throw paymasterErr
        // Retry without paymaster sponsorship
        userOpHash = await bundlerClient.sendUserOperation({
          account,
          calls: [
            { to: usdcFact.address as `0x${string}`, data: approveData, value: 0n },
            { to: GATEWAY_WALLET, data: depositData, value: 0n },
          ],
        })
      }

      const depositReceipt = await bundlerClient.waitForUserOperationReceipt({ hash: userOpHash })
      // Only call it done when the network says the deposit worked.
      if (depositReceipt.success === false) throw new Error('The deposit was rejected by the network. Nothing was moved.')
      setPhase('done')
      toast.success(`Deposited ${amount} USDC to Gateway`)
      setTimeout(onSuccess, 1500)
    } catch (e: unknown) {
      setPhase('error')
      const err = e as { code?: number; name?: string; shortMessage?: string; details?: string; message?: string } | undefined
      const raw = [err?.shortMessage, err?.details, err?.message].filter(Boolean).join(' ')
      let msg: string
      if (/NotAllowedError|cancel/i.test(raw)) {
        msg = 'Passkey prompt cancelled. Try again.'
      } else if (/insufficient|exceeds balance|AA21|AA31/i.test(raw)) {
        msg = 'Not enough USDC in your passkey wallet to cover this deposit plus network fee.'
      } else if (/AA23|AA24|signature/i.test(raw)) {
        msg = 'Passkey signature was rejected. Sign out, sign back in with your passkey, then retry.'
      } else if (/internal error/i.test(raw)) {
        msg = "Circle's network returned an internal error. Please retry in a moment."
      } else {
        msg = err?.shortMessage ?? err?.message ?? String(e)
      }
      setErrMsg(msg)
    }
  }

  const reset = () => { setPhase('idle'); setAmount(''); setErrMsg('') }
  const busy = phase === 'busy'

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
      <GwAmount value={amount} onChange={setAmount} disabled={busy} available={walletBalance ? parseFloat(walletBalance).toFixed(2) : '–'} />
      {errMsg && (
        <div style={{ background:'rgba(239,68,68,0.08)', border:'1px solid rgba(239,68,68,0.22)', borderRadius:10, padding:'10px 14px', fontSize:12, color:'#EF4444' }}>{errMsg}</div>
      )}
      {busy && (
        <div style={{ fontSize:13, color:T2, display:'flex', alignItems:'center', gap:8 }}>
          <div style={{ width:12, height:12, borderRadius:'50%', border:`2px solid ${BLUE}`, borderTopColor:'transparent', animation:'nan-spin 0.8s linear infinite', flexShrink:0 }} />
          Confirm with your passkey…
        </div>
      )}
      {busy && <SendingScreen title="Depositing" detail="Depositing USDC" />}
      {phase === 'done' ? (
        <button onClick={reset} className="gw-cta">Deposit again</button>
      ) : (
        <button onClick={() => void handleDeposit()} disabled={!amount || parseFloat(amount)<=0 || busy}
          className="gw-cta">
          {busy ? 'Processing…' : `Deposit ${amount||'0.00'} USDC`}
        </button>
      )}
    </div>
  )
}

// Multicall3 on Arc — kept for reference
const _MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11' as const
void _MULTICALL3
const _MULTICALL3_ABI = [{
  type: 'function',
  name: 'aggregate3',
  inputs: [{
    name: 'calls', type: 'tuple[]',
    components: [
      { name: 'target',       type: 'address' },
      { name: 'allowFailure', type: 'bool'    },
      { name: 'callData',     type: 'bytes'   },
    ],
  }],
  outputs: [{ name: 'returnData', type: 'tuple[]', components: [{ name: 'success', type: 'bool' }, { name: 'returnData', type: 'bytes' }] }],
  stateMutability: 'payable',
}] as const

// W3S SDK (user-controlled wallet) deposit — approve, then deposit (two Circle approvals)
function W3SDepositTab({ address, walletBalance, usdcFact, onSuccess }: {
  address?: string; walletBalance: string|null
  usdcFact: { address: string } | undefined; onSuccess: () => void
}) {
  const [amount, setAmount] = useState('')
  useGatewayPrefill('deposit', setAmount)
  const circleTx = useCircleTransaction()
  const { status, error } = circleTx
  const busy = status === 'creating' || status === 'approving' || status === 'polling'
  const decimals = 6

  const handleDeposit = async () => {
    if (!address || !amount || parseFloat(amount) <= 0 || !usdcFact) return
    const parsed = parseUnits(amount, decimals)
    const { encodeFunctionData, erc20Abi: abi } = await import('viem')

    // Two separate Circle transactions: approve USDC, then deposit.
    // NOTE: do NOT batch these through Multicall3 — for a Circle smart-account wallet, Multicall3
    // becomes msg.sender, so the approval would come from Multicall3 (no funds) and the deposit's
    // transferFrom would revert.
    const approveCallData = encodeFunctionData({ abi, functionName: 'approve', args: [GATEWAY_WALLET, parsed] })
    const depositCallData = encodeFunctionData({
      abi: GATEWAY_WALLET_ABI,
      functionName: 'deposit',
      args: [usdcFact.address as `0x${string}`, parsed],
    })
    const approved = await circleTx.executeContract({ contractAddress: usdcFact.address, callData: approveCallData })
    if (!approved) return
    const result = await circleTx.executeContract({ contractAddress: GATEWAY_WALLET, callData: depositCallData })
    if (result) { toast.success(`Deposited ${amount} USDC to Gateway`); onSuccess() }
  }

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
      <GwAmount value={amount} onChange={setAmount} disabled={busy} available={walletBalance ? parseFloat(walletBalance).toFixed(2) : '–'} />
      {error && <div style={{ background:'rgba(239,68,68,0.08)', border:'1px solid rgba(239,68,68,0.22)', borderRadius:10, padding:'10px 14px', fontSize:12, color:'#EF4444' }}>{error}</div>}
      {busy && <div style={{ fontSize:13, color:T2, display:'flex', alignItems:'center', gap:7 }}><div style={{ width:11, height:11, borderRadius:'50%', border:`2px solid ${BLUE}`, borderTopColor:'transparent', animation:'nan-spin 0.8s linear infinite', flexShrink:0 }} />{status === 'approving' ? 'Approve in Circle popup…' : status === 'polling' ? 'Confirming on-chain…' : 'Preparing…'}</div>}
      <button onClick={() => void handleDeposit()} disabled={!amount || parseFloat(amount)<=0 || busy}
        className="gw-cta">
        {busy ? 'Processing…' : `Deposit ${amount||'0.00'} USDC`}
      </button>
      {busy && <SendingScreen title="Depositing" detail="Depositing USDC" />}
    </div>
  )
}

// ── Destination chain: the phone's own picker, so no card can cut the list off ──
function DestChainSelector({ chains, value, onChange, disabled }: {
  chains: typeof GATEWAY_CHAINS; value: number; onChange: (id: number) => void; disabled: boolean
}) {
  return (
    <label style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, minHeight:52, borderBottom:`1px solid ${BDR}` }}>
      <span style={{ fontSize:15, color:T2 }}>From Arc to</span>
      <select value={value} onChange={e => onChange(Number(e.target.value))} disabled={disabled}
        style={{ width:'auto', border:'none', background:'var(--nan-bg)', color:TEXT, fontFamily:F, fontSize:16, fontWeight:600, textAlign:'right', minHeight:40, cursor:'pointer' }}>
        {chains.map(c => <option key={c.chainId} value={c.chainId}>{c.name}</option>)}
      </select>
    </label>
  )
}

// ── Transfer tab (EVM-to-EVM via Gateway burn intent + gatewayMint) ────────────
// Per Circle docs, the Forwarding Service handles the dest-chain mint —
// the user only needs Arc native tokens (USDC) to sign.
// No dest-chain gas required at all.
const GW_PCT: Record<string, number> = { estimating: 10, signing: 30, approving: 25, depositing: 65, submitting: 55, minting: 80, forwarding: 80 }
type TransferPhase = 'idle' | 'estimating' | 'signing' | 'submitting' | 'minting' | 'forwarding' | 'done' | 'error'

function TransferTab({ address, gatewayBalance, onSuccess }: {
  address: `0x${string}`; gatewayBalance: string|null; onSuccess: () => void
}) {
  const [amount, setAmount] = useState('')
  const [destChainId, setDestChainId] = useState<number>(8453)
  useGatewayPrefill('transfer', setAmount, setDestChainId)
  const fee = useTransferFee(address, destChainId)
  const [phase, setPhase] = useState<TransferPhase>('idle')
  const [errMsg, setErrMsg] = useState('')
  const gwBal = gatewayBalance ? parseFloat(gatewayBalance) : 0

  const destChain = GATEWAY_CHAINS.find(c => c.chainId === destChainId)
  const srcChain  = GATEWAY_CHAINS.find(c => c.chainId === ARC)

  const handleTransfer = async () => {
    if (!address || !amount || parseFloat(amount) <= 0 || !destChain?.usdc || !srcChain?.usdc) return
    if (!destChainId || isNaN(destChainId) || destChainId === ARC) { toast.error('Select a different destination chain'); return }
    setErrMsg('')
    const parsed = parseUnits(amount, 6)
    const srcDomain  = DOMAIN_MAP[ARC] ?? 26
    const destDomain = DOMAIN_MAP[destChainId]
    if (destDomain === undefined) { setErrMsg('Destination chain domain unknown'); return }

    // All wallet calls go through window.ethereum directly.
    // wagmi/viem hooks call assertCurrentChain which reads connector.chain.id —
    // on MetaMask mobile in-app browser that value is permanently NaN.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment
    const provider = (window as any).ethereum
    if (!provider) { setErrMsg('No injected wallet. Please open in MetaMask browser'); return }

    // Switch chain without going through viem's chain-ID validator.
    const switchToChain = async (chainId: number) => {
      const hexId = `0x${chainId.toString(16)}`
      try {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
        await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hexId }] })
      } catch (e) {
        if ((e as { code?: number })?.code !== 4902) throw e
        const chain = ONCHAIN_CHAINS.find(c => c.chainId === chainId)
        if (!chain) throw new Error(`Chain ${chainId} not configured`)
        // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
        await provider.request({
          method: 'wallet_addEthereumChain',
          params: [{ chainId: hexId, chainName: chain.name, nativeCurrency: chain.nativeCurrency, rpcUrls: chain.rpcUrls, blockExplorerUrls: [chain.explorerBase] }],
        })
      }
    }

    try {
      // Build the spec (addresses NOT yet padded — padded version used for API calls)
      const spec = {
        version:              1,
        sourceDomain:         srcDomain,
        destinationDomain:    destDomain,
        sourceContract:       GATEWAY_WALLET,
        destinationContract:  GATEWAY_MINTER,
        sourceToken:          srcChain.usdc.address as `0x${string}`,
        destinationToken:     destChain.usdc.address as `0x${string}`,
        sourceDepositor:      address,
        destinationRecipient: address,
        sourceSigner:         address,
        destinationCaller:    zeroAddress,
        value:                parsed,
        salt:                 randomHex32(),
        hookData:             '0x' as `0x${string}`,
      }

      // Padded spec — bytes32 fields as per Circle docs
      const specBytes32 = {
        ...spec,
        sourceContract:       toBytes32(spec.sourceContract),
        destinationContract:  toBytes32(spec.destinationContract),
        sourceToken:          toBytes32(spec.sourceToken),
        destinationToken:     toBytes32(spec.destinationToken),
        sourceDepositor:      toBytes32(spec.sourceDepositor),
        destinationRecipient: toBytes32(spec.destinationRecipient),
        sourceSigner:         toBytes32(spec.sourceSigner),
        destinationCaller:    toBytes32(spec.destinationCaller),
      }

      // ── Step 1: Estimate fees (Circle docs: always estimate before signing) ──
      setPhase('estimating')
      const { maxFee, maxBlockHeight } = await estimateTransfer(specBytes32)
      if (parsed + maxFee > parseUnits(gatewayBalance ?? '0', 6)) throw new Error(`Not enough in Gateway. The fee can be up to ${formatUnits(maxFee, 6)} USDC on top of the amount.`)

      const burnIntent = { maxBlockHeight, maxFee, spec: specBytes32 }

      // ── Step 2: Switch to Arc and sign ──────────────────────────────────────
      setPhase('signing')
      await switchToChain(ARC)

      // eth_signTypedData_v4 directly on provider — bypasses assertCurrentChain entirely
      const typedDataStr = JSON.stringify(
        { domain: BURN_INTENT_TYPED_DATA.domain, types: BURN_INTENT_TYPED_DATA.types, primaryType: BURN_INTENT_TYPED_DATA.primaryType, message: burnIntent },
        // eslint-disable-next-line @typescript-eslint/no-unsafe-return
        (_k, v) => typeof v === 'bigint' ? `0x${v.toString(16)}` : v,
      )
      // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment
      const signature: string = await provider.request({ method: 'eth_signTypedData_v4', params: [address, typedDataStr] })

      // ── Step 3: Submit with enableForwarder=true ────────────────────────────
      // The Forwarding Service handles the dest-chain mint — no dest-chain tx needed.
      setPhase('submitting')
      const transferRes = await fetch(`${GATEWAY_API}/transfer?enableForwarder=true`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          [{ burnIntent, signature }],
          // eslint-disable-next-line @typescript-eslint/no-unsafe-return
          (_k, v) => typeof v === 'bigint' ? v.toString() : v,
        ),
      })
      if (!transferRes.ok) throw new Error(`Gateway API error: ${await transferRes.text()}`)
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const transferJson = await transferRes.json()
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
      const tid: string = transferJson?.transferId
      if (!tid) throw new Error('Gateway API returned no transferId')

      // ── Step 4: Poll until confirmed/finalized ──────────────────────────────
      // Circle Forwarding Service mints on dest chain — we just poll.
      setPhase('forwarding')
      const POLL_INTERVAL = 5_000
      const POLL_TIMEOUT  = 300_000
      const pollStart = Date.now()
      while (Date.now() - pollStart < POLL_TIMEOUT) {
        await new Promise(r => setTimeout(r, POLL_INTERVAL))
        const pollRes  = await fetch(`${GATEWAY_API}/transfer/${tid}`)
        if (!pollRes.ok) continue
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        const details  = await pollRes.json()
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        const status   = details?.status as string | undefined
        if (status === 'confirmed' || status === 'finalized') {
          setPhase('done')
          toast.success(`Transferred ${amount} USDC to ${destChain?.name ?? 'destination'}`)
          setTimeout(onSuccess, 2000)
          return
        }
        if (status === 'failed') {
          // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
          const reason = (details?.forwardingDetails as { failureReason?: string } | undefined)?.failureReason ?? 'unknown'
          throw new Error(`Transfer failed: ${reason}`)
        }
        if (status === 'expired') throw new Error('Transfer attestation expired before forwarding completed')
      }
      throw new Error('Timed out waiting for forwarding. Your balance is intact. Check Gateway balance and retry.')

    } catch (e: unknown) {
      setPhase('error')
      const msg = (e as { message?: string })?.message ?? 'Transfer failed.'
      setErrMsg(msg.includes('User rejected') || msg.includes('user rejected')
        ? 'Wallet prompt rejected. Tap Transfer again to retry.'
        : msg)
    }
  }

  const reset = () => { setPhase('idle'); setAmount(''); setErrMsg('') }

  const DEST_CHAINS = GATEWAY_CHAINS.filter(c => c.chainId !== ARC)

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>

      <DestChainSelector chains={DEST_CHAINS} value={destChainId} onChange={setDestChainId} disabled={phase !== 'idle'} />

      {/* Amount */}
      <GwAmount value={amount} onChange={setAmount} disabled={phase !== 'idle'} available={gwBal.toFixed(2)} max={fee === null ? undefined : gwBal - fee} note={fee === null ? 'Checking the fee…' : `Network fee up to ${fee.toFixed(2)} USDC`} />

      {(phase as string) in GW_PCT && <SendingScreen title="Sending" detail="Sending USDC across networks" percent={GW_PCT[phase as string]} />}

      {phase === 'error' && (
        <div style={{ background:'rgba(239,68,68,0.08)', border:'1px solid rgba(239,68,68,0.22)', borderRadius:10, padding:'10px 14px', display:'flex', gap:8 }}>
          <AlertCircle size={14} color="#EF4444" style={{ flexShrink:0, marginTop:1 }} />
          <span style={{ fontSize:12, color:'#EF4444' }}>{errMsg}</span>
        </div>
      )}

      {gwBal <= 0 && phase === 'idle' && (
        <div style={{ background:BLUE_DIM, border:`1px solid ${BLUE_BD}`, borderRadius:10, padding:'11px 14px', fontSize:12, color:T2 }}>
          Gateway balance is 0. Deposit USDC first.
        </div>
      )}

      {phase === 'done' ? (
        <button onClick={reset} className="gw-cta">Transfer again</button>
      ) : (
        <button onClick={() => void handleTransfer()} disabled={!amount || parseFloat(amount)<=0 || phase!=='idle' || gwBal<=0}
          className="gw-cta">
          {phase==='estimating' ? 'Estimating fees…' : phase==='signing' ? 'Sign in wallet…' : phase==='submitting' ? 'Submitting…' : phase==='forwarding' ? 'Forwarding…' : `Transfer ${amount||'0.00'} USDC to ${destChain?.name ?? '…'}`}
        </button>
      )}

    </div>
  )
}

// ── Circle wallet transfer tab (passkey + W3S SDK) ───────────────────────────
// Handles EIP-712 BurnIntent signing for non-wagmi users and submits via Gateway API.
// Passkey path: modular SDK signTypedData for signing; wagmi writeContract for gatewayMint
// W3S SDK path: useCircleTransaction signMessage (serialised typed data) + contract execution
function CircleTransferTab({ address, gatewayBalance, onSuccess }: {
  address?: string; gatewayBalance: string|null; onSuccess: () => void
}) {
  const { auth } = useAppStore()
  const isPasskey = !!auth?.isPasskeyUser
  const [amount, setAmount]           = useState('')
  const [destChainId, setDestChainId] = useState<number>(8453)
  useGatewayPrefill('transfer', setAmount, setDestChainId)
  const fee = useTransferFee(address, destChainId)
  const [phase, setPhase]             = useState<TransferPhase>('idle')
  const [errMsg, setErrMsg]           = useState('')
  const circleTx = useCircleTransaction()


  const gwBal     = gatewayBalance ? parseFloat(gatewayBalance) : 0
  const DEST_CHAINS = GATEWAY_CHAINS.filter(c => c.chainId !== ARC)
  const destChain   = GATEWAY_CHAINS.find(c => c.chainId === destChainId)
  const srcChain    = GATEWAY_CHAINS.find(c => c.chainId === ARC)

  const handleTransfer = async () => {
    if (!address || !amount || parseFloat(amount) <= 0 || !destChain?.usdc || !srcChain?.usdc) return
    if (!destChainId || isNaN(destChainId) || destChainId === ARC) { toast.error('Select a different destination chain'); return }
    // A passkey wallet could not sign for the money once it lands on another chain, so it is not sent there.
    if (isPasskey) { setErrMsg(PASSKEY_TRANSFER_NOTE); return }
    setErrMsg('')
    const srcDomain  = DOMAIN_MAP[ARC] ?? 26
    const destDomain = DOMAIN_MAP[destChainId]
    if (destDomain === undefined) { setErrMsg('Destination chain domain unknown'); return }

    try {
      setPhase('signing')

      // Build burn intent with bigints (required for viem signTypedData with uint256 fields).
      // For the UCW/Circle path we serialise to JSON string with bigint→string replacer.
      const spec = {
          version:              1,
          sourceDomain:         srcDomain,
          destinationDomain:    destDomain,
          sourceContract:       toBytes32(GATEWAY_WALLET),
          destinationContract:  toBytes32(GATEWAY_MINTER),
          sourceToken:          toBytes32(srcChain.usdc.address as `0x${string}`),
          destinationToken:     toBytes32(destChain.usdc.address as `0x${string}`),
          sourceDepositor:      toBytes32(address as `0x${string}`),
          destinationRecipient: toBytes32(address as `0x${string}`),
          sourceSigner:         toBytes32(address as `0x${string}`),
          destinationCaller:    toBytes32(zeroAddress),
          value:                parseUnits(amount, 6),
          salt:                 randomHex32(),
          hookData:             '0x' as `0x${string}`,
      }
      const { maxFee, maxBlockHeight } = await estimateTransfer(spec)
      if (parseUnits(amount, 6) + maxFee > parseUnits(gatewayBalance ?? '0', 6)) throw new Error(`Not enough in Gateway. The fee can be up to ${formatUnits(maxFee, 6)} USDC on top of the amount.`)
      const burnIntent = { maxBlockHeight, maxFee, spec }

      // JSON string for Circle UCW signTypedData — bigints become decimal strings.
      // Per Circle's sign-typed-data docs and the Gateway ERC-1271 how-to, `types` MUST include
      // EIP712Domain alongside TransferSpec and BurnIntent. Stripping it (as before) leaves Circle's
      // signer unable to build the domain separator, and the challenge fails.
      const typedDataStr = JSON.stringify(
        { types: BURN_INTENT_TYPED_DATA.types, domain: BURN_INTENT_TYPED_DATA.domain, primaryType: BURN_INTENT_TYPED_DATA.primaryType, message: burnIntent },
        (_k, v: unknown) => typeof v === 'bigint' ? v.toString() : v,
      )

      let signature: `0x${string}`

      if (isPasskey) {
        // ── Passkey path (Circle Modular Wallet / SCA) ────────────────────────
        // The modular SDK makes JSON-RPC calls to modular-sdk.circle.com which
        // requires the app domain to be whitelisted in Circle Console.
        // We route those calls through /api/gateway-proxy to avoid CORS failures.
        const clientKey = getClientKey()
        if (!clientKey) throw new Error('VITE_CLIENT_KEY not set. Add it to your Vercel environment variables.')

        const { toWebAuthnAccount } = await import('viem/account-abstraction')
        const { toCircleSmartAccount, toWebAuthnCredential, WebAuthnMode, toPasskeyTransport, toModularTransport } = await import('@circle-fin/modular-wallets-core')
        const { createPublicClient: mkPublic, http: httpTransport } = await import('viem')
        const viemChains = await import('viem/chains')

        const MODULAR_URL = 'https://modular-sdk.circle.com/v1/rpc/w3s/buidl'
        const arcChain = viemChains.arc ?? { id: ARC, name: 'Arc', nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.mainnet.arc.io'] } } }

        // Use a plain HTTP public client for chain reads (nonce, receipts).
        // toModularTransport is only needed for user-op bundler calls — we pass
        // it to toCircleSmartAccount so signTypedData goes via the bundler correctly.
        const arcHttpClient = mkPublic({ chain: arcChain, transport: httpTransport('https://rpc.mainnet.arc.io') })
        const arcModularTransport = toModularTransport(`${MODULAR_URL}/arc`, clientKey)
        const arcBundlerClient   = mkPublic({ chain: arcChain, transport: arcModularTransport })

        // Authenticate the passkey — toPasskeyTransport calls WebAuthn (browser-native,
        // not a CORS-blocked fetch) so this works from any origin.
        const passkeyTransport = toPasskeyTransport(MODULAR_URL, clientKey)
        const credential = await toWebAuthnCredential({ transport: passkeyTransport, mode: WebAuthnMode.Login })
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-explicit-any
        const arcAccount = await (toCircleSmartAccount as any)({
          client: arcBundlerClient,
          owner: toWebAuthnAccount({ credential }),
        })
        void arcHttpClient

        // Sign the burn intent — EIP712Domain must NOT be in types (viem derives it)
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access
        signature = await (arcAccount).signTypedData({
          domain:      BURN_INTENT_TYPED_DATA.domain,
          types:       { BurnIntent: BURN_INTENT_TYPED_DATA.types.BurnIntent, TransferSpec: BURN_INTENT_TYPED_DATA.types.TransferSpec } as const,
          primaryType: 'BurnIntent' as const,
          message:     burnIntent,
        })

        setPhase('submitting')
        // Submit via our proxy to avoid CORS on the Gateway API too
        const gwRes = await fetch('/api/gateway-proxy?action=gateway-transfer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: [{ burnIntent: burnIntent, signature, contractSigner: true }],
            enableForwarder: true,
          }, (_k, v: unknown) => typeof v === 'bigint' ? v.toString() : v),
        })
        if (!gwRes.ok) {
          const errJson = await gwRes.json() as { error?: string }
          throw new Error(errJson.error ?? `Gateway API error ${gwRes.status}`)
        }
        const gwJson = await gwRes.json() as { attestation?: string; signature?: string; transferId?: string; error?: string }
        if (gwJson.error) throw new Error(gwJson.error)

        const transferId = gwJson.transferId

        // Forwarding Service handles the mint. Poll via proxy until confirmed/finalized.
        setPhase('minting')
        if (transferId) {
          const deadline = Date.now() + 120_000
          let done = false
          while (Date.now() < deadline && !done) {
            await new Promise(r => setTimeout(r, 3000))
            try {
              const pollRes = await fetch('/api/gateway-proxy?action=gateway-poll', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ transferId }),
              })
              if (!pollRes.ok) continue
              const rec = await pollRes.json() as { status?: string; message?: string }
              if (rec.status === 'confirmed' || rec.status === 'finalized') { done = true; break }
              if (rec.status === 'failed') throw new Error(`Gateway transfer failed: ${rec.message ?? 'unknown reason'}`)
            } catch (pollErr) {
              if ((pollErr as Error)?.message?.startsWith('Gateway transfer failed')) throw pollErr
            }
          }
          if (!done) throw new Error('Timed out waiting for Gateway to confirm. Your funds are safe. Check your balance in a few minutes.')
        }

        setPhase('done')
        toast.success(`Transferred ${amount} USDC to ${destChain?.name}`)
        setTimeout(onSuccess, 2000)
        return
      } else {
        // ── W3S / Circle UCW path (email / Google) ────────────────────────────
        // UCW wallets are SCA — sign with signTypedData challenge (eth_signTypedData_v4).
        const result = await circleTx.signTypedData(typedDataStr)
        if (!result) throw new Error(circleTx.error ?? 'Signing cancelled or signature not returned. Make sure VITE_CIRCLE_APP_ID is set and your Circle session is active.')
        signature = result as `0x${string}`
      }

      setPhase('submitting')
      // UCW wallets are SCA (Smart Contract Accounts) — the Gateway API must
      // validate the signature via ERC-1271, so contractSigner:true is required.
      // Without it the API rejects with a signature verification error.
      // enableForwarder=true: Circle's Forwarding Service mints on the destination chain, so the user
      // needs no wallet or gas on that chain (the UCW path used to mint itself, which needed an SCP
      // blockchain id + a destination-chain wallet and failed for mainnet chains like Base).
      await submitBurnIntent(burnIntent, signature, true, true)

      setPhase('minting')
      setPhase('done')
      toast.success(`Transferred ${amount} USDC to ${destChain.name}`)
      setTimeout(onSuccess, 2000)
    } catch (e: unknown) {
      setPhase('error')
      setErrMsg(e instanceof Error ? e.message : 'Transfer failed.')
    }
  }

  const reset = () => { setPhase('idle'); setAmount(''); setErrMsg('') }

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>

      <DestChainSelector chains={DEST_CHAINS} value={destChainId} onChange={setDestChainId} disabled={phase !== 'idle'} />

      <GwAmount value={amount} onChange={setAmount} disabled={phase !== 'idle'} available={gwBal.toFixed(2)} max={fee === null ? undefined : gwBal - fee} note={fee === null ? 'Checking the fee…' : `Network fee up to ${fee.toFixed(2)} USDC`} />

      {(phase as string) in GW_PCT && <SendingScreen title="Sending" detail="Sending USDC across networks" percent={GW_PCT[phase as string]} />}

      {phase === 'error' && (
        <div style={{ background:'rgba(239,68,68,0.08)', border:'1px solid rgba(239,68,68,0.22)', borderRadius:10, padding:'10px 14px', display:'flex', gap:8 }}>
          <AlertCircle size={14} color="#EF4444" style={{ flexShrink:0, marginTop:1 }} />
          <span style={{ fontSize:12, color:'#EF4444' }}>{errMsg}</span>
        </div>
      )}

      {gwBal <= 0 && phase === 'idle' && (
        <div style={{ background:BLUE_DIM, border:`1px solid ${BLUE_BD}`, borderRadius:10, padding:'11px 14px', fontSize:12, color:T2 }}>
          Gateway balance is 0. Deposit USDC first.
        </div>
      )}

      {isPasskey && (
        <div style={{ background:'rgba(245,158,11,0.10)', border:'1px solid rgba(245,158,11,0.25)', borderRadius:10, padding:'11px 14px', fontSize:12, color:T2, lineHeight:1.5 }}>
          {PASSKEY_TRANSFER_NOTE}
        </div>
      )}

      {phase === 'done' ? (
        <button onClick={reset} className="gw-cta">Transfer again</button>
      ) : (
        <button onClick={() => void handleTransfer()} disabled={!amount || parseFloat(amount)<=0 || phase!=='idle' || gwBal<=0 || isPasskey}
          className="gw-cta">
          {phase==='signing' ? 'Sign in wallet…' : phase==='submitting' ? 'Submitting…' : phase==='minting' ? 'Minting on destination…' : `Transfer ${amount||'0.00'} USDC to ${destChain?.name ?? '…'}`}
        </button>
      )}
    </div>
  )
}
