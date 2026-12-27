import React, { useState } from 'react'
import { Wallet, Bot, Shield, HelpCircle, ExternalLink, ChevronRight, LogOut, Save, Mail, Briefcase, Copy, KeyRound, UserRound } from 'lucide-react'
import { useNanTheme } from '../../hooks/useNanTheme'
import { AddNameSheet } from '../home/AddNameSheet'
import { toast } from 'sonner'
import { useAccount } from 'wagmi'
import { ConnectKitButton } from 'connectkit'
import { useAppStore } from '../../store/appStore'
import { formatAddress } from '../../utils/format'
import { requireChain } from '@/onchain-facts'
import { Badge } from '../ui/Badge'
import { useDisplayCurrency, currencyFlag } from '../../lib/display-currency'
import { openCurrencyPicker } from '../../lib/currency-picker'
import { openLanguagePicker, currentLanguageLabel } from '../../lib/language-picker'
import { AccountSecurityCard } from '../AccountSecurityCard'
import { AppLockSetting } from '../AppLockSetting'
import { useBusinessMode } from '../../hooks/useBusinessMode'
import { useWorkspace } from '../../hooks/useWorkspace'
import { pinStatus } from '../../lib/proxim-customer'
import { ChangePinSheet } from '../cards/ChangePin'
import { Sheet } from '../cards/Sheet'
import { CONTACT_EMAIL, CONTACT_MAILTO, X_HANDLE, X_URL } from '../../lib/contact'

const ARC  = 5042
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
    <div style={{ fontSize:11, fontWeight:600, color:T3, textTransform:'uppercase', letterSpacing:'0.07em', padding:'20px 0 8px' }}>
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
        padding:'13px 16px',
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

/** One closed row. Account security and App lock stay hidden until the person taps it. */
function AccountAndSecurity() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <SectionLabel>Security</SectionLabel>
      <CardBlock>
        <div
          role="button" tabIndex={0} aria-expanded={open}
          onClick={() => setOpen(o => !o)}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => !o) } }}
          style={{ display:'flex', alignItems:'center', gap:12, padding:'13px 16px', cursor:'pointer' }}
        >
          <div style={{ width:32, height:32, borderRadius:8, background:SURF2, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <Shield size={16} color={T2} />
          </div>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ fontSize:14, fontWeight:600, color:TEXT }}>Account and security</div>
            <div style={{ fontSize:12, color:T3, marginTop:1 }}>Sign-in, recovery and app lock</div>
          </div>
          <ChevronRight size={14} color={T3} style={{ transform: open ? 'rotate(90deg)' : 'none', transition:'transform 0.15s' }} />
        </div>
      </CardBlock>
      {open && (
        <>
          <SectionLabel>Account security</SectionLabel>
          <AccountSecurityCard />
          <SectionLabel>App lock</SectionLabel>
          <AppLockSetting />
        </>
      )}
    </>
  )
}

/**
 * Settings while the business workspace is open. It shows the business account only: the company, its Arc address and PIN.
 * Nothing here comes from the personal wallet, the sign-in methods or the agent wallet.
 */
function BusinessSettings() {
  const { setActiveView } = useAppStore()
  const { proxAddr, bizArc } = useBusinessMode()
  const ws = useWorkspace(proxAddr)
  const ccy = useDisplayCurrency()
  const chain = requireChain(ARC)
  const [pinOpen, setPinOpen] = useState(false)
  const [hasPin, setHasPin] = useState<boolean | null>(null)
  const [pinErr, setPinErr] = useState('')

  const openPin = () => {
    setPinOpen(true); setPinErr(''); setHasPin(null)
    pinStatus(proxAddr).then(r => setHasPin(r.hasPin)).catch(() => setPinErr('Open the business account once to finish setting it up, then try again.'))
  }
  const copy = () => { if (bizArc) navigator.clipboard.writeText(bizArc).then(() => toast.success('Address copied'), () => toast.error('Could not copy')) }

  return (
    <div style={{ width: '100%', minHeight: '100%', fontFamily: F, paddingBottom: 16 }}>
      <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', color: TEXT, marginBottom: 2 }}>Business settings</h1>
      <p style={{ fontSize: 13, color: T3, marginBottom: 16 }}>{ws.info.businessName || 'Your business account'}</p>

      <SectionLabel>Business account</SectionLabel>
      <CardBlock>
        <RowItem icon={<Briefcase />} label="Company" sub={ws.info.businessName || 'Name not set yet'} />
        <RowItem icon={<Wallet />} label="Business wallet address (Arc)" sub={bizArc ? formatAddress(bizArc) : 'Not created yet. Create it from Accounts on Home.'} right={bizArc ? <Copy size={15} color={T2} /> : null} onClick={bizArc ? copy : undefined} />
        <RowItem icon={<Shield />} label="Network" sub={chain.name} right={<Badge variant={chain.isTestnet ? 'default' : 'success'} size="sm">{chain.isTestnet ? 'Testnet' : 'Mainnet'}</Badge>} />
        <RowItem icon={<Briefcase />} label="Company details and verification" sub="Company check, documents, bank accounts" onClick={() => setActiveView('business-account')} noBorder />
      </CardBlock>

      <SectionLabel>Security</SectionLabel>
      <CardBlock>
        <RowItem icon={<KeyRound />} label="Business PIN" sub="Approves every business payment" onClick={openPin} noBorder />
      </CardBlock>

      <SectionLabel>Display</SectionLabel>
      <CardBlock>
        <RowItem icon={<Wallet />} label="Show balance in" sub={ccy.code === 'USD' ? 'US dollars only' : `${currencyFlag(ccy.code)} ${ccy.code}`} onClick={() => openCurrencyPicker(ccy.list, ccy.code, ccy.setCode)} />
        <RowItem icon={<HelpCircle />} label="Language" sub={currentLanguageLabel()} onClick={openLanguagePicker} noBorder />
      </CardBlock>

      <SectionLabel>Workspace</SectionLabel>
      <CardBlock>
        <RowItem icon={<Wallet />} label="Switch to Personal" sub="Your own money, cards and settings" onClick={() => { ws.switchTo('personal'); setActiveView('home') }} noBorder />
      </CardBlock>

      <SectionLabel>Resources</SectionLabel>
      <CardBlock>
        <RowItem icon={<Mail />} label="Email Nαn" sub={CONTACT_EMAIL} onClick={() => { window.location.href = CONTACT_MAILTO }} noBorder />
      </CardBlock>

      {pinOpen && (
        <Sheet title={hasPin === false ? 'Set business PIN' : 'Change business PIN'} onClose={() => setPinOpen(false)} zIndex={1300}>
          {pinErr ? <div style={{ fontSize: 14, color: T2 }}>{pinErr}</div>
            : hasPin === null ? <div style={{ fontSize: 14, color: T2 }}>Loading…</div>
            : <ChangePinSheet address={proxAddr} hasPin={hasPin} onDone={() => { setHasPin(true); setPinOpen(false) }} />}
        </Sheet>
      )}
    </div>
  )
}

