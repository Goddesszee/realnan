/**
 * WrappedFinal - the last page: the year on one card, the person's Nαn personality, and the way to share it.
 * The card here and the picture that is shared (wrapped-card.ts) are drawn from the same numbers.
 */
import { Loader2, RotateCcw, Share2 } from 'lucide-react'
import { BRAND_BLUE } from '../../lib/brand'
import { MONTH_NAMES, fmtUsd, type WrappedStats } from '../../lib/wrapped'
import { Frame } from './WrappedSlides'
import { BODY, DISPLAY, Reveal, type Tone } from './wrapped-parts'

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.13)', borderRadius: 18, padding: '12px 14px', minWidth: 0 }}>
      <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.74)', fontWeight: 500 }}>{label}</div>
      <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: 21, letterSpacing: '-0.03em', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    </div>
  )
}

export function FinalSlide({ s, name, tone, busy, onShare, onReplay }: { s: WrappedStats; name: string; tone: Tone; busy: boolean; onShare: () => void; onReplay: () => void }) {
  return (
    <Frame tone={tone}>
      <Reveal>
        <div style={{ position: 'relative', overflow: 'hidden', background: BRAND_BLUE, color: '#fff', borderRadius: 30, padding: 22, boxShadow: '0 24px 60px rgba(18,89,245,0.35)' }}>
          <span aria-hidden style={{ position: 'absolute', top: -80, right: -70, width: 200, height: 200, background: 'rgba(255,255,255,0.07)', transform: 'rotate(45deg)', borderRadius: 26 }} />
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: 24, letterSpacing: '-0.03em' }}>Nαn</span>
            <span style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.1em' }}>{s.year} WRAPPED</span>
          </div>
          <div style={{ position: 'relative', marginTop: 18, fontSize: 13.5, color: 'rgba(255,255,255,0.8)' }}>{name ? `${name}'s year in money` : 'My year in money'}</div>
          <div style={{ position: 'relative', fontFamily: DISPLAY, fontWeight: 800, fontSize: 'clamp(40px, 13vw, 54px)', letterSpacing: '-0.045em', lineHeight: 1.05, fontVariantNumeric: 'tabular-nums' }}>{fmtUsd(s.volume)}</div>
          <div style={{ position: 'relative', fontSize: 13.5, color: 'rgba(255,255,255,0.8)' }}>moved through Nαn</div>
          <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 16 }}>
            <Stat label="Payments" value={String(s.count)} />
            <Stat label="Active days" value={String(s.activeDays)} />
            <Stat label="Busiest month" value={s.busiestMonth === null ? 'None yet' : MONTH_NAMES[s.busiestMonth]} />
            <Stat label="Longest streak" value={`${s.streak} ${s.streak === 1 ? 'day' : 'days'}`} />
          </div>
          <div style={{ position: 'relative', marginTop: 12, background: '#fff', color: BRAND_BLUE, borderRadius: 20, padding: '12px 16px' }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em' }}>I AM</div>
            <div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: 24, letterSpacing: '-0.03em' }}>{s.persona.title}</div>
          </div>
        </div>
      </Reveal>
      <Reveal delay={0.25}><p style={{ margin: '6px 2px 0', fontSize: 14.5, lineHeight: 1.5, color: tone.sub, textAlign: 'center', fontFamily: BODY }}>{s.persona.blurb}</p></Reveal>
      <Reveal delay={0.35} style={{ pointerEvents: 'auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
          <button type="button" onClick={onShare} disabled={busy} style={{ pointerEvents: 'auto', minHeight: 52, borderRadius: 26, border: 'none', background: '#fff', color: '#0A0D14', fontFamily: BODY, fontSize: 16, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: busy ? 'default' : 'pointer' }}>
            {busy ? <Loader2 size={18} className="nan-wr-spin" /> : <Share2 size={18} />} {busy ? 'Preparing your picture' : 'Share my Wrapped'}
          </button>
          <button type="button" onClick={onReplay} style={{ pointerEvents: 'auto', minHeight: 44, borderRadius: 22, border: 'none', background: 'transparent', color: tone.sub, fontFamily: BODY, fontSize: 14.5, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, cursor: 'pointer' }}>
            <RotateCcw size={15} /> Watch again
          </button>
        </div>
      </Reveal>
    </Frame>
  )
}
