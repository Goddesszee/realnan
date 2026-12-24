import React, { useState } from 'react'
import { createPublicClient, http } from 'viem'
import { arc } from 'viem/chains'
import {
  type P256Credential,
  createBundlerClient,
  toWebAuthnAccount,
} from 'viem/account-abstraction'
import {
  EIP1193Provider,
  WebAuthnMode,
  toCircleSmartAccount,
  toModularTransport,
  toPasskeyTransport,
  toWebAuthnCredential,
  type ToCircleSmartAccountReturnType,
} from '@circle-fin/modular-wallets-core'
import type { BundlerClient } from 'viem/account-abstraction'
import { ArrowLeft, Fingerprint, LogIn } from 'lucide-react'
import { getClientKey, clientKeyProblem, explainPasskeyError, passkeyErrorKind } from '../lib/circle-session'
import { useAppStore } from '../store/appStore'

const F       = "'DM Sans', -apple-system, sans-serif"
const BLUE    = 'var(--nan-blue)'
const TEXT    = 'var(--nan-text)'
const TEXT2   = '#8A8F9E'
const TEXT3   = '#50556A'
const SURFACE = 'var(--nan-surface)'
const BORDER  = 'var(--nan-bdr2)'

interface Props {
  onBack: () => void
  onSuccess: (walletAddress: string) => void
}

const CREDENTIAL_KEY = 'nan_passkey_credential'
const CIRCLE_MODULAR_URL = 'https://modular-sdk.circle.com/v1/rpc/w3s/buidl'

// ── Module-level cache ────────────────────────────────────────────────────────
// toCircleSmartAccount makes a network round-trip to Circle's bundler to fetch
// verification gas limits. Cache the result for the lifetime of the page so
// every bridge/swap click reuses the same account + bundlerClient instead of
// rebuilding from scratch (saves ~1-3s per operation).
interface PasskeyClientCache {
  account: ToCircleSmartAccountReturnType
  bundlerClient: BundlerClient
  clientKey: string
  credentialId: string // invalidate if credential rotates
}
let _passkeyClientCache: PasskeyClientCache | null = null

/**
 * The passkey stored on this device can belong to a different Nαn account than the one signed in now (several passkey
 * accounts can share a device). Before anything is signed or sent, make sure the passkey's wallet is the signed-in wallet.
 */
function assertSignedInWallet(address: string): void {
  const auth = useAppStore.getState().auth
  const expected = (auth?.circleWalletAddress ?? auth?.walletAddress ?? '').toLowerCase()
  if (auth?.isPasskeyUser && expected && expected !== address.toLowerCase()) {
    throw new Error('The passkey on this device belongs to a different wallet than the one you are signed in to. Sign out, then sign in with the passkey for this account.')
  }
}

function getStoredCredential(): P256Credential | null {
  try {
    const raw = localStorage.getItem(CREDENTIAL_KEY)
    return raw ? (JSON.parse(raw) as P256Credential) : null
  } catch {
    return null
  }
}

/**
 * The passkey this device holds for the signed-in wallet. A passkey account opened another way (Google, or a browser whose saved
 * data was cleared) has no passkey on this device yet, so sending and swapping used to stop with "No passkey credential found".
 * Ask the device for the passkey once (one fingerprint, face or phone-lock prompt), keep it, and carry on.
 */
async function requireCredential(clientKey: string): Promise<P256Credential> {
  const stored = getStoredCredential()
  if (stored) return stored
  try {
    const credential = await toWebAuthnCredential({ transport: toPasskeyTransport(CIRCLE_MODULAR_URL, clientKey), mode: WebAuthnMode.Login })
    localStorage.setItem(CREDENTIAL_KEY, JSON.stringify(credential))
    return credential
  } catch (e) {
    const kind = passkeyErrorKind(e)
    if (kind === 'cancelled') throw new Error('Approve the passkey prompt with your fingerprint, face or phone lock to continue.')
    throw new Error(explainPasskeyError(e instanceof Error ? e.message : String(e)))
  }
}

