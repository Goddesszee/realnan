/**
 * SplitBillPage - split a bill with friends: one pay link per person. A personal feature: the business account does not have it.
 * Split bills are kept per person (they carry the wallet that made them), so nothing here reads or shows business records.
 */
import { useState } from 'react'
import { useAccount } from 'wagmi'
import { ArrowRight, CheckCircle2, MessageCircle, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore, type GroupPaymentRequest, type GroupPaymentSplit } from '../../store/appStore'
import { syncGprCreate } from '../../hooks/useBackendSync'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { shareLink } from '../../lib/share-sheet'
import { SplitBillFlow } from './SplitBillFlow'
import { shareOnWhatsApp } from '../../lib/whatsapp'
import { splitMessage, splitLeft } from '../../lib/pay-messages'

const F = "'DM Sans', -apple-system, sans-serif"

const cardLook = (dark: boolean, bdr: string): React.CSSProperties => ({
  border: dark ? `1px solid ${bdr}` : 'none',
  boxShadow: dark ? 'none' : '0 1px 2px rgba(16,24,40,0.05), 0 6px 20px rgba(16,24,40,0.04)',
  borderRadius: 20,
})

function RoundBack({ onClick, bg, border, color }: { onClick: () => void; bg: string; border: string; color: string }) {
  return (
    <button onClick={onClick} aria-label="Back" style={{ width: 40, height: 40, borderRadius: 20, background: bg, border, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, padding: 0 }}>
      <ArrowRight size={18} color={color} style={{ transform: 'rotate(180deg)' }} />
    </button>
  )
}

