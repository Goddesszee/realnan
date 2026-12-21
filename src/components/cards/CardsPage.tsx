/** CardsPage - your virtual USD card through Proxim, laid out like a card app: card, number, actions, wallet. */
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useNanTheme } from '../../hooks/useNanTheme'
import { CardsTab } from './CardsTab'
import { LockedCards } from './Locked'
import { Setup } from './Setup'
import { useCustomer } from './useCustomer'
import { Err, F, T3 } from './ui'

export function CardsPage() {
  const { address, state, arc, error, ready } = useCustomer()
  const [setupOpen, setSetupOpen] = useState(false)
  const C = useNanTheme()

  return (
    <div style={{ fontFamily: F, color: C.text, background: C.isDark ? C.bg : '#F1F4F9', margin: '-12px calc(-1 * max(16px, env(safe-area-inset-left))) -20px', padding: '14px 16px 110px', minHeight: 'calc(100% + 32px)', boxSizing: 'border-box' }}>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.03em' }}>Cards</div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
        <span style={{ padding: '6px 2px 8px', fontSize: 18, fontWeight: 600, color: C.text, position: 'relative' }}>
          Virtual Card
          <span style={{ position: 'absolute', left: '50%', bottom: 0, width: 26, height: 3, marginLeft: -13, borderRadius: 2, background: C.text }} />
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
