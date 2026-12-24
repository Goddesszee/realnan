/** CardsPage - your virtual USD card through Proxim, laid out like a card app: card, number, actions, wallet. */
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useAppStore } from '../../store/appStore'
import { themeVars } from '../../lib/theme-vars'
import { CardsTab } from './CardsTab'
import { UnlockDevice } from './UnlockDevice'
import { LockedCards } from './Locked'
import { Setup } from './Setup'
import { useCustomer } from './useCustomer'
import { Err, F, T3 } from './ui'

export function CardsPage() {
  const { address, kind, state, arc, error, ready, reload } = useCustomer()
  const [setupOpen, setSetupOpen] = useState(false)
  const C = useNanTheme()

  return (
    <div style={{ ...themeVars(C), fontFamily: F, color: C.text, background: C.isDark ? C.bg : '#FFFFFF', margin: '-12px -16px -20px', minHeight: '100%', boxSizing: 'border-box' }}>
      {/* Once the cards are ready, the page header (title, subtitle, Add card) is drawn by the cards themselves. */}
      {state !== 'ready' && (
        <div style={{ padding: '14px 16px 4px' }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.2, color: C.text }}>Cards</h1>
        </div>
      )}
      <div style={{ position: 'relative', padding: '10px 16px 24px', background: C.isDark ? C.bg : '#FFFFFF' }}>
      {state === 'loading' && <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>}
      {state === 'ready' && <CardsTab key={kind} address={address} arc={arc} />}
      {state === 'business-setup' && (
        <div style={{ textAlign: 'center', padding: '28px 8px', fontSize: 14, color: C.t2, lineHeight: 1.5 }}>
          Open your business account to get business cards.
          <button onClick={() => useAppStore.getState().setActiveView('business-account')} style={{ display: 'block', margin: '14px auto 0', height: 44, padding: '0 22px', borderRadius: 22, border: 'none', background: C.isDark ? '#F2F4F8' : '#0B0D12', color: C.isDark ? '#0B0D12' : '#fff', fontFamily: F, fontSize: 14, fontWeight: 500, cursor: 'pointer' }}>Open business account</button>
        </div>
      )}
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
