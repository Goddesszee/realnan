/**
 * RewardsSheet — slide-up modal for claiming USDC referral rewards.
 * Shows claimable balance, a Claim button, and balloon confetti on success.
 */
import { useState, useEffect } from 'react'
import { useCloseOnNav } from '../../hooks/useCloseOnNav'
import { ArrowLeft, ArrowRight, CheckCircle2, Share2, Copy, Check as CheckIcon, AtSign, Users, History as HistoryIcon } from 'lucide-react'
import { useNanTheme } from '../../hooks/useNanTheme'
import { useAccount } from 'wagmi'
import { useAppStore } from '../../store/appStore'
import { useReferral } from '../../hooks/useReferral'
import { useIsDesktop } from '../../hooks/useIsDesktop'

const F    = "'DM Sans', -apple-system, sans-serif"

// ── Balloon confetti ───────────────────────────────────────────────────────────
const BALLOON_COLORS = ['#FF6B6B','#FFD93D','#6BCB77','#4D96FF','#C77DFF','#FF9F1C','#2EC4B6']
const BALLOON_COUNT = 22

interface Balloon {
  id: number; x: number; color: string; size: number
  duration: number; delay: number; swayAmp: number; swayDir: 1 | -1
}

// Deterministic pseudo-random using a seeded sequence — no Math.random() at module level
function seededRand(seed: number) { return ((seed * 1664525 + 1013904223) & 0x7fffffff) / 0x7fffffff }

// Pre-generated deterministic balloon positions — computed once, no re-render instability
const STATIC_BALLOONS: Balloon[] = Array.from({ length: BALLOON_COUNT }, (_, i) => {
  const r1 = seededRand(i * 7 + 1)
  const r2 = seededRand(i * 7 + 2)
  const r3 = seededRand(i * 7 + 3)
  const r4 = seededRand(i * 7 + 4)
  const r5 = seededRand(i * 7 + 5)
  const r6 = seededRand(i * 7 + 6)
  return {
    id: i,
    x: 4 + r1 * 92,
    color: BALLOON_COLORS[i % BALLOON_COLORS.length],
    size: 28 + r2 * 20,
    duration: 2.4 + r3 * 1.8,
    delay: r4 * 1.2,
    swayAmp: 12 + r5 * 18,
    swayDir: (r6 > 0.5 ? 1 : -1),
  }
})

function BalloonCanvas({ visible }: { visible: boolean }) {
  if (!visible) return null

  return (
    <div style={{
      position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 9999, overflow: 'hidden',
    }}>
      <style>{`
        @keyframes balloon-rise {
          0%   { transform: translateY(110vh) translateX(0px); opacity: 1; }
          80%  { opacity: 1; }
          100% { transform: translateY(-20vh) translateX(var(--sway)); opacity: 0; }
        }
        @keyframes balloon-sway {
          0%,100% { margin-left: 0; }
          50%     { margin-left: var(--sway-amp); }
        }
      `}</style>
      {STATIC_BALLOONS.map(b => (
        <div key={b.id} style={{
          position: 'absolute',
          left: `${b.x}%`,
          bottom: 0,
          animation: `balloon-rise ${b.duration}s ease-in ${b.delay}s forwards`,
          '--sway': `${b.swayDir * b.swayAmp}px`,
        } as React.CSSProperties}>
          {/* balloon oval */}
          <svg width={b.size} height={b.size * 1.25} viewBox="0 0 40 52" fill="none">
            <ellipse cx="20" cy="20" rx="18" ry="20" fill={b.color} opacity="0.92" />
            <ellipse cx="14" cy="12" rx="5" ry="4" fill="rgba(255,255,255,0.3)" />
            <path d="M20 40 Q22 46 20 52" stroke={b.color} strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>
      ))}
    </div>
  )
}

// ── Main sheet ─────────────────────────────────────────────────────────────────
interface RewardsData {
  claimable: string
  totalEarned: string
  claimed: string
  referralCount: number
  qualifiedCount?: number
  pendingFriends?: number
  requested?: string
  minTxUsd?: number
  rewardUsd?: number
  nextPayout?: string
  claims?: { id: string; amount: string; status: 'pending' | 'approved' | 'rejected' | 'paid'; createdAt: string; txHash?: string }[]
}

