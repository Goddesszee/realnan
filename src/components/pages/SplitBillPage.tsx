/**
 * SplitBillPage - split a bill with friends: one pay link per person. A personal feature: the business account does not have it.
 * Split bills are kept per person (they carry the wallet that made them), so nothing here reads or shows business records.
 */
import { useState } from 'react'
import { useAccount } from 'wagmi'
import { CheckCircle2, ChevronLeft, Share2 } from 'lucide-react'
import { siWhatsapp } from 'simple-icons'
import { toast } from 'sonner'
import { useAppStore, type GroupPaymentRequest, type GroupPaymentSplit } from '../../store/appStore'
import { syncGprCreate } from '../../hooks/useBackendSync'
import { useGoBack } from '../../hooks/useGoBack'
import { shareLink, Brand } from '../../lib/share-sheet'
import { SplitBillFlow } from './SplitBillFlow'
import { shareOnWhatsApp } from '../../lib/whatsapp'
import { splitMessage, splitLeft } from '../../lib/pay-messages'

const F = "'DM Sans', -apple-system, sans-serif"

// ── Split Bill form ──────────────────────────────────────────────────────────
function SplitForm({ walletAddress, groupPaymentRequests: _gpr, addGroupPaymentRequest, onBack }: {
  walletAddress: string
  groupPaymentRequests: GroupPaymentRequest[]
  addGroupPaymentRequest: (g: Omit<GroupPaymentRequest, 'id' | 'createdAt' | 'refNumber' | 'status' | 'totalAmount'>) => GroupPaymentRequest
  onBack: () => void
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

  if (created) return (
    <div style={{ fontFamily: F, background: '#FFFFFF', margin: '-12px -16px -20px', minHeight: 'calc(100dvh - var(--nan-nav-h, 72px))', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', color: '#0A0F24' }}>
      <div style={{ flex: 1, padding: '8px 24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 52 }}>
          <button type="button" onClick={onBack} aria-label="Back" style={{ width: 44, height: 44, marginLeft: -12, padding: 0, border: 'none', background: 'none', color: '#0A0F24', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}><ChevronLeft size={26} strokeWidth={2.2} /></button>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.1 }}>Split created</h1>
        </div>
        <div role="status" style={{ marginTop: 4, borderRadius: 22, background: '#EDF4FF', padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <CheckCircle2 size={26} color="#15803D" aria-hidden style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{created.title}</div>
            <div style={{ fontSize: 13.5, color: '#525C74', marginTop: 1, fontVariantNumeric: 'tabular-nums' }}>{created.splits.length} {created.splits.length === 1 ? 'person' : 'people'} · {total.toFixed(2)} {currency}</div>
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          {created.splits.map(s2 => (
            <div key={s2.id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 62, borderBottom: '1px solid #E3E8F4' }}>
              <span aria-hidden="true" style={{ width: 42, height: 42, borderRadius: '50%', background: '#E8EFFD', color: '#1D4ED8', fontWeight: 700, fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{(s2.name[0] ?? '?').toUpperCase()}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s2.name}</div>
                <div style={{ fontSize: 13, color: '#525C74', fontVariantNumeric: 'tabular-nums' }}>{s2.amount.toFixed(2)} {currency}</div>
              </div>
              <button onClick={() => sendOne(s2)} aria-label={`Send ${s2.name} their link`}
                style={{ height: 40, padding: '0 14px', borderRadius: 20, background: '#EEF4FF', border: 'none', fontSize: 13.5, fontWeight: 700, color: '#2563EB', cursor: 'pointer', fontFamily: F, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Share2 size={14} aria-hidden /> Send
              </button>
              <button onClick={() => { void navigator.clipboard.writeText(buildPayLink({ id: s2.id, amount: String(s2.amount) }, s2.uniqueToken)).then(() => toast.success(`${s2.name}'s link copied`)).catch(() => toast.error('Could not copy the link')) }}
                style={{ height: 44, padding: '0 4px', background: 'none', border: 'none', fontSize: 13.5, fontWeight: 700, color: '#525C74', cursor: 'pointer', fontFamily: F }}>
                Copy
              </button>
            </div>
          ))}
        </div>
      </div>
      <div style={{ padding: '12px 24px calc(10px + env(safe-area-inset-bottom, 0px))' }}>
        <button onClick={sendGroup} style={{ width: '100%', height: 54, borderRadius: 27, background: '#2563EB', color: '#fff', border: 'none', fontSize: 17, fontWeight: 600, cursor: 'pointer', fontFamily: F, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <Brand icon={siWhatsapp} size={20} /> Send to group
        </button>
        <button onClick={copyAll} style={{ width: '100%', minHeight: 48, marginTop: 4, background: 'none', border: 'none', fontSize: 16, fontWeight: 700, color: '#2563EB', cursor: 'pointer', fontFamily: F }}>
          Copy all links
        </button>
      </div>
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
    />
  )
}
