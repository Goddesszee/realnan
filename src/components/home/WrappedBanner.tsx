/**
 * WrappedBanner - the invitation to open "Nαn Wrapped" from Home. It shows from December until the end of March, and only for a person
 * who has payments to look back on in their own space, so it never promises a year that is empty.
 */
import { useMemo } from 'react'
import { ChevronRight, Sparkles } from 'lucide-react'
import { useAppStore } from '../../store/appStore'
import { BRAND_BLUE } from '../../lib/brand'
import { WRAPPED_YEAR, computeWrapped, wrappedOpen } from '../../lib/wrapped'
import { F } from './shared'

export function WrappedBanner({ go }: { go: (view: string) => void }) {
  const activity = useAppStore(s => s.activity)
  const count = useMemo(() => computeWrapped(activity).count, [activity])
  if (!wrappedOpen() || count === 0) return null
  return (
    <button type="button" onClick={() => go('wrapped')} className="nan-home-hit" aria-label={`Open your ${WRAPPED_YEAR} Wrapped`}
      style={{ position: 'relative', overflow: 'hidden', marginTop: 14, width: '100%', minHeight: 72, display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', border: 'none', borderRadius: 22, background: BRAND_BLUE, color: '#fff', textAlign: 'left', fontFamily: F, cursor: 'pointer' }}>
      <span aria-hidden style={{ position: 'absolute', top: -60, right: -40, width: 150, height: 150, background: 'rgba(255,255,255,0.08)', transform: 'rotate(45deg)', borderRadius: 22 }} />
      <span aria-hidden style={{ position: 'relative', width: 42, height: 42, borderRadius: 21, background: 'rgba(255,255,255,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Sparkles size={20} strokeWidth={1.8} /></span>
      <span style={{ position: 'relative', flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 700, letterSpacing: '-0.01em' }}>Your {WRAPPED_YEAR} Wrapped</span>
        <span style={{ display: 'block', fontSize: 13, color: 'rgba(255,255,255,0.82)', marginTop: 2 }}>See your year in money</span>
      </span>
      <ChevronRight size={18} style={{ position: 'relative', flexShrink: 0 }} />
    </button>
  )
}
