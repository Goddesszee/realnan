/**
 * AccountsPage - your bank accounts in one place: a balance header with a currency strip, Fund and All accounts,
 * and a tap on the balance to open every account. Naira account number and USD, GBP, EUR, CAD, AED, KES, GHS, TZS, MXN accounts come from Proxim.
 */
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, LayoutList, Loader2, Plus } from 'lucide-react'
import { useGoBack } from '../../hooks/useGoBack'
import { useNanTheme } from '../../hooks/useNanTheme'
import { themeVars } from '../../lib/theme-vars'
import { callCustomer, type GlobalAccount, type NairaStatus } from '../../lib/proxim-customer'
import { buildAccounts, formatBalance, type Acct } from './accounts-model'
import { GlobalAccounts } from './GlobalAccounts'
import { NairaAccount } from './NairaAccount'
import { UnlockDevice } from './UnlockDevice'
import { Setup } from './Setup'
import { Sheet } from './Sheet'
import { useCustomer } from './useCustomer'
import { Btn, Err, F, Line } from './ui'

type Open = null | 'all' | 'fund' | 'global'

function Details({ a }: { a: Acct }) {
  return (
    <div style={{ marginBottom: 6 }}>
      <div style={{ fontSize: 15, fontWeight: 600, margin: '4px 0' }}>{a.code} · {a.title}</div>
      {a.rows.map(([k, v]) => <Line key={k} k={k} v={v} mono={k !== 'Bank' && k !== 'Name' && k !== 'Account name'} copy={k !== 'Bank' && k !== 'Name' && k !== 'Account name'} />)}
    </div>
  )
}

