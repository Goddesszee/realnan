/**
 * BusinessOverview - the front page of the business account: company, balance, setup progress, daily tools,
 * where to receive money, and the latest activity. Everything here is the business account's own data (the page keeps
 * the business workspace open while it is shown), never the personal wallet's.
 */
import { useMemo } from 'react'
import { ArrowDownLeft, ArrowUpRight, BadgeCheck, Clock, FileText, Send } from 'lucide-react'
import { useWorkspace } from '../../hooks/useWorkspace'
import { useBusinessVerified, type BusinessCheck } from '../../hooks/useBusinessVerified'
import { useBusinessBalanceUsd } from '../../hooks/useBusinessBalanceUsd'
import { useBusinessActivity } from '../../hooks/useBusinessActivity'
import { useProximAccounts } from '../../hooks/useProximAccounts'
import { useMoneyFmt } from '../../hooks/useMoneyFmt'
import type { BusinessWallet } from '../../lib/business-wallet'
import { buildChecklist } from '../../lib/business-checklist'
import { BLUE, BDR, Card, F, GREEN, Line, RED, T2, T3, TEXT } from '../cards/ui'
import { BusinessActions } from './BusinessActions'
import { BusinessSetupCard } from './BusinessSetupCard'

const PILL: Record<Exclude<BusinessCheck, 'na'>, { text: string; color: string; bg: string }> = {
  verified: { text: 'Verified', color: '#0B7A55', bg: 'rgba(16,185,129,0.16)' },
  pending: { text: 'In review', color: '#B45309', bg: 'rgba(245,158,11,0.18)' },
  unverified: { text: 'Not verified', color: '#B91C1C', bg: 'rgba(239,68,68,0.14)' },
  checking: { text: 'Checking', color: '#475569', bg: 'rgba(100,116,139,0.16)' },
}

function Hero({ name, check, total, onOpen, canSend }: { name: string; check: BusinessCheck; total: string; onOpen: (v: string) => void; canSend: boolean }) {
  const pill = PILL[check === 'na' ? 'checking' : check]
  const initial = (name.trim()[0] ?? 'B').toUpperCase()
  const btn = { flex: 1, height: 44, borderRadius: 14, border: 'none', fontFamily: F, fontSize: 14, fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer' } as const
  return (
    <div style={{ borderRadius: 24, padding: 18, marginBottom: 14, background: BLUE, color: '#fff', fontFamily: F }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span aria-hidden style={{ width: 42, height: 42, borderRadius: 14, background: 'rgba(255,255,255,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, fontWeight: 700 }}>{initial}</span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name || 'Your business'}</div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 3, padding: '2px 9px', borderRadius: 10, background: pill.bg, color: '#fff', fontSize: 11.5, fontWeight: 600 }}>
            {check === 'verified' ? <BadgeCheck size={12} aria-hidden /> : <Clock size={12} aria-hidden />}{pill.text}
          </span>
        </div>
      </div>
      <div style={{ marginTop: 18, fontSize: 12.5, opacity: 0.8 }}>Business balance</div>
      <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: '-0.03em', marginTop: 2 }}>{total}</div>
      <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
        <button onClick={() => onOpen('invoices')} style={{ ...btn, background: '#fff', color: BLUE }}><FileText size={16} aria-hidden />New invoice</button>
        <button onClick={() => { if (canSend) onOpen('send') }} disabled={!canSend} style={{ ...btn, background: 'rgba(255,255,255,0.18)', color: '#fff', opacity: canSend ? 1 : 0.55, cursor: canSend ? 'pointer' : 'not-allowed' }}><Send size={16} aria-hidden />Send</button>
      </div>
    </div>
  )
}

function Recent({ onOpen }: { onOpen: (v: string) => void }) {
  const list = useBusinessActivity()
  const { fmt } = useMoneyFmt()
  const items = useMemo(() => (list ?? []).slice(0, 5), [list])
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: TEXT, letterSpacing: '-0.01em' }}>Recent activity</div>
        {items.length > 0 && <button onClick={() => onOpen('activity')} style={{ border: 'none', background: 'none', color: BLUE, fontFamily: F, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>See all</button>}
      </div>
      {items.length === 0 && <div style={{ fontSize: 13.5, lineHeight: 1.5, color: T2, padding: '6px 0 2px' }}>Nothing yet. Payments your business sends and receives will show here.</div>}
      {items.map((a, i) => {
        const incoming = a.sign === '+'
        return (
          <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderTop: i === 0 ? 'none' : `1px solid ${BDR}` }}>
            <span aria-hidden style={{ width: 34, height: 34, borderRadius: 17, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: incoming ? 'rgba(16,185,129,0.14)' : 'rgba(18,89,245,0.12)', color: incoming ? GREEN : BLUE }}>
              {incoming ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.description}</span>
              <span style={{ display: 'block', fontSize: 12, color: T3 }}>{new Date(a.timestamp).toLocaleDateString('en', { month: 'short', day: 'numeric' })}{a.status === 'pending' ? ' · Pending' : a.status === 'failed' ? ' · Failed' : ''}</span>
            </span>
            <span style={{ fontSize: 14, fontWeight: 600, color: a.status === 'failed' ? RED : incoming ? GREEN : TEXT }}>{incoming ? '+' : '-'}{fmt(a.amount)}</span>
          </div>
        )
      })}
    </Card>
  )
}

interface Props { address: string; wallet: BusinessWallet | null | undefined; canHaveWallet: boolean; onOpen: (view: string) => void }

export function BusinessOverview({ address, wallet, canHaveWallet, onOpen }: Props) {
  const { info } = useWorkspace(address)
  const check = useBusinessVerified(address)
  const total = useBusinessBalanceUsd()
  const prox = useProximAccounts(address)
  const activity = useBusinessActivity()
  const { fmt } = useMoneyFmt()

  const items = useMemo(() => buildChecklist({
    canHaveWallet, hasWallet: !!wallet, check,
    hasBankAccount: Object.keys(prox.byCode).length > 0,
    hasReceived: (activity ?? []).some(a => a.sign === '+' && a.status !== 'failed'),
  }), [canHaveWallet, wallet, check, prox.byCode, activity])

  return (
    <>
      <Hero name={info.businessName} check={check} total={total === null ? '...' : fmt(total)} onOpen={onOpen} canSend={!!wallet || check === 'verified'} />
      <BusinessSetupCard items={items} onOpen={onOpen} />
      <BusinessActions check={check} onOpen={onOpen} />
      <Recent onOpen={onOpen} />
      <Card>
        <div style={{ fontSize: 16, fontWeight: 600, color: TEXT, letterSpacing: '-0.01em', marginBottom: 4 }}>Receive money</div>
        {wallet
          ? (
            <>
              <div style={{ fontSize: 13, lineHeight: 1.5, color: T2, marginBottom: 6 }}>Share this address to get USDC or EURC on the Arc network. Do not use it for other networks.</div>
              <Line k="Wallet address" v={wallet.address} mono copy />
            </>
          )
          : <div style={{ fontSize: 13.5, lineHeight: 1.5, color: T2 }}>{canHaveWallet ? 'Create your business wallet to receive USDC and EURC.' : 'Receive by bank transfer using the bank accounts below.'}</div>}
      </Card>
      <div style={{ fontSize: 16, fontWeight: 600, color: TEXT, letterSpacing: '-0.01em', margin: '4px 2px 10px', fontFamily: F }}>Bank accounts</div>
    </>
  )
}
