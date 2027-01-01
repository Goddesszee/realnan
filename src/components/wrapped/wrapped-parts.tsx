/**
 * wrapped-parts - the small pieces the Wrapped story is built from: colour tones, tilted-square decoration, a number that counts up,
 * a line that rises into place, and a person's name (a saved contact, a Nαn name, or a short address).
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { BRAND_BLUE, BRAND_FONT } from '../../lib/brand'
import { useAppStore } from '../../store/appStore'
import { useCounterpartyName } from '../../hooks/useCounterpartyName'

export const BODY = "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
export const DISPLAY = BRAND_FONT

export interface Tone { bg: string; fg: string; sub: string; accent: string; panel: string }
export const TONES: Record<'blue' | 'ink' | 'paper' | 'navy', Tone> = {
  blue: { bg: BRAND_BLUE, fg: '#FFFFFF', sub: 'rgba(255,255,255,0.78)', accent: '#FFFFFF', panel: 'rgba(255,255,255,0.14)' },
  ink: { bg: '#0A0D14', fg: '#FFFFFF', sub: 'rgba(255,255,255,0.66)', accent: '#6C97FF', panel: 'rgba(255,255,255,0.09)' },
  paper: { bg: '#F4F6FB', fg: '#0A0D14', sub: '#5A6275', accent: BRAND_BLUE, panel: '#FFFFFF' },
  navy: { bg: '#0B2A8F', fg: '#FFFFFF', sub: 'rgba(255,255,255,0.74)', accent: '#A9C2FF', panel: 'rgba(255,255,255,0.11)' },
}

/** The tilted squares from the Home header, drawn large and faint behind a slide. */
export function Shapes({ tone }: { tone: Tone }) {
  const dark = tone.fg === '#FFFFFF'
  const fill = dark ? 'rgba(255,255,255,0.055)' : 'rgba(18,89,245,0.07)'
  return (
    <>
      <span aria-hidden style={{ position: 'absolute', top: -130, right: -120, width: 340, height: 340, background: fill, transform: 'rotate(45deg)', borderRadius: 40 }} />
      <span aria-hidden style={{ position: 'absolute', bottom: -170, left: -150, width: 380, height: 380, background: fill, transform: 'rotate(45deg)', borderRadius: 44 }} />
    </>
  )
}

export function Kicker({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <div style={{ fontFamily: BODY, fontSize: 13, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: tone.sub }}>{children}</div>
}

/** A line that rises into place a moment after the slide opens. Plain when the person has asked for less motion. */
export function Reveal({ delay = 0, children, style }: { delay?: number; children: ReactNode; style?: CSSProperties }) {
  const reduce = useReducedMotion()
  if (reduce) return <div style={style}>{children}</div>
  return (
    <motion.div style={style} initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  )
}

/** Counts from 0 up to `value` when it appears. Shows the final figure at once when the person has asked for less motion. */
export function CountUp({ value, format = n => Math.round(n).toLocaleString('en'), ms = 1500, delay = 250 }: { value: number; format?: (n: number) => string; ms?: number; delay?: number }) {
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(reduce ? value : 0)
  useEffect(() => {
    if (reduce) return
    let raf = 0
    const start = performance.now() + delay
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / ms))
      setShown(value * (1 - Math.pow(1 - t, 4)))
      if (t < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, ms, delay, reduce])
  return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{format(reduce ? value : shown)}</span>
}

/** Big display number or word. */
export const bigStyle = (size: string): CSSProperties => ({ fontFamily: DISPLAY, fontWeight: 800, fontSize: size, lineHeight: 0.98, letterSpacing: '-0.045em', margin: 0, overflowWrap: 'anywhere' })

const ADDRESS = /^0x[0-9a-fA-F]{40}$/

/** Plain text for a person: a saved contact, then their Nαn name, then a short address or whatever name was saved. */
export function personLabel(label: string, contactName?: string, handle?: string): string {
  if (contactName) return contactName
  if (handle) return `@${handle}`
  return ADDRESS.test(label) ? `${label.slice(0, 6)}…${label.slice(-4)}` : label
}

export function PersonName({ label }: { label: string }) {
  const contacts = useAppStore(s => s.contacts)
  const handle = useCounterpartyName(label)
  const contact = contacts.find(c => c.address.toLowerCase() === label.toLowerCase())
  return <>{personLabel(label, contact?.name, handle)}</>
}
