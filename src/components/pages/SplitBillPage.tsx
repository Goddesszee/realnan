/**
 * SplitBillPage - split a bill with friends: one pay link per person. A personal feature: the business account does not have it.
 * Split bills are kept per person (they carry the wallet that made them), so nothing here reads or shows business records.
 */
import { useState } from 'react'
import { useAccount } from 'wagmi'
import { ArrowRight, CheckCircle2, Delete, X } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore, type GroupPaymentRequest, type GroupPaymentSplit } from '../../store/appStore'
import { syncGprCreate } from '../../hooks/useBackendSync'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useGoBack } from '../../hooks/useGoBack'
import { NanDatePicker } from '../ui/NanSelect'
import { TokenLogo } from '../ui/TokenLogo'
import { RoundBack as NavBack } from '../ui/RoundBack'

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
  const [totalStr, setTotalStr] = useState('')
  const [draft, setDraft]       = useState('')
  const [people, setPeople]     = useState<{ id: string; name: string }[]>([])
  const [created, setCreated]   = useState<GroupPaymentRequest | null>(null)

  const total = parseFloat(totalStr) || 0
  // Everyone, including you, pays the same. You take what is left after rounding the others down to the cent.
  const count = people.length + 1
  const each = Math.floor((total / count) * 100) / 100
  const mine = Math.max(0, Math.round((total - each * people.length) * 100) / 100)

  const addPerson = () => {
    const name = draft.trim()
    if (!name) return
    setPeople(list => [...list, { id: `${Date.now()}`, name }])
    setDraft('')
  }
  const removePerson = (id: string) => setPeople(list => list.filter(x => x.id !== id))
  const press = (k: string) => {
    const v = totalStr
    if (k === 'back') return setTotalStr(v.slice(0, -1))
    if (k === '.') return v.includes('.') ? undefined : setTotalStr(v === '' ? '0.' : `${v}.`)
    if ((v.split('.')[1]?.length ?? 0) >= 2 || v.replace('.', '').length >= 10) return
    setTotalStr(v === '0' ? k : `${v}${k}`)
  }
  const shortName = (n: string) => (/^0x[0-9a-fA-F]{20,}$/.test(n) ? `${n.slice(0, 6)}…${n.slice(-4)}` : n)

  const buildPayLink = (sp: { id: string; amount: string }, token: string) =>
    `${window.location.origin}?split=${token}&to=${encodeURIComponent(walletAddress)}&amount=${sp.amount}&note=${encodeURIComponent(title)}`

  const handleCreate = () => {
    if (!(total > 0)) { toast.error('Enter the total'); return }
    if (people.length < 1) { toast.error('Add at least one person'); return }
    const g = addGroupPaymentRequest({
      title: title.trim() || 'Split bill', currency, dueDate,
      creatorAddress: walletAddress,
      splits: people.map(sp => ({
        id: sp.id, name: sp.name, email: undefined,
        amount: each, status: 'pending' as GroupPaymentSplit['status'],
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

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']
  const [int, dec] = totalStr.split('.')
  const shown = `${(int || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${totalStr.includes('.') ? '.' : ''}${dec ?? ''}`
  const big = shown.length <= 5 ? 64 : shown.length <= 8 ? 52 : shown.length <= 11 ? 40 : 32
  const ready = total > 0 && people.length >= 1
  const label = !(total > 0) ? 'Enter the total' : people.length < 1 ? 'Add a person' : 'Create split bill'
  const row = (key: string, name: string, amount: number, onRemove?: () => void) => (
    <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 50 }}>
      <span aria-hidden style={{ width: 38, height: 38, borderRadius: 19, background: 'var(--nan-blue-dim)', color: C.BLUE, fontWeight: 600, fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{(name[0] ?? '?').toUpperCase()}</span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 500, color: C.TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shortName(name)}</span>
      {onRemove && <button onClick={onRemove} aria-label={`Remove ${name}`} style={{ width: 32, height: 32, minHeight: 0, borderRadius: 16, background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 }}><X size={16} color={C.T3} /></button>}
      <span style={{ fontSize: 15, fontWeight: 600, color: C.TEXT, fontVariantNumeric: 'tabular-nums' }}>{amount.toFixed(2)}</span>
    </div>
  )

  return (
    <div style={{ position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 'var(--nan-nav-h, 0px)', zIndex: 1000, background: 'var(--nan-bg, #fff)', color: C.TEXT, fontFamily: F, display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 'max(0px, calc(env(safe-area-inset-top, 0px) - 20px))' }}>
      <style>{`.nan-split-key:active { background: var(--nan-surface2); } .nan-split input::placeholder { color: var(--nan-text3); }`}</style>
      <div className="nan-split" style={{ width: '100%', maxWidth: 480, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', boxSizing: 'border-box', padding: '0 16px 10px' }}>
        {/* Back, the title, and which coin the bill is in */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, height: 52, flexShrink: 0 }}>
          <NavBack onClick={onBack} />
          <div style={{ flex: 1, fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>Split bill</div>
          <button type="button" onClick={() => setCurrency(c => (c === 'USDC' ? 'EURC' : 'USDC'))} aria-label={`Coin: ${currency}. Tap to switch`}
            style={{ height: 36, minHeight: 0, padding: '0 12px 0 8px', borderRadius: 18, border: 'none', background: 'var(--nan-surface2)', color: C.TEXT, fontFamily: F, fontSize: 13.5, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <TokenLogo symbol={currency} size={20} />{currency}
          </button>
        </div>

        {/* The total, big, with what each person pays */}
        <div style={{ flexShrink: 0, textAlign: 'center', padding: '6px 0 12px' }}>
          <div aria-live="polite" style={{ fontSize: `min(${big}px, 9dvh)`, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums', color: totalStr ? C.TEXT : C.T3, overflowWrap: 'anywhere' }}>{totalStr ? shown : '0'}</div>
          <div style={{ fontSize: 13, color: C.T2, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{currency} total · {each.toFixed(2)} each</div>
        </div>

        {/* Add someone by Nαn name or wallet */}
        <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
          <div style={{ flex: 1, minWidth: 0, height: 48, display: 'flex', alignItems: 'center', padding: '0 14px', border: '1.5px solid var(--nan-bdr)', borderRadius: 16, background: 'var(--nan-bg, #fff)', boxSizing: 'border-box' }}>
            <input className="nan-bare-input" value={draft} onChange={e => setDraft(e.target.value.trim().slice(0, 100))} onKeyDown={e => { if (e.key === 'Enter') addPerson() }}
              placeholder="name.nan or wallet" aria-label="Add a person" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              style={{ width: '100%', height: 44, padding: 0, border: 'none', outline: 'none', background: 'transparent', boxShadow: 'none', color: C.TEXT, fontFamily: F, fontSize: 15 }} />
          </div>
          <button type="button" onClick={addPerson} disabled={!draft.trim()}
            style={{ height: 48, minHeight: 0, padding: '0 22px', borderRadius: 16, border: 'none', background: 'var(--nan-blue-dim)', color: C.BLUE, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: draft.trim() ? 'pointer' : 'default', opacity: draft.trim() ? 1 : 0.7 }}>Add</button>
        </div>

        {/* Who is in, and what each pays. The rest scrolls here, never the page. */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'none', padding: '10px 0' }}>
          {row('you', 'You', mine)}
          {people.map(x => row(x.id, x.name, each, () => removePerson(x.id)))}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 128px', gap: 10, marginTop: 12 }}>
            <input value={title} onChange={e => setTitle(e.target.value.slice(0, 60))} placeholder="What is it for? (optional)" aria-label="What is it for" style={{ ...fieldStyle, minHeight: 44, fontSize: 14 }} />
            <NanDatePicker value={dueDate} onChange={setDueDate} placeholder="Due date" />
          </div>
        </div>

        {/* A plain number pad, and the one button */}
        <div style={{ flex: '1.3 1 0', minHeight: 150, maxHeight: 300, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gridTemplateRows: 'repeat(4, minmax(0, 1fr))', margin: '2px 0 6px' }}>
          {keys.map(k => (
            <button key={k} type="button" className="nan-split-key" onClick={() => press(k)} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
              style={{ minHeight: 0, border: 'none', background: 'transparent', borderRadius: 16, color: C.TEXT, fontFamily: F, fontSize: 'clamp(24px, 4dvh, 31px)', fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', fontVariantNumeric: 'tabular-nums' }}>
              {k === 'back' ? <Delete size={28} strokeWidth={1.7} aria-hidden /> : k}
            </button>
          ))}
        </div>
        <button type="button" onClick={handleCreate} disabled={!ready}
          style={{ flexShrink: 0, width: '100%', height: 54, minHeight: 0, borderRadius: 20, border: 'none', background: ready ? C.BLUE : 'var(--nan-surface2)', color: ready ? '#fff' : C.T2, fontFamily: F, fontSize: 16, fontWeight: 600, cursor: ready ? 'pointer' : 'default' }}>
          {label}
        </button>
      </div>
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
