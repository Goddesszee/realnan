import { useCallback, useState } from 'react'
import { humanizeError } from '../lib/friendly-error'
import { useAccount, useWriteContract } from 'wagmi'
import { encodeFunctionData, erc20Abi } from 'viem'
import { getUsdc } from '@/onchain-facts'
import { useAppStore } from '../store/appStore'
import { useCircleTransaction } from './useCircleTransaction'
import { callFromPasskeyWallet } from '../components/CirclePasskeyLogin'
import { getClientKey } from '../lib/circle-session'
import { walletOpts } from '../lib/business-wallet'
import { useEscrowIdentity } from './useEscrowIdentity'
import { ESCROW_ABI, ESCROW_ADDRESS, addToBook, escrowClient, orderIdFromTx, toUnits } from '../lib/escrow'

const ARC_ID = 5042
type Act = 'confirmOrder' | 'disputeOrder' | 'cancelOrder' | 'releaseAfterTimeout' | 'claimRefundAfterDisputeTimeout' | 'resolveDisputeToMerchant' | 'resolveDisputeToBuyer'

/**
 * Sends escrow transactions from either kind of wallet: a connected wallet (wagmi) or a Circle wallet.
 * One call at a time, with a plain error message when something fails.
 */
export function useEscrow() {
  const { address: wagmiAddress } = useAccount()
  const auth = useAppStore(s => s.auth)
  const { writeContractAsync } = useWriteContract()
  const circle = useCircleTransaction()
  // In the business workspace every escrow step is made by the business wallet (approved with its PIN), never the personal one.
  const { business, wallet: bizWallet } = useEscrowIdentity()
  const personal = wagmiAddress ?? (auth?.circleWalletAddress as `0x${string}` | undefined)
  const address = business ? (bizWallet?.address as `0x${string}` | undefined) : personal
  // A passkey wallet also has a wallet address on the account, but it signs with the passkey and not with a Circle PIN.
  const usePasskey = !business && !wagmiAddress && !!auth?.isPasskeyUser
  const useCircle = !business && !wagmiAddress && !!auth?.circleWalletAddress && !usePasskey
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const usdc = getUsdc(ARC_ID)

  const send = useCallback(async (target: `0x${string}`, fn: string, sig: string, args: (string | bigint)[], abi: typeof erc20Abi | typeof ESCROW_ABI): Promise<`0x${string}`> => {
    if (business) {
      if (!bizWallet) throw new Error('Create your business wallet first')
      const hash = await circle.executeContract({ contractAddress: target, abiFunctionSignature: sig, abiParameters: args.map(String), ...walletOpts(bizWallet) })
      if (!hash) throw new Error(circle.getLastError() || 'The transaction was not approved')
      return hash as `0x${string}`
    }
    if (usePasskey) {
      const clientKey = getClientKey()
      if (!clientKey) throw new Error('Passkey wallets are not set up on this site yet.')
      const encode = encodeFunctionData as unknown as (p: { abi: unknown; functionName: string; args: unknown[] }) => `0x${string}`
      const data = encode({ abi, functionName: fn, args })
      return callFromPasskeyWallet({ clientKey, to: target, data })
    }
    if (useCircle) {
      const hash = await circle.executeContract({ contractAddress: target, abiFunctionSignature: sig, abiParameters: args.map(String) })
      if (!hash) throw new Error(circle.getLastError() || 'The transaction was not approved')
      return hash as `0x${string}`
    }
    const params = { address: target, abi, functionName: fn, args, chainId: ARC_ID } as unknown as Parameters<typeof writeContractAsync>[0]
    return writeContractAsync(params)
  }, [business, bizWallet, usePasskey, useCircle, circle, writeContractAsync])

  const run = useCallback(async <T,>(job: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true); setError('')
    try { return await job() } catch (e) {
      const msg = e instanceof Error ? e.message : 'Something went wrong'
      setError(/reject|denied|cancel/i.test(msg) ? 'You cancelled the transaction' : humanizeError(msg.split('\n')[0]))
      return undefined
    } finally { setBusy(false) }
  }, [])

  /** Pay into escrow: approve if needed, then create the order. Returns the order number. */
  const pay = useCallback((merchant: string, amount: string, note: string) => run(async () => {
    if (!ESCROW_ADDRESS || !usdc || !address) throw new Error('Protected payments are not available yet')
    if (merchant.toLowerCase() === address.toLowerCase()) throw new Error('You cannot pay yourself')
    const value = toUnits(amount)
    const allowance = await escrowClient().readContract({ address: usdc.address as `0x${string}`, abi: erc20Abi, functionName: 'allowance', args: [address, ESCROW_ADDRESS] })
    if (allowance < value) {
      const approveHash = await send(usdc.address as `0x${string}`, 'approve', 'approve(address,uint256)', [ESCROW_ADDRESS, value], erc20Abi)
      await escrowClient().waitForTransactionReceipt({ hash: approveHash, timeout: 90_000 })
    }
    const hash = await send(ESCROW_ADDRESS, 'createOrder', 'createOrder(address,uint256)', [merchant, value], ESCROW_ABI)
    const id = await orderIdFromTx(hash)
    if (id === null) throw new Error('Paid, but the order number could not be read. Check your activity.')
    addToBook(address, { id: id.toString(), merchant, amount, note, hash, at: Date.now() })
    return id
  }), [run, send, usdc, address])

  /** Confirm, dispute, cancel, release or refund an existing order. */
  const act = useCallback((fn: Act, id: bigint) => run(async () => {
    if (!ESCROW_ADDRESS) throw new Error('Protected payments are not available yet')
    const hash = await send(ESCROW_ADDRESS, fn, `${fn}(uint256)`, [id], ESCROW_ABI)
    await escrowClient().waitForTransactionReceipt({ hash, timeout: 90_000 })
    return true
  }), [run, send])

  /** Collect the seller payment waiting in escrow, to this wallet or (claimTo) to another address. */
  const claim = useCallback((to?: string) => run(async () => {
    if (!ESCROW_ADDRESS) throw new Error('Protected payments are not available yet')
    if (to && !/^0x[0-9a-fA-F]{40}$/.test(to)) throw new Error('That is not a valid address')
    const hash = to
      ? await send(ESCROW_ADDRESS, 'claimTo', 'claimTo(address)', [to], ESCROW_ABI)
      : await send(ESCROW_ADDRESS, 'claim', 'claim()', [], ESCROW_ABI)
    await escrowClient().waitForTransactionReceipt({ hash, timeout: 90_000 })
    return true
  }), [run, send])

  return { address, busy, error, clearError: () => setError(''), pay, act, claim }
}