export function CirclePasskeyLogin({ onBack, onSuccess }: Props) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [errorMsg, setErrorMsg] = useState('')
  // Initialise directly from storage — avoids a setState inside a useEffect
  const [hasExisting, setHasExisting] = useState(() => !!getStoredCredential())

  const clientKey = getClientKey()
  // CIRCLE_MODULAR_URL is hardcoded — no env var needed for the URL.

  async function buildAccount(credential: P256Credential) {
    if (!clientKey) throw new Error('VITE_CLIENT_KEY is not set. Add it in Circle Console → Client Keys.')
    if (/^TEST_/i.test(clientKey.trim())) throw new Error('VITE_CLIENT_KEY is a TEST key. Arc mainnet needs a LIVE client key from Circle Console → Keys → Client Keys (set it in Vercel and redeploy).')
    const modularTransport = toModularTransport(`${CIRCLE_MODULAR_URL}/arc`, clientKey.trim())
    const publicClient = createPublicClient({ chain: arc, transport: modularTransport })
    const account = await toCircleSmartAccount({
      client: publicClient,
      owner: toWebAuthnAccount({ credential }),
    })
    return account
  }

  async function handleRegister() {
    const keyProblem = clientKeyProblem(clientKey)
    if (keyProblem || !clientKey) {
      setErrorMsg(keyProblem ?? 'VITE_CLIENT_KEY is not set. Complete the Circle Console setup first.')
      setStatus('error')
      return
    }
    setStatus('loading')
    setErrorMsg('')
    try {
      const passkeyTransport = toPasskeyTransport(CIRCLE_MODULAR_URL, clientKey)
      const credential = await toWebAuthnCredential({
        transport: passkeyTransport,
        mode: WebAuthnMode.Register,
        username: `nan-${Date.now()}`,
      })
      localStorage.setItem(CREDENTIAL_KEY, JSON.stringify(credential))
      const account = await buildAccount(credential)
      setHasExisting(true)
      onSuccess(account.address)
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      if (msg.includes('NotAllowedError') || msg.includes('cancelled')) {
        setErrorMsg('Passkey prompt was cancelled. Try again.')
      } else if (msg.includes('SecurityError') || msg.includes('domain')) {
        setErrorMsg('Passkey domain mismatch. Make sure Circle Console Passkey Domain matches this preview URL.')
      } else if (msg.includes('InvalidStateError')) {
        setErrorMsg('A passkey is already registered. Use "Sign in" instead.')
      } else {
        setErrorMsg(explainPasskeyError(msg))
      }
      setStatus('error')
    }
  }

  async function handleLogin() {
    const keyProblem = clientKeyProblem(clientKey)
    if (keyProblem || !clientKey) {
      setErrorMsg(keyProblem ?? 'VITE_CLIENT_KEY is not set. Complete the Circle Console setup first.')
      setStatus('error')
      return
    }
    setStatus('loading')
    setErrorMsg('')
    try {
      const passkeyTransport = toPasskeyTransport(CIRCLE_MODULAR_URL, clientKey)
      const credential = await toWebAuthnCredential({
        transport: passkeyTransport,
        mode: WebAuthnMode.Login,
      })
      localStorage.setItem(CREDENTIAL_KEY, JSON.stringify(credential))
      const account = await buildAccount(credential)
      setHasExisting(true)
      onSuccess(account.address)
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      if (msg.includes('NotAllowedError') || msg.includes('cancelled')) {
        setErrorMsg('Passkey prompt was cancelled. Try again.')
      } else {
        setErrorMsg(explainPasskeyError(msg))
      }
      setStatus('error')
    }
  }

  const btnBase: React.CSSProperties = {
    width: '100%', padding: '13px 20px',
    border: 'none', borderRadius: 12, fontSize: 15, fontWeight: 600,
    cursor: status === 'loading' ? 'not-allowed' : 'pointer',
    fontFamily: F, display: 'flex', alignItems: 'center',
    justifyContent: 'center', gap: 9, letterSpacing: '-0.01em',
    opacity: status === 'loading' ? 0.6 : 1, transition: 'opacity 0.15s',
  }

  return (
    <div>
      <button onClick={onBack}
        style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none',
          cursor: 'pointer', color: TEXT2, fontSize: 14, marginBottom: 28, padding: 0, fontFamily: F }}>
        <ArrowLeft size={14} /> Back
      </button>

      <div style={{ textAlign: 'center', marginBottom: 32 }}>
        <div style={{ width: 56, height: 56, borderRadius: 16, background: BLUE,
          display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
          <Fingerprint size={26} color="#fff" />
        </div>
        <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', marginBottom: 6, color: TEXT }}>
          Passkey Wallet
        </h2>
        <p style={{ fontSize: 14, color: TEXT2, lineHeight: 1.6 }}>
          Your Circle Smart Account secured by biometrics. No seed phrase. Gasless transactions.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {/* Register new passkey */}
        <button
          onClick={() => void handleRegister()}
          disabled={status === 'loading'}
          style={{ ...btnBase, background: BLUE, color: '#fff' }}
        >
          <Fingerprint size={17} />
          <span>{status === 'loading' ? 'Creating wallet...' : 'Create with Passkey'}</span>
        </button>

        {/* Login with existing passkey */}
        {hasExisting && (
          <button
            onClick={() => void handleLogin()}
            disabled={status === 'loading'}
            style={{ ...btnBase, background: SURFACE, color: TEXT, border: `1px solid ${BORDER}` }}
          >
            <LogIn size={17} />
            <span>Sign in with Passkey</span>
          </button>
        )}
      </div>

      {status === 'error' && errorMsg && (
        <div style={{ marginTop: 16, padding: '12px 14px', background: '#FEE2E2',
          borderRadius: 10, fontSize: 13, color: '#B91C1C', lineHeight: 1.5 }}>
          {errorMsg}
        </div>
      )}

      <div style={{ marginTop: 24, padding: '12px 14px',
        background: SURFACE, border: `1px solid ${BORDER}`,
        borderRadius: 10, fontSize: 12, color: TEXT3, lineHeight: 1.6 }}>
        <strong style={{ color: TEXT2 }}>Circle Modular Wallet</strong><br />
        Smart contract account (ERC-4337) on Arc. Gas is sponsored. No USDC needed to get started.
      </div>
    </div>
  )
}

