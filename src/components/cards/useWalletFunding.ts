/** Tops up the card wallet from the person's own wallet when a card needs more money than it holds. */
import { useCallback, useMemo } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { ARC_USDC, formatUsdc, sendUsdcOnArc } from '../../lib/ramp-fund'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import type { WagmiEnv } from '../../lib/agent-exec'
import { callCustomer } from '../../lib/proxim-customer'

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

export function useWalletFunding(address: string, arc: string) {
  const { address: from, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address: from, chainId, connector, switchChainAsync }), [from, chainId, connector, switchChainAsync])
  const circleTx = useCircleTransaction()

  /** Makes sure the card wallet holds at least `need` dollars. Sends the shortfall from the wallet and waits for it to arrive. */
  return useCallback(async (need: number, notify: (message: string) => void) => {
    const held = async () => (await callCustomer<{ arcUsdc?: number }>(address, 'balance')).arcUsdc ?? 0
    const have = await held()
    const short = Math.ceil((need - have) * 100) / 100
    if (short <= 0.005) return
    if (!arc) throw new Error('Your card wallet is not ready yet. Try again in a moment.')
    notify(`Adding $${short.toFixed(2)} from your wallet…`)
    await sendUsdcOnArc({
      to: arc, amount: formatUsdc(short), env, notify,
      sendFromPinWallet: async (to, amt) => {
        const hash = await circleTx.sendTransfer({ destinationAddress: to, amount: amt, tokenAddress: ARC_USDC, blockchain: 'ARC' })
        if (!hash) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
        return hash
      },
    })
    notify('Waiting for it to arrive…')
    for (let i = 0; i < 40; i++) {
      await sleep(3000)
      if ((await held().catch(() => 0)) >= need - 0.01) return
    }
    throw new Error('Your USDC was sent and is still arriving. Wait a minute and try again. You will not be charged twice.')
  }, [address, arc, env, circleTx])
}