export function RewardsSheet({ onClose }: { onClose: () => void }) {
  useCloseOnNav(onClose)
  const C = useNanTheme()
  const desktop = useIsDesktop()
  const { address: wagmiAddress } = useAccount()
  const { auth, nanHandle, setActiveView } = useAppStore()
  const address = wagmiAddress ?? auth?.circleWalletAddress

  // useReferral is kept for trackReferral side-effects; we don't use its code here.
  useReferral()

  // Only show a referral link when the user has a NAN name — the code is tied to the handle.
  // useReferral auto-generates a code from any identity key, but we gate sharing on nanHandle
  // so every link is meaningful and human-readable (nanarc.xyz/join?ref=alice, not a hex string).
  const nanCode = nanHandle ? nanHandle.replace(/^@/, '') : null
  const referralLink = nanCode ? `https://nanarc.xyz/join?ref=${nanCode}` : null

  const [data, setData] = useState<RewardsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [claiming, setClaiming] = useState(false)
  const [claimed, setClaimed] = useState<{ amount: string } | null>(null)
  const [error, setError] = useState('')
  const [showBalloons, _setShowBalloons] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [showHistory, setShowHistory] = useState(false)

  const shareLink = async () => {
    if (!referralLink) return
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join me on Nαn', text: 'Send and receive USDC instantly. Earn $1 USDC for signing up!', url: referralLink })
        return
      } catch { /* dismissed */ }
    }
    // fallback: copy
    navigator.clipboard.writeText(referralLink).then(() => {
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2500)
    }).catch(() => {})
  }

  useEffect(() => {
    if (!address) {
      // eslint-disable-next-line react/set-state-in-effect
      setLoading(false)
      return
    }
    fetch(`/api/rewards/balance?wallet=${encodeURIComponent(address)}&handle=${encodeURIComponent(nanCode ?? '')}`)
      .then(async r => {
        const d = await r.json().catch(() => null) as (RewardsData & { success?: boolean }) | null
        if (!r.ok || !d?.success) throw new Error('unavailable')
        return d
      })
      .then(d => {
        // eslint-disable-next-line react/set-state-in-effect
        setData(d)
      })
      // eslint-disable-next-line react/set-state-in-effect
      .catch(() => setError('Rewards are temporarily unavailable. Please try again later.'))
      // eslint-disable-next-line react/set-state-in-effect
      .finally(() => setLoading(false))
  }, [address, nanCode])

  const claim = async () => {
    if (!address) return
    setClaiming(true); setError('')
    try {
      const res = await fetch('/api/rewards/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ wallet: address, handle: nanCode ?? '' }),
      })
      const d = await res.json().catch(() => null) as { success?: boolean; amount?: string; error?: string } | null
      if (!d?.success) { setError(d?.error ?? 'Could not request the payout. Please try again.'); return }
      setClaimed({ amount: d.amount ?? '' })
    } catch {
      setError('Network error. Please try again')
    } finally {
      setClaiming(false)
    }
  }

  const claimable = parseFloat(data?.claimable ?? '0')
  const hasReward  = claimable > 0
  const pageBg = C.isDark ? C.bg : '#FFFFFF'
  const soft = C.isDark ? C.surf2 : '#F5F6F8'
  const tint = C.isDark ? 'rgba(18,89,245,0.14)' : 'rgba(18,89,245,0.06)'
  const side = 'max(16px, calc((100vw - 560px) / 2))'
  const copyLink = () => {
    if (!referralLink) return
    navigator.clipboard.writeText(referralLink).then(() => {
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2500)
    }).catch(() => {})
  }
  const rewardUsd = data?.rewardUsd ?? 1
  const minTxUsd = data?.minTxUsd ?? 100
  const pill = { height: 52, minHeight: 0, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontFamily: F, fontSize: 15, fontWeight: 600, cursor: 'pointer', border: 'none' } as const

  const success = claimed && (
    /* ── SUCCESS STATE ── */
    <div style={{ textAlign: 'center', padding: '28px 0 10px' }}>
      <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'rgba(16,185,129,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
        <CheckCircle2 size={36} color="#10B981" />
      </div>
      <div style={{ fontSize: 20, fontWeight: 600, color: C.text, marginBottom: 6 }}>${claimed.amount} USDC requested</div>
      <div style={{ fontSize: 14, color: C.t2, lineHeight: 1.5 }}>
        Paid after approval{data?.nextPayout ? `, next on ${new Date(data.nextPayout).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}.
      </div>
      <button onClick={onClose} style={{ ...pill, width: desktop ? 220 : '100%', marginTop: 28, background: C.blue, color: '#fff' }}>Done</button>
    </div>
  )

  const claimRow = (
    <div style={{ display: 'flex', gap: 10, ...(desktop ? { marginTop: 22 } : { marginTop: -26 }) }}>
      <button
        onClick={() => { void claim() }}
        disabled={!hasReward || claiming}
        style={{ ...pill, flex: 1, background: hasReward ? C.blue : (C.isDark ? C.surf2 : '#E3E8F5'), color: hasReward ? '#fff' : C.t3, cursor: hasReward && !claiming ? 'pointer' : 'default', boxShadow: hasReward ? '0 8px 20px rgba(18,89,245,0.28)' : 'none' }}
      >
        {claiming ? 'Requesting…' : <>Claim reward <ArrowRight size={17} /></>}
      </button>
      <button
        onClick={() => setShowHistory(v => !v)}
        aria-pressed={showHistory}
        style={{ ...pill, flex: 1, background: C.isDark ? C.surf : '#FFFFFF', color: C.text, boxShadow: desktop ? 'none' : '0 4px 16px rgba(16,24,40,0.10)', border: desktop ? `1px solid ${C.bdr}` : 'none' }}
      >
        Reward history <HistoryIcon size={16} />
      </button>
    </div>
  )

  const errorBox = error && (
    <div style={{ background: 'rgba(239,68,68,0.08)', borderRadius: 12, padding: '10px 14px', fontSize: 13, color: '#EF4444', marginTop: 14 }}>{error}</div>
  )

  const historyBox = showHistory && (
    <div style={{ background: soft, borderRadius: 20, padding: '8px 16px', marginTop: 14 }}>
      {(data?.claims ?? []).length === 0 ? (
        <div style={{ padding: '10px 0', fontSize: 14, color: C.t3 }}>No payouts yet</div>
      ) : (data?.claims ?? []).map(c => (
        <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', fontSize: 14 }}>
          <span style={{ color: C.text, fontWeight: 600 }}>${c.amount}</span>
          <span style={{ fontSize: 13, fontWeight: 600, color: c.status === 'paid' ? '#10B981' : c.status === 'rejected' ? '#EF4444' : c.status === 'approved' ? C.blue : C.t3, textTransform: 'capitalize' }}>{c.status === 'pending' ? 'Awaiting approval' : c.status}</span>
        </div>
      ))}
    </div>
  )

  const inviteBox = (
    <div style={{ background: tint, borderRadius: 22, padding: '16px 16px', marginTop: desktop ? 0 : 16, display: 'flex', alignItems: 'center', gap: 12 }}>
      <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, background: C.blue, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Users size={19} /></span>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 16, fontWeight: 600, color: C.blue }}>Invite friends, earn ${rewardUsd}</div>
        <div style={{ fontSize: 13, color: C.t2, marginTop: 2 }}>When a friend joins and sends ${minTxUsd}.</div>
      </div>
    </div>
  )

  const linkBox = !nanCode ? (
    <div style={{ background: soft, borderRadius: 22, padding: 18, marginTop: 16, textAlign: 'center' }}>
      <span aria-hidden style={{ width: 44, height: 44, borderRadius: 22, background: tint, color: C.blue, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><AtSign size={21} /></span>
      <div style={{ fontSize: 16, fontWeight: 600, color: C.text, margin: '10px 0 14px' }}>Claim your Nαn name first</div>
      <button onClick={() => { onClose(); setActiveView('nan-name') }} style={{ ...pill, width: '100%', background: C.blue, color: '#fff' }}>
        Get my Nαn name <ArrowRight size={17} />
      </button>
    </div>
  ) : (
    <div style={{ marginTop: 20 }}>
      <div style={{ fontSize: 14, fontWeight: 500, color: C.t2, margin: '0 2px 8px' }}>Referral link</div>
      <div style={{ background: soft, borderRadius: 16, padding: '15px 16px', fontSize: 14, color: C.text, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{referralLink}</div>
      <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
        <button onClick={() => { void shareLink() }} style={{ ...pill, flex: 1, height: 48, background: tint, color: C.blue }}>
          <Share2 size={16} /> Share
        </button>
        <button onClick={copyLink} style={{ ...pill, flex: 1, height: 48, background: soft, color: C.text }}>
          {linkCopied ? <CheckIcon size={16} color="#10B981" /> : <Copy size={16} />} {linkCopied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  )

  const stats = [
    { label: 'Friends joined', val: String(data?.referralCount ?? 0) },
    { label: 'Qualified',      val: String(data?.qualifiedCount ?? 0) },
    { label: 'Total earned',   val: `$${data?.totalEarned ?? '0.00'}` },
    { label: 'Paid out',       val: `$${data?.claimed ?? '0.00'}` },
  ]
  const invitesBox = data && (
    <div style={{ background: soft, borderRadius: 22, padding: '6px 16px', marginTop: desktop ? 0 : 20 }}>
      <div style={{ fontSize: 16, fontWeight: 600, color: C.text, padding: '12px 0 4px' }}>Your invites</div>
      {stats.map(({ label, val }, i, all) => (
        <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 0', fontSize: 14, borderTop: i === 0 ? 'none' : `1px solid ${C.bdr}`, ...(i === all.length - 1 ? { paddingBottom: 14 } : {}) }}>
          <span style={{ color: C.t2 }}>{label}</span>
          <span style={{ color: C.text, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{val}</span>
        </div>
      ))}
    </div>
  )

  const shell = { position: 'fixed', top: 'var(--nan-desk-top, 0px)', left: 'var(--nan-desk-left, 0px)', right: 0, bottom: 0, zIndex: 1000, background: pageBg, padding: 0, fontFamily: F, overflowY: 'auto', boxSizing: 'border-box' } as const

  // Desktop: no blue header. A plain title row, then the balance on the left and the invite tools on the right.
  if (desktop) {
    return (
      <>
        <BalloonCanvas visible={showBalloons} />
        <div role="dialog" aria-modal="true" aria-label="Rewards" style={shell}>
          <div style={{ maxWidth: 1040, margin: '0 auto', padding: '24px 32px 48px', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 24 }}>
              <button onClick={onClose} aria-label="Back" style={{ width: 40, height: 40, minHeight: 0, borderRadius: 20, background: soft, border: 'none', color: C.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
                <ArrowLeft size={19} />
              </button>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: C.text }}>Rewards</h1>
            </div>
            {loading ? (
              <div style={{ textAlign: 'center', padding: '56px 0', color: C.t3, fontSize: 14 }}>Loading…</div>
            ) : claimed ? (
              <div style={{ maxWidth: 520, margin: '0 auto', background: soft, borderRadius: 24, padding: '16px 32px 32px' }}>{success}</div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 24, alignItems: 'start' }}>
                  <div>
                    <div style={{ background: tint, borderRadius: 24, padding: '28px 28px 28px' }}>
                      <div style={{ fontSize: 14, fontWeight: 500, color: C.t2 }}>Available to claim</div>
                      <div style={{ marginTop: 6, display: 'flex', alignItems: 'baseline', gap: 8 }}>
                        <span style={{ fontSize: 44, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, color: C.text, fontVariantNumeric: 'tabular-nums' }}>${data?.claimable ?? '0.00'}</span>
                        <span style={{ fontSize: 14, fontWeight: 600, color: C.t2 }}>USDC</span>
                      </div>
                      {claimRow}
                    </div>
                    {errorBox}
                    {historyBox}
                  </div>
                  <div>
                    {inviteBox}
                    {linkBox}
                  </div>
                </div>
                {invitesBox && <div style={{ marginTop: 24 }}>{invitesBox}</div>}
              </>
            )}
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <BalloonCanvas visible={showBalloons} />

      <div role="dialog" aria-modal="true" aria-label="Rewards" style={shell}>
        {/* Blue header: back arrow, title, and what you can claim */}
        <div style={{ background: 'linear-gradient(160deg, #1259F5 0%, #0B3FB8 100%)', color: '#fff', borderRadius: '0 0 32px 32px', padding: `14px ${side} 56px` }}>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 40 }}>
            <button onClick={onClose} aria-label="Back" style={{ position: 'absolute', left: 0, width: 40, height: 40, minHeight: 0, borderRadius: 20, background: 'rgba(255,255,255,0.16)', border: 'none', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: 0 }}>
              <ArrowLeft size={19} />
            </button>
            <h1 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: '#fff' }}>Rewards</h1>
          </div>
          {!claimed && (
            <div style={{ marginTop: 26, textAlign: 'center' }}>
              <div style={{ fontSize: 14, fontWeight: 500, color: 'rgba(255,255,255,0.78)' }}>Available to claim</div>
              <div style={{ marginTop: 6, display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 8 }}>
                <span style={{ fontSize: 'clamp(34px, 10vw, 44px)', fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>${loading ? '0.00' : (data?.claimable ?? '0.00')}</span>
                <span style={{ fontSize: 14, fontWeight: 600, color: 'rgba(255,255,255,0.78)' }}>USDC</span>
              </div>
            </div>
          )}
        </div>

        <div style={{ position: 'relative', padding: `0 ${side} calc(var(--nan-nav-h, 0px) + 40px)`, boxSizing: 'border-box' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '56px 0', color: C.t3, fontSize: 14 }}>Loading…</div>
        ) : claimed ? success : (
          <>
            {/* Claim and history sit across the bottom edge of the header */}
            {claimRow}
            {errorBox}
            {historyBox}
            {/* The idea in one line */}
            {inviteBox}
            {/* Referral link: only once you have a Nαn name */}
            {linkBox}
            {/* Your invites */}
            {invitesBox}
          </>
        )}
        </div>
      </div>
    </>
  )
}