/**
 * getPasskeyAdapter — returns a viem adapter backed by the stored passkey
 * credential so SwapPage / BridgePage can sign transactions client-side.
 *
 * Follows the Circle-documented pattern:
 * https://developers.circle.com/wallets/modular/use-as-eip-1193-provider
 *
 * Steps per Circle docs:
 *  1. Create a read-only PublicClient on the chain's standard HTTP RPC
 *  2. Create a BundlerClient with the MSCA account + modular transport
 *  3. Wrap both in Circle's EIP1193Provider class
 *  4. Create a viem WalletClient using a `custom` transport that unwraps
 *     response.result from the provider (required per Circle docs)
 *  5. Pass the provider to createViemAdapterFromProvider for App Kit
 */
export async function getPasskeyAdapter({
  clientKey,
}: {
  clientKey: string
}) {
  const { createViemAdapterFromProvider } = await import('@circle-fin/adapter-viem-v2')

  const credential = await requireCredential(clientKey)

  // Derive a stable credential id for cache invalidation (use rawId if present, else hash)
  const credentialId = (credential as { rawId?: string }).rawId
    ?? (credential as { id?: string }).id
    ?? JSON.stringify(credential).slice(0, 40)

  // Step 1: read-only public client on Arc's standard HTTP RPC (not the bundler)
  const arcRpcUrl = (import.meta.env.VITE_ARC_RPC_URL as string | undefined) || 'https://rpc.mainnet.arc.io'
  const readClient = createPublicClient({ chain: arc, transport: http(arcRpcUrl) })

  // Step 2: BundlerClient with MSCA account — use module-level cache to avoid
  // rebuilding toCircleSmartAccount (network round-trip) on every bridge/swap click.
  let account: ToCircleSmartAccountReturnType
  let bundlerClient: BundlerClient

  const cacheHit = _passkeyClientCache
    && _passkeyClientCache.clientKey === clientKey
    && _passkeyClientCache.credentialId === credentialId

  if (cacheHit) {
    account = _passkeyClientCache!.account
    bundlerClient = _passkeyClientCache!.bundlerClient
  } else {
    const modularTransport = toModularTransport(`${CIRCLE_MODULAR_URL}/arc`, clientKey)
    const bundlerPublicClient = createPublicClient({ chain: arc, transport: modularTransport })
    account = await toCircleSmartAccount({
      client: bundlerPublicClient,
      owner: toWebAuthnAccount({ credential }),
    })
    bundlerClient = createBundlerClient({
      account,
      chain: arc,
      transport: modularTransport,
    })
    _passkeyClientCache = { account, bundlerClient, clientKey, credentialId }
  }

  assertSignedInWallet(account.address)

  // Step 3: Circle's EIP1193Provider wrapping bundlerClient + readClient.
  // Important: EIP1193Provider.request() returns a full JSON-RPC envelope
  // { jsonrpc, id, result } rather than a bare result value. The viem-based
  // createViemAdapterFromProvider expects a standard EIP-1193 provider where
  // request() returns the bare result. Wrap with a shim that unwraps .result.
  const eip1193Provider = new EIP1193Provider(bundlerClient, readClient)

  const viemCompatibleProvider = {
    on: eip1193Provider.on?.bind(eip1193Provider) ?? (() => {}),
    removeListener: eip1193Provider.removeListener?.bind(eip1193Provider) ?? (() => {}),
    request: async (args: { method: string; params?: unknown[] }): Promise<unknown> => {
      // wallet_switchEthereumChain and wallet_addEthereumChain are not implemented
      // by Circle's EIP1193Provider (it only handles bundler + signing methods).
      // ViemAdapter.switchToChain always calls wallet_switchEthereumChain in the
      // browser — intercept it here and return null (success / already-on-chain).
      if (args.method === 'wallet_switchEthereumChain' || args.method === 'wallet_addEthereumChain') {
        return null
      }
      // EIP1193Provider.request returns a full JSON-RPC envelope { jsonrpc, id, result }.
      // viem adapters expect the bare result, so unwrap here.
      const envelope = (await eip1193Provider.request({
        jsonrpc: '2.0',
        id: Date.now(),
        method: args.method,
        params: args.params,
      })) as { result: unknown }
      return envelope.result
    },
  }

  return createViemAdapterFromProvider({ provider: viemCompatibleProvider as import('viem').EIP1193Provider })
}