// ── Split Bill form ──────────────────────────────────────────────────────────
function SplitForm({ walletAddress, groupPaymentRequests: _gpr, addGroupPaymentRequest, onBack, C }: {
  walletAddress: string
  groupPaymentRequests: GroupPaymentRequest[]
  addGroupPaymentRequest: (g: Omit<GroupPaymentRequest, 'id' | 'createdAt' | 'refNumber' | 'status' | 'totalAmount'>) => GroupPaymentRequest
  onBack: () => void
  C: { SURF: string; SURF2: string; BDR: string; TEXT: string; T2: string; T3: string; BLUE: string; GREEN: string; RED: string; DARK: boolean }
}) {
  const [title, setTitle]       = useState('')
  const [currency, setCurrency] = useState('USDC')
  const [dueDate, setDueDate]   = useState('')
  const [totalStr, setTotalStr] = useState('')
  const [draft, setDraft]       = useState('')
  const [people, setPeople]     = useState<{ id: string; name: string }[]>([])
  const [created, setCreated]   = useState<GroupPaymentRequest | null>(null)
  const [mode, setMode]         = useState<'equal' | 'custom'>('equal')
  const [includeMe, setIncludeMe] = useState(true)
  const [custom, setCustom]     = useState<Record<string, string>>({})

  const total = parseFloat(totalStr) || 0
  // Equal: everyone pays the same, rounded down to the cent. You take what is left over; if you are not in, the first person does.
  const count = people.length + (includeMe ? 1 : 0)
  const each = count > 0 ? Math.floor((total / count) * 100) / 100 : 0
  const equalRest = Math.round((total - each * people.length) * 100) / 100
  const customOf = (id: string) => parseFloat(custom[id] ?? '') || 0
  const amountFor = (id: string, i: number): number => {
    if (mode === 'custom') return customOf(id)
    return includeMe || i > 0 ? each : Math.round((each + equalRest) * 100) / 100
  }
  // Custom: what is left of the total after the amounts typed for the others.
  const left = splitLeft(total, people.map(x => customOf(x.id)))
  const mine = !includeMe ? 0 : mode === 'custom' ? Math.max(0, left) : Math.max(0, equalRest)
  const customOk = mode !== 'custom' || (left >= 0 && (includeMe || Math.abs(left) < 0.005) && people.every(x => customOf(x.id) > 0))

  const addPerson = () => {
    const name = draft.trim()
    if (!name) return
    setPeople(list => [...list, { id: `${Date.now()}`, name }])
    setDraft('')
  }
  const removePerson = (id: string) => setPeople(list => list.filter(x => x.id !== id))
  const buildPayLink = (sp: { id: string; amount: string }, token: string) =>
    `${window.location.origin}?split=${token}&to=${encodeURIComponent(walletAddress)}&amount=${sp.amount}&note=${encodeURIComponent(title)}`

  const handleCreate = () => {
    if (!(total > 0)) { toast.error('Enter the total'); return }
    if (people.length < 1) { toast.error('Add at least one person'); return }
    if (!customOk) { toast.error(left < 0 ? 'The amounts add up to more than the total' : 'Give everyone an amount'); return }
    const g = addGroupPaymentRequest({
      title: title.trim() || 'Split bill', currency, dueDate,
      creatorAddress: walletAddress,
      splits: people.map((sp, i) => ({
        id: sp.id, name: sp.name, email: undefined,
        amount: amountFor(sp.id, i), status: 'pending' as GroupPaymentSplit['status'],
        uniqueToken: `${sp.id}-${Date.now()}`,
      })),
    })
    setCreated(g)
    void syncGprCreate(walletAddress, g)
    toast.success('Split bill created!')
  }

  const sendOne = (s2: GroupPaymentSplit) => {
    if (!created) return
    void shareLink({ title: created.title, text: `${splitMessage(created, s2)} Pay securely here:`, url: buildPayLink({ id: s2.id, amount: String(s2.amount) }, s2.uniqueToken) })
  }
  const sendGroup = () => {
    if (!created) return
    const lines = created.splits.map(s => `${s.name} (${s.amount.toFixed(2)} ${created.currency}): ${buildPayLink({ id: s.id, amount: String(s.amount) }, s.uniqueToken)}`).join('\n')
    shareOnWhatsApp(`${created.title}. Please pay your share:\n${lines}`)
  }

  const copyAll = () => {
    if (!created) return
    const text = created.splits.map(s => `${s.name}: ${buildPayLink({ id: s.id, amount: String(s.amount) }, s.uniqueToken)}`).join('\n')
    void navigator.clipboard.writeText(text).then(() => toast.success('All links copied')).catch(() => toast.error('Could not copy the links'))
  }

  const look = cardLook(C.DARK, C.BDR)
  const header = (text: string) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0 4px', marginBottom: 18 }}>
      <RoundBack onClick={onBack} bg={C.SURF} border={`1px solid ${C.BDR}`} color={C.TEXT} />
      <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, color: C.TEXT, letterSpacing: '-0.03em' }}>{text}</h1>
    </div>
  )

  if (created) return (
    <div style={{ fontFamily: F, paddingBottom: 16 }}>
      {header('Split created')}
      <div role="status" style={{ background: C.SURF, ...look, padding: 20, marginBottom: 14, textAlign: 'center' }}>
        <div aria-hidden="true" style={{ width: 52, height: 52, borderRadius: 26, margin: '0 auto 10px', background: C.DARK ? 'rgba(16,185,129,0.14)' : 'rgba(18,161,80,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <CheckCircle2 size={26} color={C.GREEN} />
        </div>
        <div style={{ fontSize: 17, fontWeight: 600, color: C.TEXT }}>{created.title}</div>
        <div style={{ fontSize: 13.5, color: C.T2, marginTop: 4 }}>{created.splits.length} people · {total.toFixed(2)} {currency}</div>
      </div>
      <div style={{ background: C.SURF, ...look, padding: '4px 16px', marginBottom: 16 }}>
        {created.splits.map((s2, i) => (
          <div key={s2.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 64, borderTop: i === 0 ? 'none' : `1px solid ${C.BDR}` }}>
            <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 19, background: 'rgba(18,89,245,0.10)', color: C.BLUE, fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{(s2.name[0] ?? '?').toUpperCase()}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: C.TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s2.name}</div>
              <div style={{ fontSize: 13, color: C.T2, fontVariantNumeric: 'tabular-nums' }}>{s2.amount.toFixed(2)} {currency}</div>
            </div>
            <button onClick={() => sendOne(s2)} aria-label={`Send ${s2.name} their link`}
              style={{ height: 44, padding: '0 14px', borderRadius: 22, background: 'rgba(18,89,245,0.10)', border: 'none', fontSize: 13, fontWeight: 600, color: C.BLUE, cursor: 'pointer', fontFamily: F, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Share2 size={14} aria-hidden /> Send
            </button>
            <button onClick={() => { void navigator.clipboard.writeText(buildPayLink({ id: s2.id, amount: String(s2.amount) }, s2.uniqueToken)).then(() => toast.success(`${s2.name}'s link copied`)).catch(() => toast.error('Could not copy the link')) }}
              style={{ height: 44, padding: '0 6px', background: 'none', border: 'none', fontSize: 12.5, fontWeight: 600, color: C.T2, cursor: 'pointer', fontFamily: F }}>
              Copy
            </button>
          </div>
        ))}
      </div>
      <button onClick={sendGroup} style={{ width: '100%', height: 52, borderRadius: 26, background: C.BLUE, color: '#fff', border: 'none', fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: F, boxShadow: '0 8px 20px rgba(18,89,245,0.28)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <MessageCircle size={17} aria-hidden /> Send to group
      </button>
      <button onClick={copyAll} style={{ width: '100%', height: 48, marginTop: 6, background: 'none', border: 'none', fontSize: 14, fontWeight: 600, color: C.T2, cursor: 'pointer', fontFamily: F }}>
        Copy all links
      </button>
    </div>
  )

  const ready = total > 0 && people.length >= 1 && customOk
  const hint = !(total > 0) ? 'Enter the total' : people.length < 1 ? 'Add a person' : !customOk ? (left < 0 ? 'Amounts are over the total' : includeMe ? 'Give everyone an amount' : `${left.toFixed(2)} left to give out`) : 'Create split bill'

  return (
    <SplitBillFlow title={title} setTitle={setTitle} currency={currency} setCurrency={setCurrency} dueDate={dueDate} setDueDate={setDueDate}
      totalStr={totalStr} setTotalStr={setTotalStr} total={total} draft={draft} setDraft={setDraft} people={people} addPerson={addPerson} removePerson={removePerson}
      mode={mode} setMode={setMode} includeMe={includeMe} setIncludeMe={setIncludeMe} custom={custom} setCustom={setCustom}
      amountFor={amountFor} mine={mine} left={left} ready={ready} hint={hint} onCreate={handleCreate} onBack={onBack} />
  )
}

export function SplitBillPage() {
  const C = useNanTheme()
  const goBack = useGoBack('split-bill')
  const { address: wagmiAddress } = useAccount()
  const { auth, groupPaymentRequests, addGroupPaymentRequest } = useAppStore()
  const walletAddress = wagmiAddress ?? auth?.circleWalletAddress ?? auth?.walletAddress ?? ''
  return (
    <SplitForm
      walletAddress={walletAddress}
      groupPaymentRequests={groupPaymentRequests}
      addGroupPaymentRequest={g => addGroupPaymentRequest(g)}
      onBack={goBack}
      C={{ SURF: C.surf, SURF2: C.surf2, BDR: C.bdr, TEXT: C.text, T2: C.t2, T3: C.t3, BLUE: C.blue, GREEN: C.green, RED: C.red, DARK: C.isDark }}
    />
  )
}
