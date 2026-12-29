/**
 * useCircleTransaction
 *
 * Universal hook for executing any on-chain operation from a Circle
 * user-controlled wallet. Handles the full challenge-response flow:
 *
 *   1. Backend creates a challenge (transfer or contract-exec)
 *   2. Frontend calls sdk.execute(challengeId) — user approves via Circle UI
 *   3. Hook polls transaction until terminal state (COMPLETE / FAILED / etc.)
 *
 * Usage:
 *   const { sendTransfer, executeContract, status, txHash, error, reset } = useCircleTransaction()
 */

import { useState, useCallback, useRef } from 'react'
import { W3SSdk } from '@circle-fin/w3s-pw-web-sdk'
import { useAppStore } from '../store/appStore'
import { circleDeviceChanged, executeWithGuard, primeCircleSdk } from '../lib/circle-execute'
import { DEVICE_CHANGED_MSG, ensureCircleCreds, sessionExpiredMessage } from '../lib/circle-session'
import { announceSessionLost, isSignInAgainMessage } from '../lib/session-lost'
import { getBizCreds } from '../lib/business-wallet'

export type CircleTxStatus =
  | 'idle'
  | 'creating'   // calling backend to create challenge
  | 'approving'  // sdk.execute running — user approves in Circle popup
  | 'polling'    // waiting for on-chain confirmation
  | 'complete'
  | 'failed'
  | 'error'

export interface TransferParams {
  destinationAddress: string
  amount: string
  tokenAddress?: string        // empty string = native (USDC on Arc)
  blockchain?: string          // default: ARC
  /** Send from this Circle wallet instead of the person's main one (the business wallet). */
  walletId?: string
  /** The wallet belongs to the business wallet's own Circle account (passkey and browser-wallet sign-ins), so its session is used. */
  bizSession?: boolean
}

export interface ContractExecParams {
  contractAddress: string
  abiFunctionSignature?: string
  abiParameters?: string[]     // must be serialisable to JSON strings
  callData?: string  // hex-encoded (0x...); mutually exclusive with abiFunctionSignature
  amount?: string              // for payable functions
  /** Circle blockchain identifier for cross-chain execution (e.g. 'BASE-SEPOLIA').
   *  When provided, walletAddress must also be set. Mutually exclusive with walletId. */
  blockchain?: string
  /** Wallet address — required when blockchain is set for cross-chain execution. */
  walletAddress?: string
  /** Run from this Circle wallet instead of the person's main one (the business wallet). */
  walletId?: string
  /** The wallet belongs to the business wallet's own Circle account, so its session is used. */
  bizSession?: boolean
}


async function resolveCircleSession(): Promise<{ userToken?: string; encryptionKey?: string }> {
  // Restores the key via the login refreshToken when possible; otherwise a fresh login is required.
  return ensureCircleCreds()
}

// CONFIRMED means the transaction is already included on chain (Arc finality is immediate), so there is no need to wait for COMPLETE.
const TERMINAL = new Set(['COMPLETE', 'CONFIRMED', 'FAILED', 'DENIED', 'CANCELLED'])
const POLL_INTERVAL_MS = 1000
const POLL_TIMEOUT_MS  = 120_000