/** Signs a message with the passkey wallet, to prove the wallet is yours. The server checks it against the wallet contract. */
export async function signWithPasskeyWallet({ clientKey, message }: { clientKey: string; message: string }): Promise<string> {
  const credential = await requireCredential(clientKey)
  const modularTransport = toModularTransport(`${CIRCLE_MODULAR_URL}/arc`, clientKey)
  const publicClient = createPublicClient({ chain: arc, transport: modularTransport })
  const account = await toCircleSmartAccount({ client: publicClient, owner: toWebAuthnAccount({ credential }) })
  return account.signMessage({ message })
}

/**
 * Runs one contract call from the passkey wallet (for example paying into escrow). The same two-step send as a transfer: Circle pays the
 * network fee when it can, and otherwise the wallet pays it in USDC. Returns the transaction hash once it is on chain.
 */
export async function callFromPasskeyWallet({ clientKey, to, data }: { clientKey: string; to: `0x${string}`; data: `0x${string}` }): Promise<`0x${string}`> {
  const credential = await requireCredential(clientKey)
  const modularTransport = toModularTransport(`${CIRCLE_MODULAR_URL}/arc`, clientKey)
  const publicClient = createPublicClient({ chain: arc, transport: modularTransport })
  let account: ToCircleSmartAccountReturnType
  try {
    account = await toCircleSmartAccount({ client: publicClient, owner: toWebAuthnAccount({ credential }) })
  } catch (e) {
    throw new Error(explainPasskeyError(describePasskeyError(e)))
  }
  assertSignedInWallet(account.address)
  const bundlerClient = createBundlerClient({ account, chain: arc, transport: modularTransport })
  const calls = [{ to, data, value: 0n }]
  let userOpHash: `0x${string}`
  try {
    userOpHash = await bundlerClient.sendUserOperation({ account, calls, paymaster: true })
  } catch (e) {
    if (!isGenericInternalRpcError(e)) throw new Error(describePasskeyError(e))
    try {
      userOpHash = await bundlerClient.sendUserOperation({ account, calls })
    } catch (e2) {
      throw new Error(describePasskeyError(e2))
    }
  }
  const { receipt } = await bundlerClient.waitForUserOperationReceipt({ hash: userOpHash })
  if (receipt.status === 'reverted') throw new Error('The transaction was rejected by the network. Nothing was changed.')
  return receipt.transactionHash
}

