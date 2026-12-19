import { useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import { AddMoneyPage } from '../home/AddMoneyPage'
import { AddMoneyOptions } from '../home/AddMoneyOptions'
import { OnrampCardPanel } from '../pages/OnrampCardPanel'
import { F } from './types'

interface Props {
  C: NanTheme
  agentAddress: string
  onClose: () => void
}

/** Funding for the Agent Wallet, laid out exactly like Add money on Home. */
export function AgentFundPage({ C, agentAddress, onClose }: Props) {
  const [card, setCard] = useState(false)
  const [amount, setAmount] = useState('10')
  const value = parseFloat(amount)

  return (
    <AddMoneyPage C={C} onClose={onClose} title="Fund Agent Wallet" subtitle={card ? 'Pay by card' : 'Choose how to add funds'}>
      {card ? (
        <div style={{ fontFamily: F }}>
          <button onClick={() => setCard(false)} style={{ minHeight: 40, padding: 0, marginBottom: 8, display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, color: C.t2 }}>
            <ArrowLeft size={16} /> Back
          </button>
          <label htmlFor="agent-fund-amount" style={{ display: 'block', fontSize: 13, fontWeight: 500, color: C.t2, marginBottom: 6 }}>Amount (USDC)</label>
          <div style={{ position: 'relative', marginBottom: 14 }}>
            <input
              id="agent-fund-amount" type="number" inputMode="decimal" min="1" step="1" value={amount}
              onChange={e => setAmount(e.target.value)}
              style={{ width: '100%', boxSizing: 'border-box', height: 48, padding: '0 60px 0 14px', border: `1.5px solid var(--nan-blue)`, borderRadius: 14, fontFamily: F, fontSize: 17, fontWeight: 600, color: C.text, background: C.surf, outline: 'none' }}
            />
            <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', fontSize: 13, fontWeight: 600, color: C.t2 }}>USDC</span>
          </div>
          {value > 0 && <OnrampCardPanel toAddress={agentAddress} amount={value} recipientLabel="Agent Wallet" currency="USDC" />}
        </div>
      ) : (
        <AddMoneyOptions
          C={C}
          agent
          address={agentAddress}
          bankAvailable={false}
          onGo={view => { if (view === 'onramp') setCard(true) }}
        />
      )}
    </AddMoneyPage>
  )
}
