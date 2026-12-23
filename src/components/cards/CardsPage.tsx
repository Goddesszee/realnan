/** CardsPage - your virtual USD card through Proxim, laid out like a card app: card, number, actions, wallet. */
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useNanTheme } from '../../hooks/useNanTheme'
import { themeVars } from '../../lib/theme-vars'
import { CardsTab } from './CardsTab'
import { UnlockDevice } from './UnlockDevice'
import { LockedCards } from './Locked'
import { Setup } from './Setup'
import { useCustomer } from './useCustomer'
import { Err, F, T3 } from './ui'

export function CardsPage() {
  const { address, state, arc, error, ready, reload } = useCustomer()
  const [setupOpen, setSetupOpen] = useState(false)
  const C = useNanTheme()

  return (
    <div style={{ ...themeVars(C), fontFamily: F, color: C.text, background: C.isDark ? C.bg : '#FFFFFF', margin: '-12px -16px -20px', minHeight: '100%', boxSizing: 'border-box' }}>
      {/* NAN header, like the other pages */}
      <div style={{ padding: '14px 16px 30px', color: '#fff', background: 'radial-gradient(110% 80% at 85% -10%, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0) 60%), linear-gradient(160deg, #0B5CEB 0%, #0B4FE0 55%, #0A43C6 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', minHeight: 36 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.15, color: '#fff' }}>Cards</h1>
        </div>
      </div>
      <div style={{ position: 'relative', marginTop: -24, padding: '14px 16px 24px', background: C.isDark ? C.bg : '#FFFFFF', borderRadius: '28px 28px 0 0' }}>
      {state === 'loading' && <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>}
      {state === 'ready' && <CardsTab address={address} arc={arc} />}
      {(state === 'off' || state === 'locked' || state === 'setup') && !setupOpen && (
        <>
          {state === 'locked' && <UnlockDevice onDone={reload} />}
          {error && <Err text={error} />}
          {!address && <Err text="Sign in to use cards." />}
          <LockedCards onStart={() => setSetupOpen(true)} label={state === 'off' ? 'Not available right now' : 'Get your card'} disabled={state !== 'setup' || !address} />
        </>
      )}
      {state === 'setup' && setupOpen && address && <Setup address={address} onDone={a => { setSetupOpen(false); ready(a) }} />}
      </div>
    </div>
  )
}