// Standalone hook — call this in WalletPage to send USDC from the passkey wallet
export async function sendFromPasskeyWallet({
  clientKey,
  to,
  amount,
}: {
  clientKey: string
  to: `0x${string}`
  amount: bigint
}): Promise<string> {
  const { encodeTransfer } = await import('@circle-fin/modular-wallets-core')
  const credential = await requireCredential(clientKey)

  const modularTransport = toModularTransport(`${CIRCLE_MODULAR_URL}/arc`, clientKey)
  const publicClient = createPublicClient({ chain: arc, transport: modularTransport })
  let account: ToCircleSmartAccountReturnType
  try {
    account = await toCircleSmartAccount({ client: publicClient, owner: toWebAuthnAccount({ credential }) })
  } catch (e) {
    throw new Error(explainPasskeyError(describePasskeyError(e)))
  }
  assertSignedInWallet(account.address)
  // Bind account to bundlerClient so it is always available for signing
  const bundlerClient = createBundlerClient({ account, chain: arc, transport: modularTransport })
  // Use the Arc USDC address directly — ContractAddress.ArcTestnet_USDC is testnet-only in the SDK
  const ARC_USDC = '0x3600000000000000000000000000000000000000' as `0x${string}`
  const callData = encodeTransfer(to, ARC_USDC, amount)

  // First try with Circle's gas sponsorship. If the bundler/paymaster rejects the
  // op with a generic JSON-RPC "Internal error" (-32603), retry once unsponsored:
  // on Arc, gas is USDC, so the smart account can pay for itself.
  let userOpHash: `0x${string}`
  try {
    userOpHash = await bundlerClient.sendUserOperation({ account, calls: [callData], paymaster: true })
  } catch (e) {
    console.error('[passkey-send] sponsored user operation failed', e)
    if (!isGenericInternalRpcError(e)) throw new Error(describePasskeyError(e))
    try {
      userOpHash = await bundlerClient.sendUserOperation({ account, calls: [callData] })
    } catch (e2) {
      console.error('[passkey-send] unsponsored retry failed', e2)
      throw new Error(describePasskeyError(e2))
    }
  }
  const { receipt } = await bundlerClient.waitForUserOperationReceipt({ hash: userOpHash })
  return receipt.transactionHash
}

/**
 * True when Circle's bundler or paymaster refused a SPONSORED operation in a way that says nothing about the payment itself:
 * a generic internal error (-32603), or "JSON is not a valid request object" (-32600), which is what the paymaster answers when
 * no gas sponsorship policy covers the request. The same operation can then be sent unsponsored, paying its gas in USDC.
 */
export function isGenericInternalRpcError(e: unknown): boolean {
  const err = e as { code?: number; name?: string; shortMessage?: string; details?: string; message?: string } | undefined
  const text = [err?.shortMessage, err?.details, err?.message].filter(Boolean).join(' ')
  return err?.code === -32603 || err?.code === -32600
    || err?.name === 'InternalRpcError' || err?.name === 'InvalidRequestRpcError'
    || /internal error|not a valid request object|invalid request/i.test(text)
}

/** Turn viem / bundler errors into a message a person can act on. */
export function describePasskeyError(e: unknown): string {
  const err = e as { shortMessage?: string; details?: string; message?: string; name?: string } | undefined
  const raw = [err?.shortMessage, err?.details, err?.message].filter(Boolean).join(' ')
  if (/NotAllowedError|cancel/i.test(raw)) return 'Passkey prompt was cancelled.'
  if (/insufficient|exceeds balance|AA21|AA31/i.test(raw)) return 'Not enough USDC in your passkey wallet to cover the amount plus network fee.'
  if (/AA23|AA24|signature/i.test(raw)) return 'Passkey signature was rejected. Sign out, sign in with your passkey again, then retry.'
  if (/internal error|not a valid request object|invalid request/i.test(raw)) return 'Circle\'s network service could not process this payment. Please retry in a moment. If it keeps failing, make sure your wallet holds a little extra USDC to cover the network fee.'
  return err?.shortMessage ?? err?.message ?? 'Passkey transaction failed'
}

