/**
 * MorePage — full-screen mobile "More" menu.
 * Replaces the slide-over drawer. Renders all secondary nav sections
 * as clean, tappable rows inside the normal page scroll area.
 */
import { useEffect, useState } from 'react'
import { ChevronRight, AtSign, Shield } from 'lucide-react'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useAppStore } from '../../store/appStore'
import { useAccount } from 'wagmi'
import { MOBILE_DRAWER_SECTIONS } from '../layout/AppShell'
import { NanLogo } from '../NanLogo'

const F = "'Inter', -apple-system, sans-serif"
const ADMIN_ADDRESS = (import.meta.env.VITE_ADMIN_ADDRESS as string ?? '').toLowerCase()

// Blinking dot indicator
function BlinkDot() {
  const [on, setOn] = useState(true)
  useEffect(() => {
    const t = setInterval(() => setOn(v => !v), 600)
    return () => clearInterval(t)
  }, [])
  return (
    <span style={{
      display: 'inline-block', width: 7, height: 7, borderRadius: '50%',
      background: '#F59E0B', marginRight: 5, flexShrink: 0,
      opacity: on ? 1 : 0.15, transition: 'opacity 0.2s',
      verticalAlign: 'middle',
    }} />
  )
}

export function MorePage() {
  const C = useNanTheme()
  const { setActiveView, nanHandle, auth, profile } = useAppStore()
  const { address: wagmiAddress } = useAccount()

  const go = (id: string) => setActiveView(id)
  const hasName = Boolean(nanHandle)

  // Show Admin row only when VITE_ADMIN_ADDRESS is set AND the connected wallet matches it
  const walletAddr = (wagmiAddress ?? auth?.walletAddress ?? auth?.circleWalletAddress ?? '').toLowerCase()
  const isAdmin = ADMIN_ADDRESS !== '' && !!walletAddr && walletAddr === ADMIN_ADDRESS

  return (
    <div style={{ fontFamily: F, paddingBottom: 24 }}>

      {/* ── Profile: always the first item ── */}
      <button
        onClick={() => go('profile')}
        aria-label="Open profile"
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0', marginBottom: 4,
          background: 'none', border: 'none', cursor: 'pointer', fontFamily: F, textAlign: 'left',
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        <span style={{
          width: 44, height: 44, borderRadius: 22, flexShrink: 0, overflow: 'hidden', background: C.surf2, color: C.text,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, fontWeight: 700,
        }}>
          {profile.avatarUrl
            ? <img src={profile.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : (profile.displayName?.trim() || auth?.email || nanHandle || 'N').replace(/^@/, '').charAt(0).toUpperCase()}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 16, fontWeight: 700, color: C.text, letterSpacing: '-0.01em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {profile.displayName?.trim() || (auth?.email && auth.email.includes('@') ? auth.email : '') || (nanHandle ? `@${nanHandle.replace(/^@/, '')}` : 'Your profile')}
          </span>
          <span style={{ display: 'block', fontSize: 13, color: C.t2, marginTop: 1 }}>View profile</span>
        </span>
        <ChevronRight size={16} color={C.t3} style={{ flexShrink: 0 }} />
      </button>

      {/* ── NAN name row ── */}
      <button
        onClick={() => go(hasName ? 'profile' : 'nan-name')}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 12,
          padding: '14px 0 14px', background: 'none', border: 'none',
          borderBottom: `1px solid ${C.bdr}`, cursor: 'pointer',
          fontFamily: F, textAlign: 'left', marginBottom: 8,
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}>
          <NanLogo height={44} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          {hasName ? (
            /* Has NAN name — show it prominently */
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <AtSign size={14} color={C.blue} strokeWidth={2.5} />
              <span style={{ fontSize: 16, fontWeight: 700, color: C.blue, letterSpacing: '-0.01em' }}>{nanHandle}</span>
            </div>
          ) : (
            /* No NAN name — blinking CTA */
            <div>
              <div style={{ display: 'flex', alignItems: 'center', fontSize: 15, fontWeight: 700, color: '#F59E0B' }}>
                <BlinkDot />
                Get your NAN name
              </div>
              <div style={{ fontSize: 11, color: C.t3, marginTop: 2 }}>Tap to claim your @name</div>
            </div>
          )}
        </div>
        <ChevronRight size={16} color={hasName ? C.t3 : '#F59E0B'} style={{ flexShrink: 0 }} />
      </button>

      {/* ── Sections ── */}
      {MOBILE_DRAWER_SECTIONS.map((section, si) => (
        <div key={section.title} style={{ marginTop: si === 0 ? 0 : 16 }}>
          {/* Section label */}
          <div style={{
            fontSize: 11, fontWeight: 600, color: C.t3,
            textTransform: 'uppercase', letterSpacing: '0.07em',
            marginBottom: 4,
          }}>{section.title}</div>

          {/* Item rows */}
          <div style={{
            background: C.surf, border: `1px solid ${C.bdr}`,
            borderRadius: 14, overflow: 'hidden',
          }}>
            {section.items.map(({ id, label, Icon, desc }, idx) => {
              const isLast = idx === section.items.length - 1
              return (
                <button
                  key={id}
                  onClick={() => go(id)}
                  style={{
                    width: '100%', display: 'flex', alignItems: 'center', gap: 12,
                    padding: '12px 14px',
                    background: 'none', border: 'none', cursor: 'pointer',
                    fontFamily: F, textAlign: 'left',
                    borderBottom: isLast ? 'none' : `1px solid ${C.bdr}`,
                    WebkitTapHighlightColor: 'transparent',
                    boxSizing: 'border-box',
                  }}
                >
                  {/* Icon */}
                  <div style={{
                    width: 32, height: 32, borderRadius: 9, flexShrink: 0,
                    background: C.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Icon size={15} color={C.t2} strokeWidth={1.8} />
                  </div>
                  {/* Label + desc */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 500, color: C.text, lineHeight: 1.3 }}>{label}</div>
                    {desc && <div style={{ fontSize: 11, color: C.t3, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{desc}</div>}
                  </div>
                  <ChevronRight size={14} color={C.t3} style={{ flexShrink: 0 }} />
                </button>
              )
            })}
          </div>
        </div>
      ))}

      {/* ── Admin row — visible to admin only ── */}
      {isAdmin && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: C.t3, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 }}>Admin</div>
          <div style={{ background: C.surf, border: `1px solid ${C.bdr}`, borderRadius: 14, overflow: 'hidden' }}>
            <button
              onClick={() => go('admin')}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 12,
                padding: '12px 14px', background: 'none', border: 'none', cursor: 'pointer',
                fontFamily: F, textAlign: 'left', WebkitTapHighlightColor: 'transparent', boxSizing: 'border-box',
              }}
            >
              <div style={{
                width: 32, height: 32, borderRadius: 9, flexShrink: 0,
                background: 'rgba(22,119,255,0.10)', border: '1px solid rgba(22,119,255,0.18)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Shield size={15} color={C.blue} strokeWidth={1.8} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.blue, lineHeight: 1.3 }}>Admin Dashboard</div>
                <div style={{ fontSize: 11, color: C.t3, marginTop: 1 }}>Users, treasury, support & audit</div>
              </div>
              <ChevronRight size={14} color={C.blue} style={{ flexShrink: 0 }} />
            </button>
          </div>
        </div>
      )}

    </div>
  )
}
