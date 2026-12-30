import { useState, useEffect, useCallback, useMemo } from 'react'
import { adminJson } from '../../lib/admin-api'
import { AdminTreasury } from './AdminTreasury'
import { AdminCommandCentre, AdminAttentionAndFees } from './AdminCommandCentre'
import { AreaChart, Donut } from './AdminCharts'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronRight, Fingerprint, Mail, Wallet as WalletIcon } from 'lucide-react'

const SANS = "'DM Sans', -apple-system, sans-serif"
const S = 'var(--nan-surface)'
const B = 'var(--nan-bdr)'
const usd = (n: number) => `$${n.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const short = (a: string) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : 'N/A')
const when = (iso: string) => new Date(iso).toLocaleString('en', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

interface UserRow {
  key: string; email: string; loginType: string; mainWallet: string; circleWallet: string; agentWallet: string
  firstSeen: string; lastSeen: string; sessions: number; txCount: number; volume: number
  /** From the identity form or the email the person added. Empty when they never gave one. */
  phone?: string; fullName?: string; verification?: 'verified' | 'pending' | 'rejected' | 'none'; emailFrom?: string
  /** Personal, business (has a business workspace) or owner (linked to the business owner's own partner account). */
  accountType?: 'owner' | 'business' | 'personal'; businessName?: string
}
interface UserCounts { byType?: { owner: number; business: number; personal: number }; total: number; verified: number; waiting: number; rejected: number; notVerified: number; withEmail: number; withoutEmail: number; withPhone: number }
type UserFilter = 'all' | 'verified' | 'pending' | 'rejected' | 'none' | 'noemail'
const VERIFY_LABEL: Record<string, string> = { verified: 'Verified', pending: 'Waiting', rejected: 'Rejected', none: 'Not verified' }
const VERIFY_COLOR: Record<string, string> = { verified: '#10B981', pending: '#F59E0B', rejected: '#EF4444', none: '#8A92A3' }
const TYPE_LABEL: Record<string, string> = { owner: 'Owner', business: 'Business', personal: 'Personal' }
const TYPE_COLOR: Record<string, string> = { owner: '#7C3AED', business: '#1259F5', personal: '#8A92A3' }
const typeOf = (u: { accountType?: string }) => u.accountType ?? 'personal'
const LoginIcon = ({ t }: { t: string }) => t === 'passkey' ? <Fingerprint size={12} /> : t === 'email' ? <Mail size={12} /> : <WalletIcon size={12} />
const loginName = (t: string) => t === 'unknown' ? 'Other' : t === 'passkey' ? 'Passkey' : t === 'email' ? 'Email' : t === 'wallet' ? 'Wallet' : t
/** Small coloured tag: account type, or how the person signs in. */
function Tag({ color, children }: { color: string; children: React.ReactNode }) {
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', padding: '2px 7px', borderRadius: 999, color, background: `${color}1A`, marginRight: 4 }}>{children}</span>
}
interface Tx { id: string; walletType: string; walletAddress: string; userEmail: string; type: string; amount: number; description: string; txHash?: string; timestamp: string }
interface Ticket { id: string; subject: string; status: string; updatedAt: string }
interface Overview {
  generatedAt: string; registryEmpty: boolean; auditEntries: number
  users: { total: number; wallets: number; agentWallets: number; active24h: number; active7d: number; new7d: number; byLogin: Record<string, number>; recent: UserRow[]; top: { key: string; email: string; mainWallet: string; volume: number; txCount: number }[] }
  volume: { total: number; main: number; agent: number; txCount: number }
  /** People with a card made through NAN. Missing when it could not be counted. */
  cards?: { holders: number; personalHolders: number; businessHolders: number; cards: number; customers: number; businessAccounts: number } | null
  fees?: { swap: { volume: number; count: number; fees: number }; bridge: { volume: number; count: number; fees: number }; names: { count: number; revenue: number }; total: number }
  series: { date: string; volume: number; txCount: number; newUsers: number; activeUsers: number }[]
  support: { total: number; open: number; inProgress: number; resolved: number; unread: number }
  feedback: { total: number; avgRating: number; unreviewed: number; ratingDist: number[] }
  suggestions: { total: number; open: number; planned: number; implemented: number }
  recentTx: Tx[]
}

const card: React.CSSProperties = { background: S, border: `1px solid ${B}`, borderRadius: 20, padding: '16px 18px' }
const label: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: 'var(--nan-text2)', letterSpacing: '-0.005em' }
const btn: React.CSSProperties = { padding: '7px 12px', borderRadius: 8, background: S, border: `1px solid ${B}`, color: 'var(--nan-text2)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: SANS }

function Stat({ title, value, sub, accent }: { title: string; value: string; sub?: string; accent?: string }) {
  return (
    <div style={card}>
      <div style={{ fontSize: 12.5, color: 'var(--nan-text2)' }}>{title}</div>
      <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.03em', marginTop: 4, color: accent ?? 'var(--nan-text)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {sub && <div style={{ fontSize: 11.5, color: 'var(--nan-text3)', marginTop: 3 }}>{sub}</div>}
    </div>
  )
}

function Grid({ cols, children }: { cols: number; children: React.ReactNode }) {
  return <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${cols}px, 1fr))`, gap: 12, marginBottom: 20 }}>{children}</div>
}
const H = ({ children }: { children: React.ReactNode }) => <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.02em', margin: '6px 2px 10px' }}>{children}</div>

