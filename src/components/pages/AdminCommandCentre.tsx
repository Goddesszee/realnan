import { useCallback, useEffect, useState } from 'react'
import { useReadContract } from 'wagmi'
import { erc20Abi, formatUnits } from 'viem'
import { Activity, ArrowUpRight, BadgeCheck, Banknote, CircleDollarSign, Headset, Landmark, LayoutDashboard, RefreshCw, Users, Wallet } from 'lucide-react'
import { adminJson } from '../../lib/admin-api'
import { NAME_REGISTRY } from '../../hooks/useNanName'
import { ESCROW_ADDRESS } from '../../lib/escrow'
import { FEE_WALLET } from '../../lib/fees'

const SANS = "'DM Sans', -apple-system, sans-serif"
const S = 'var(--nan-surface)'
const B = 'var(--nan-bdr)'
const USDC = '0x3600000000000000000000000000000000000000' as const
const ARC_ID = 5042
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

const card: React.CSSProperties = { background: S, border: `1px solid ${B}`, borderRadius: 16, padding: '18px 20px' }
const eyebrow: React.CSSProperties = { fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.08em' }
const ghost: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 12px', minHeight: 36, borderRadius: 10, background: S, border: `1px solid ${B}`, color: 'var(--nan-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: SANS }

function Kpi({ icon, title, value, sub, accent, onClick }: { icon: React.ReactNode; title: string; value: string; sub?: string; accent?: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick}
      style={{ ...card, textAlign: 'left', cursor: onClick ? 'pointer' : 'default', fontFamily: SANS, color: 'var(--nan-text)', display: 'block', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={eyebrow}>{title}</span>
        <span style={{ width: 28, height: 28, borderRadius: 9, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(18,89,245,0.10)', color: accent ?? 'var(--nan-blue)' }}>{icon}</span>
      </div>
      <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.03em', marginTop: 10, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--nan-text2)', marginTop: 2 }}>{sub}</div>}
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
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <div>
          <div style={eyebrow}>Support tickets waiting</div>
          <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', marginTop: 4 }}>{tickets ? waiting.length : '...'} <span style={{ fontSize: 13, color: 'var(--nan-text2)', fontWeight: 500 }}>open or in progress</span></div>
        </div>
        <button type="button" style={ghost} onClick={() => goTo('support')}>Open support <ArrowUpRight size={14} /></button>
      </div>
      {err && <div style={{ fontSize: 12, color: '#EF4444' }}>{err}</div>}
      {tickets && waiting.length === 0 && <div style={{ fontSize: 13, color: 'var(--nan-text2)', padding: '14px 0' }}>Nothing waiting. Every ticket is resolved.</div>}
      {waiting.slice(0, 6).map((t, i) => (
        <button key={t.id} type="button" onClick={() => goTo('support')}
          style={{ display: 'flex', width: '100%', gap: 10, alignItems: 'center', justifyContent: 'space-between', textAlign: 'left', padding: '11px 0', minHeight: 44, border: 'none', borderTop: i ? `1px solid ${B}` : `1px solid ${B}`, background: 'none', cursor: 'pointer', fontFamily: SANS, color: 'var(--nan-text)' }}>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {t.hasUnreadCustomer && <span aria-label="New customer message" style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 4, background: '#EF4444', marginRight: 6 }} />}{t.subject}
            </span>
            <span style={{ display: 'block', fontSize: 11, color: 'var(--nan-text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.userEmail || 'Unknown'} · {ago(t.updatedAt)}</span>
          </span>
          <span style={{ fontSize: 11, fontWeight: 600, color: STATUS[t.status].color, flexShrink: 0 }}>{STATUS[t.status].label}</span>
        </button>
      ))}
    </div>
  )
}

interface Source { id: string; icon: React.ReactNode; title: string; where: string; amount: string; steps: string[]; action?: { label: string; tab: string } }

/** Where every kind of fee ends up, how much is there now, and the steps to take it out. Read only: no money moves from this card. */
function FeesAndWithdraw({ goTo }: { goTo: (tab: string) => void }) {
  const [earn, setEarn] = useState<Earnings | null>(null)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState('wallet')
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
    {
      id: 'wallet', icon: <Wallet size={16} />, title: 'Fee wallet on Arc', where: `${short(feeWallet)} · USDC fees from swaps, bridges, cards, names and payments`, amount: fmt(walletUsdc),
      steps: ['Open the wallet app that holds the key for this address.', 'Choose Send, pick USDC on the Arc network.', 'Paste your exchange or bank-linked address and confirm. NAN never holds this key, so nothing here can move it for you.'],
    },
    {
      id: 'partner', icon: <Banknote size={16} />, title: 'Partner account (naira, cards, international)', where: partnerWaiting !== null ? `${usd(partnerWaiting)} waiting to be converted${earn?.autoSweep ? ' · automatic nightly sweep is on' : ''}` : 'Fees Proxim settles to your account', amount: fmt(partnerNow),
      steps: ['Open Fees & Revenue, then the Withdraw view.', 'Convert what is held in naira and other currencies to USDC (needs the partner account PIN).', 'Withdraw: the USDC goes to the fee wallet above. Then follow the fee wallet steps to send it on.'],
      action: { label: 'Open withdraw', tab: 'fees' },
    },
    {
      id: 'names', icon: <Landmark size={16} />, title: 'Nαn name treasury', where: registry ? `${short(registry)} · name registration payments` : 'Registry address is not set', amount: fmt(registryUsdc),
      steps: ['Open Treasury and connect the contract owner wallet.', 'Enter the amount (or Max) and a destination, then Withdraw.', 'Only the owner wallet can sign it. The transaction is recorded in the audit log.'],
      action: { label: 'Open treasury', tab: 'treasury' },
    },
    {
      id: 'escrow', icon: <BadgeCheck size={16} />, title: 'Sell safely (escrow) fee', where: escrowTo ? `${escrowIsFeeWallet ? 'Paid straight to your fee wallet' : `Paid to ${short(escrowTo)}, not your fee wallet`}` : 'Fee recipient could not be read', amount: escrowIsFeeWallet ? 'In fee wallet' : 'See recipient',
      steps: [escrowIsFeeWallet ? 'Nothing to withdraw here: the 1% fee is already counted in the fee wallet.' : 'The 1% fee goes to the address shown. Check it is a wallet you control.', 'To change who receives it, the contract owner calls setFeeRecipient from the owner wallet.'],
    },
  ]

  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 12 }}>
        <div>
          <div style={eyebrow}>Fees and how to withdraw them</div>
          <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{earn ? usd(total) : '...'} <span style={{ fontSize: 13, color: 'var(--nan-text2)', fontWeight: 500 }}>ready to take out</span></div>
          <div style={{ fontSize: 11, color: 'var(--nan-text3)', marginTop: 2 }}>Live balances. The fee wallet, partner account and name treasury are added together.</div>
        </div>
        <button type="button" style={ghost} onClick={() => { void load(); void regBal.refetch(); void recipient.refetch() }}><RefreshCw size={13} /> Refresh</button>
      </div>
      {err && <div style={{ fontSize: 12, color: '#EF4444', marginBottom: 8 }}>{err}</div>}
      {sources.map(s => {
        const on = open === s.id
        return (
          <div key={s.id} style={{ borderTop: `1px solid ${B}` }}>
            <button type="button" aria-expanded={on} onClick={() => setOpen(on ? '' : s.id)}
              style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 12, padding: '12px 0', minHeight: 56, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: SANS, color: 'var(--nan-text)' }}>
              <span style={{ width: 32, height: 32, borderRadius: 10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(18,89,245,0.10)', color: 'var(--nan-blue)', flexShrink: 0 }}>{s.icon}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>{s.title}</span>
                <span style={{ display: 'block', fontSize: 11, color: 'var(--nan-text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.where}</span>
              </span>
              <span style={{ fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{s.amount}</span>
            </button>
            {on && (
              <div style={{ padding: '0 0 14px 44px' }}>
                <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12, lineHeight: 1.7, color: 'var(--nan-text2)' }}>{s.steps.map(t => <li key={t}>{t}</li>)}</ol>
                {s.action && <button type="button" style={{ ...ghost, marginTop: 10 }} onClick={() => goTo(s.action!.tab)}>{s.action.label} <ArrowUpRight size={14} /></button>}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** The top of the admin overview: what matters today, what needs you, and where the money is. */
export function AdminCommandCentre({ d, busy, onRefresh, goTo }: { d: CommandData; busy: boolean; onRefresh: () => void; goTo: (tab: string) => void }) {
  const waiting = d.support.open + d.support.inProgress
  return (
    <div style={{ marginBottom: 24 }}>
      <div style={{ borderRadius: 20, padding: '22px 24px', marginBottom: 14, color: '#fff', background: 'linear-gradient(135deg, #0A1428 0%, #102B66 58%, #1259F5 130%)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ width: 46, height: 46, borderRadius: 14, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.18)' }}><LayoutDashboard size={22} /></span>
          <div>
            <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.03em' }}>Command centre</div>
            <div style={{ fontSize: 12, opacity: 0.75, marginTop: 2 }}>People, money, fees and support in one place · updated {new Date(d.generatedAt).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, padding: '6px 10px', borderRadius: 999, background: 'rgba(16,185,129,0.18)', color: '#6EE7B7' }}>
            <span style={{ width: 7, height: 7, borderRadius: 4, background: '#34D399' }} /> Live
          </span>
          <button type="button" onClick={onRefresh} disabled={busy} style={{ ...ghost, background: 'rgba(255,255,255,0.12)', color: '#fff', borderColor: 'rgba(255,255,255,0.22)' }}><RefreshCw size={13} /> {busy ? 'Refreshing' : 'Refresh'}</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12, marginBottom: 14 }}>
        <Kpi icon={<Users size={15} />} title="People" value={String(d.users.total)} sub={`${d.users.new7d} new this week`} onClick={() => goTo('users')} />
        <Kpi icon={<Activity size={15} />} title="Active today" value={String(d.users.active24h)} sub="last 24 hours" onClick={() => goTo('users')} />
        <Kpi icon={<CircleDollarSign size={15} />} title="Volume" value={usd(d.volume.total)} sub={`${d.volume.txCount} transactions`} onClick={() => goTo('transactions')} />
        <Kpi icon={<Banknote size={15} />} title="Fees earned" value={d.fees ? usd(d.fees.total) : 'N/A'} sub="swap, bridge and names" accent="#10B981" onClick={() => goTo('fees')} />
        <Kpi icon={<Headset size={15} />} title="Tickets waiting" value={String(waiting)} sub={d.support.unread ? `${d.support.unread} with a new customer message` : `${d.support.total} in total`} accent={waiting ? '#F59E0B' : '#10B981'} onClick={() => goTo('support')} />
        <Kpi icon={<Wallet size={15} />} title="Card holders" value={d.cards ? String(d.cards.holders) : 'N/A'} sub="cards made through NAN" onClick={() => goTo('users')} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 12 }}>
        <NeedsAttention goTo={goTo} />
        <FeesAndWithdraw goTo={goTo} />
      </div>
    </div>
  )
}
