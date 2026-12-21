/**
 * CardsPage - virtual USD cards and bank accounts (naira and global) through Proxim.
 * First visit: choose a PIN to set up your Proxim wallet. After that: Cards and Accounts tabs.
 */
import { useCallback, useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { Loader2 } from 'lucide-react'
import { payerAddress } from '../../lib/ramp-fund'
import { activateCustomer, callCustomer, CustomerError, fetchCustomerStatus, getToken } from '../../lib/proxim-customer'
import { AccountsTab } from './AccountsTab'
import { CardsTab } from './CardsTab'
import { LockedAccounts, LockedCards } from './Locked'
import { BLUE, Btn, Card, Err, F, T2, T3, TEXT, errText, field } from './ui'

type Tab = 'cards' | 'accounts'

function Setup({ address, onDone }: { address: string; onDone: (arc: string) => void }) {
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ok = /^\d{4,12}$/.test(pin) && pin === again
  const go = async () => {
    setBusy(true); setError('')
    try { onDone(await activateCustomer(address, pin)) } catch (e) { setError(errText(e)) }
    setBusy(false)
  }
  return (
    <Card>
      <div style={{ fontSize: 16, fontWeight: 700, color: TEXT, marginBottom: 4 }}>Choose a PIN</div>
      <div style={{ fontSize: 13, color: T2, marginBottom: 14 }}>4 to 12 digits. You need it to create a card or see its number. We never store it, so remember it.</div>
      <input value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 12))} type="password" inputMode="numeric" autoComplete="new-password" placeholder="PIN" aria-label="PIN" style={field} />
      <input value={again} onChange={e => setAgain(e.target.value.replace(/\D/g, '').slice(0, 12))} type="password" inputMode="numeric" autoComplete="new-password" placeholder="Repeat PIN" aria-label="Repeat PIN" style={field} />
      {error && <Err text={error} />}
      <Btn onClick={() => void go()} disabled={!ok || busy}>{busy ? 'Setting up…' : 'Continue'}</Btn>
    </Card>
  )
}

export function CardsPage({ initialTab = 'cards' }: { initialTab?: Tab }) {
  const { address: wagmiAddress } = useAccount()
  const [tab, setTab] = useState<Tab>(initialTab)
  const [state, setState] = useState<'loading' | 'off' | 'setup' | 'ready' | 'locked'>('loading')
  const [setupOpen, setSetupOpen] = useState(false)
  const [arc, setArc] = useState('')
  const [error, setError] = useState('')

  let address = ''
  try { address = payerAddress({ address: wagmiAddress }) } catch { /* not signed in */ }

  const load = useCallback(async () => {
    if (!address) { setState('setup'); return }
    const s = await fetchCustomerStatus()
    if (!s.configured) { setState('off'); return }
    if (!getToken(address)) { setState('setup'); return }
    try {
      const me = await callCustomer<{ arcAddress: string }>(address, 'me')
      setArc(me.arcAddress); setState('ready')
    } catch (e) {
      if (e instanceof CustomerError && e.code === 'not_signed_in') setState('locked')
      else { setError(errText(e)); setState('setup') }
    }
  }, [address])
  useEffect(() => { const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [load])

  return (
    <div style={{
      fontFamily: F, color: '#F5F5F5', background: '#0E0E10', margin: '-12px calc(-1 * max(16px, env(safe-area-inset-left))) -20px', padding: '14px 16px 110px', minHeight: 'calc(100% + 32px)', boxSizing: 'border-box',
      ['--nan-surface' as string]: '#1C1C1F', ['--nan-surface2' as string]: '#26262A', ['--nan-bdr' as string]: '#2E2E33',
      ['--nan-text' as string]: '#F5F5F5', ['--nan-text2' as string]: '#B4B4BC', ['--nan-text3' as string]: '#85858E',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
        <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.03em' }}>Cards</div>
        <button onClick={() => setTab(tab === 'cards' ? 'accounts' : 'cards')} style={{ border: 'none', background: 'transparent', color: BLUE, fontFamily: F, fontSize: 16, fontWeight: 600, cursor: 'pointer' }}>{tab === 'cards' ? 'Accounts' : 'Card'}</button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', gap: 44, marginBottom: 18 }}>
        {([['cards', 'Virtual Card'], ['accounts', 'Accounts']] as const).map(([id, name]) => (
          <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id} style={{ border: 'none', background: 'transparent', padding: '6px 2px 8px', cursor: 'pointer', fontFamily: F, fontSize: 18, fontWeight: 600, color: tab === id ? '#fff' : '#8A8A92', position: 'relative' }}>
            {name}
            {tab === id && <span style={{ position: 'absolute', left: '50%', bottom: 0, width: 26, height: 3, marginLeft: -13, borderRadius: 2, background: '#fff' }} />}
          </button>
        ))}
      </div>

      {state === 'loading' && <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={22} color={T3} style={{ animation: 'spin 1s linear infinite' }} /></div>}

      {state === 'ready' && (tab === 'cards' ? <CardsTab address={address} arc={arc} /> : <AccountsTab address={address} />)}

      {(state === 'off' || state === 'locked' || state === 'setup') && !setupOpen && (
        <>
          {state === 'locked' && <Err text="This wallet was set up on another device. Open this page there." />}
          {error && <Err text={error} />}
          {!address && <Err text="Sign in to use cards and accounts." />}
          {tab === 'cards'
            ? <LockedCards onStart={() => setSetupOpen(true)} label={state === 'off' ? 'Launching soon' : 'Get your card'} disabled={state !== 'setup' || !address} />
            : <LockedAccounts onStart={() => setSetupOpen(true)} label={state === 'off' ? 'Launching soon' : 'Get my accounts'} disabled={state !== 'setup' || !address} />}
        </>
      )}

      {state === 'setup' && setupOpen && address && <Setup address={address} onDone={a => { setArc(a); setSetupOpen(false); setState('ready') }} />}
    </div>
  )
}
