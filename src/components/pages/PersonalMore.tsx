/**
 * More (personal): the things that are not needed every day, one tidy list.
 * Pay link, Split bill, Nαn AI, Rewards, Held money and Statements open from here; Gateway is one more row.
 */
import { useState, type ElementType, type ReactNode } from 'react'
import { useAccount } from 'wagmi'
import { AtSign, Banknote, FileDown, FileText, Gift, Layers, Link2, Users } from 'lucide-react'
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

interface RowProps { label: string; sub: string; icon: ReactNode; right?: string; onClick: () => void }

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

  // Each row is its own bordered card, like the Send Money list.
  const row = ({ label, sub, icon, right, onClick }: RowProps) => (
    <button key={label} onClick={onClick} className="nan-home-hit"
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', padding: '12px 16px', minHeight: 68, boxSizing: 'border-box', marginBottom: 10, border: `1px solid ${C.bdr}`, borderRadius: 20, background: C.isDark ? C.surf : '#FFFFFF', fontFamily: 'var(--nan-font)', cursor: 'pointer' }}>
      <span style={{ width: 42, height: 42, borderRadius: 21, boxSizing: 'border-box', flexShrink: 0, background: C.surf2, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16.5, fontWeight: 500, color: C.text, letterSpacing: '-0.01em' }}>{label}</span>
        <span style={{ display: 'block', fontSize: 12.5, color: C.t2, marginTop: 2 }}>{sub}</span>
      </span>
      {right && <span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{right}</span>}
    </button>
  )

  const rows: RowProps[] = [
    { label: 'Pay link', sub: 'Your link to get paid', icon: disc(AtSign), onClick: () => setPayLinkOpen(true) },
    { label: 'Payment requests', sub: 'Ask anyone to pay you with one link', icon: disc(Link2), onClick: () => setActiveView('payment-requests') },
    { label: 'Invoices', sub: 'Send itemised invoices and track payment', icon: disc(FileText), onClick: () => setActiveView('invoices') },
    { label: 'Split bill', sub: 'Share the cost with friends', icon: disc(Users), onClick: () => setActiveView('split-bill') },
    { label: 'Nαn AI', sub: 'Ask, pay and plan with your assistant', icon: <AgentRobot size={34} mood="idle" label="Nαn AI robot" />, onClick: () => setActiveView('agent') },
    { label: 'Rewards', sub: 'Earn USDC for inviting friends', icon: disc(Gift), onClick: () => setRewardsOpen(true) },
    { label: 'Held money', sub: 'Card withdrawals and refunds wait here', icon: disc(Banknote), right: heldText, onClick: () => setHeldOpen(true) },
    { label: 'Gateway', sub: 'Move money across networks', icon: disc(Layers), onClick: () => setActiveView('gateway') },
    { label: 'Statements', sub: 'Download your account statements', icon: disc(FileDown), onClick: () => setActiveView('exports') },
  ]

  return (
    <PageShell title="More" onBack={goBack} noBack>
      <div style={{ marginBottom: 12 }}>
        {rows.map(r => row(r))}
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
