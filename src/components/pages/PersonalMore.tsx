/**
 * More (personal): the things that are not needed every day, one tidy list.
 * Pay link, Split bill, Nαn AI, Rewards and Held money open from here; Gateway is one more row.
 */
import { useState, type ElementType, type ReactNode } from 'react'
import { useAccount } from 'wagmi'
import { AtSign, Banknote, ChevronRight, Gift, Layers, Users } from 'lucide-react'
import { PageShell } from '../ui/PageShell'
import { Sheet } from '../cards/Sheet'
import { NanNameCard } from '../home/NanNameCard'
import { HeldMoneySheet } from '../home/HeldMoneySheet'
import { RewardsSheet } from './RewardsSheet'
import { AgentRobot } from './AgentRobot'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { useWorkspace } from '../../hooks/useWorkspace'
import { useProximAccounts } from '../../hooks/useProximAccounts'
import { useAppStore } from '../../store/appStore'
import { payerAddress } from '../../lib/ramp-fund'

interface RowProps { label: string; sub: string; icon: ReactNode; right?: string; onClick: () => void; last?: boolean }

export function PersonalMore() {
  const C = useNanTheme()
  const goBack = useGoBack('more')
  const { address: wagmiAddress } = useAccount()
  const setActiveView = useAppStore(s => s.setActiveView)
  const nanHandle = useAppStore(s => s.nanHandle)
  let proxAddress = ''
  try { proxAddress = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }
  const ws = useWorkspace(proxAddress)
  const prox = useProximAccounts(proxAddress)
  const [payLinkOpen, setPayLinkOpen] = useState(false)
  const [heldOpen, setHeldOpen] = useState(false)
  const [rewardsOpen, setRewardsOpen] = useState(false)

  const heldText = prox.balanceUsd === null ? (prox.balanceFailed ? 'Tap to retry' : '…') : `$${Math.max(0, prox.balanceUsd).toFixed(2)}`
  const disc = (Icon: ElementType) => <Icon size={17} strokeWidth={1.8} />

  const row = ({ label, sub, icon, right, onClick, last }: RowProps) => (
    <button key={label} onClick={onClick} className="nan-home-hit"
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', padding: '9px 14px', minHeight: 60, boxSizing: 'border-box', border: 'none', borderBottom: last ? 'none' : `1px solid ${C.bdr}`, background: 'none', fontFamily: 'var(--nan-font)', cursor: 'pointer' }}>
      <span style={{ width: 38, height: 38, borderRadius: 19, border: `1px solid ${C.bdr}`, boxSizing: 'border-box', flexShrink: 0, background: C.surf2, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15, fontWeight: 500, color: C.text }}>{label}</span>
        <span style={{ display: 'block', fontSize: 12.5, color: C.t2, marginTop: 1 }}>{sub}</span>
      </span>
      {right && <span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{right}</span>}
      <ChevronRight size={16} color={C.t3} />
    </button>
  )

  const rows: RowProps[] = [
    { label: 'Pay link', sub: 'Your link to get paid', icon: disc(AtSign), onClick: () => setPayLinkOpen(true) },
    { label: 'Split bill', sub: 'Share the cost with friends', icon: disc(Users), onClick: () => setActiveView('split-bill') },
    { label: 'Nαn AI', sub: 'Ask, pay and plan with your assistant', icon: <AgentRobot size={34} mood="idle" label="Nαn AI robot" />, onClick: () => setActiveView('agent') },
    { label: 'Rewards', sub: 'Earn USDC for inviting friends', icon: disc(Gift), onClick: () => setRewardsOpen(true) },
    { label: 'Held money', sub: 'Card withdrawals and refunds wait here', icon: disc(Banknote), right: heldText, onClick: () => setHeldOpen(true) },
    { label: 'Gateway', sub: 'Move money across networks', icon: disc(Layers), onClick: () => setActiveView('gateway') },
  ]

  return (
    <PageShell title="More" onBack={goBack} noBack>
      <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 22, boxSizing: 'border-box', overflow: 'hidden', marginBottom: 12 }}>
        {rows.map((r, i) => row({ ...r, last: i === rows.length - 1 }))}
      </div>

      {payLinkOpen && <NanNameCard C={C} nanHandle={nanHandle} onClose={() => setPayLinkOpen(false)} onClaim={() => { setPayLinkOpen(false); setActiveView('nan-name') }} />}

      {heldOpen && (
        <Sheet title="Held money" onClose={() => setHeldOpen(false)} zIndex={1300}>
          <HeldMoneySheet C={C} address={proxAddress} kind={ws.kind} held={prox.balanceUsd} failed={prox.balanceFailed} destination={proxAddress}
            onReload={() => prox.reload()} onDone={() => { prox.reload(); void ws.refresh() }} />
        </Sheet>
      )}

      {rewardsOpen && <RewardsSheet onClose={() => setRewardsOpen(false)} />}
    </PageShell>
  )
}