export function useCircleTransaction() {
  const auth    = useAppStore(s => s.auth)
  const setAuth = useAppStore(s => s.setAuth)
  const [status, setStatus]   = useState<CircleTxStatus>('idle')
  const [txHash, setTxHash]   = useState<string | undefined>()
  const [error,  setErrorState] = useState<string | undefined>()
  // Mirror of `error` readable synchronously by callers (e.g. the AI agent) that
  // await sendTransfer() and need the real failure reason, not stale closure state.
  const errorRef = useRef<string | undefined>(undefined)
  const setError = useCallback((msg: string | undefined) => {
    errorRef.current = msg
    setErrorState(msg)
    // The wallet session has ended: show the friendly sign-in reminder, whichever screen the payment started from.
    if (isSignInAgainMessage(msg)) announceSessionLost()
  }, [])
  const getLastError = useCallback(() => errorRef.current, [])
  // The session token the challenge was created with. It can be newer than `auth` (it is refreshed when the page was
  // reloaded or the session was renewed), so the status poll must use this one or it asks Circle with an expired token.
  const tokenRef = useRef<string | undefined>(undefined)

  /** Calls the backend to create a challenge, then executes it via the SDK */
  const _execute = useCallback(
    async (action: string, extraBody: Record<string, string>, walletIdOverride?: string, bizSession?: boolean): Promise<string | undefined> => {
      let userToken     = auth?.userToken
      // encryptionKey is wiped from the persisted store on reload for security.
      // It is never stored in the browser: resolveCircleSession() asks the server for a fresh one.
      let encryptionKey = auth?.encryptionKey
      const walletId      = walletIdOverride ?? auth?.circleWalletId
      const appId         = import.meta.env.VITE_CIRCLE_APP_ID as string | undefined

      // Only userToken + walletId are required to create the challenge.
      // encryptionKey is required by the Circle SDK to execute the challenge — if it is
      // missing (wiped on reload), the SDK will prompt the user to re-authenticate.
      if (!walletId) {
        setError('Please sign in again to continue. Your money is safe and nothing was sent.')
        setStatus('error')
        return undefined
      }
      {
        // The business wallet of a passkey or browser-wallet sign-in has its own Circle account, so its own session.
        const fresh = bizSession ? await getBizCreds().catch(() => ({ userToken: undefined, encryptionKey: undefined })) : await resolveCircleSession()
        if (!fresh.encryptionKey) {
          setError(sessionExpiredMessage())
          setStatus('error')
          return undefined
        }
        // Never fall back to the main account's token for the business wallet's own Circle account.
        userToken = bizSession ? fresh.userToken : (fresh.userToken ?? userToken)
        if (!userToken) { setError(sessionExpiredMessage()); setStatus('error'); return undefined }
        encryptionKey = fresh.encryptionKey
      }
      tokenRef.current = userToken
      if (!appId) {
        setError('VITE_CIRCLE_APP_ID is not set. Add it to .env and restart the dev server')
        setStatus('error')
        return undefined
      }

      // 1. Create challenge on the backend
      setStatus('creating')
      const resp = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, userToken, walletId, ...extraBody }),
      })
      const data = await resp.json() as { challengeId?: string; error?: string }
      if (!resp.ok || !data.challengeId) {
        const msg = data.error ?? `Failed to create Circle challenge (HTTP ${resp.status})`
        setError(msg)
        setStatus('error')
        return undefined
      }

      const { challengeId } = data

      // 2. Execute challenge in Circle SDK popup (user approves with PIN / email).
      // Pass encryptionKey only when available; the SDK will handle re-auth if missing.
      setStatus('approving')
      const sdk = new W3SSdk({ appSettings: { appId } })
      const browserDevice = await primeCircleSdk(sdk)
      // The main wallet's session belongs to the browser that signed in. If this browser's Circle device changed, say so now, before anything is approved.
      if (!bizSession && circleDeviceChanged(useAppStore.getState().auth?.deviceId, browserDevice)) {
        setError(DEVICE_CHANGED_MSG)
        setStatus('error')
        return undefined
      }
      // encryptionKey is required by the SDK type but may be absent after a reload.
      // Passing an empty string causes the SDK to prompt re-authentication via its own flow.
      // Only pass encryptionKey when it is genuinely present in memory.
      // Passing '' tells the SDK the key is missing and triggers a re-auth popup
      // even mid-session. When present, pass it so the SDK can sign immediately.
      sdk.setAuthentication({ userToken, encryptionKey: encryptionKey ?? '' })

      // sdk.execute() fires the callback once the user approves or denies.
      // For CREATE_TRANSACTION challenges the result has NO transactionId —
      // it only carries { type, status }. We must fetch the transactionId
      // via get-challenge after the SDK reports success.
      const sdkOk = await new Promise<boolean>(resolve => {
        executeWithGuard(sdk, challengeId, (err, result) => {
          if (err) {
            setError(err.message ?? 'Challenge failed')
            setStatus('error')
            resolve(false)
          } else {
            // Persist a refreshed encryptionKey if the SDK returned one after re-auth
            const anyResult = result as Record<string, unknown> | undefined
            const refreshedKey = anyResult?.['encryptionKey'] as string | undefined
            if (refreshedKey && auth && !auth.encryptionKey && !bizSession) {
              setAuth({ ...(auth), encryptionKey: refreshedKey })
            }
            resolve(true)
          }
        })
      })
      if (!sdkOk) return undefined

      // Fetch the transactionId from the completed challenge. Circle exposes it as
      // challenge.correlationIds[0] (the server also normalises it to `transactionId`).
      // It can lag the approval by a moment, so retry briefly before giving up.
      type ChallengeResp = {
        transactionId?: string
        error?: string
        challenge?: { status?: string; errorCode?: number; errorMessage?: string; transactionId?: string; correlationIds?: string[] }
      }
      let transactionId: string | undefined
      let lastChallenge: ChallengeResp['challenge']
      for (let attempt = 0; attempt < 10 && !transactionId; attempt++) {
        if (attempt > 0) await new Promise(r => setTimeout(r, 1500))
        const challengeResp = await fetch('/api/wallet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get-challenge', userToken, challengeId }),
        })
        const challengeData = await challengeResp.json().catch(() => ({})) as ChallengeResp
        lastChallenge = challengeData.challenge
        transactionId = challengeData.transactionId
          ?? lastChallenge?.transactionId
          ?? lastChallenge?.correlationIds?.[0]
        if (!transactionId && lastChallenge?.status === 'FAILED') break
      }
      if (!transactionId) {
        setError(
          lastChallenge?.status === 'FAILED'
            ? `Circle rejected the transaction${lastChallenge.errorMessage ? `: ${lastChallenge.errorMessage}` : ''}`
            : 'Transaction was approved but Circle has not returned a transaction id yet. Check your balance in a minute before retrying',
        )
        setStatus('error')
        return undefined
      }
      return transactionId
    },
    [auth, setAuth, setError],
  )

  /** Poll transaction until terminal state, return txHash */
  const _poll = useCallback(
    async (transactionId: string): Promise<string | undefined> => {
      const userToken = tokenRef.current ?? auth?.userToken
      if (!userToken) { setError(sessionExpiredMessage()); setStatus('error'); return undefined }

      setStatus('polling')
      const deadline = Date.now() + POLL_TIMEOUT_MS

      while (Date.now() < deadline) {
        await new Promise(r => setTimeout(r, POLL_INTERVAL_MS))
        const resp = await fetch('/api/wallet', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'poll-tx', userToken, transactionId }),
        })
        const data = await resp.json() as {
          transaction?: { state?: string; txHash?: string; errorReason?: string }
        }
        const tx = data.transaction
        if (!tx) continue
        if (tx.txHash) setTxHash(tx.txHash)
        if (TERMINAL.has(tx.state ?? '')) {
          if (tx.state === 'COMPLETE' || tx.state === 'CONFIRMED') {
            setStatus('complete')
            return tx.txHash
          } else {
            setError(tx.errorReason ?? `Transaction ${tx.state}`)
            setStatus('failed')
            return undefined
          }
        }
      }

      setError('Transaction timed out. Check explorer for status')
      setStatus('error')
      return undefined
    },
    [auth, setError],
  )

  /** Send a token transfer */
  const sendTransfer = useCallback(
    async (params: TransferParams): Promise<string | undefined> => {
      setError(undefined); setTxHash(undefined); setStatus('idle')
      const transactionId = await _execute('create-transfer', {
        destinationAddress: params.destinationAddress,
        amount: params.amount,
        tokenAddress: params.tokenAddress ?? '',
        blockchain: params.blockchain ?? 'ARC',
      }, params.walletId, params.bizSession)
      if (!transactionId) return undefined
      return _poll(transactionId)
    },
    [_execute, _poll, setError],
  )

  /** Execute a contract function */
  const executeContract = useCallback(
    async (params: ContractExecParams): Promise<string | undefined> => {
      setError(undefined); setTxHash(undefined); setStatus('idle')
      const body: Record<string, string> = {
        contractAddress: params.contractAddress,
      }
      if (params.callData) {
        body.callData = params.callData
      } else {
        body.abiFunctionSignature = params.abiFunctionSignature ?? ''
        body.abiParameters = JSON.stringify(params.abiParameters ?? [])
      }
      if (params.amount) body.amount = params.amount
      // Cross-chain execution: pass walletAddress + blockchain instead of walletId
      if (params.blockchain && params.walletAddress) {
        body.blockchain = params.blockchain
        body.walletAddress = params.walletAddress
      }
      const transactionId = await _execute('create-contract-exec', body, params.walletId, params.bizSession)
      if (!transactionId) return undefined
      return _poll(transactionId)
    },
    [_execute, _poll, setError],
  )

  /**
   * Sign EIP-712 typed data via Circle SDK signTypedData challenge.
   * This uses eth_signTypedData_v4 under the hood (unlike signMessage which is eth_sign).
   * Required for Gateway BurnIntent signing from UCW wallets.
   * Returns the hex signature string, or undefined on failure.
   */
  const signTypedData = useCallback(
    async (typedDataJson: string): Promise<string | undefined> => {
      setError(undefined); setStatus('idle')
      let userToken     = auth?.userToken
      let encryptionKey = auth?.encryptionKey
      const walletId      = auth?.circleWalletId
      const appId         = import.meta.env.VITE_CIRCLE_APP_ID as string | undefined
      if (!walletId) {
        setError('Please sign in again to continue. Your money is safe and nothing was sent.')
        setStatus('error')
        return undefined
      }
      {
        const fresh = await resolveCircleSession()
        if (!fresh.encryptionKey) {
          setError(sessionExpiredMessage())
          setStatus('error')
          return undefined
        }
        userToken = fresh.userToken ?? userToken
        if (!userToken) { setError(sessionExpiredMessage()); setStatus('error'); return undefined }
        encryptionKey = fresh.encryptionKey
      }
      if (!appId) {
        setError('VITE_CIRCLE_APP_ID is not set')
        setStatus('error')
        return undefined
      }
      setStatus('creating')
      const resp = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sign-typed-data', userToken, walletId, data: typedDataJson }),
      })
      const data = await resp.json() as { challengeId?: string; error?: string }
      if (!resp.ok || !data.challengeId) {
        setError(data.error ?? `Failed to create sign-typed-data challenge (HTTP ${resp.status})`)
        setStatus('error')
        return undefined
      }
      setStatus('approving')
      const { W3SSdk } = await import('@circle-fin/w3s-pw-web-sdk')
      const sdk = new W3SSdk({ appSettings: { appId } })
      const browserDevice = await primeCircleSdk(sdk)
      if (circleDeviceChanged(useAppStore.getState().auth?.deviceId, browserDevice)) {
        setError(DEVICE_CHANGED_MSG)
        setStatus('error')
        return undefined
      }
      sdk.setAuthentication({ userToken, encryptionKey: encryptionKey ?? '' })
      return new Promise<string | undefined>(resolve => {
        executeWithGuard(sdk, data.challengeId!, (err, result) => {
          if (err) {
            setError(err.message ?? 'Sign typed data challenge failed')
            setStatus('error')
            resolve(undefined)
          } else {
            // The W3S SDK wraps the signature differently across versions:
            //   result.signature          — most common
            //   result.result             — some SDK versions
            //   result.data?.signature    — nested on some iOS SDK variants
            const anyResult = result as Record<string, unknown> | undefined
            const nested = anyResult?.['data'] as Record<string, unknown> | undefined
            const sig = (anyResult?.['signature'] as string | undefined)
              ?? (anyResult?.['result'] as string | undefined)
              ?? (nested?.['signature'] as string | undefined)
              ?? undefined
            setStatus('complete')
            resolve(sig)
          }
        })
      })
    },
    [auth, setError],
  )

  /**
   * Sign an arbitrary message via Circle SDK challenge (sign-message action).
   * Returns the hex signature string, or undefined on failure.
   * Used for EIP-712 typed data signing on the Circle UCW path.
   */
  const signMessage = useCallback(
    async (message: string): Promise<string | undefined> => {
      setError(undefined); setStatus('idle')
      let userToken     = auth?.userToken
      let encryptionKey = auth?.encryptionKey
      const walletId      = auth?.circleWalletId
      const appId         = import.meta.env.VITE_CIRCLE_APP_ID as string | undefined
      if (!walletId) {
        setError('Please sign in again to continue. Your money is safe and nothing was sent.')
        setStatus('error')
        return undefined
      }
      {
        const fresh = await resolveCircleSession()
        if (!fresh.encryptionKey) {
          setError(sessionExpiredMessage())
          setStatus('error')
          return undefined
        }
        userToken = fresh.userToken ?? userToken
        if (!userToken) { setError(sessionExpiredMessage()); setStatus('error'); return undefined }
        encryptionKey = fresh.encryptionKey
      }
      if (!appId) {
        setError('VITE_CIRCLE_APP_ID is not set')
        setStatus('error')
        return undefined
      }
      setStatus('creating')
      const resp = await fetch('/api/wallet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sign-message', userToken, walletId, message }),
      })
      const data = await resp.json() as { challengeId?: string; error?: string }
      if (!resp.ok || !data.challengeId) {
        setError(data.error ?? `Failed to create sign challenge (HTTP ${resp.status})`)
        setStatus('error')
        return undefined
      }
      setStatus('approving')
      const sdk = new W3SSdk({ appSettings: { appId } })
      const browserDevice = await primeCircleSdk(sdk)
      if (circleDeviceChanged(useAppStore.getState().auth?.deviceId, browserDevice)) {
        setError(DEVICE_CHANGED_MSG)
        setStatus('error')
        return undefined
      }
      // Only pass encryptionKey when it is genuinely present in memory.
      // Passing '' tells the SDK the key is missing and triggers a re-auth popup
      // even mid-session. When present, pass it so the SDK can sign immediately.
      sdk.setAuthentication({ userToken, encryptionKey: encryptionKey ?? '' })
      return new Promise<string | undefined>(resolve => {
        executeWithGuard(sdk, data.challengeId!, (err, result) => {
          if (err) {
            setError(err.message ?? 'Sign challenge failed')
            setStatus('error')
            resolve(undefined)
          } else {
            const anyResult = result as Record<string, unknown> | undefined
            const nested = anyResult?.['data'] as Record<string, unknown> | undefined
            const sig = (anyResult?.['signature'] as string | undefined)
              ?? (anyResult?.['result'] as string | undefined)
              ?? (nested?.['signature'] as string | undefined)
              ?? undefined
            setStatus('complete')
            resolve(sig)
          }
        })
      })
    },
    [auth, setError],
  )

  const reset = useCallback(() => {
    setStatus('idle'); setTxHash(undefined); setError(undefined)
  }, [setError])

  return { sendTransfer, executeContract, signMessage, signTypedData, status, txHash, error, getLastError, reset }
}
