/**
 * SplitBillPage - split a bill with friends: one pay link per person. A personal feature: the business account does not have it.
 * Split bills are kept per person (they carry the wallet that made them), so nothing here reads or shows business records.
 */
import { useState } from 'react'
import { useAccount } from 'wagmi'
import { ArrowRight, CheckCircle2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore, type GroupPaymentRequest, type GroupPaymentSplit } from '../../store/appStore'
import { syncGprCreate } from '../../hooks/useBackendSync'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { NanDatePicker } from '../ui/NanSelect'
import { TokenLogo } from '../ui/TokenLogo'

const F = "'DM Sans', -apple-system, sans-serif"

const cardLook = (dark: boolean, bdr: string): React.CSSProperties => ({
  border: dark ? `1px solid ${bdr}` : 'none',
  boxShadow: dark ? 'none' : '0 1px 2px rgba(16,24,40,0.05), 0 6px 20px rgba(16,24,40,0.04)',
  borderRadius: 20,
})
const fieldFill = (dark: boolean, surf2: string) => (dark ? surf2 : 'rgba(18,89,245,0.06)')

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
  const [splits, setSplits]     = useState([
    { id: '1', name: '', email: '', amount: '' },
    { id: '2', name: '', email: '', amount: '' },
  ])
  const [created, setCreated]   = useState<GroupPaymentRequest | null>(null)

  const addSplit    = () => setSplits(s => [...s, { id: Date.now().toString(), name: '', email: '', amount: '' }])
  const removeSplit = (id: string) => setSplits(s => s.filter(sp => sp.id !== id))
  const updateSplit = (id: string, patch: Partial<typeof splits[0]>) =>
    setSplits(s => s.map(sp => sp.id === id ? { ...sp, ...patch } : sp))

  const total = splits.reduce((s, sp) => s + (parseFloat(sp.amount) || 0), 0)

  const buildPayLink = (sp: { id: string; amount: string }, token: string) =>
    `${window.location.origin}?split=${token}&to=${encodeURIComponent(walletAddress)}&amount=${sp.amount}&note=${encodeURIComponent(title)}`

  const handleCreate = () => {
    if (!title.trim()) { toast.error('Add a title'); return }
    const valid = splits.filter(sp => sp.name.trim() && parseFloat(sp.amount) > 0)
    if (valid.length < 2) { toast.error('Add at least 2 people with amounts'); return }
    const g = addGroupPaymentRequest({
      title: title.trim(), currency, dueDate,
      creatorAddress: walletAddress,
      splits: valid.map(sp => ({
        id: sp.id, name: sp.name.trim(), email: sp.email.trim() || undefined,
        amount: parseFloat(sp.amount), status: 'pending' as GroupPaymentSplit['status'],
        uniqueToken: `${sp.id}-${Date.now()}`,
      })),
    })
    setCreated(g)
    void syncGprCreate(walletAddress, g)
    toast.success('Split bill created!')
  }

  const copyAll = () => {
    if (!created) return
    const text = created.splits.map(s => `${s.name}: ${buildPayLink({ id: s.id, amount: String(s.amount) }, s.uniqueToken)}`).join('\n')
    void navigator.clipboard.writeText(text).then(() => toast.success('All links copied')).catch(() => toast.error('Could not copy the links'))
  }

  const look = cardLook(C.DARK, C.BDR)
  const fill = fieldFill(C.DARK, C.SURF2)
  const fieldStyle: React.CSSProperties = { width: '100%', boxSizing: 'border-box', minHeight: 48, padding: '0 14px', border: '1px solid transparent', borderRadius: 14, fontFamily: F, fontSize: 15, color: C.TEXT, background: fill, outline: 'none' }
  const caption: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 500, color: C.T2, marginBottom: 8 }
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
            <button onClick={() => { void navigator.clipboard.writeText(buildPayLink({ id: s2.id, amount: String(s2.amount) }, s2.uniqueToken)).then(() => toast.success(`${s2.name}'s link copied`)).catch(() => toast.error('Could not copy the link')) }}
              style={{ height: 36, padding: '0 14px', borderRadius: 18, background: 'rgba(18,89,245,0.10)', border: 'none', fontSize: 13, fontWeight: 600, color: C.BLUE, cursor: 'pointer', fontFamily: F }}>
              Copy link
            </button>
          </div>
        ))}
      </div>
      <button onClick={copyAll} style={{ width: '100%', height: 52, borderRadius: 26, background: C.BLUE, color: '#fff', border: 'none', fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: F, boxShadow: '0 8px 20px rgba(18,89,245,0.28)' }}>
        Copy all links
      </button>
    </div>
  )

  return (
    <div style={{ fontFamily: F, paddingBottom: 16 }}>
      {header('Split bill')}

      <div style={{ background: C.SURF, ...look, padding: 18, marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <label htmlFor="split-title" style={caption}>What's it for?</label>
          <input id="split-title" value={title} onChange={e => setTitle(e.target.value)} placeholder="Dinner, trip, rent..." style={fieldStyle} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <span style={caption}>Currency</span>
            <div role="radiogroup" aria-label="Currency" style={{ display: 'flex', gap: 8 }}>
              {['USDC', 'EURC'].map(c => (
                <button key={c} type="button" role="radio" aria-checked={currency === c} onClick={() => setCurrency(c)}
                  style={{ flex: 1, minHeight: 48, borderRadius: 14, border: `1px solid ${currency === c ? C.BLUE : 'transparent'}`, background: currency === c ? 'rgba(18,89,245,0.10)' : fill, color: currency === c ? C.BLUE : C.TEXT, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <TokenLogo symbol={c} size={18} />{c}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span style={caption}>Due date</span>
            <NanDatePicker value={dueDate} onChange={setDueDate} placeholder="Optional" />
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '0 4px 10px' }}>
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: C.TEXT }}>People <span style={{ color: C.T3, fontWeight: 500 }}>{splits.length}</span></h2>
        <button onClick={addSplit} style={{ display: 'flex', alignItems: 'center', gap: 6, height: 36, padding: '0 14px', borderRadius: 18, background: 'rgba(18,89,245,0.10)', border: 'none', fontSize: 13.5, fontWeight: 600, color: C.BLUE, cursor: 'pointer', fontFamily: F }}>
          <Plus size={14} /> Add person
        </button>
      </div>
      {splits.map((sp, idx) => (
        <div key={sp.id} style={{ background: C.SURF, ...look, padding: 16, marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: C.T2 }}>Person {idx + 1}</span>
            {splits.length > 2 && <button onClick={() => removeSplit(sp.id)} aria-label={`Remove person ${idx + 1}`} style={{ width: 32, height: 32, borderRadius: 16, background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={16} color={C.T3} /></button>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 104px', gap: 10 }}>
            <input value={sp.name} onChange={e => updateSplit(sp.id, { name: e.target.value })} placeholder="Name" aria-label={`Name of person ${idx + 1}`} style={fieldStyle} />
            <input value={sp.amount} onChange={e => updateSplit(sp.id, { amount: e.target.value })} placeholder="0.00" type="number" inputMode="decimal" min="0" aria-label={`Amount for person ${idx + 1}`} style={{ ...fieldStyle, fontVariantNumeric: 'tabular-nums', fontWeight: 600 }} />
          </div>
        </div>
      ))}

      <div style={{ background: C.SURF, ...look, padding: '14px 18px', margin: '4px 0 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontSize: 14, color: C.T2 }}>Total</span>
        <span style={{ fontSize: 20, fontWeight: 600, color: C.TEXT, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }}>{total.toFixed(2)} <span style={{ fontSize: 13, fontWeight: 600, color: C.T2 }}>{currency}</span></span>
      </div>

      <button onClick={handleCreate} style={{ width: '100%', height: 52, borderRadius: 26, background: C.BLUE, color: '#fff', border: 'none', fontSize: 15, fontWeight: 600, cursor: 'pointer', fontFamily: F, boxShadow: '0 8px 20px rgba(18,89,245,0.28)' }}>
        Create split bill
      </button>
    </div>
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
