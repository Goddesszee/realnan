/** NAN's card fee: 2% of what is loaded on a card, paid from the person's own wallet to NAN's fee wallet. */
import { useCallback, useMemo } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { toast } from 'sonner'
import { ARC_USDC, formatUsdc, sendUsdcOnArc } from '../../lib/ramp-fund'
import { useCircleTransaction } from '../../hooks/useCircleTransaction'
import type { WagmiEnv } from '../../lib/agent-exec'
import { CARD_FEE_BPS, FEE_WALLET, cardFee } from '../../lib/fees'

/** The fee line shown in the sheets, for example "Nαn fee (2%)". */
export const CARD_FEE_LABEL = `Nαn fee (${CARD_FEE_BPS / 100}%)`

export function useCardFee() {
  const { address, chainId, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const env: WagmiEnv = useMemo(() => ({ address, chainId, connector, switchChainAsync }), [address, chainId, connector, switchChainAsync])
  const circleTx = useCircleTransaction()

  /** Sends the fee for a card load. The card is already loaded, so a problem here never undoes it: the person is told instead. */
  const payFee = useCallback(async (loadedUsd: number, notify: (message: string) => void): Promise<boolean> => {
    const fee = cardFee(loadedUsd)
    if (!(fee > 0)) return true
    try {
      notify(`Paying the Nαn fee of $${fee.toFixed(2)}…`)
      await sendUsdcOnArc({
        to: FEE_WALLET, amount: formatUsdc(fee), env, notify,
        sendFromPinWallet: async (to, amt) => {
          const hash = await circleTx.sendTransfer({ destinationAddress: to, amount: amt, tokenAddress: ARC_USDC, blockchain: 'ARC' })
          if (!hash) throw new Error(circleTx.getLastError() ?? 'The payment did not go through.')
          return hash
        },
      })
      return true
    } catch {
      toast.error(`Your card is loaded, but the $${fee.toFixed(2)} Nαn fee could not be paid. Keep $${fee.toFixed(2)} in your wallet and it will be collected on your next load.`)
      return false
    }
  }, [env, circleTx])

  return { payFee, cardFee }
}
