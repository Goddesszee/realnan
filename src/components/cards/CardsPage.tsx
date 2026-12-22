/** CardsPage - your virtual USD card through Proxim, laid out like a card app: card, number, actions, wallet. */
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useNanTheme } from '../../hooks/useNanTheme'
import { themeVars } from '../../lib/theme-vars'
import { CardsTab } from './CardsTab'
import { Savings } from './Savings'
import { Capital } from './Capital'
import { LockedCards } from './Locked'
import { Setup } from './Setup'
import { useCustomer } from './useCustomer'
import { AccountSwitch } from './AccountSwitch'
import { Err, F, T3 } from './ui'

export function CardsPage() {
  const { address, kind, setKind, state, arc, error, ready } = useCustomer()
  const [setupOpen, setSetupOpen] = useState(false)
  const C = useNanTheme()

  return (
    <div style={{ ...themeVars(C), fontFamily: F, color: C.text, background: C.isDark ? C.bg : '#F1F4F9', margin: '-12px -16px -20px', minHeight: '100%', boxSizing: 'border-box' }}>
      {/* NAN header, like the other pages */}
      <div style={{ padding: '14px 16px 30px', color: '#fff', background: 'radial-gradient(120% 90% at 88% -10%, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0) 55%), linear-gradient(165deg, #1677FF 0%, #0B5BE0 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', minHeight: 36 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.15, color: '#fff' }}>Cards</h1>
        </div>
      </div>
      <div style={{ position: 'relative', marginTop: -24, padding: '14px 16px 24px', background: C.isDark ? C.bg : '#F1F4F9', borderRadius: '28px 28px 0 0' }}>
      {(state === 'ready' || state === 'business-setup') && address && <AccountSwitch kind={kind} onChange={setKind} />}
      {state === 'business-setup' && address && <Setup address={address} kind="business" onDone={a => ready(a)} />}
      {state === 'loading' && <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>}
      {state === 'ready' && <CardsTab address={address} arc={arc} />}
      {state === 'ready' && address && <div style={{ marginTop: 16 }}><Savings address={address} /><div style={{ height: 12 }} /><Capital address={address} /></div>}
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
    </div>
  )
}
