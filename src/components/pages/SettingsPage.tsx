import React from 'react'
import { Wallet, ExternalLink, ChevronRight, LogOut, Mail, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { useAppStore } from '../../store/appStore'
import { formatAddress } from '../../utils/format'
import { AccountSecurityCard } from '../AccountSecurityCard'
import { AppLockSetting } from '../AppLockSetting'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { useWorkspace } from '../../hooks/useWorkspace'
import { CONTACT_EMAIL, CONTACT_MAILTO, X_HANDLE, X_URL } from '../../lib/contact'

const MONO = "'JetBrains Mono', 'SF Mono', Menlo, monospace"
const F    = "'DM Sans', -apple-system, sans-serif"
const SURF = 'var(--nan-surface)'
const SURF2= 'var(--nan-surface2)'
const BDR  = 'var(--nan-bdr)'
const TEXT = 'var(--nan-text)'
const T2   = 'var(--nan-text2)'
const T3   = 'var(--nan-text3)'
const RED  = 'var(--nan-red)'

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize:11, fontWeight:600, color:T3, textTransform:'uppercase', letterSpacing:'0.07em', padding:'14px 2px 6px' }}>
      {children}
    </div>
  )
}

function CardBlock({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ background:SURF, border:`1px solid ${BDR}`, borderRadius:14, overflow:'hidden' }}>
      {children}
    </div>
  )
}

function RowItem({
  icon, label, sub, right, onClick, danger = false, noBorder = false,
}: {
  icon: React.ReactNode; label: string; sub?: string; right?: React.ReactNode;
  onClick?: () => void; danger?: boolean; noBorder?: boolean;
}) {
  return (
    <div
      onClick={onClick}
      style={{
        display:'flex', alignItems:'center', gap:12,
        padding:'10px 16px',
        borderBottom: noBorder ? 'none' : `1px solid ${BDR}`,
        cursor: onClick ? 'pointer' : 'default',
        transition: onClick ? 'background 0.12s' : 'none',
      }}
      onMouseEnter={e => { if (onClick) (e.currentTarget).style.background = 'var(--nan-surface2)' }}
      onMouseLeave={e => { if (onClick) (e.currentTarget).style.background = 'transparent' }}
    >
      <div style={{ width:32, height:32, borderRadius:8, background:danger?'rgba(239,68,68,0.10)':SURF2, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
        {React.cloneElement(icon as React.ReactElement, { size:16, color: danger ? RED : T2 })}
      </div>
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ fontSize:14, fontWeight:600, color: danger ? RED : TEXT }}>{label}</div>
        {sub && <div style={{ fontSize:12, color:T3, marginTop:1, fontFamily:MONO }}>{sub}</div>}
      </div>
      {right && <div style={{ flexShrink:0 }}>{right}</div>}
      {onClick && !right && <ChevronRight size={14} color={T3} />}
    </div>
  )
}

/** The security centre: the lock card first, then the account card (email, recovery, sign out). */
function SecurityCentre() {
  return (
    <>
      <SectionLabel>Security</SectionLabel>
      <AppLockSetting />
      <SectionLabel>Account</SectionLabel>
      <AccountSecurityCard />
    </>
  )
}

/**
 * Settings while the business workspace is open. It shows the business account only: the company, its Arc address and PIN.
 * Nothing here comes from the personal wallet, the sign-in methods or the agent wallet.
 */
function BusinessSettings() {
  const { proxAddr, bizArc } = useBusinessMode()
  const ws = useWorkspace(proxAddr)
  const copy = () => { if (bizArc) navigator.clipboard.writeText(bizArc).then(() => toast.success('Address copied'), () => toast.error('Could not copy')) }

  return (
    <div style={{ width: '100%', minHeight: '100%', fontFamily: F, paddingBottom: 16 }}>
      <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', color: TEXT, marginBottom: 2 }}>Business settings</h1>
      <p style={{ fontSize: 13, color: T3, marginBottom: 16 }}>{ws.info.businessName || 'Your business account'}</p>

      <SectionLabel>Business wallet</SectionLabel>
      <CardBlock>
        <RowItem icon={<Wallet />} label="Address (Arc)" sub={bizArc ? formatAddress(bizArc) : 'Not created yet. Create it from Accounts on Home.'} right={bizArc ? <Copy size={15} color={T2} /> : null} onClick={bizArc ? copy : undefined} noBorder />
      </CardBlock>

      <SectionLabel>Resources</SectionLabel>
      <CardBlock>
        <RowItem icon={<Mail />} label="Email Nαn" sub={CONTACT_EMAIL} onClick={() => { window.location.href = CONTACT_MAILTO }} noBorder />
      </CardBlock>
    </div>
  )
}

export function SettingsPage() {
  const { business } = useBusinessMode()
  return business ? <BusinessSettings /> : <PersonalSettings />
}

function PersonalSettings() {
  const { setOnboarding, setActiveView, auth } = useAppStore()

  const handleReset = () => {
    if (window.confirm('Reset onboarding? This will take you back to the welcome screen.')) {
      setOnboarding({ completed:false, step:0 }); setActiveView('landing')
    }
  }

  return (
    <div style={{ width: '100%', minHeight: '100%', fontFamily:F, paddingBottom: 12 }}>
      {auth?.uid && <SecurityCentre />}

      <SectionLabel>Help</SectionLabel>
      <CardBlock>
        <RowItem icon={<Mail />} label="Email Nαn" sub={CONTACT_EMAIL} onClick={() => { window.location.href = CONTACT_MAILTO }} />
        <RowItem icon={<ExternalLink />} label="Follow Nαn on X" sub={X_HANDLE} onClick={() => window.open(X_URL,'_blank','noopener')} />
        <RowItem icon={<LogOut />} label="Reset onboarding" onClick={handleReset} noBorder />
      </CardBlock>
    </div>
  )
}
