/**
 * WrappedSlides - what each page of the Wrapped story says. Every line is read from the person's own year (see lib/wrapped.ts);
 * a page with nothing true to say is left out of the story instead of being filled with sample figures.
 */
import type { CSSProperties, ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ChevronRight, User } from 'lucide-react'
import { MONTH_NAMES, WEEKDAY_NAMES, fmtUsd, type DayPart, type WrappedStats } from '../../lib/wrapped'
import { BODY, CountUp, Kicker, PersonName, Reveal, Shapes, bigStyle, type Tone } from './wrapped-parts'

const shortDay = (d: Date) => d.toLocaleDateString('en', { month: 'short', day: 'numeric' })
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`

/** The frame every page shares: room for the progress bars above, the tone's colour, the faint squares behind. */
export function Frame({ tone, children, foot }: { tone: Tone; children: ReactNode; foot?: ReactNode }) {
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: tone.bg, color: tone.fg, fontFamily: BODY }}>
      <Shapes tone={tone} />
      <div style={{ position: 'relative', height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 14, padding: 'calc(env(safe-area-inset-top, 0px) + 84px) 28px calc(env(safe-area-inset-bottom, 0px) + 72px)' }}>
        {children}
      </div>
      {foot}
    </div>
  )
}

const sub = (tone: Tone): CSSProperties => ({ margin: 0, fontSize: 17, lineHeight: 1.5, color: tone.sub, maxWidth: 330, textWrap: 'pretty' })

export function IntroSlide({ s, name, tone }: { s: WrappedStats; name: string; tone: Tone }) {
  return (
    <Frame tone={tone} foot={<div style={{ position: 'absolute', left: 28, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 28px)', display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600, color: tone.sub }}>Tap to begin <ChevronRight size={16} /></div>}>
      <Reveal><Kicker tone={tone}>Nαn Wrapped</Kicker></Reveal>
      <Reveal delay={0.12}><h1 style={bigStyle('clamp(112px, 38vw, 170px)')}>{s.year}</h1></Reveal>
      <Reveal delay={0.3}><p style={sub(tone)}>{name ? `${name}, here is` : 'Here is'} your year in money.</p></Reveal>
    </Frame>
  )
}

export function EmptySlide({ s, tone }: { s: WrappedStats; tone: Tone }) {
  return (
    <Frame tone={tone}>
      <Reveal><Kicker tone={tone}>Nothing here yet</Kicker></Reveal>
      <Reveal delay={0.12}><h2 style={bigStyle('clamp(40px, 12vw, 56px)')}>No payments in {s.year}</h2></Reveal>
      <Reveal delay={0.26}><p style={sub(tone)}>Wrapped is built from the payments you send and receive on Nαn. Make your first one and your year will be waiting here.</p></Reveal>
    </Frame>
  )
}

export function CountSlide({ s, tone }: { s: WrappedStats; tone: Tone }) {
  return (
    <Frame tone={tone}>
      <Reveal><Kicker tone={tone}>Your year</Kicker></Reveal>
      <h2 style={{ ...bigStyle('clamp(110px, 36vw, 160px)'), color: tone.accent }}><CountUp value={s.count} /></h2>
      <Reveal delay={0.2}><div style={{ fontFamily: BODY, fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em' }}>{s.count === 1 ? 'payment' : 'payments'} in {s.year}</div></Reveal>
      <Reveal delay={0.4}>
        <p style={sub(tone)}>
          On {plural(s.activeDays, 'different day')}.{s.firstAt ? ` It all started on ${shortDay(s.firstAt)}.` : ''}
        </p>
      </Reveal>
    </Frame>
  )
}

export function VolumeSlide({ s, tone }: { s: WrappedStats; tone: Tone }) {
  const reduce = useReducedMotion()
  const sentShare = s.volume > 0 ? (s.sentTotal / s.volume) * 100 : 0
  const bar = (pct: number, color: string, delay: number, round: string) => (
    <motion.div initial={reduce ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay, duration: 0.9, ease: [0.22, 1, 0.36, 1] }} style={{ width: `${pct}%`, height: '100%', background: color, transformOrigin: 'left', borderRadius: round }} />
  )
  return (
    <Frame tone={tone}>
      <Reveal><Kicker tone={tone}>Money moved</Kicker></Reveal>
      <h2 style={{ ...bigStyle('clamp(54px, 17vw, 78px)'), color: tone.accent }}><CountUp value={s.volume} format={fmtUsd} /></h2>
      <Reveal delay={0.2}><p style={sub(tone)}>went through your Nαn account, in and out.</p></Reveal>
      <Reveal delay={0.35} style={{ marginTop: 18 }}>
        <div style={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden', background: tone.panel, gap: 3 }}>
          {s.sentTotal > 0 && bar(sentShare, tone.accent, 0.5, '7px')}
          {s.receivedTotal > 0 && bar(100 - sentShare, tone.fg === '#FFFFFF' ? 'rgba(255,255,255,0.4)' : '#0A0D14', 0.6, '7px')}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, fontSize: 15 }}>
          <div><div style={{ color: tone.sub, fontSize: 13 }}>Sent</div><div style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmtUsd(s.sentTotal)}</div></div>
          <div style={{ textAlign: 'right' }}><div style={{ color: tone.sub, fontSize: 13 }}>Received</div><div style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmtUsd(s.receivedTotal)}</div></div>
        </div>
      </Reveal>
    </Frame>
  )
}

export function PersonSlide({ s, tone }: { s: WrappedStats; tone: Tone }) {
  const p = s.topPerson
  if (!p) return null
  return (
    <Frame tone={tone}>
      <Reveal><Kicker tone={tone}>Your person</Kicker></Reveal>
      <Reveal delay={0.1}>
        <div aria-hidden style={{ width: 76, height: 76, borderRadius: 38, background: tone.panel, display: 'flex', alignItems: 'center', justifyContent: 'center', color: tone.accent }}><User size={34} strokeWidth={1.6} /></div>
      </Reveal>
      <Reveal delay={0.22}><h2 style={bigStyle('clamp(38px, 12vw, 58px)')}><PersonName label={p.label} /></h2></Reveal>
      <Reveal delay={0.4}><p style={sub(tone)}>You and them shared {plural(p.count, 'payment')} worth {fmtUsd(p.total)}. Nobody else came close.</p></Reveal>
    </Frame>
  )
}

export function MonthsSlide({ s, tone }: { s: WrappedStats; tone: Tone }) {
  const reduce = useReducedMotion()
  if (s.busiestMonth === null) return null
  const max = Math.max(1, ...s.months.map(m => m.count))
  const peak = s.months[s.busiestMonth]
  return (
    <Frame tone={tone}>
      <Reveal><Kicker tone={tone}>Busiest month</Kicker></Reveal>
      <Reveal delay={0.1}><h2 style={bigStyle('clamp(52px, 16vw, 76px)')}>{MONTH_NAMES[s.busiestMonth]}</h2></Reveal>
      <Reveal delay={0.25}><p style={sub(tone)}>{plural(peak.count, 'payment')} and {fmtUsd(peak.volume)}. Your peak of the year.</p></Reveal>
      <div role="img" aria-label={`Payments for each month. The most was in ${MONTH_NAMES[s.busiestMonth]}.`} style={{ marginTop: 26, display: 'flex', alignItems: 'flex-end', gap: 6, height: 190 }}>
        {s.months.map((m, i) => (
          <div key={MONTH_NAMES[i]} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%', gap: 8 }}>
            <motion.div initial={reduce ? false : { scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.35 + i * 0.05, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              style={{ width: '100%', height: `${Math.max(4, (m.count / max) * 100)}%`, minHeight: 6, maxHeight: 156, borderRadius: 6, transformOrigin: 'bottom', background: i === s.busiestMonth ? tone.accent : tone.panel }} />
            <span style={{ fontSize: 11, fontWeight: i === s.busiestMonth ? 700 : 500, color: i === s.busiestMonth ? tone.fg : tone.sub }}>{MONTH_NAMES[i][0]}</span>
          </div>
        ))}
      </div>
    </Frame>
  )
}

export function BiggestSlide({ s, tone }: { s: WrappedStats; tone: Tone }) {
  const b = s.biggest
  if (!b) return null
  const generic = /^(sent|received|payment)$/i.test(b.description.trim())
  return (
    <Frame tone={tone}>
      <Reveal><Kicker tone={tone}>Biggest moment</Kicker></Reveal>
      <h2 style={{ ...bigStyle('clamp(54px, 17vw, 80px)'), color: tone.accent }}><CountUp value={b.amount} format={fmtUsd} /></h2>
      <Reveal delay={0.25}>
        <p style={{ ...sub(tone), color: tone.fg }}>
          {b.sign === '+' ? 'You received' : 'You sent'} it on {b.at.toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })}.
        </p>
      </Reveal>
      {b.description && !generic && <Reveal delay={0.4}><p style={sub(tone)}>“{b.description.slice(0, 80)}”</p></Reveal>}
      {b.counterparty && <Reveal delay={0.5}><p style={sub(tone)}>{b.sign === '+' ? 'From' : 'To'} <strong style={{ color: tone.fg }}><PersonName label={b.counterparty} /></strong></p></Reveal>}
    </Frame>
  )
}

const PART_TEXT: Record<DayPart, string> = { morning: 'In the morning', afternoon: 'In the afternoon', evening: 'In the evening', night: 'Late at night' }

export function RhythmSlide({ s, tone }: { s: WrappedStats; tone: Tone }) {
  const rows: { label: string; value: string }[] = [
    { label: 'Longest streak', value: `${plural(s.streak, 'day')} in a row` },
    ...(s.weekday !== null ? [{ label: 'Favourite day to pay', value: `${WEEKDAY_NAMES[s.weekday]}s` }] : []),
    ...(s.dayPart ? [{ label: 'Most of your payments', value: PART_TEXT[s.dayPart] }] : []),
  ]
  return (
    <Frame tone={tone}>
      <Reveal><Kicker tone={tone}>Your rhythm</Kicker></Reveal>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 6 }}>
        {rows.map((r, i) => (
          <Reveal key={r.label} delay={0.15 + i * 0.15}>
            <div style={{ background: tone.panel, borderRadius: 22, padding: '18px 20px', boxShadow: tone.fg === '#FFFFFF' ? 'none' : '0 6px 22px rgba(9,11,16,0.06)' }}>
              <div style={{ fontSize: 13, color: tone.sub, fontWeight: 500 }}>{r.label}</div>
              <div style={{ fontFamily: "'Manrope', 'DM Sans', sans-serif", fontSize: 28, fontWeight: 800, letterSpacing: '-0.03em', marginTop: 4 }}>{r.value}</div>
            </div>
          </Reveal>
        ))}
      </div>
    </Frame>
  )
}

export function NetworksSlide({ s, tone }: { s: WrappedStats; tone: Tone }) {
  return (
    <Frame tone={tone}>
      <Reveal><Kicker tone={tone}>Beyond one network</Kicker></Reveal>
      <h2 style={{ ...bigStyle('clamp(100px, 32vw, 140px)'), color: tone.accent }}><CountUp value={s.networkMoves} /></h2>
      <Reveal delay={0.2}><div style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em' }}>{s.networkMoves === 1 ? 'move' : 'moves'} across networks</div></Reveal>
      <Reveal delay={0.35}><p style={sub(tone)}>Bridges and swaps. Your money went where it was needed.</p></Reveal>
    </Frame>
  )
}
