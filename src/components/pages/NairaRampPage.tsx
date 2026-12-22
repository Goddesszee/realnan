/**
 * Add money with naira, and the way into Send to bank. One flow: your NAN account holds the balance, naira comes in through your own
 * account number or a one-time bank transfer for an exact amount, and Send to bank pays out of the same balance.
 */
import { useEffect, useState } from 'react'
import { fetchCustomerStatus } from '../../lib/proxim-customer'
import { FundSheet } from '../cards/WalletSheets'
import { useFxRate } from '../../lib/display-currency'
import { fetchOnrampStatus, type ProximOnrampStatus } from '../../lib/proxim-onramp'
import { AccountGate } from '../ramp/AccountGate'
import { NanBalanceCard, useNanBalance } from '../ramp/NanBalanceCard'
import { ProximAddMoney } from '../ramp/ProximAddMoney'
import { SendToBank } from '../ramp/SendToBank'
import { NairaAccount } from '../cards/NairaAccount'
import { PageShell } from '../ui/PageShell'
import { useGoBack } from '../../hooks/useGoBack'
import { useNanTheme } from '../../hooks/useNanTheme'
import { themeVars } from '../../lib/theme-vars'
import { Card, F, T2, T3, TEXT, BDR, SURF2, field, label } from '../cards/ui'

const NGN_PRESETS = [5000, 20000, 50000, 100000]
const fmt = (n: number, d = 2) => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })

function AddMoney({ address, arc }: { address: string; arc: string }) {
  const rate = useFxRate('NGN')
  const balance = useNanBalance(address)
  const [limits, setLimits] = useState<ProximOnrampStatus | null>(null)
  const [amount, setAmount] = useState('')
  const [fromWallet, setFromWallet] = useState(false)
  const [test, setTest] = useState(false)
  useEffect(() => { let live = true; void fetchCustomerStatus().then(s => { if (live) setTest(s.environment === 'test') }); return () => { live = false } }, [])
  useEffect(() => { let live = true; void fetchOnrampStatus().then(s => { if (live) setLimits(s) }); return () => { live = false } }, [])

  const n = parseFloat(amount) || 0
  const usdRate = limits?.rate ?? rate
  return (
    <>
      {test && (
        <div role="status" style={{ marginBottom: 12, padding: '10px 12px', borderRadius: 12, background: 'rgba(245,158,11,0.12)', color: T2, fontSize: 13, lineHeight: 1.45, fontFamily: F }}>
          Test mode: the payment partner is on a test key, so account numbers and payments here are simulated and no real money moves. Switch the server to the live key to take real deposits.
        </div>
      )}
      <NanBalanceCard balance={balance} />

      <div style={{ ...label, margin: '4px 2px 8px' }}>Your naira account number</div>
      <div style={{ fontFamily: F, fontSize: 13, color: T2, margin: '0 2px 10px' }}>Send naira from any bank, any time. It is added to your NAN balance.</div>
      <NairaAccount address={address} onChanged={balance.reload} />

      <div style={{ ...label, margin: '18px 2px 8px' }}>Or pay an exact amount</div>
      <Card>
        <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="Amount in naira" aria-label="Amount in naira" style={{ ...field, fontSize: 24, fontWeight: 700, minHeight: 56 }} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          {NGN_PRESETS.map(p => (
            <button key={p} onClick={() => setAmount(String(p))} style={{ height: 34, padding: '0 12px', borderRadius: 999, border: `1px solid ${BDR}`, background: SURF2, color: T2, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: F }}>₦{fmt(p, 0)}</button>
          ))}
        </div>
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${BDR}`, fontSize: 14, color: T2, fontFamily: F }}>
          You get about <b style={{ color: TEXT }}>{n > 0 && usdRate ? `$${fmt(n / usdRate)}` : '-'}</b>
          {usdRate ? <div style={{ fontSize: 12, color: T3, marginTop: 4 }}>At today's rate: $1 ≈ ₦{fmt(usdRate, 0)}. Proxim confirms the final rate.</div> : null}
        </div>
      </Card>
      {limits?.configured
        ? <ProximAddMoney address={address} amountNgn={n} limits={limits} onPaid={balance.reload} />
        : <div style={{ fontFamily: F, fontSize: 14, color: T2, textAlign: 'center', padding: 10 }}>{limits === null ? 'Checking…' : 'Naira bank transfer is launching soon.'}</div>}

      <div style={{ ...label, margin: '18px 2px 8px' }}>Or add from your wallet</div>
      <Card>
        <div style={{ fontFamily: F, fontSize: 13, color: T2, marginBottom: 10 }}>Send USDC from your own wallet. It is added to your NAN balance, ready for bank payouts.</div>
        {fromWallet
          ? <FundSheet arc={arc} test={test} onDone={() => { setFromWallet(false); setTimeout(balance.reload, 4000) }} />
          : <button onClick={() => setFromWallet(true)} style={{ width: '100%', height: 46, borderRadius: 14, border: `1px solid ${BDR}`, background: SURF2, color: TEXT, fontFamily: F, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Add USDC from my wallet</button>}
      </Card>
    </>
  )
}

export function NairaRampPage({ mode }: { mode: 'in' | 'out' }) {
  const C = useNanTheme()
  const goBack = useGoBack(mode === 'in' ? 'naira-in' : 'cashout')

  if (mode === 'out') return <div style={{ ...themeVars(C), width: '100%', fontFamily: F, paddingBottom: 96, color: C.text }}><SendToBank /></div>

  return (
    <div style={{ ...themeVars(C), width: '100%', fontFamily: F, color: C.text }}>
      <PageShell title="Add money with naira" onBack={goBack} hideInnerTitle>
        <AccountGate>{(address, arc) => <AddMoney address={address} arc={arc} />}</AccountGate>
      </PageShell>
    </div>
  )
}
