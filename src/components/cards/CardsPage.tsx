/**
 * CardsPage - virtual USD cards and bank accounts (naira and global) through Proxim.
 * First visit: choose a PIN to set up your Proxim wallet. After that: Cards and Accounts tabs.
 */
import { useCallback, useEffect, useState } from 'react'
import { useAccount } from 'wagmi'
import { Loader2 } from 'lucide-react'
import { BackButton } from '../ui/BackButton'
import { payerAddress } from '../../lib/ramp-fund'
import { activateCustomer, callCustomer, CustomerError, fetchCustomerStatus, getToken } from '../../lib/proxim-customer'
import { AccountsTab } from './AccountsTab'
import { CardsTab } from './CardsTab'
import { LockedAccounts, LockedCards } from './Locked'
import { BLUE, BDR, Btn, Card, Err, F, SURF, T2, T3, TEXT, errText, field } from './ui'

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
    <div style={{ width: '100%', fontFamily: F, paddingBottom: 96 }}>
      <BackButton from="home" />
      <div style={{ fontSize: 18, fontWeight: 800, color: TEXT, letterSpacing: '-0.03em', marginBottom: 16 }}>Cards and accounts</div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
        {([['cards', 'Cards'], ['accounts', 'Accounts']] as const).map(([id, name]) => (
          <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id}
            style={{ height: 44, borderRadius: 12, cursor: 'pointer', fontFamily: F, fontSize: 14, fontWeight: 600, border: `1px solid ${tab === id ? BLUE : BDR}`, background: tab === id ? 'rgba(22,119,255,0.10)' : SURF, color: tab === id ? BLUE : T2 }}>{name}</button>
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