export function SettingsPage() {
  const { business } = useBusinessMode()
  return business ? <BusinessSettings /> : <PersonalSettings />
}

function PersonalSettings() {
  const { address: wagmiAddress, isConnected: wagmiConnected } = useAccount()
  const { agentPermissions, setAgentPermissions, setOnboarding, setActiveView, auth, mainWalletAddress, profile } = useAppStore()
  const C = useNanTheme()
  const [nameOpen, setNameOpen] = useState(false)
  // Email / Google / passkey users have a Circle wallet instead of a browser-wallet connection
  const nanWallet = auth?.circleWalletAddress || auth?.walletAddress || mainWalletAddress || ''
  const signedIn = Boolean(nanWallet || auth?.userToken || auth?.isPasskeyUser)
  const address = wagmiAddress ?? (nanWallet as `0x${string}` | '')
  const isConnected = wagmiConnected || signedIn
  const chain = requireChain(ARC)
  const [editingLimits, setEditingLimits] = useState(false)
  const [daily, setDaily] = useState(String(agentPermissions.dailyLimit))
  const [perTx, setPerTx] = useState(String(agentPermissions.perTxLimit))
  const [saved, setSaved] = useState(false)
  const ccy = useDisplayCurrency()

  const saveLimits = () => {
    setAgentPermissions({ dailyLimit:parseFloat(daily)||agentPermissions.dailyLimit, perTxLimit:parseFloat(perTx)||agentPermissions.perTxLimit })
    setEditingLimits(false); setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const handleReset = () => {
    if (window.confirm('Reset onboarding? This will take you back to the welcome screen.')) {
      setOnboarding({ completed:false, step:0 }); setActiveView('landing')
    }
  }

  return (
    <div style={{ width: '100%', minHeight: '100%', fontFamily:F, paddingBottom: 16 }}>
      <h1 style={{ fontSize:22, fontWeight: 600, letterSpacing:'-0.025em', color:TEXT, marginBottom:2 }}>Settings</h1>
      <p style={{ fontSize:13, color:T3, marginBottom:16 }}>Nαn · Arc · Circle USDC</p>

      {!isConnected && (
        <div style={{ background:SURF, border:`1px solid ${BDR}`, borderRadius:14, padding:'16px', marginTop:16 }}>
          <p style={{ fontSize:13, color:T2, marginBottom:12 }}>Connect a wallet to use Nαn.</p>
          <ConnectKitButton />
        </div>
      )}

      <SectionLabel>Profile</SectionLabel>
      <CardBlock>
        <RowItem icon={<UserRound />} label="Your name" sub={profile.displayName?.trim() || 'Not set yet'} onClick={() => setNameOpen(true)}
          right={<span style={{ fontSize:13, fontWeight: 600, color:'var(--nan-blue)' }}>{profile.displayName?.trim() ? 'Edit' : 'Add'}</span>} noBorder />
      </CardBlock>
      {nameOpen && <AddNameSheet C={C} onClose={() => setNameOpen(false)} />}

      <SectionLabel>Wallet</SectionLabel>
      <CardBlock>
        <RowItem
          icon={<Wallet />}
          label={wagmiConnected ? 'Connected wallet' : 'Nαn wallet'}
          sub={isConnected ? (address ? formatAddress(address) : (auth?.email ?? 'Signed in')) : 'Not connected'}
          right={isConnected ? <Badge variant="success" size="sm">{wagmiConnected ? 'Connected' : 'Signed in'}</Badge> : null}
        />
        <RowItem
          icon={<Shield />}
          label="Network"
          sub={chain.name}
          right={<Badge variant={chain.isTestnet ? 'default' : 'success'} size="sm">{chain.isTestnet ? 'Testnet' : 'Mainnet'}</Badge>}
          noBorder
        />
      </CardBlock>

      {auth?.uid && <AccountAndSecurity />}

      <SectionLabel>Display</SectionLabel>
      <CardBlock>
        <RowItem
          icon={<Wallet />}
          label="Show balance in"
          sub={ccy.code === 'USD' ? 'US dollars only' : (ccy.ready ? `Live rate${ccy.updatedAt ? ' · ' + ccy.updatedAt.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' }) : ''}` : 'Loading rate…')}
          onClick={() => openCurrencyPicker(ccy.list, ccy.code, ccy.setCode)}
          right={<span style={{ fontSize:13, fontWeight: 600, color:TEXT, padding:'6px 10px', border:`1px solid ${BDR}`, borderRadius:8, background:SURF2 }}>{ccy.code === 'USD' ? 'None' : `${currencyFlag(ccy.code)} ${ccy.code}`} ▾</span>}
        />
        <RowItem icon={<HelpCircle />} label="Language" sub="Translate Nαn into your language" onClick={openLanguagePicker}
          right={<span className="notranslate" translate="no" style={{ fontSize:13, fontWeight: 600, color:TEXT, padding:'6px 10px', border:`1px solid ${BDR}`, borderRadius:8, background:SURF2 }}>{currentLanguageLabel()} ▾</span>}
          noBorder
        />
      </CardBlock>

      <SectionLabel>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <span>Agent Limits</span>
          {!editingLimits ? (
            <button onClick={() => setEditingLimits(true)} style={{ fontSize:12, fontWeight:600, color:'var(--nan-blue)', background:'none', border:'none', cursor:'pointer', padding:'2px 6px', fontFamily:F }}>Edit</button>
          ) : (
            <button onClick={saveLimits} style={{ display:'flex', alignItems:'center', gap:4, fontSize:12, fontWeight:600, color:'var(--nan-blue)', background:'none', border:'none', cursor:'pointer', fontFamily:F }}>
              <Save size={12} /> Save
            </button>
          )}
        </div>
      </SectionLabel>
      <CardBlock>
        <RowItem
          icon={<Bot />}
          label="Daily spending limit"
          sub={editingLimits ? undefined : `${agentPermissions.dailyLimit} USDC/day`}
          right={editingLimits ? (
            <input type="number" value={daily} onChange={e => setDaily(e.target.value)}
              style={{ width:90, padding:'6px 10px', border:`1px solid rgba(18,89,245,0.22)`, borderRadius:8, fontSize:13, fontFamily:MONO, color:TEXT, background:SURF2, outline:'none', textAlign:'right' }}
              placeholder="USDC" />
          ) : undefined}
        />
        <RowItem
          icon={<Shield />}
          label="Per-transaction limit"
          sub={editingLimits ? undefined : `${agentPermissions.perTxLimit} USDC/tx`}
          right={editingLimits ? (
            <input type="number" value={perTx} onChange={e => setPerTx(e.target.value)}
              style={{ width:90, padding:'6px 10px', border:`1px solid rgba(18,89,245,0.22)`, borderRadius:8, fontSize:13, fontFamily:MONO, color:TEXT, background:SURF2, outline:'none', textAlign:'right' }}
              placeholder="USDC" />
          ) : undefined}
          noBorder
        />
        {saved && (
          <div style={{ padding:'10px 16px', background:'rgba(16,185,129,0.08)', borderTop:`1px solid rgba(16,185,129,0.15)`, fontSize:12, fontWeight:600, color:'#10B981', textAlign:'center' }}>
            ✓ Limits saved
          </div>
        )}
      </CardBlock>

      <SectionLabel>Resources</SectionLabel>
      <CardBlock>
        <RowItem icon={<HelpCircle />} label="Arc documentation" sub="docs.arc.io" onClick={() => window.open('https://docs.arc.io','_blank')} />
        <RowItem icon={<ExternalLink />} label="Arc explorer" sub={chain.explorerBase} onClick={() => window.open(chain.explorerBase,'_blank')} />
        <RowItem icon={<Mail />} label="Email Nαn" sub={CONTACT_EMAIL} onClick={() => { window.location.href = CONTACT_MAILTO }} />
        <RowItem icon={<ExternalLink />} label="Follow Nαn on X" sub={X_HANDLE} onClick={() => window.open(X_URL,'_blank','noopener')} noBorder />
      </CardBlock>

      <SectionLabel>Account</SectionLabel>
      <CardBlock>
        <RowItem icon={<LogOut />} label="Reset onboarding" onClick={handleReset} noBorder />
      </CardBlock>
    </div>
  )
}
