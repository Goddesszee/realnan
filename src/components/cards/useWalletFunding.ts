/** Tops up the card wallet from the person's own wallet when a card needs more money than it holds. */
import { useCallback, useMemo } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { ARC_USDC, formatUsdc, payerAddress, sendUsdcOnArc } from '../../lib/ramp-fund'
import { ensureWalletUsdc } from '../../lib/stable-sources'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import type { WagmiEnv } from '../../lib/agent-exec'
import { callCustomer, getKind, holdSettling } from '../../lib/proxim-customer'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { walletOpts } from '../../lib/business-wallet'

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export function useWalletFunding(address: string, arc: string) {
  const { address: from, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address: from, chainId, connector, switchChainAsync }), [from, chainId, connector, switchChainAsync])
  const circleTx = useCircleTransaction()
  // In the business workspace, cards are funded from the business wallet, never from the personal wallet.
  const { business, wallet: bizWallet } = useBusinessMode()

  /** Makes sure the card wallet holds at least `need` dollars. Sends the shortfall from the wallet and waits for it to arrive. */
  /** `extra` means `need` is how much to add on top of what the card wallet already holds, not the total it must hold. */
  return useCallback(async (need: number, notify: (message: string) => void, opts?: { extra?: boolean; /** Do not wait for our own balance reading to rise after sending (the caller asks the card partner instead). */ noWait?: boolean; /** Fund this account instead (the one a card is loaded from), with its own balance reader. */ target?: { arc: string; balance: () => Promise<number> }; /** What the money is for, in the prompts: "top up your card", "your new card". */ label?: string }): Promise<boolean> => {
    const what = opts?.label ?? 'this payment'
    const toAddress = opts?.target?.arc ?? arc
    const held = opts?.target ? opts.target.balance : async () => (await callCustomer<{ arcUsdc?: number }>(address, 'balance')).arcUsdc ?? 0
    // The money sent over below is for the payment that follows, so it must not be swept back to the wallet in the meantime.
    await holdSettling(address, getKind(address))
    const have = await held()
    if (opts?.extra) need = have + need
    const short = Math.ceil((need - have) * 100) / 100
    if (short <= 0.005) return false
    if (business && !bizWallet) throw new Error('Your business account does not have enough USDC for this. Add USDC to it first, then try again.')
    if (!toAddress) throw new Error('Your account is not ready yet. Try again in a moment.')
    // USDC first; when the wallet holds too little of it but enough EURC, the difference is swapped from EURC (personal wallet only).
    if (!business) {
      let swapped = false
      try { swapped = await ensureWalletUsdc(payerAddress(env), short, env, notify) } catch (e) {
        throw new Error(e instanceof Error ? e.message : 'We could not convert your EURC to USDC. Nothing was spent.')
      }
      if (swapped) await sleep(2000)
    }
    notify(`Adding $${short.toFixed(2)} from your wallet to ${what}…`)
    await sendUsdcOnArc({
      to: toAddress, amount: formatUsdc(short), env, notify, viaCircle: business && !!bizWallet,
      purpose: `moving $${short.toFixed(2)} from your wallet to ${what}`,
      sendFromPinWallet: async (to, amt) => {
        const hash = await circleTx.sendTransfer({ destinationAddress: to, amount: amt, tokenAddress: ARC_USDC, blockchain: 'ARC', ...(business ? walletOpts(bizWallet) : {}) })
        if (!hash) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
        return hash
      },
    })
    notify('Money is on its way. This takes a few seconds…')
    if (opts?.noWait) return true
    // Checked every second (the same two minutes in all), so the card moves on as soon as the money has arrived.
    for (let i = 0; i < 120; i++) {
      await sleep(1000)
      if ((await held().catch(() => 0)) >= need - 0.01) return true
    }
    throw new Error(`Your money was sent and is still arriving. It is safe and will go to ${what} when you try again. Wait a minute and try again. You will not be charged twice.`)
  }, [address, arc, env, circleTx, business, bizWallet])
}