// ── Overview ─────────────────────────────────────────────────────────────────

export function AdminOverviewPanel({ goTo }: { goTo: (tab: string) => void }) {
  const [d, setD] = useState<Overview | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    setBusy(true); setErr('')
    try {
      const r = await adminJson<Overview>('/api/admin/overview')
      if (r.success) setD(r); else setErr(r.error ?? 'Could not load overview')
    } catch { setErr('Could not reach the server.') }
    setBusy(false)
  }, [])
  // eslint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load() }, [load])

  const backfill = async () => {
    setMsg('')
    const r = await adminJson<{ imported: number; txCounted: number }>('/api/admin/backfill', { method: 'POST' })
    setMsg(r.success ? `Imported ${r.imported} users and ${r.txCounted} transactions.` : (r.error ?? 'Backfill failed'))
    void load()
  }

  if (err) return <div style={{ ...card, color: '#EF4444', fontSize: 13 }}>{err} <button style={{ ...btn, marginLeft: 8 }} onClick={() => void load()}>Retry</button></div>
  if (!d) return <div style={{ textAlign: 'center', padding: 40, color: 'var(--nan-text2)', fontSize: 13 }}>Loading…</div>

  const s14 = d.series
  const LOGIN_COLORS = ['#1259F5', '#10B981', '#F59E0B', '#7C3AED', '#8A92A3']
  const logins = Object.entries(d.users.byLogin).map(([k, v], i) => ({ label: loginName(k), value: v, color: LOGIN_COLORS[i % LOGIN_COLORS.length] }))
  const dayLabels = s14.map(x => new Date(x.date).toLocaleDateString('en', { month: 'short', day: 'numeric' }))
  const kind = (t: string) => t === 'received' ? ArrowDownLeft : t === 'swap' || t === 'bridge' ? ArrowLeftRight : ArrowUpRight
  return (
    <div>
      <AdminCommandCentre d={d} busy={busy} onRefresh={() => void load()} goTo={goTo} />

      {d.registryEmpty && (
        <div style={{ ...card, marginBottom: 16, borderColor: '#F59E0B', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>User registry is empty{msg && <span style={{ fontWeight: 500, color: 'var(--nan-text2)', marginLeft: 8 }}>{msg}</span>}</div>
          <button style={btn} onClick={() => void backfill()}>Import existing users</button>
        </div>
      )}

      <Grid cols={280}>
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
            <span style={label}>Volume · 14 days</span>
            <span style={{ fontSize: 15, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{usd(s14.reduce((a, x) => a + x.volume, 0))}</span>
          </div>
          <AreaChart points={s14.map(x => x.volume)} format={usd} labels={dayLabels} />
        </div>
        <div style={card}>
          <div style={{ ...label, marginBottom: 6 }}>Sign-in methods</div>
          <Donut parts={logins} centre={String(d.users.total)} />
        </div>
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
            <span style={label}>New users · 14 days</span>
            <span style={{ fontSize: 15, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{s14.reduce((a, x) => a + x.newUsers, 0)}</span>
          </div>
          <AreaChart points={s14.map(x => x.newUsers)} color="#10B981" format={n => `${n} new`} labels={dayLabels} />
        </div>
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
            <span style={label}>Daily active users</span>
            <span style={{ fontSize: 15, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>Peak {Math.max(0, ...s14.map(x => x.activeUsers))}</span>
          </div>
          <AreaChart points={s14.map(x => x.activeUsers)} color="#F59E0B" format={n => `${n} active`} labels={dayLabels} />
        </div>
      </Grid>

      <AdminAttentionAndFees goTo={goTo} />

      <H>Users &amp; wallets</H>
      <Grid cols={150}>
        <Stat title="Total users" value={String(d.users.total)} sub={`${d.users.new7d} new this week`} />
        <Stat title="Wallets" value={String(d.users.wallets)} sub={`${d.users.agentWallets} agent wallets`} />
        <Stat title="Active 24h" value={String(d.users.active24h)} sub={`${d.users.active7d} in 7 days`} />
        <Stat title="Users with a card" value={d.cards ? String(d.cards.holders) : 'N/A'}
          sub={d.cards ? `${d.cards.cards} cards · ${d.cards.personalHolders} personal, ${d.cards.businessHolders} business` : 'Could not be counted'} accent="#1259F5" />
        <Stat title="Login types" value={String(Object.keys(d.users.byLogin).length)}
          sub={Object.entries(d.users.byLogin).map(([k, v]) => `${v} ${k}`).join(' · ') || 'No logins yet'} />
      </Grid>

      <H>Volume</H>
      <Grid cols={150}>
        <Stat title="Total volume" value={usd(d.volume.total)} sub={`${d.volume.txCount} transactions`} accent="var(--nan-blue)" />
        <Stat title="Main wallets" value={usd(d.volume.main)} accent="#10B981" />
        <Stat title="Agent wallets" value={usd(d.volume.agent)} accent="#F59E0B" />
      </Grid>

      {d.fees && (
        <>
          <H>Platform fees</H>
          <Grid cols={150}>
            <Stat title="Total fees" value={usd(d.fees.total)} accent="#10B981" />
            <Stat title="Swap fees" value={usd(d.fees.swap.fees)} sub={`${d.fees.swap.count} swaps · ${usd(d.fees.swap.volume)}`} />
            <Stat title="Bridge fees" value={usd(d.fees.bridge.fees)} sub={`${d.fees.bridge.count} bridges · ${usd(d.fees.bridge.volume)}`} />
            <Stat title="Nαn names" value={usd(d.fees.names.revenue)} sub={`${d.fees.names.count} registered`} />
          </Grid>
        </>
      )}

      <AdminTreasury />

      <H>Support, feedback &amp; ideas</H>
      <Grid cols={150}>
        <div onClick={() => goTo('support')} style={{ cursor: 'pointer' }}><Stat title="Support tickets" value={String(d.support.total)} sub={`${d.support.open} open · ${d.support.inProgress} in progress · ${d.support.unread} unread`} accent={d.support.unread ? '#EF4444' : undefined} /></div>
        <div onClick={() => goTo('feedback')} style={{ cursor: 'pointer' }}><Stat title="Feedback" value={String(d.feedback.total)} sub={`${d.feedback.avgRating || '0'}/5 avg · ${d.feedback.unreviewed} to review`} /></div>
        <div onClick={() => goTo('suggestions')} style={{ cursor: 'pointer' }}><Stat title="Suggestions" value={String(d.suggestions.total)} sub={`${d.suggestions.open} open · ${d.suggestions.planned} planned · ${d.suggestions.implemented} shipped`} /></div>
        <div onClick={() => goTo('audit')} style={{ cursor: 'pointer' }}><Stat title="Admin actions" value={String(d.auditEntries)} sub="In the audit log" /></div>
      </Grid>

      <Grid cols={320}>
        <div style={card}>
          <div style={{ ...label, marginBottom: 10 }}>Newest users</div>
          {d.users.recent.length === 0 ? <div style={{ fontSize: 12, color: 'var(--nan-text2)' }}>None yet</div> : d.users.recent.map(u => (
            <div key={u.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '9px 0', borderTop: `1px solid ${B}`, fontSize: 12.5 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.email || short(u.mainWallet || u.key)}</span>
              <span style={{ color: 'var(--nan-text3)', flexShrink: 0 }}>{when(u.firstSeen)}</span>
            </div>
          ))}
        </div>
        <div style={card}>
          <div style={{ ...label, marginBottom: 10 }}>Top users by volume</div>
          {d.users.top.length === 0 ? <div style={{ fontSize: 12, color: 'var(--nan-text2)' }}>No volume yet</div> : d.users.top.map(u => (
            <div key={u.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '9px 0', borderTop: `1px solid ${B}`, fontSize: 12.5 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.email || short(u.mainWallet || u.key)}</span>
              <span style={{ fontWeight: 600, flexShrink: 0 }}>{usd(u.volume)} <span style={{ color: 'var(--nan-text3)', fontWeight: 500 }}>· {u.txCount} tx</span></span>
            </div>
          ))}
        </div>
      </Grid>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '6px 2px 10px' }}>
        <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.02em' }}>Recent activity</div>
        <button style={btn} onClick={() => goTo('transactions')}>View all</button>
      </div>
      {d.recentTx.length === 0 ? <div style={{ ...card, fontSize: 12.5, color: 'var(--nan-text2)', textAlign: 'center' }}>No transactions yet</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {d.recentTx.map(t => {
            const Icon = kind(t.type)
            return (
              <button key={t.id} type="button" onClick={() => goTo('transactions')} style={{ ...card, display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', minHeight: 60, textAlign: 'left', cursor: 'pointer', fontFamily: SANS, color: 'var(--nan-text)' }}>
                <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, flexShrink: 0, background: 'var(--nan-surface2)', color: t.type === 'received' ? '#10B981' : 'var(--nan-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={17} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600, textTransform: 'capitalize' }}>{t.type.replace('_', ' ')} <span style={{ color: 'var(--nan-text3)', fontWeight: 500 }}>· {t.walletType}</span></span>
                  <span style={{ display: 'block', fontSize: 11.5, color: 'var(--nan-text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.userEmail === 'anonymous' ? short(t.walletAddress) : t.userEmail} · {t.description}</span>
                </span>
                <span style={{ textAlign: 'right', flexShrink: 0 }}>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{usd(t.amount)}</span>
                  <span style={{ display: 'block', fontSize: 11, color: 'var(--nan-text3)' }}>{when(t.timestamp)}</span>
                </span>
                <ChevronRight size={15} color="var(--nan-text3)" />
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Users ────────────────────────────────────────────────────────────────────

interface Detail { user: UserRow; transactions: Tx[]; tickets: Ticket[]; feedback: { id: string; rating: number; comment: string; createdAt: string }[]; suggestions: { id: string; title: string; status: string }[] }

function csvEscape(v: unknown) { const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : `${v as string | number | boolean}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }

interface BusinessRow { address: string; businessName: string; openedAt: string; companyCheck: 'approved' | 'not_confirmed'; businessWallet: string }

/** Business accounts, apart from the people list: who opened one, its company check, and its wallet. */
function AdminBusinessList() {
  const [rows, setRows] = useState<BusinessRow[] | null>(null)
  const [approved, setApproved] = useState(0)
  const [err, setErr] = useState('')
  useEffect(() => {
    let on = true
    adminJson<{ accounts: BusinessRow[]; approved: number }>('/api/admin/business')
      .then(r => { if (!on) return; if (r.success) { setRows(r.accounts); setApproved(r.approved) } else setErr(r.error ?? 'Could not load business accounts') })
      .catch(() => { if (on) setErr('Could not reach the server.') })
    return () => { on = false }
  }, [])
  return (
    <div style={{ marginTop: 28 }}>
      <div style={{ fontSize: 17, fontWeight: 600, letterSpacing: '-0.02em' }}>Business accounts</div>
      <div style={{ fontSize: 12, color: 'var(--nan-text2)', marginBottom: 12 }}>{rows ? `${rows.length} opened · ${approved} company check approved` : 'Loading…'}</div>
      {err && <div style={{ ...card, color: '#EF4444', fontSize: 13 }}>{err}</div>}
      {rows && rows.length === 0 && <div style={{ ...card, textAlign: 'center', color: 'var(--nan-text2)', fontSize: 13 }}>No business accounts yet.</div>}
      {rows && rows.length > 0 && (
        <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
          {rows.slice(0, 200).map((b, i) => (
            <div key={b.address} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 10, padding: '12px 16px', borderTop: i ? `1px solid ${B}` : 'none' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.businessName || 'Name not set'}</div>
                <div style={{ fontSize: 11, color: 'var(--nan-text3)', fontFamily: 'var(--nan-mono)' }}>owner {short(b.address)}{b.businessWallet ? ` · wallet ${short(b.businessWallet)}` : ' · no wallet'}</div>
              </div>
              <div style={{ textAlign: 'right', fontSize: 12 }}>
                <div style={{ fontWeight: 600, color: b.companyCheck === 'approved' ? '#10B981' : '#F59E0B' }}>{b.companyCheck === 'approved' ? 'Check approved' : 'Check not confirmed'}</div>
                <div style={{ color: 'var(--nan-text3)' }}>{b.openedAt ? when(b.openedAt) : ''}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function AdminUsersPanel() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<'lastSeen' | 'volume' | 'txCount' | 'firstSeen'>('lastSeen')
  const [sel, setSel] = useState<Detail | null>(null)
  const [selLoading, setSelLoading] = useState(false)
  const [counts, setCounts] = useState<UserCounts | null>(null)
  const [filter, setFilter] = useState<UserFilter>('all')
  const [login, setLogin] = useState<'all' | 'wallet' | 'email' | 'passkey'>('all')
  const [role, setRole] = useState<'all' | 'owner' | 'business' | 'personal'>('all')
  const [syncing, setSyncing] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    try {
      const r = await adminJson<{ users: UserRow[]; counts?: UserCounts }>('/api/admin/users')
      if (r.success) { setUsers(r.users); setCounts(r.counts ?? null) } else setErr(r.error ?? 'Could not load users')
    } catch { setErr('Could not reach the server.') }
    setLoading(false)
  }, [])
  // eslint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load() }, [load])

  /** Asks the payment partner about everyone not yet shown as verified, 30 at a time, then reloads the list. */
  const sync = async () => {
    setSyncing('Checking with the partner…'); setErr('')
    try {
      let checked = 0, found = 0
      for (let round = 0; round < 12; round++) {
        const r = await adminJson<{ checked: number; updated: number; remaining: number; unreachable: number }>('/api/admin/users/sync', { method: 'POST' })
        if (!r.success) { setErr(r.error ?? 'Could not check with the partner'); break }
        checked += r.checked; found += r.updated
        setSyncing(`Checked ${checked}, found ${found} with a check${r.remaining > 0 ? '…' : ''}`)
        if (r.remaining <= 0 || r.checked === 0) break
      }
      await load()
      setSyncing(`Done. Checked ${checked} people, ${found} have a verification status.`)
    } catch { setErr('Could not check with the partner.'); setSyncing('') }
  }

  const open = async (key: string) => {
    setSelLoading(true)
    try {
      const r = await adminJson<Detail>(`/api/admin/users/${encodeURIComponent(key)}`)
      if (r.success) setSel(r)
    } catch { /* ignore */ }
    setSelLoading(false)
  }

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    return users
      .filter(u => login === 'all' || u.loginType === login)
      .filter(u => role === 'all' || typeOf(u) === role)
      .filter(u => filter === 'all' || (filter === 'noemail' ? !u.email : (u.verification ?? 'none') === filter))
      .filter(u => !t || [u.email, u.phone, u.fullName, u.key, u.mainWallet, u.circleWallet, u.agentWallet].some(v => (v ?? '').toLowerCase().includes(t)))
      .sort((a, b) => sort === 'volume' ? b.volume - a.volume : sort === 'txCount' ? b.txCount - a.txCount
        : new Date(b[sort]).getTime() - new Date(a[sort]).getTime())
  }, [users, q, sort, filter, login, role])

  const exportCsv = () => {
    const head = ['email', 'phone', 'fullName', 'accountType', 'businessName', 'verification', 'key', 'loginType', 'mainWallet', 'circleWallet', 'agentWallet', 'firstSeen', 'lastSeen', 'sessions', 'txCount', 'volume']
    const csv = [head.join(','), ...rows.map(u => head.map(h => csvEscape((u as unknown as Record<string, unknown>)[h])).join(','))].join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `nan-users-${new Date().toISOString().slice(0, 10)}.csv`
    a.click(); URL.revokeObjectURL(a.href)
  }

  if (sel) {
    const u = sel.user
    const picked = users.find(x => x.key === u.key)
    return (
      <div>
        <button style={{ ...btn, marginBottom: 14 }} onClick={() => setSel(null)}>← All users</button>
        <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 2 }}>{u.email || short(u.key)}</div>
        <div style={{ marginBottom: 6 }}><Tag color={TYPE_COLOR[typeOf(picked ?? {})]}>{TYPE_LABEL[typeOf(picked ?? {})]}</Tag><Tag color="#1259F5"><LoginIcon t={u.loginType} /> {loginName(u.loginType)}</Tag></div>
        <div style={{ fontSize: 12, color: 'var(--nan-text2)', marginBottom: 16 }}>Joined {when(u.firstSeen)} · last seen {when(u.lastSeen)}</div>
        <Grid cols={140}>
          <Stat title="Volume" value={usd(u.volume)} />
          <Stat title="Transactions" value={String(u.txCount)} />
          <Stat title="Sessions" value={String(u.sessions)} />
          <Stat title="Tickets" value={String(sel.tickets.length)} />
        </Grid>
        <H>Contact and verification</H>
        <div style={{ ...card, marginBottom: 20, fontSize: 13, lineHeight: 2 }}>
          {([['Role', `${TYPE_LABEL[typeOf(picked ?? {})]}${picked?.businessName ? ` · ${picked.businessName}` : ''}`], ['Sign-in', loginName(u.loginType)], ['Name', picked?.fullName || '-'], ['Email', picked?.email || '-'], ['Phone', picked?.phone || '-']] as const).map(([n, v]) => (
            <div key={n}><span style={{ color: 'var(--nan-text3)', display: 'inline-block', width: 64 }}>{n}</span>{v}</div>
          ))}
          <div><span style={{ color: 'var(--nan-text3)', display: 'inline-block', width: 64 }}>Identity</span><b style={{ color: VERIFY_COLOR[picked?.verification ?? 'none'] }}>{VERIFY_LABEL[picked?.verification ?? 'none']}</b></div>
        </div>
        <H>Wallets</H>
        <div style={{ ...card, marginBottom: 20, fontSize: 12, lineHeight: 2, fontFamily: 'var(--nan-mono)', wordBreak: 'break-all' }}>
          {[['Main', u.mainWallet], ['Circle', u.circleWallet], ['Agent', u.agentWallet]].map(([n, a]) => (
            <div key={n}><span style={{ fontFamily: SANS, color: 'var(--nan-text3)', display: 'inline-block', width: 56 }}>{n}</span>{a || '-'}</div>
          ))}
        </div>
        <H>Recent transactions</H>
        <div style={{ ...card, padding: 0, overflow: 'hidden', marginBottom: 20 }}>
          {sel.transactions.length === 0 ? <div style={{ padding: 16, fontSize: 12, color: 'var(--nan-text2)' }}>No recent transactions in the ledger</div> : sel.transactions.map((t, i) => (
            <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 16px', borderTop: i ? `1px solid ${B}` : 'none', fontSize: 12 }}>
              <span style={{ textTransform: 'capitalize' }}>{t.type.replace('_', ' ')} · <span style={{ color: 'var(--nan-text3)' }}>{t.description}</span></span>
              <span><b>{usd(t.amount)}</b> <span style={{ color: 'var(--nan-text3)' }}>{when(t.timestamp)}</span></span>
            </div>
          ))}
        </div>
        {sel.tickets.length > 0 && <><H>Support tickets</H>
          <div style={{ ...card, marginBottom: 20, fontSize: 12 }}>{sel.tickets.map(t => <div key={t.id} style={{ padding: '4px 0' }}>{t.id} · {t.subject} <b>({t.status})</b></div>)}</div></>}
        {sel.feedback.length > 0 && <><H>Feedback</H>
          <div style={{ ...card, marginBottom: 20, fontSize: 12 }}>{sel.feedback.map(f => <div key={f.id} style={{ padding: '4px 0' }}>{'★'.repeat(f.rating)} {f.comment}</div>)}</div></>}
        {sel.suggestions.length > 0 && <><H>Suggestions</H>
          <div style={{ ...card, fontSize: 12 }}>{sel.suggestions.map(s => <div key={s.id} style={{ padding: '4px 0' }}>{s.title} <b>({s.status})</b></div>)}</div></>}
      </div>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em' }}>Users &amp; Wallets</div>
          <div style={{ fontSize: 12, color: 'var(--nan-text2)' }}>{users.length} registered · showing {rows.length}</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button style={btn} onClick={exportCsv} disabled={!rows.length}>Export CSV</button>
          <button style={btn} onClick={() => void sync()} disabled={!!syncing && syncing.endsWith('…')}>Sync verification</button>
          <button style={btn} onClick={() => void load()}>Refresh</button>
        </div>
      </div>
      {syncing && <div role="status" style={{ ...card, marginBottom: 12, padding: '10px 14px', fontSize: 12, color: 'var(--nan-text2)' }}>{syncing}</div>}
      {counts && (
        <div style={{ marginBottom: 12 }}>
          <Grid cols={120}>
            <Stat title="Total users" value={String(counts.total)} />
            <Stat title="Verified" value={String(counts.verified)} accent="#10B981" />
            <Stat title="Waiting for check" value={String(counts.waiting)} accent="#F59E0B" />
            <Stat title="Not verified yet" value={String(counts.notVerified)} sub={counts.rejected ? `${counts.rejected} rejected` : undefined} />
            <Stat title="With email" value={String(counts.withEmail)} sub={`${counts.withoutEmail} without`} />
            <Stat title="With phone" value={String(counts.withPhone)} />
            {counts.byType && <Stat title="Personal" value={String(counts.byType.personal)} />}
            {counts.byType && <Stat title="Business" value={String(counts.byType.business)} accent="#1259F5" />}
            {counts.byType && <Stat title="Owner" value={String(counts.byType.owner)} accent="#7C3AED" />}
          </Grid>
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginRight: 2 }}>Account type</span>
        {([['all', 'Everyone'], ['personal', 'Personal'], ['business', 'Business'], ['owner', 'Owner']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setRole(id)} style={{ ...btn, background: role === id ? 'var(--nan-blue)' : S, color: role === id ? '#fff' : 'var(--nan-text2)', borderColor: role === id ? 'var(--nan-blue)' : B }}>{label}</button>
        ))}
      </div>
      {/* How each person signs in: with a wallet, an email, or a passkey. */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--nan-text3)', textTransform: 'uppercase', letterSpacing: '0.07em', marginRight: 2 }}>Signs in with</span>
        {([['all', 'Everyone'], ['wallet', 'Wallet'], ['email', 'Email'], ['passkey', 'Passkey']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setLogin(id)} style={{ ...btn, background: login === id ? 'var(--nan-blue)' : S, color: login === id ? '#fff' : 'var(--nan-text2)', borderColor: login === id ? 'var(--nan-blue)' : B }}>{label} {id === 'all' ? users.length : users.filter(u => u.loginType === id).length}</button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        {([['all', 'All'], ['pending', 'Waiting'], ['verified', 'Verified'], ['none', 'Not verified'], ['rejected', 'Rejected'], ['noemail', 'No email']] as const).map(([id, label]) => (
          <button key={id} onClick={() => setFilter(id)} style={{ ...btn, background: filter === id ? 'var(--nan-blue)' : S, color: filter === id ? '#fff' : 'var(--nan-text2)', borderColor: filter === id ? 'var(--nan-blue)' : B }}>{label}</button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search email, phone, name or wallet…"
          style={{ flex: 1, minWidth: 180, padding: '9px 12px', borderRadius: 9, background: S, border: `1px solid ${B}`, color: 'var(--nan-text)', fontSize: 13, fontFamily: SANS, outline: 'none' }} />
        <select value={sort} onChange={e => setSort(e.target.value as typeof sort)}
          style={{ padding: '9px 10px', borderRadius: 9, background: S, border: `1px solid ${B}`, color: 'var(--nan-text)', fontSize: 12, fontFamily: SANS }}>
          <option value="lastSeen">Last active</option><option value="firstSeen">Newest</option>
          <option value="volume">Volume</option><option value="txCount">Transactions</option>
        </select>
      </div>
      {err && <div style={{ ...card, color: '#EF4444', fontSize: 13, marginBottom: 12 }}>{err}</div>}
      {loading ? <div style={{ textAlign: 'center', padding: 40, color: 'var(--nan-text2)', fontSize: 13 }}>Loading…</div>
        : rows.length === 0 ? <div style={{ ...card, textAlign: 'center', padding: '40px 20px', color: 'var(--nan-text2)', fontSize: 13 }}>
          {users.length ? 'No users match.' : 'No users yet.'}</div>
        : (
          <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
            {rows.slice(0, 300).map((u, i) => (
              <div key={u.key} onClick={() => void open(u.key)} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 10, padding: '12px 16px', borderTop: i ? `1px solid ${B}` : 'none', cursor: 'pointer', opacity: selLoading ? 0.6 : 1 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.email || short(u.key)}{u.fullName ? <span style={{ fontWeight: 500, color: 'var(--nan-text2)' }}> · {u.fullName}</span> : null}</div>
                  <div style={{ margin: '3px 0 2px' }}>
                    <Tag color={TYPE_COLOR[typeOf(u)]}>{TYPE_LABEL[typeOf(u)]}</Tag>
                    <Tag color="#1259F5"><LoginIcon t={u.loginType} /> {loginName(u.loginType)}</Tag>
                    {u.businessName ? <span style={{ fontSize: 11, color: 'var(--nan-text2)' }}>{u.businessName}</span> : null}
                  </div>
                  {u.phone ? <div style={{ fontSize: 11, color: 'var(--nan-text2)' }}>{u.phone}</div> : null}
                  <div style={{ fontSize: 11, color: 'var(--nan-text3)', fontFamily: 'var(--nan-mono)' }}>
                    {short(u.mainWallet || u.circleWallet)}{u.agentWallet ? ` · agent ${short(u.agentWallet)}` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right', fontSize: 12 }}>
                  <div style={{ fontWeight: 600 }}>{usd(u.volume)} <span style={{ color: 'var(--nan-text3)', fontWeight: 500 }}>· {u.txCount} tx</span></div>
                  <div style={{ color: 'var(--nan-text3)' }}><b style={{ textTransform: 'capitalize', color: 'var(--nan-blue)' }}>{u.loginType === 'unknown' ? 'Other' : u.loginType}</b> · {when(u.lastSeen)}</div>
                  <div style={{ fontWeight: 600, color: VERIFY_COLOR[u.verification ?? 'none'] }}>{VERIFY_LABEL[u.verification ?? 'none']}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      <AdminBusinessList />
    </div>
  )
}