// ── account sign-in helpers (used by PasskeyAccountLogin) ─────────────────────
async function accountAddress(credential: P256Credential, clientKey: string): Promise<string> {
  const modularTransport = toModularTransport(`${CIRCLE_MODULAR_URL}/arc`, clientKey.trim())
  const publicClient = createPublicClient({ chain: arc, transport: modularTransport })
  const account = await toCircleSmartAccount({ client: publicClient, owner: toWebAuthnAccount({ credential }) })
  return account.address
}

/** Makes a new passkey on this device and returns the smart wallet address it controls. */
export async function createPasskey({ clientKey, username }: { clientKey: string; username: string }): Promise<string> {
  const credential = await toWebAuthnCredential({
    transport: toPasskeyTransport(CIRCLE_MODULAR_URL, clientKey),
    mode: WebAuthnMode.Register,
    username,
  })
  // Only the public half is kept in the browser; the private key never leaves the device's secure hardware.
  localStorage.setItem(CREDENTIAL_KEY, JSON.stringify(credential))
  return accountAddress(credential, clientKey)
}

/**
 * The wallet address of the passkey this browser used last, with no passkey prompt (null when there is none). A returning person can then
 * sign in with a single prompt: the one that proves the passkey is theirs to the server.
 */
export async function storedPasskeyAddress({ clientKey }: { clientKey: string }): Promise<string | null> {
  const credential = getStoredCredential()
  if (!credential) return null
  try { return await accountAddress(credential, clientKey) } catch { return null }
}

/** Asks the device for an existing passkey and returns the smart wallet address it controls. */
export async function loginWithPasskey({ clientKey }: { clientKey: string }): Promise<string> {
  const credential = await toWebAuthnCredential({
    transport: toPasskeyTransport(CIRCLE_MODULAR_URL, clientKey),
    mode: WebAuthnMode.Login,
  })
  localStorage.setItem(CREDENTIAL_KEY, JSON.stringify(credential))
  return accountAddress(credential, clientKey)
}

/**
 * Circle's passkey recovery (https://developers.circle.com/wallets/modular/set-up-passkey-recovery): adds a second signer
 * to the smart wallet, controlled by a recovery phrase only the person keeps. Without it, losing the passkey means losing
 * the wallet. Returns the phrase to show once; it is never stored by the app or sent to any server.
 */
export async function registerPasskeyRecovery({ clientKey }: { clientKey: string }): Promise<string> {
  const { recoveryActions } = await import('@circle-fin/modular-wallets-core')
  const { english, generateMnemonic, mnemonicToAccount } = await import('viem/accounts')
  const credential = await requireCredential(clientKey)
  const modularTransport = toModularTransport(`${CIRCLE_MODULAR_URL}/arc`, clientKey)
  const publicClient = createPublicClient({ chain: arc, transport: modularTransport })
  const account = await toCircleSmartAccount({ client: publicClient, owner: toWebAuthnAccount({ credential }) })
  assertSignedInWallet(account.address)
  const recoveryClient = createBundlerClient({ account, chain: arc, transport: modularTransport }).extend(recoveryActions)
  const mnemonic = generateMnemonic(english)
  const recoveryAddress = mnemonicToAccount(mnemonic).address
  try {
    await recoveryClient.registerRecoveryAddress({ account, recoveryAddress, paymaster: true })
  } catch (e) {
    // The same fallback as sending: if Circle's gas sponsorship is unavailable, the wallet pays its own (USDC) gas.
    if (!isGenericInternalRpcError(e)) throw new Error(describePasskeyError(e))
    try { await recoveryClient.registerRecoveryAddress({ account, recoveryAddress }) } catch (e2) { throw new Error(describePasskeyError(e2)) }
  }
  return mnemonic
}
