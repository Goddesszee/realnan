/** CardsPage - your virtual USD card through Proxim, laid out like a card app: card, number, actions, wallet. */
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { CardsTab } from './CardsTab'
import { LockedCards } from './Locked'
import { Setup } from './Setup'
import { useCustomer } from './useCustomer'
import { BLUE, Err, F, T3 } from './ui'

export function CardsPage() {
  const { address, state, arc, error, ready } = useCustomer()
  const [setupOpen, setSetupOpen] = useState(false)
  const setActiveView = useAppStore(s => s.setActiveView)

  return (
    <div style={{
      fontFamily: F, color: '#F5F5F5', background: '#0E0E10', margin: '-12px calc(-1 * max(16px, env(safe-area-inset-left))) -20px', padding: '14px 16px 110px', minHeight: 'calc(100% + 32px)', boxSizing: 'border-box',
      ['--nan-surface' as string]: '#1C1C1F', ['--nan-surface2' as string]: '#26262A', ['--nan-bdr' as string]: '#2E2E33',
      ['--nan-text' as string]: '#F5F5F5', ['--nan-text2' as string]: '#B4B4BC', ['--nan-text3' as string]: '#85858E',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
        <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.03em' }}>Cards</div>
        <button onClick={() => setActiveView('accounts')} style={{ border: 'none', background: 'transparent', color: BLUE, fontFamily: F, fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>Accounts</button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
        <span style={{ padding: '6px 2px 8px', fontSize: 18, fontWeight: 600, color: '#fff', position: 'relative' }}>
          Virtual Card
          <span style={{ position: 'absolute', left: '50%', bottom: 0, width: 26, height: 3, marginLeft: -13, borderRadius: 2, background: '#fff' }} />
        </span>
      </div>

      {state === 'loading' && <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>}
      {state === 'ready' && <CardsTab address={address} arc={arc} />}
      {(state === 'off' || state === 'locked' || state === 'setup') && !setupOpen && (
        <>
          {state === 'locked' && <Err text="This wallet was set up on another device. Open this page there." />}
          {error && <Err text={error} />}
          {!address && <Err text="Sign in to use cards." />}
          <LockedCards onStart={() => setSetupOpen(true)} label={state === 'off' ? 'Launching soon' : 'Get your card'} disabled={state !== 'setup' || !address} />
        </>
      )}
      {state === 'setup' && setupOpen && address && <Setup address={address} onDone={a => { setSetupOpen(false); ready(a) }} />}
    </div>
  )
}
