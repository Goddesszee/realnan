import { useCallback, useEffect, useState } from 'react'
import { useReadContract } from 'wagmi'
import { erc20Abi, formatUnits } from 'viem'
import { Activity, ArrowUpRight, BadgeCheck, Banknote, ChevronRight, CircleDollarSign, Headset, Landmark, RefreshCw, Users, Wallet } from 'lucide-react'
import { adminJson } from '../../lib/admin-api'
import { NAME_REGISTRY } from '../../hooks/useNanName'
import { ESCROW_ADDRESS } from '../../lib/escrow'
import { FEE_WALLET } from '../../lib/fees'

const SANS = "'DM Sans', -apple-system, sans-serif"
const S = 'var(--nan-surface)'
const B = 'var(--nan-bdr)'
const USDC = '0x3600000000000000000000000000000000000000' as const
const ARC_ID = 5042
/** Big totals drop the cents so they fit a headline card. */
const usdBig = (n: number) => (Math.abs(n) >= 100_000 ? `$${Math.round(n).toLocaleString('en')}` : usd(n))
const usd = (n: number) => `$${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const short = (a: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : 'N/A')
const ago = (iso: string) => {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`
}

/** The numbers the command centre needs from the overview the dashboard has already loaded. */
export interface CommandData {
  generatedAt: string
  users: { total: number; new7d: number; active24h: number }
  volume: { total: number; txCount: number }
  fees?: { total: number }
  support: { total: number; open: number; inProgress: number; unread: number }
  cards?: { holders: number } | null
}
interface Ticket { id: string; userEmail: string; subject: string; status: 'open' | 'in_progress' | 'resolved'; updatedAt: string; hasUnreadCustomer: boolean }
interface Earnings {
  partnerFees?: { waitingUsd: number; withdrawableUsd: number }
  feeWallet: string; feeWalletUsdc: number | null; partnerUsdc: number | null; canWithdraw: boolean; autoSweep?: boolean
}

const card: React.CSSProperties = { background: S, border: `1px solid ${B}`, borderRadius: 20, padding: '16px 16px' }
const ghost: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 12px', minHeight: 34, borderRadius: 10, background: S, border: `1px solid ${B}`, color: 'var(--nan-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: SANS }

