/** The agent wallet's history: its saved payments and its own wallet's activity on Arc (read only while the agent wallet has an address). */
import { useMemo } from 'react'
import { useAppStore } from '../store/appStore'
import { onlyActivity } from '../lib/scope'
import { mergeAgentHistory } from '../lib/agent-history'
import { useBusinessWalletActivity } from './useBusinessWalletActivity'

export function useAgentHistory() {
  const activity = useAppStore(s => s.activity)
  const address = useAppStore(s => s.agentWallet.address) ?? ''
  const onChain = useBusinessWalletActivity(address, 'Agent wallet · Arc')
  return useMemo(() => mergeAgentHistory(onlyActivity(activity, 'agent'), onChain), [activity, onChain])
}