export function AccountsPage() {
  const C = useNanTheme()
  const goBack = useGoBack('home')
  const { address, kind, state, error, ready, reload } = useCustomer()
  const [naira, setNaira] = useState<NairaStatus | null>(null)
  const [global, setGlobal] = useState<GlobalAccount[]>([])
  const [loaded, setLoaded] = useState(false)
  const [sel, setSel] = useState(0)
  const [open, setOpen] = useState<Open>(null)
  const [setupOpen, setSetupOpen] = useState(false)

  const load = useCallback(async () => {
    const [n, g] = await Promise.all([
      callCustomer<NairaStatus>(address, 'naira-status', { accountKind: kind }).catch(() => null),
      callCustomer<{ accounts?: GlobalAccount[] }>(address, 'global-status', { accountKind: kind }).then(r => r.accounts ?? []).catch(() => [] as GlobalAccount[]),
    ])
    setNaira(n); setGlobal(g); setLoaded(true)
  }, [address, kind])
  useEffect(() => { if (state !== 'ready') return; const t = setTimeout(() => { void load() }, 0); return () => clearTimeout(t) }, [state, load])

  const accts = buildAccounts(naira, global)
  const cur = accts[Math.min(sel, Math.max(0, accts.length - 1))]
  // A company has no BVN: its naira account is opened after its business check, from the Business account page.
  // One naira account per person: someone who already has the global NGN account is not offered the dedicated one.
  const needNaira = loaded && kind === 'personal' && !naira?.virtualAccount?.accountNumber && !global.some(g => String(g.currency).toUpperCase() === 'NGN')
  const needGlobal = loaded && global.length === 0

  return (
    <div style={{ ...themeVars(C), fontFamily: F, margin: '-12px calc(-1 * max(16px, env(safe-area-inset-left))) 0' }}>
      {/* Header: currency strip, balance, actions */}
      <div style={{ background: 'transparent', color: 'var(--nan-text)', padding: '14px 16px 8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 36 }}>
          <button onClick={goBack} aria-label="Back" style={{ width: 36, height: 36, borderRadius: 18, border: 'none', background: 'var(--nan-surface)', color: 'var(--nan-text)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}><ArrowLeft size={18} /></button>
          <div style={{ flex: 1, display: 'flex', justifyContent: 'center', gap: 18, overflowX: 'auto', scrollbarWidth: 'none' }}>
            {accts.map((a, i) => (
              <button key={a.code} onClick={() => setSel(i)} aria-pressed={sel === i} style={{ border: 'none', background: 'transparent', color: 'var(--nan-text)', opacity: sel === i ? 1 : 0.55, fontFamily: F, fontSize: sel === i ? 17 : 14, fontWeight: sel === i ? 600 : 500, whiteSpace: 'nowrap', cursor: 'pointer', padding: 0 }}>{formatBalance(a.code, a.balance)}</button>
            ))}
            {accts.length === 0 && <span style={{ fontSize: 15, opacity: 0.8 }}>Accounts</span>}
          </div>
          <span style={{ width: 36, flexShrink: 0 }} />
        </div>
        {accts.length > 1 && <div style={{ display: 'flex', justifyContent: 'center', gap: 5, marginTop: 8 }}>{accts.map((a, i) => <span key={a.code} style={{ width: i === sel ? 14 : 5, height: 5, borderRadius: 3, background: 'var(--nan-blue)', opacity: i === sel ? 1 : 0.35 }} />)}</div>}

        <button onClick={() => setOpen('all')} disabled={state !== 'ready'} aria-label="Open all accounts" style={{ width: '100%', border: 'none', background: 'transparent', color: 'var(--nan-text)', cursor: 'pointer', fontFamily: F, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '34px 0 8px', position: 'relative' }}>
          <span style={{ textAlign: 'center' }}>
            <span style={{ display: 'block', fontSize: 46, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.05 }}>
              {cur ? (cur.balance === undefined ? cur.code : <><span style={{ fontSize: 24, fontWeight: 500, marginRight: 8 }}>{cur.code}</span>{cur.balance.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>) : <span style={{ fontSize: 24, fontWeight: 500 }}>No accounts yet</span>}
            </span>
            <span style={{ display: 'block', fontSize: 17, opacity: 0.75, marginTop: 6 }}>{cur ? (cur.code === 'NGN' ? 'Main balance' : `${cur.title} account`) : 'Tap to get started'}</span>
          </span>
          <ChevronRight size={30} style={{ position: 'absolute', right: 18, opacity: 0.9 }} />
        </button>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 70, marginTop: 28 }}>
          {([['Fund', Plus, 'fund'], ['All accounts', LayoutList, 'all']] as const).map(([label, Icon, to]) => (
            <button key={label} onClick={() => setOpen(to)} disabled={state !== 'ready' || (to === 'fund' && !cur)} style={{ border: 'none', background: 'transparent', color: 'var(--nan-text)', fontFamily: F, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, opacity: state !== 'ready' || (to === 'fund' && !cur) ? 0.5 : 1 }}>
              <span style={{ width: 62, height: 62, borderRadius: 31, background: '#1259F5', boxShadow: '0 6px 16px rgba(0,0,0,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}><Icon size={26} /></span>
              <span style={{ fontSize: 15, opacity: 0.85 }}>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Below the header: set-up steps until every account exists */}
      <div style={{ padding: '18px 16px 24px', color: C.text }}>
        {state === 'loading' && <div style={{ display: 'flex', justifyContent: 'center', padding: 30 }}><Loader2 size={22} color={C.t3} style={{ animation: 'spin 1s linear infinite' }} /></div>}
        {state === 'off' && <div style={{ fontSize: 14, color: C.t2 }}>Not available right now.</div>}
        {state === 'locked' && <UnlockDevice onDone={reload} />}
        {error && <Err text={error} />}
        {!address && state !== 'loading' && <Err text="Sign in to use accounts." />}
        {state === 'setup' && address && (setupOpen
          ? <Setup address={address} onDone={a => { setSetupOpen(false); ready(a) }} />
          : <Btn onClick={() => setSetupOpen(true)}>Get my accounts</Btn>)}
        {state === 'ready' && needNaira && <NairaAccount address={address} onChanged={() => void load()} />}
        {state === 'ready' && needGlobal && <Btn ghost onClick={() => setOpen('global')}>Get USD, GBP and EUR accounts</Btn>}
      </div>

      {open === 'all' && (
        <Sheet full title="All accounts" onClose={() => setOpen(null)}>
          {accts.length === 0 && <div style={{ fontSize: 14, color: 'var(--nan-text2)' }}>No accounts yet.</div>}
          {accts.map((a, i) => <div key={a.code} style={{ borderTop: i ? '1px solid var(--nan-bdr)' : 'none', paddingTop: i ? 10 : 0 }}><Details a={a} /></div>)}
          {state === 'ready' && needGlobal && <div style={{ marginTop: 10 }}><Btn ghost onClick={() => setOpen('global')}>Get USD, GBP and EUR accounts</Btn></div>}
        </Sheet>
      )}
      {open === 'fund' && cur && (
        <Sheet full title={`Fund ${cur.code}`} onClose={() => setOpen(null)}>
          <div style={{ fontSize: 14, color: 'var(--nan-text2)', marginBottom: 8 }}>Send money to this account:</div>
          <Details a={cur} />
        </Sheet>
      )}
      {open === 'global' && (
        <Sheet full title="USD, GBP and EUR accounts" onClose={() => { setOpen(null); void load() }}>
          <GlobalAccounts address={address} />
        </Sheet>
      )}
    </div>
  )
}
