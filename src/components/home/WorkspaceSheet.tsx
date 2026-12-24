/** Switch Workspace: one sheet to move the whole app between the personal wallet and the business account. */
import { useState, type ElementType } from 'react'
import { ArrowLeftRight, Briefcase, ChevronRight, Settings, User, X } from 'lucide-react'
import type { NanTheme } from '../../hooks/useNanTheme'
import type { AccountKind } from '../../lib/proxim-customer'
import type { WorkspaceInfo } from '../../hooks/useWorkspace'
import { MoveMoney } from '../cards/MoveMoney'
import { F } from './shared'

interface Props {
  C: NanTheme
  address: string
  /** The workspace that is open now. */
  kind: AccountKind
  info: WorkspaceInfo
  /** What the person is called, for the personal row. */
  personalName: string
  onSwitch: (k: AccountKind) => void
  /** The business account is not opened yet: go and open it. */
  onOpenBusiness: () => void
  onProfile: () => void
  /** Open with the move-money step already showing. */
  openMove?: boolean
  onClose: () => void
  /** Called after money moved between the accounts, so balances read again. */
  onMoved: () => void
}

function Row({ C, Icon, title, sub, tag, selected, active, onClick }: { C: NanTheme; Icon: ElementType; title: string; sub: string; tag: string; selected: boolean; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-pressed={selected} className="nan-home-hit"
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 20, textAlign: 'left', fontFamily: F, color: C.text, background: C.isDark ? C.surf : '#FFFFFF', border: `1.5px solid ${selected ? C.text : 'transparent'}`, boxShadow: selected ? 'none' : '0 1px 3px rgba(9,11,16,0.08)' }}>
      <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, flexShrink: 0, background: C.blueDim, color: C.blue, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon size={19} strokeWidth={1.9} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 500, letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        <span style={{ display: 'block', fontSize: 13, color: C.t2, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</span>
      </span>
      <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: active ? C.green : C.t2, flexShrink: 0 }}>{tag}</span>
    </button>
  )
}

export function WorkspaceSheet({ C, address, kind, info, personalName, onSwitch, onOpenBusiness, onProfile, openMove, onClose, onMoved }: Props) {
  const [picked, setPicked] = useState<AccountKind>(kind)
  const [moving, setMoving] = useState(openMove === true)
  const hasBusiness = info.hasBusiness === true
  const count = hasBusiness ? 2 : 1
  const target = picked
  const same = target === kind
  const checking = target === 'business' && info.hasBusiness === null
  const needsOpen = target === 'business' && info.hasBusiness === false
  const cta = same ? 'Close' : checking ? 'Checking…' : needsOpen ? 'Open business account' : `Switch to ${target === 'business' ? (info.businessName || 'Business') : 'Personal'}`

  const go = () => {
    if (same) { onClose(); return }
    if (checking) return
    if (needsOpen) { onOpenBusiness(); return }
    onSwitch(target); onClose()
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Switch workspace" onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 1300, background: 'rgba(4,10,40,0.5)', backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={e => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: '90dvh', overflowY: 'auto', boxSizing: 'border-box', background: C.isDark ? C.bg : '#F3F5F8', color: C.text, borderRadius: '28px 28px 0 0', padding: '10px 18px max(20px, env(safe-area-inset-bottom))', fontFamily: F, boxShadow: '0 -12px 40px rgba(3,10,48,0.35)' }}>
        <div aria-hidden style={{ width: 44, height: 5, borderRadius: 3, background: C.bdr2, margin: '0 auto 14px' }} />
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, paddingBottom: 14 }}>
          <span aria-hidden style={{ width: 44, height: 44, borderRadius: 14, flexShrink: 0, background: C.isDark ? C.surf : '#fff', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 3px rgba(9,11,16,0.08)' }}>{kind === 'business' ? <Briefcase size={20} /> : <User size={20} />}</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: C.blue }}>{count} workspace{count === 1 ? '' : 's'}</div>
            <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.2 }}>Switch workspace</div>
            <div style={{ fontSize: 13.5, color: C.t2, marginTop: 2, lineHeight: 1.4 }}>Your personal wallet and business account stay separate.</div>
          </div>
          <button onClick={onClose} aria-label="Close" className="nan-home-hit" style={{ width: 36, height: 36, minHeight: 0, padding: 0, borderRadius: 18, border: 'none', background: C.isDark ? C.surf2 : '#fff', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><X size={17} /></button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Row C={C} Icon={User} title="Personal" sub={personalName || 'Your own money, cards and payments'} tag={kind === 'personal' ? 'Active' : 'Switch'} selected={picked === 'personal'} active={kind === 'personal'} onClick={() => setPicked('personal')} />
          <Row C={C} Icon={Briefcase} title={hasBusiness ? (info.businessName || 'Business account') : 'Business account'} sub={hasBusiness ? 'Invoices, payroll, cards and treasury' : info.hasBusiness === null ? 'Checking…' : 'Not opened yet. Open it in a few steps.'} tag={kind === 'business' ? 'Active' : hasBusiness ? 'Switch' : 'Open'} selected={picked === 'business'} active={kind === 'business'} onClick={() => setPicked('business')} />
        </div>

        <button onClick={go} disabled={checking} className="nan-home-hit"
          style={{ opacity: checking ? 0.6 : 1, width: '100%', height: 54, marginTop: 18, borderRadius: 27, border: 'none', background: C.isDark ? '#F2F4F8' : '#0B0D12', color: C.isDark ? '#0B0D12' : '#fff', fontFamily: F, fontSize: 16, fontWeight: 500, boxShadow: '0 8px 20px rgba(9,11,16,0.2)' }}>
          {cta}
        </button>

        <div aria-hidden style={{ height: 1, background: C.bdr, margin: '18px 0 6px' }} />
        {hasBusiness && (
          <>
            <button onClick={() => setMoving(m => !m)} aria-expanded={moving} className="nan-home-hit" style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 4px', border: 'none', background: 'none', fontFamily: F, color: C.text, textAlign: 'left' }}>
              <ArrowLeftRight size={18} color={C.t2} /><span style={{ flex: 1, fontSize: 15 }}>Move money between accounts</span><ChevronRight size={17} color={C.t3} style={{ transform: moving ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />
            </button>
            {moving && (
              <div style={{ padding: '4px 4px 10px' }}>
                <div style={{ fontSize: 13, color: C.t2, marginBottom: 10 }}>{kind === 'business' ? 'From your business account to your personal account.' : 'From your personal account to your business account.'}</div>
                <MoveMoney address={address} kind={kind} onDone={onMoved} />
              </div>
            )}
          </>
        )}
        <button onClick={onProfile} className="nan-home-hit" style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 4px', border: 'none', background: 'none', fontFamily: F, color: C.text, textAlign: 'left' }}>
          <Settings size={18} color={C.t2} /><span style={{ flex: 1, fontSize: 15 }}>Profile and settings</span><ChevronRight size={17} color={C.t3} />
        </button>
      </div>
    </div>
  )
}
