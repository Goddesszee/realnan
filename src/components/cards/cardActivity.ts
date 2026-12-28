/** Puts a card top-up, withdrawal or new card into the app's History as soon as it happens, in the workspace that is open (personal or business). */
import { useAppStore } from '../../store/appStore'

export type CardActivityKind = 'topup' | 'issue' | 'withdraw'

export function recordCardActivity(kind: CardActivityKind, amountUsd: number, opts: { last4?: string; note?: string } = {}): void {
  if (!(amountUsd > 0)) return
  const card = opts.last4 ? `card ending ${opts.last4}` : 'card'
  const description = kind === 'topup' ? `Top-up of your ${card}` : kind === 'issue' ? `New ${card}` : `Withdrawal from your ${card}${opts.note ? ` (${opts.note})` : ''}`
  useAppStore.getState().addActivity({
    type: kind === 'withdraw' ? 'received' : 'sent',
    description,
    amount: amountUsd,
    sign: kind === 'withdraw' ? '+' : '-',
    status: 'confirmed',
    counterparty: 'Card',
  })
}