/** One headline number: a tinted icon, the label, a big value and a short line under it.  */
function Kpi({ icon, title, value, sub, accent, onClick }: { icon: React.ReactNode; title: string; value: string; sub?: string; accent?: string; onClick?: () => void }) {
  const tone = accent ?? 'var(--nan-blue)'
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      style={{ ...card, padding: '14px 14px 13px', textAlign: 'left', cursor: onClick ? 'pointer' : 'default', fontFamily: SANS, color: 'var(--nan-text)', display: 'block', width: '100%', boxShadow: '0 10px 26px rgba(9,11,16,0.10)', scrollSnapAlign: 'start' }}>
      <span style={{ width: 32, height: 32, borderRadius: 10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--nan-surface2)', color: tone }}>{icon}</span>
      <div style={{ fontSize: 12.5, color: 'var(--nan-text2)', marginTop: 10 }}>{title}</div>
      <div title={value} style={{ fontSize: 'clamp(20px, 2.2vw, 24px)', fontWeight: 600, letterSpacing: '-0.03em', marginTop: 2, fontVariantNumeric: 'tabular-nums', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
      {sub && <div style={{ fontSize: 11.5, color: accent ?? 'var(--nan-text3)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</div>}
    </button>
  )
}

const STATUS: Record<Ticket['status'], { label: string; color: string }> = {
  open: { label: 'Open', color: '#1259F5' }, in_progress: { label: 'In progress', color: '#F59E0B' }, resolved: { label: 'Resolved', color: '#10B981' },
}

/** Support tickets waiting on you: unread customer messages first, then the rest of the open ones. */
function NeedsAttention({ goTo }: { goTo: (tab: string) => void }) {
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    setErr('')
    try {
      const r = await adminJson<{ tickets: Ticket[] }>('/api/admin/support/tickets')
      if (r.tickets) setTickets(r.tickets); else setErr(r.error ?? 'Could not load tickets')
    } catch { setErr('Could not reach the server.') }
  }, [])
  // eslint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load() }, [load])
  const waiting = (tickets ?? []).filter(t => t.status !== 'resolved')
    .sort((a, b) => Number(b.hasUnreadCustomer) - Number(a.hasUnreadCustomer) || new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 2px 10px' }}>
        <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.02em' }}>Tickets waiting <span style={{ fontSize: 13, color: 'var(--nan-text3)', fontWeight: 500 }}>{tickets ? waiting.length : '...'}</span></div>
        <button type="button" style={ghost} onClick={() => goTo('support')}>View all</button>
      </div>
      {err && <div style={{ fontSize: 12, color: '#EF4444', marginBottom: 8 }}>{err}</div>}
      {tickets && waiting.length === 0 && <div style={{ ...card, fontSize: 13, color: 'var(--nan-text2)' }}>Nothing waiting.</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {waiting.slice(0, 6).map(t => (
          <button key={t.id} type="button" onClick={() => goTo('support')}
            style={{ ...card, display: 'flex', width: '100%', gap: 12, alignItems: 'center', textAlign: 'left', padding: '12px 14px', minHeight: 60, cursor: 'pointer', fontFamily: SANS, color: 'var(--nan-text)' }}>
            <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, flexShrink: 0, background: 'var(--nan-surface2)', color: STATUS[t.status].color, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Headset size={17} /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {t.hasUnreadCustomer && <span aria-label="New customer message" style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 4, background: '#EF4444', marginRight: 6 }} />}{t.subject}
              </span>
              <span style={{ display: 'block', fontSize: 11.5, color: 'var(--nan-text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.userEmail || 'Unknown'} · {ago(t.updatedAt)}</span>
            </span>
            <span style={{ fontSize: 11, fontWeight: 600, color: STATUS[t.status].color, flexShrink: 0 }}>{STATUS[t.status].label}</span>
            <ChevronRight size={15} color="var(--nan-text3)" />
          </button>
        ))}
      </div>
    </div>
  )
}

interface Source { id: string; icon: React.ReactNode; title: string; where: string; amount: string; action?: { label: string; tab: string } }

/** Where every kind of fee ends up and how much is there now. Read only: no money moves from this card. */
function FeesAndWithdraw({ goTo }: { goTo: (tab: string) => void }) {
  const [earn, setEarn] = useState<Earnings | null>(null)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    setErr('')
    try {
      const r = await adminJson<{ earnings: Earnings }>('/api/admin/fees/wallets')
      if (r.earnings) setEarn(r.earnings); else setErr(r.error ?? 'Could not read the balances')
    } catch { setErr('Could not reach the server.') }
  }, [])
  // eslint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load() }, [load])

  const registry = /^0x[0-9a-fA-F]{40}$/.test(NAME_REGISTRY) ? NAME_REGISTRY as `0x${string}` : undefined
  const regBal = useReadContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: registry ? [registry] : undefined, chainId: ARC_ID, query: { enabled: !!registry, refetchInterval: 30000 } })
  const escrow = ESCROW_ADDRESS || undefined
  const recipient = useReadContract({
    address: escrow, abi: [{ name: 'feeRecipient', type: 'function', stateMutability: 'view', inputs: [], outputs: [{ name: '', type: 'address' }] }] as const,
    functionName: 'feeRecipient', chainId: ARC_ID, query: { enabled: !!escrow },
  })

  const feeWallet = earn?.feeWallet || FEE_WALLET
  const walletUsdc = earn?.feeWalletUsdc ?? null
  const registryUsdc = typeof regBal.data === 'bigint' ? Number(formatUnits(regBal.data, 6)) : null
  const partnerNow = earn?.partnerFees?.withdrawableUsd ?? null
  const partnerWaiting = earn?.partnerFees?.waitingUsd ?? null
  const escrowTo = typeof recipient.data === 'string' ? recipient.data : ''
  const escrowIsFeeWallet = !!escrowTo && escrowTo.toLowerCase() === feeWallet.toLowerCase()
  const known = [walletUsdc, partnerNow, registryUsdc].filter((v): v is number => typeof v === 'number')
  const total = known.reduce((a, b) => a + b, 0)
  const fmt = (v: number | null) => v === null ? 'Not readable' : usd(v)

  const sources: Source[] = [
    { id: 'wallet', icon: <Wallet size={17} />, title: 'Fee wallet on Arc', where: short(feeWallet), amount: fmt(walletUsdc) },
    { id: 'partner', icon: <Banknote size={17} />, title: 'Partner account', where: partnerWaiting !== null ? `${usd(partnerWaiting)} waiting${earn?.autoSweep ? ' · auto sweep on' : ''}` : 'Naira, cards, international', amount: fmt(partnerNow), action: { label: 'Withdraw', tab: 'fees' } },
    { id: 'names', icon: <Landmark size={17} />, title: 'Nαn name treasury', where: registry ? short(registry) : 'Registry address is not set', amount: fmt(registryUsdc), action: { label: 'Treasury', tab: 'treasury' } },
    { id: 'escrow', icon: <BadgeCheck size={17} />, title: 'Sell safely (escrow) fee', where: escrowTo ? (escrowIsFeeWallet ? 'Paid to your fee wallet' : `Paid to ${short(escrowTo)}, not your fee wallet`) : 'Fee recipient could not be read', amount: escrowIsFeeWallet ? 'In fee wallet' : 'See recipient' },
  ]

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 2px 10px' }}>
        <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.02em' }}>Fees <span style={{ fontSize: 13, color: 'var(--nan-text3)', fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>{earn ? usd(total) : '...'} to take out</span></div>
        <button type="button" style={ghost} onClick={() => { void load(); void regBal.refetch(); void recipient.refetch() }}><RefreshCw size={13} /> Refresh</button>
      </div>
      {err && <div style={{ fontSize: 12, color: '#EF4444', marginBottom: 8 }}>{err}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {sources.map(s => (
          <div key={s.id} style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', minHeight: 60 }}>
            <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--nan-surface2)', color: 'var(--nan-blue)', flexShrink: 0 }}>{s.icon}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</span>
              <span style={{ display: 'block', fontSize: 11.5, color: 'var(--nan-text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.where}</span>
            </span>
            <span style={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{s.amount}</span>
            {s.action && <button type="button" style={ghost} onClick={() => goTo(s.action!.tab)}>{s.action.label} <ArrowUpRight size={13} /></button>}
          </div>
        ))}
      </div>
    </div>
  )
}

/** The top of the admin overview: the headline numbers on one row, then what needs you and where the fees are. */
export function AdminCommandCentre({ d, busy, onRefresh, goTo }: { d: CommandData; busy: boolean; onRefresh: () => void; goTo: (tab: string) => void }) {
  const waiting = d.support.open + d.support.inProgress
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14, color: 'var(--nan-text)' }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.03em' }}>Dashboard</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, opacity: 0.75, marginTop: 2 }}>
            <span aria-hidden style={{ width: 7, height: 7, borderRadius: 4, background: '#34D399' }} />
            Live · {new Date(d.generatedAt).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}
          </div>
        </div>
        <button type="button" onClick={onRefresh} disabled={busy} style={ghost}><RefreshCw size={13} /> {busy ? 'Refreshing' : 'Refresh'}</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, padding: '2px 0 14px', margin: '0 0 6px' }}>
        <Kpi icon={<CircleDollarSign size={16} />} title="Volume" value={usdBig(d.volume.total)} sub={`${d.volume.txCount} transactions`} onClick={() => goTo('transactions')} />
        <Kpi icon={<Users size={16} />} title="People" value={String(d.users.total)} sub={`+${d.users.new7d} this week`} accent="#10B981" onClick={() => goTo('users')} />
        <Kpi icon={<Activity size={16} />} title="Active today" value={String(d.users.active24h)} sub="last 24 hours" onClick={() => goTo('users')} />
        <Kpi icon={<Banknote size={16} />} title="Fees earned" value={d.fees ? usdBig(d.fees.total) : 'N/A'} sub="swap, bridge, names" accent="#10B981" onClick={() => goTo('fees')} />
        <Kpi icon={<Headset size={16} />} title="Tickets waiting" value={String(waiting)} sub={d.support.unread ? `${d.support.unread} new message${d.support.unread === 1 ? '' : 's'}` : `${d.support.total} in total`} accent={waiting ? '#F59E0B' : '#10B981'} onClick={() => goTo('support')} />
        <Kpi icon={<Wallet size={16} />} title="Card holders" value={d.cards ? String(d.cards.holders) : 'N/A'} sub="cards through NAN" onClick={() => goTo('users')} />
      </div>
    </div>
  )
}

/** Tickets and fee balances side by side. */
export function AdminAttentionAndFees({ goTo }: { goTo: (tab: string) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18, marginBottom: 24 }}>
      <NeedsAttention goTo={goTo} />
      <FeesAndWithdraw goTo={goTo} />
    </div>
  )
}
